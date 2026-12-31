import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Elevated confirmation for admin actions that change money or rules. Compared
 * in constant time (both sides hashed first so lengths never leak). Disabled
 * when MASTER_PASSWORD is not set.
 */
export function verifyMasterPassword(input: string | null | undefined): boolean {
  const expected = process.env.MASTER_PASSWORD;
  if (!expected || !input) return false;
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
