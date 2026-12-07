"use server";
import { cookies } from "next/headers";
import { localeSchema } from "@qllh/domain";
export async function saveLocale(locale: string) {
  const value = localeSchema.parse(locale);
  (await cookies()).set("locale", value, {
    path: "/",
    sameSite: "lax",
    maxAge: 31536000,
  });
}
