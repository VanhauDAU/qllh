"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { M05_LIMITS } from "@qllh/domain";
import { pickRecordingFormat, recordingFile } from "../shared/recording";

const MAX_SECONDS = M05_LIMITS.recordingMaxSeconds;

type Session = {
  recorder: MediaRecorder;
  stream: MediaStream;
  audio: AudioContext | null;
  timer: ReturnType<typeof setInterval>;
  timeout: ReturnType<typeof setTimeout>;
};

function release(session: Session | null) {
  if (!session) return;
  clearInterval(session.timer);
  clearTimeout(session.timeout);
  session.recorder.ondataavailable = null;
  session.recorder.onstop = null;
  session.recorder.onerror = null;
  if (session.recorder.state === "recording") session.recorder.stop();
  session.stream.getTracks().forEach((track) => track.stop());
  void session.audio?.close().catch(() => undefined);
}

function openMeter(stream: MediaStream) {
  if (typeof AudioContext === "undefined") return null;
  let context: AudioContext | undefined;
  try {
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    return {
      context,
      level() {
        analyser.getByteTimeDomainData(samples);
        const energy = samples.reduce(
          (sum, value) => sum + ((value - 128) / 128) ** 2,
          0,
        );
        return Math.min(1, 4 * Math.sqrt(energy / samples.length));
      },
    };
  } catch {
    void context?.close().catch(() => undefined);
    return null;
  }
}

export function useSubmissionRecording() {
  const session = useRef<Session | null>(null);
  const generation = useRef(0);
  const [stage, setStage] = useState<
    "idle" | "opening" | "recording" | "review"
  >("idle");
  const [failure, setFailure] = useState<
    "unavailable" | "permission" | "recording"
  >();
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState<string>();

  const reset = useCallback(() => {
    generation.current += 1;
    release(session.current);
    session.current = null;
    setStage("idle");
    setFailure(undefined);
    setElapsed(0);
    setLevel(0);
    setFile(undefined);
  }, []);

  useEffect(
    () => () => {
      generation.current += 1;
      release(session.current);
    },
    [],
  );
  useEffect(() => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  const start = useCallback(
    async (baseName: string) => {
      reset();
      const request = generation.current;
      const format = pickRecordingFormat();
      if (!format || !navigator.mediaDevices?.getUserMedia) {
        setFailure("unavailable");
        return;
      }
      setStage("opening");
      let stream: MediaStream | undefined;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (request !== generation.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const recorder = new MediaRecorder(stream, {
          mimeType: format.recorderMime,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = ({ data }) => {
          if (data.size) chunks.push(data);
        };
        recorder.onstop = () => {
          release(session.current);
          session.current = null;
          setLevel(0);
          if (!chunks.length) {
            setStage("idle");
            setFailure("recording");
            return;
          }
          setFile(recordingFile(chunks, format, baseName));
          setStage("review");
        };
        recorder.onerror = () => {
          reset();
          setFailure("recording");
        };
        recorder.start(1_000);
        const meter = openMeter(stream);
        const started = performance.now();
        const timer = setInterval(() => {
          setElapsed(
            Math.min(
              MAX_SECONDS,
              Math.floor((performance.now() - started) / 1_000),
            ),
          );
          setLevel(meter?.level() ?? 0);
        }, 125);
        const timeout = setTimeout(() => {
          if (recorder.state === "recording") {
            setElapsed(MAX_SECONDS);
            recorder.stop();
          }
        }, MAX_SECONDS * 1_000);
        session.current = {
          recorder,
          stream,
          audio: meter?.context ?? null,
          timer,
          timeout,
        };
        setStage("recording");
      } catch (error) {
        stream?.getTracks().forEach((track) => track.stop());
        if (request !== generation.current) return;
        setStage("idle");
        setFailure(
          error instanceof DOMException &&
            ["NotAllowedError", "SecurityError"].includes(error.name)
            ? "permission"
            : "recording",
        );
      }
    },
    [reset],
  );

  function stop() {
    const recorder = session.current?.recorder;
    if (recorder?.state === "recording") recorder.stop();
  }

  return {
    stage,
    failure,
    elapsed,
    level,
    file,
    url: file ? url : undefined,
    reset,
    start,
    stop,
  };
}
