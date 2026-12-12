// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

const previous = "1234567";
const sha = "abcdef0".padEnd(40, "0");
const migration = "002_change";
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function deploy(scenario: string, unsafe = false, directory?: string) {
  const root = directory ?? mkdtempSync(join(tmpdir(), "qllh-deploy-"));
  if (!directory) {
    directories.push(root);
    mkdirSync(join(root, "scripts"));
    cpSync("scripts/deploy-server.sh", join(root, "scripts/deploy-server.sh"));
    cpSync("scripts/compose.sh", join(root, "scripts/compose.sh"));
    for (const name of ["001_base", migration]) {
      const folder = join(root, "backend/database/prisma/migrations", name);
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "migration.sql"),
        unsafe && name === migration
          ? "-- @rollback unsafe: test\n"
          : "SELECT 1;\n",
      );
    }
    writeFileSync(join(root, ".deployed-commit"), previous + "\n");
    writeFileSync(join(root, "sleep"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    writeFileSync(
      join(root, "docker"),
      `#!/usr/bin/env bash
set -eu
if [ "$1" = compose ]; then
  shift 7
fi
printf '%s\\n' "$*" >> "$TRACE_FILE"
case "$1 $2" in
  'ps -q')
    case "$*" in
      *' db') echo db-id ;;
      *' web') echo web-id ;;
      *' worker') echo worker-id ;;
    esac
    ;;
  'ps --status') if [ ! -e stopped ]; then printf 'web\\nworker\\n'; fi ;;
  'ps -aq') printf 'web-id\\nworker-id\\n' ;;
  'stop web') if [ "$SCENARIO" != writer-still-running ]; then touch stopped; fi ;;
  'start web') rm -f stopped ;;
  'exec -T')
    case "$4" in
      psql)
        [ "$SCENARIO" != db-down ] && [ ! -e db-lost ] || exit 1
        if [[ "$*" == *to_regclass* ]]; then
          echo t
        elif [[ "$*" == *rolled_back_at* ]]; then
          if [[ "$*" == *"'finished|'"* ]]; then
            echo 'finished|001_base'
            if [ -e partial-migration ]; then echo 'started|002_change'; fi
            if [ -e finished-migration ]; then echo 'finished|002_change'; fi
          else
            echo 001_base
          fi
        else
          exit 2
        fi
        ;;
      pg_dump)
        [ "$SCENARIO" != dump-error ] || exit 1
        echo 'stub dump'
        ;;
      pg_restore) grep -q 'stub dump' ;;
      *) exit 2 ;;
    esac
    ;;
  'up -d')
    if [[ "$*" == *'--no-deps'* ]]; then
      touch reverted
      rm -f stopped
    elif [[ "$*" != *' db' ]]; then
      case "$SCENARIO" in
        partial) touch partial-migration; exit 1 ;;
        safe-error) exit 1 ;;
        db-lost) touch db-lost; exit 1 ;;
        unsafe-healthy-fail) touch finished-migration; rm -f stopped ;;
        clean-fail) exit 1 ;;
        *) touch finished-migration; rm -f stopped ;;
      esac
    fi
    ;;
  'inspect -f')
    case "$3" in
      *Health*)
        if [[ "$*" == *worker-id* ]] && [[ "$SCENARIO" == worker-down || "$SCENARIO" == unsafe-healthy-fail ]] && [ ! -e reverted ]; then
          printf 'running healthy\\nexited unhealthy\\n'
        elif [[ "$*" == *worker-id* ]]; then
          printf 'running healthy\\nrunning healthy\\n'
        else
          echo healthy
        fi
        ;;
      *)
        shift 3
        for id in "$@"; do
          if [ -e stopped ]; then echo exited; else echo running; fi
        done
        ;;
    esac
    ;;
  'ps --format') exit 2 ;;
  'image inspect'|pull\\ *|tag\\ *|rmi\\ *|images\\ *|'image prune'|logs\\ *) ;;
  *) echo "Unexpected Docker call: $*" >&2; exit 2 ;;
esac
`,
      { mode: 0o755 },
    );
  }
  const traceFile = join(root, "trace");
  writeFileSync(traceFile, "");
  const result = spawnSync(
    "bash",
    ["scripts/deploy-server.sh", sha, "test", "ghcr.io/test/qllh"],
    {
      cwd: root,
      input: "",
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: root,
        PATH: root + ":" + process.env.PATH,
        SCENARIO: scenario,
        TRACE_FILE: traceFile,
      },
    },
  );
  return {
    root,
    status: result.status,
    output: result.stdout + result.stderr,
    trace: readFileSync(traceFile, "utf8"),
  };
}

it("deploys a compatible migration without stopping either service", () => {
  const result = deploy("ok");
  expect(result.status, result.output).toBe(0);
  expect(result.trace).not.toContain("stop web worker");
});

it("rolls back both images without rerunning a failed compatible migration", () => {
  const result = deploy("safe-error");
  expect(result.status, result.output).toBe(1);
  expect(result.trace).toContain("up -d --no-build --no-deps worker web");
});

it("verifies both writers have stopped before dumping and then migrates", () => {
  const result = deploy("ok", true);
  expect(result.status, result.output).toBe(0);
  expect(result.trace).toMatch(
    /stop web worker[\s\S]*inspect -f .*State.Status[\s\S]*pg_dump[\s\S]*pg_restore[\s\S]*up -d --no-build/,
  );
});

it("holds maintenance for an unfinished unsafe migration across retries", () => {
  const result = deploy("partial", true);
  expect(result.status, result.output).toBe(1);
  expect(result.trace).not.toContain("--no-deps");
  expect(result.output).toContain(
    "CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh backups/pre-migrate/",
  );
  const retry = deploy("partial", true, result.root);
  expect(retry.status, retry.output).toBe(1);
  expect(retry.trace).not.toMatch(/pg_dump|up -d --no-build/);
  expect(retry.output).toContain(
    "CONFIRM_RESTORE=yes bash scripts/restore-snapshot.sh backups/pre-migrate/",
  );
});

it("refuses to dump if either old writer remains running", () => {
  const result = deploy("writer-still-running", true);
  expect(result.status, result.output).toBe(1);
  expect(result.trace).not.toMatch(/pg_dump|up -d --no-build/);
});

it("preserves the original snapshot if a fix-forward also fails after migration finished", () => {
  const result = deploy("unsafe-healthy-fail", true);
  expect(result.status, result.output).toBe(1);
  expect(result.trace).not.toContain("--no-deps");
  const restore = result.output
    .split("\n")
    .find((line) => line.includes("CONFIRM_RESTORE=yes"));
  expect(restore).toBeDefined();
  const retry = deploy("safe-error", true, result.root);
  expect(retry.status, retry.output).toBe(1);
  expect(retry.trace).not.toMatch(/pg_dump|--no-deps/);
  expect(retry.output).toContain(restore!.replace(/^\[.*?\] /, ""));
});

it("restarts the original writers if the unsafe snapshot fails before migration", () => {
  const result = deploy("dump-error", true);
  expect(result.status, result.output).toBe(1);
  expect(result.trace).toMatch(
    /stop web worker[\s\S]*pg_dump[\s\S]*start web worker/,
  );
  expect(result.trace).not.toMatch(/tag .*:latest$|up -d --no-build/m);
});

it("keeps the writers stopped if the DB state cannot be read", () => {
  for (const scenario of ["db-down", "db-lost"]) {
    const result = deploy(scenario, true);
    expect(result.status, result.output).toBe(1);
    expect(result.trace).toContain("stop web worker");
    expect(result.trace).not.toContain("--no-deps");
  }
});

it("rejects a healthy web paired with an unhealthy worker", () => {
  const result = deploy("worker-down");
  expect(result.status, result.output).toBe(1);
  expect(result.trace).toContain("up -d --no-build --no-deps worker web");
});
