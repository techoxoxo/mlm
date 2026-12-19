import { sql } from "drizzle-orm";
import { readDb as db, schema } from "@/db";

/**
 * ID-PIN / autopool plan (the "main" plan) financial report.
 *
 * Everything here is derived from the append-only `transactions` ledger, so
 * it always agrees with users' balances. The ROI plan is deliberately left
 * out — it has its own ledger (roi_transactions) and its own admin page.
 *
 * Amounts are points, and 1 point = 1 USDT (registration charges
 * idPinFee + royaltyFee + slab-1 fee in USDT and credits the same number of
 * points).
 *
 *   Paid in by a member   = id_pin_fee + royalty_fee + activation_fee + upgrade_fee
 *   Paid out to a member  = slot_credit + referral_bonus + royalty_payout + royalty_reserve_reward
 *   Taken back from them  = company_fee (house cut on slot credits + exit forfeits)
 *
 *   Company income   = Σ paid in + Σ taken back
 *   Company spending = Σ paid out
 *   Net profit       = income − spending   (= Σ per-member "company gain")
 *   Profit left      = net profit − royalty pool & reserve still owed to members
 *
 * Upgrade fees are funded from what a member collected at the previous slab,
 * so they are counted on both sides (as income when paid and as a payout
 * when it was credited). That keeps the gross figures honest and the net
 * figure exact.
 */

export const PLAN_TX_TYPES = [
  "id_pin_fee",
  "royalty_fee",
  "activation_fee",
  "upgrade_fee",
  "company_fee",
  "slot_credit",
  "referral_bonus",
  "royalty_payout",
  "royalty_reserve_reward",
] as const;

export type ActivationPaidVia = "gateway" | "admin_bypass" | "no_record";

export type PlanMemberRow = {
  id: string;
  serialNo: number;
  name: string;
  email: string;
  role: string;
  status: string;
  frozen: boolean;
  currentSlab: number;
  sponsorSerial: number | null;
  joinedAt: string;
  activatedAt: string | null;
  paidVia: ActivationPaidVia;
  // paid in
  idPinFee: number;
  royaltyFee: number;
  activationFee: number;
  upgradeFees: number;
  totalInvested: number;
  // paid out
  slotCredits: number;
  sponsorRewards: number;
  royaltyRank: number;
  royaltyReserve: number;
  totalPayout: number;
  // taken back by the house
  houseCut: number;
  netPayout: number;
  // cash
  withdrawn: number;
  pendingWithdrawal: number;
  walletBalance: number;
  // perspective
  memberProfit: number; // netPayout − totalInvested
  companyGain: number; // totalInvested − netPayout (Σ over members = net profit)
};

export type PlanSummary = {
  generatedAt: string;
  members: number;
  activeMembers: number;
  exitedMembers: number;
  completedMembers: number;
  frozenMembers: number;
  gatewayMembers: number;
  bypassMembers: number;
  noRecordMembers: number;

  income: {
    idPinFees: number;
    royaltyFees: number;
    activationFees: number;
    upgradeFees: number;
    houseCut: number;
    total: number;
  };
  spending: {
    slotCredits: number;
    sponsorRewards: number;
    royaltyRank: number;
    royaltyReserve: number;
    total: number;
  };
  netProfit: number;
  royaltyPoolHeld: number;
  royaltyReserveHeld: number;
  profitLeft: number;
  /** fees paid by members whose activation was an admin bypass (no real USDT came in). */
  bypassInvested: number;

  withdrawn: number;
  pendingWithdrawal: number;
  walletBalance: number;
};

export type PlanReport = { summary: PlanSummary; members: PlanMemberRow[] };

const n = (v: unknown) => (v == null ? 0 : Number(v));
const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());

export async function getIdPinPlanReport(): Promise<PlanReport> {
  const result = await db.execute(sql`
    WITH agg AS (
      SELECT
        t.user_id,
        COALESCE(SUM(-t.points) FILTER (WHERE t.type = 'id_pin_fee'), 0)::bigint      AS id_pin_fee,
        COALESCE(SUM(-t.points) FILTER (WHERE t.type = 'royalty_fee'), 0)::bigint     AS royalty_fee,
        COALESCE(SUM(-t.points) FILTER (WHERE t.type = 'activation_fee'), 0)::bigint  AS activation_fee,
        COALESCE(SUM(-t.points) FILTER (WHERE t.type = 'upgrade_fee'), 0)::bigint     AS upgrade_fees,
        COALESCE(SUM(-t.points) FILTER (WHERE t.type = 'company_fee'), 0)::bigint     AS house_cut,
        COALESCE(SUM(t.points)  FILTER (WHERE t.type = 'slot_credit'), 0)::bigint     AS slot_credits,
        COALESCE(SUM(t.points)  FILTER (WHERE t.type = 'referral_bonus'), 0)::bigint  AS sponsor_rewards,
        COALESCE(SUM(t.points)  FILTER (WHERE t.type = 'royalty_payout'), 0)::bigint  AS royalty_rank,
        COALESCE(SUM(t.points)  FILTER (WHERE t.type = 'royalty_reserve_reward'), 0)::bigint AS royalty_reserve
      FROM transactions t
      WHERE t.type IN ${PLAN_TX_TYPES}
      GROUP BY t.user_id
    ),
    wd AS (
      SELECT
        ct.user_id,
        COALESCE(SUM(ct.amount_points) FILTER (WHERE ct.status = 'completed'), 0)::bigint AS withdrawn,
        COALESCE(SUM(ct.amount_points) FILTER (WHERE ct.status IN ('pending','pending_admin_approval','processing')), 0)::bigint AS pending
      FROM crypto_transactions ct
      WHERE ct.type = 'withdrawal' AND ct.source = 'main'
      GROUP BY ct.user_id
    ),
    dep AS (
      SELECT
        ct.user_id,
        BOOL_OR(ct.payment_id LIKE 'manual\\_act\\_%' ESCAPE '\\') AS bypass,
        BOOL_OR(ct.payment_id IS NULL OR ct.payment_id NOT LIKE 'manual\\_%' ESCAPE '\\') AS gateway
      FROM crypto_transactions ct
      WHERE ct.type = 'deposit' AND ct.status = 'completed'
      GROUP BY ct.user_id
    )
    SELECT
      u.id, u.serial_no, u.name, u.email, u.role, u.status, u.frozen, u.current_slab,
      u.points_balance, u.created_at, u.activated_at,
      sp.serial_no AS sponsor_serial,
      a.*,
      COALESCE(wd.withdrawn, 0) AS withdrawn,
      COALESCE(wd.pending, 0)   AS pending,
      COALESCE(dep.bypass, false)  AS dep_bypass,
      COALESCE(dep.gateway, false) AS dep_gateway
    FROM agg a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN users sp ON sp.id = u.sponsor_id
    LEFT JOIN wd ON wd.user_id = u.id
    LEFT JOIN dep ON dep.user_id = u.id
    ORDER BY u.serial_no ASC
  `);

  const [poolRow] = await db.select().from(schema.pools).limit(1);

  const members: PlanMemberRow[] = (result.rows as Record<string, unknown>[]).map((r) => {
    const idPinFee = n(r.id_pin_fee);
    const royaltyFee = n(r.royalty_fee);
    const activationFee = n(r.activation_fee);
    const upgradeFees = n(r.upgrade_fees);
    const totalInvested = idPinFee + royaltyFee + activationFee + upgradeFees;
    const slotCredits = n(r.slot_credits);
    const sponsorRewards = n(r.sponsor_rewards);
    const royaltyRank = n(r.royalty_rank);
    const royaltyReserve = n(r.royalty_reserve);
    const totalPayout = slotCredits + sponsorRewards + royaltyRank + royaltyReserve;
    const houseCut = n(r.house_cut);
    const netPayout = totalPayout - houseCut;
    // an admin-bypass activation deposit wins: the plan fees were paid with
    // points an admin created, even if the user later deposited for real.
    const paidVia: ActivationPaidVia = r.dep_bypass ? "admin_bypass" : r.dep_gateway ? "gateway" : "no_record";
    return {
      id: String(r.id),
      serialNo: n(r.serial_no),
      name: String(r.name),
      email: String(r.email),
      role: String(r.role),
      status: String(r.status),
      frozen: Boolean(r.frozen),
      currentSlab: n(r.current_slab),
      sponsorSerial: r.sponsor_serial == null ? null : n(r.sponsor_serial),
      joinedAt: iso(r.created_at)!,
      activatedAt: iso(r.activated_at),
      paidVia,
      idPinFee,
      royaltyFee,
      activationFee,
      upgradeFees,
      totalInvested,
      slotCredits,
      sponsorRewards,
      royaltyRank,
      royaltyReserve,
      totalPayout,
      houseCut,
      netPayout,
      withdrawn: n(r.withdrawn),
      pendingWithdrawal: n(r.pending),
      walletBalance: n(r.points_balance),
      memberProfit: netPayout - totalInvested,
      companyGain: totalInvested - netPayout,
    };
  });

  const sum = (k: keyof PlanMemberRow) => members.reduce((s, m) => s + (m[k] as number), 0);

  const income = {
    idPinFees: sum("idPinFee"),
    royaltyFees: sum("royaltyFee"),
    activationFees: sum("activationFee"),
    upgradeFees: sum("upgradeFees"),
    houseCut: sum("houseCut"),
    total: 0,
  };
  income.total = income.idPinFees + income.royaltyFees + income.activationFees + income.upgradeFees + income.houseCut;

  const spending = {
    slotCredits: sum("slotCredits"),
    sponsorRewards: sum("sponsorRewards"),
    royaltyRank: sum("royaltyRank"),
    royaltyReserve: sum("royaltyReserve"),
    total: 0,
  };
  spending.total = spending.slotCredits + spending.sponsorRewards + spending.royaltyRank + spending.royaltyReserve;

  const netProfit = income.total - spending.total;
  const royaltyPoolHeld = poolRow?.royaltyPool ?? 0;
  const royaltyReserveHeld = poolRow?.royaltyReserve ?? 0;

  const summary: PlanSummary = {
    generatedAt: new Date().toISOString(),
    members: members.length,
    activeMembers: members.filter((m) => m.status === "active").length,
    exitedMembers: members.filter((m) => m.status === "exited").length,
    completedMembers: members.filter((m) => m.status === "completed").length,
    frozenMembers: members.filter((m) => m.frozen).length,
    gatewayMembers: members.filter((m) => m.paidVia === "gateway").length,
    bypassMembers: members.filter((m) => m.paidVia === "admin_bypass").length,
    noRecordMembers: members.filter((m) => m.paidVia === "no_record").length,
    income,
    spending,
    netProfit,
    royaltyPoolHeld,
    royaltyReserveHeld,
    profitLeft: netProfit - royaltyPoolHeld - royaltyReserveHeld,
    bypassInvested: members.filter((m) => m.paidVia === "admin_bypass").reduce((s, m) => s + m.totalInvested, 0),
    withdrawn: sum("withdrawn"),
    pendingWithdrawal: sum("pendingWithdrawal"),
    walletBalance: sum("walletBalance"),
  };

  return { summary, members };
}

export const PAID_VIA_LABEL: Record<ActivationPaidVia, string> = {
  gateway: "Real payment",
  admin_bypass: "Admin bypass",
  no_record: "No deposit record",
};
