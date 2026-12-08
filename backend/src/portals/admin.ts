import { getM01Actor } from "../m01";

type ActorOptions = Omit<
  NonNullable<Parameters<typeof getM01Actor>[1]>,
  "admin" | "requireAdminTwoFactor"
>;

export function getAdminActor(headers: Headers, options: ActorOptions = {}) {
  return getM01Actor(headers, {
    ...options,
    admin: true,
    requireAdminTwoFactor: true,
  });
}
