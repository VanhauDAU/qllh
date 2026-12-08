import { DomainError } from "@qllh/domain";
import { getM01Actor } from "../m01";

type ActorOptions = Omit<
  NonNullable<Parameters<typeof getM01Actor>[1]>,
  "admin" | "requireAdminTwoFactor"
>;

export async function getTeacherActor(
  headers: Headers,
  options: ActorOptions = {},
) {
  const actor = await getM01Actor(headers, options);
  if (actor.role !== "TEACHER")
    throw new DomainError("FORBIDDEN", undefined, 403);
  return actor;
}
