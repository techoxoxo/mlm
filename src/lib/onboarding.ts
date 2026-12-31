/**
 * Gate for bringing NEW people onto the existing plans (slab matrix, royalty,
 * ROI plan). Closed unless ALLOW_NEW_ONBOARDING=true is set in the environment.
 *
 * What it blocks (user-facing entry points only):
 *   - sign-up and its email code
 *   - the registration/activation payment
 *   - every new ROI-plan investment, including top-ups from existing investors
 *     (wallet or direct payment)
 *
 * What it deliberately does not block:
 *   - existing members: login, withdrawals, upgrades, and earnings, including
 *     daily ROI payouts on investments already made
 *   - payment webhooks, so a payment made before the switch still completes
 *   - admin tools
 */
export function newOnboardingOpen(): boolean {
  return process.env.ALLOW_NEW_ONBOARDING === "true";
}

/**
 * Sign-up is open when the old-plan switch is on, or when the new income plan
 * is enabled (np_settings.enabled). The old plans' activation and ROI payments
 * stay behind newOnboardingOpen(), so opening the new plan does not reopen them.
 */
export async function registrationOpen(): Promise<boolean> {
  if (newOnboardingOpen()) return true;
  const { loadConfig } = await import("@/lib/newPlan/core");
  return (await loadConfig()).enabled;
}

export const ONBOARDING_CLOSED_MESSAGE =
  "New member registration is closed for the current plans. Existing members are not affected.";

export const ROI_INVEST_CLOSED_MESSAGE =
  "New ROI plan investments are closed. Your existing investments keep earning as usual.";

/**
 * One-time root sign-up for the new plan. While NP_ROOT_SIGNUP=true is set AND no
 * new-plan member exists yet, a person may register without a referral code and
 * becomes a new top of the tree. It closes by itself as soon as the first
 * package is bought; remove the flag from the environment afterwards.
 */
export async function rootSignupOpen(): Promise<boolean> {
  if (process.env.NP_ROOT_SIGNUP !== "true") return false;
  const { db, schema } = await import("@/db");
  const { sql } = await import("drizzle-orm");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.npMembers);
  return n === 0;
}
