import { portalPaths, type PortalKey } from "./portal-paths";

export function portalSubdomains(env = process.env) {
  if (env.PORTAL_SUBDOMAINS !== "true") return null;

  const app = new URL(env.BETTER_AUTH_URL ?? "");
  if (
    !["http:", "https:"].includes(app.protocol) ||
    !app.hostname.includes(".") ||
    !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(app.hostname) ||
    /^[\d.]+$/.test(app.hostname) ||
    app.href !== `${app.origin}/`
  ) {
    throw new Error(
      "PORTAL_SUBDOMAINS requires BETTER_AUTH_URL on a base domain",
    );
  }

  const subdomain = (portal: PortalKey) => {
    const name = portalPaths[portal].slice(1);
    return `${app.protocol}//${name}.${app.host}`;
  };

  return {
    origin: app.origin,
    cookieDomain: app.hostname,
    portals: {
      teacher: subdomain("teacher"),
      admin: subdomain("admin"),
      student: subdomain("student"),
    },
  };
}
