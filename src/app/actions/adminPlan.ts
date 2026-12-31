"use server";

import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { ADMIN_PLAN_COOKIE, isMode } from "@/lib/adminPlan";

/** Remembers which plan the admin was last viewing. Navigation itself is done by the client. */
export async function setAdminPlanModeAction(mode: string) {
  const s = await getSession();
  if (!s || s.role !== "admin" || !isMode(mode)) return;
  (await cookies()).set(ADMIN_PLAN_COOKIE, mode, { path: "/admin", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
}
