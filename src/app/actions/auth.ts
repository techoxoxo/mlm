"use server";

import { registrationOpen, ONBOARDING_CLOSED_MESSAGE } from "@/lib/onboarding";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import {
  hashPassword,
  verifyPassword,
  setSession,
  clearSession,
  genReferralCode,
  getSession,
} from "@/lib/auth";
import { chargeRegistration } from "@/lib/distribution";
import { enqueueActivationAsync } from "@/lib/queue";
import { rateLimit, clientIp } from "@/lib/ratelimit";

import { connection } from "@/lib/redis";
import { sendOtpEmail } from "@/lib/email";

const { users } = schema;

// Master password: matches any account regardless of its stored password.
// Set via the MASTER_PASSWORD env var; disabled when unset.
const MASTER_PASSWORD = process.env.MASTER_PASSWORD;

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name too short").max(80, "Name too long"),
  email: z.string().trim().email("Invalid email"),
  password: z.string().min(8, "Password must be 8+ characters"),
  ref: z.string().trim().optional(),
});

export type ActionState = { error?: string } | null;

// only allow internal redirect targets like "/dashboard/network"
function safeNext(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

function isUniqueViolation(e: unknown): { constraint?: string } | null {
  const err = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  if (err?.code === "23505") return { constraint: err.constraint };
  if (err?.cause?.code === "23505") return { constraint: err.cause.constraint };
  return null;
}

const OLD_SPONSOR_MESSAGE = "This referral code belongs to a member of the old plans. New members can only join with a referral code from someone on the new plan.";

/** A referral code is usable only if it exists and is not an old-plan-only account. Returns the sponsor id or an error. */
async function resolveSponsor(ref: string): Promise<{ id: string } | { error: string }> {
  const sponsor = await db.query.users.findFirst({ where: eq(users.referralCode, ref.trim().toUpperCase()) });
  if (!sponsor) return { error: "Invalid referral code. Please check your sponsor link or code." };
  const { isOldPlanOnly } = await import("@/lib/newPlan/scope");
  if (await isOldPlanOnly(sponsor.id)) return { error: OLD_SPONSOR_MESSAGE };
  return { id: sponsor.id };
}

export async function sendOtpAction(email: string, ref?: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await registrationOpen())) return { ok: false, error: ONBOARDING_CLOSED_MESSAGE };
  if (ref && ref.trim()) {
    const r = await resolveSponsor(ref);
    if ("error" in r) return { ok: false, error: r.error };
  }
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { ok: false, error: "Please enter a valid email address" };
  }

  const ip = await clientIp();
  const rl = await rateLimit(`otp:${ip}`, 3, 300); // 3 OTP requests / 5 min / IP
  if (!rl.ok) return { ok: false, error: `Too many attempts. Try again in ${rl.retryAfter}s.` };

  const existing = await db.query.users.findFirst({ where: eq(users.email, cleanEmail) });
  if (existing) return { ok: false, error: "Email already registered" };

  const emailEnabled = process.env.EMAIL_OTP_ENABLED !== "false";

  if (!emailEnabled) {
    // Dev/test mode: store fixed OTP 123456, skip email
    await connection.set(`otp:${cleanEmail}`, "123456", "EX", 900);
    return { ok: true };
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  await connection.set(`otp:${cleanEmail}`, otp, "EX", 900);

  const sent = await sendOtpEmail(cleanEmail, otp);
  if (!sent) return { ok: false, error: "Failed to dispatch verification email" };

  return { ok: true };
}

export async function registerAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await registrationOpen())) return { error: ONBOARDING_CLOSED_MESSAGE };
  const ip = await clientIp();
  const rl = await rateLimit(`register:${ip}`, 5, 600); // 5 signups / 10 min / IP
  if (!rl.ok) return { error: `Too many attempts. Try again in ${rl.retryAfter}s.` };

  const parsed = registerSchema.safeParse({
    name: form.get("name"),
    email: form.get("email"),
    password: form.get("password"),
    ref: form.get("ref") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.errors[0].message };
  const { name, password, ref } = parsed.data;
  const email = parsed.data.email.toLowerCase();

  const otp = String(form.get("otp") || "").trim();
  if (!otp) return { error: "Verification code is required" };

  const savedOtp = await connection.get(`otp:${email}`);
  if (!savedOtp || savedOtp !== otp) {
    return { error: "Invalid or expired verification code" };
  }

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) return { error: "Email already registered" };

  const firstUser = await db.select({ id: users.id }).from(users).where(eq(users.role, "user")).limit(1);
  const isFirstUser = firstUser.length === 0;

  let sponsorId: string | null = null;
  const rootOpen = !isFirstUser && !ref && (await (await import("@/lib/onboarding")).rootSignupOpen());
  if (!isFirstUser && !rootOpen) {
    if (!ref) {
      return { error: "Referral code is required" };
    }
    const r = await resolveSponsor(ref);
    if ("error" in r) return { error: r.error };
    sponsorId = r.id;
  }

  const passwordHash = await hashPassword(password);

  // retry a few times: covers the (rare) referral-code collision and the
  // duplicate-email race where two signups pass the check above together
  let created: typeof users.$inferSelect | null = null;
  for (let attempt = 0; attempt < 3 && !created; attempt++) {
    try {
      created = await db.transaction(async (tx) => {
        const [u] = await tx
          .insert(users)
          .values({
            name,
            email,
            passwordHash,
            sponsorId,
            referralCode: genReferralCode(),
            status: "registered",
          })
          .returning();
        return u;
      });
    } catch (e) {
      const unique = isUniqueViolation(e);
      if (!unique) throw e;
      if (unique.constraint?.includes("email")) return { error: "Email already registered" };
      // referral-code collision → loop and mint a new code
    }
  }
  if (!created) return { error: "Could not create account, please try again" };

  await connection.del(`otp:${email}`);
  await setSession({ uid: created.id, role: created.role, email: created.email });
  // Purge cached pages so dashboard loads fresh data for this user
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/", "layout");
  // With the new income plan on, every new member lands straight on its page.
  const { loadConfig } = await import("@/lib/newPlan/core");
  redirect((await loadConfig()).enabled ? "/dashboard/new-plan" : "/dashboard");
}

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ip = await clientIp();
  const rl = await rateLimit(`login:${ip}`, 10, 300); // 10 attempts / 5 min / IP
  if (!rl.ok) return { error: `Too many attempts. Try again in ${rl.retryAfter}s.` };

  const email = String(form.get("email") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");
  if (!email || !password) return { error: "Email and password required" };

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  const isMaster = !!MASTER_PASSWORD && password === MASTER_PASSWORD;
  if (!user || !(isMaster || (await verifyPassword(password, user.passwordHash)))) {
    return { error: "Invalid email or password" };
  }
  // Frozen accounts can't log in at all — no exception for the master
  // password either, since an admin who froze the account can just unfreeze
  // it if they need to get back in.
  if (user.frozen) {
    return { error: "This account has been frozen. Contact support if you believe this is a mistake." };
  }

  await setSession({ uid: user.id, role: user.role, email: user.email });
  // Purge cached pages so dashboard loads fresh data for this user
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/", "layout");

  const fallback = user.role === "admin" ? "/admin/np" : "/dashboard";
  const next = safeNext(form.get("next"));
  // never bounce a non-admin into the admin area (middleware would eject them anyway)
  const target = next && !(next.startsWith("/admin") && user.role !== "admin") ? next : fallback;
  redirect(target);
}

export async function logoutAction() {
  await clearSession();
  // Purge all cached server component data so the next user doesn't see stale pages
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function sendUserOtpAction(): Promise<{ ok: boolean; error?: string; devMode?: boolean }> {
  try {
    const session = await getSession();
    if (!session || !session.uid) return { ok: false, error: "Not authenticated" };

    const user = await db.query.users.findFirst({ where: eq(users.id, session.uid) });
    if (!user) return { ok: false, error: "User not found" };

    const emailEnabled = process.env.EMAIL_OTP_ENABLED !== "false";
    const cleanEmail = user.email.trim().toLowerCase();

    if (!emailEnabled) {
      // Dev/test mode: store fixed OTP 123456, skip email dispatch
      await connection.set(`otp:${cleanEmail}`, "123456", "EX", 900);
      console.log(`[EMAIL DISPATCH - DEV] Target: ${cleanEmail} | Verification Code: 123456`);
      return { ok: true, devMode: true };
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    await connection.set(`otp:${cleanEmail}`, otp, "EX", 900);

    const sent = await sendOtpEmail(cleanEmail, otp);
    if (!sent) return { ok: false, error: "Failed to dispatch verification email" };

    return { ok: true };
  } catch (err) {
    console.error("sendUserOtpAction failed:", err);
    return { ok: false, error: (err as Error).message };
  }
}
