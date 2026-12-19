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

export const ONBOARDING_CLOSED_MESSAGE =
  "New member registration is closed for the current plans. Existing members are not affected.";

export const ROI_INVEST_CLOSED_MESSAGE =
  "New ROI plan investments are closed. Your existing investments keep earning as usual.";
