"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { claimSpin, getMemberOverview } from "@/lib/newPlan/engine";
import { requestWithdrawal, upgradeWithGreenWallet } from "@/lib/newPlan/withdraw";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function uid(): Promise<string> {
  const s = await getSession();
  if (!s?.uid) throw new Error("Not signed in");
  return s.uid;
}

async function run<T>(fn: (userId: string) => Promise<T>): Promise<Result<T>> {
  try {
    const data = await fn(await uid());
    revalidatePath("/dashboard");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** The daily spin. The server draws the rate; the client only asks. */
export const spinAction = async () => run((userId) => claimSpin(userId));

export const newPlanOverviewAction = async () => run((userId) => getMemberOverview(userId));

/** Wallet addresses are stored encrypted, like every other payout destination. */
export const requestNpWithdrawalAction = async (amount: number, walletAddress: string) =>
  run(async (userId) => {
    const w = await requestWithdrawal(userId, Math.round(amount), encrypt(walletAddress.trim()));
    return { id: w.id, net: Number(w.netAmount), payoutOn: w.payoutOn };
  });

/** Green Wallet can only buy a package top-up. */
export const upgradeWithGreenWalletAction = async (amount: number) =>
  run(async (userId) => {
    await upgradeWithGreenWallet(userId, Math.round(amount));
    return { amount: Math.round(amount) };
  });
