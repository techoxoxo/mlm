"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { investInRoiPlan } from "@/lib/roiPlan";
import { newOnboardingOpen, ROI_INVEST_CLOSED_MESSAGE } from "@/lib/onboarding";

export async function investInRoiPlanAction(
  form: FormData,
): Promise<{ ok: true; directPaid: number } | { ok: false; error: string }> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Not signed in" };

  const amount = Number(form.get("amount"));
  if (!Number.isFinite(amount)) return { ok: false, error: "Invalid amount" };

  if (!newOnboardingOpen()) return { ok: false, error: ROI_INVEST_CLOSED_MESSAGE };

  try {
    const res = await investInRoiPlan(session.uid, Math.round(amount));
    revalidatePath("/dashboard/roi-plan");
    revalidatePath("/dashboard");
    return { ok: true, directPaid: res.directPaid };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
