import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminPlayersList } from "@/components/AdminPlayersList";

export const dynamic = "force-dynamic";

const { users } = schema;

export default async function UsersAdmin() {
  const rows = await db
    .select({
      id: users.id,
      serialNo: users.serialNo,
      name: users.name,
      email: users.email,
      slab: users.currentSlab,
      status: users.status,
      frozen: users.frozen,
      balance: users.pointsBalance,
      code: users.referralCode,
      createdAt: users.createdAt,
      matrixPos: sql<number | null>`(
        SELECT s.queue_seq FROM slots s
        WHERE s.occupant_id = ${users.id}
          AND s.slab_level = ${users.currentSlab}
        LIMIT 1
      )`.as("matrix_pos"),
      // 'gateway' requires a real completed deposit whose payment_id was NOT
      // synthesized by an admin override — manuallyApproveDepositAction uses
      // `manual_act_*`, manuallyInvestRoiPlanAction uses `manual_roi_*`. Both
      // must be excluded, or a user whose only "deposit" is an admin-credited
      // ROI investment gets mislabeled as having paid through the gateway.
      activationType: sql<string | null>`(
        SELECT
          CASE
            WHEN EXISTS (
              SELECT 1 FROM crypto_transactions ct
              WHERE ct.user_id = users.id
                AND ct.type = 'deposit'
                AND ct.status = 'completed'
                AND ct.payment_id NOT LIKE 'manual\_%' ESCAPE '\'
            ) THEN 'gateway'
            ELSE 'bypassed'
          END
      )`.as("activation_type"),
      // Main-plan earnings only (slot credits, sponsor rewards, royalty) —
      // excludes deposits/fees/withdrawals and ROI-plan income, which is
      // tracked in a separate ledger. Mirrors MAIN_EARNING_TYPES in queries.ts.
      mainEarned: sql<number>`(
        SELECT COALESCE(SUM(t.points),0)::int FROM transactions t
        WHERE t.user_id = users.id AND t.type IN ('slot_credit','referral_bonus','royalty_payout','royalty_reserve_reward')
      )`.as("main_earned"),
      roiEarned: sql<number>`(${users.roiEarned}::numeric + ${users.roiTokenEarned}::numeric)::float8`.as("roi_earned_combined"),
      roiInvested: users.roiInvested,
      roiWithdrawable: users.roiWithdrawableBalance,
      // Same tier-lock formula as getUserWithdrawableDetails() in queries.ts —
      // keep both in sync if that logic ever changes.
      mainWithdrawableNow: sql<number>`GREATEST(0, ${users.pointsBalance} - (
        CASE WHEN COALESCE(${users.pendingChoiceSlab}, ${users.currentSlab}) BETWEEN 2 AND 4 THEN
          (SELECT COALESCE(SUM(t.points),0)::int FROM transactions t WHERE t.user_id = users.id AND t.points > 0 AND t.slab_level = COALESCE(${users.pendingChoiceSlab}, ${users.currentSlab}))
          - FLOOR((SELECT COALESCE(SUM(t.points),0)::int FROM transactions t WHERE t.user_id = users.id AND t.points > 0 AND t.slab_level = COALESCE(${users.pendingChoiceSlab}, ${users.currentSlab})) * 0.30)
        ELSE 0 END
      ))::int`.as("main_withdrawable_now"),
      pendingWithdrawalCount: sql<number>`(
        SELECT COUNT(*)::int FROM crypto_transactions ct
        WHERE ct.user_id = users.id AND ct.type = 'withdrawal' AND ct.status IN ('pending','pending_admin_approval','processing')
      )`.as("pending_withdrawal_count"),
    })
    .from(users)
    .where(sql`role = 'user'`)
    .orderBy(desc(users.createdAt))
    .limit(300);

  return (
    <div className="card" style={{ padding: 26 }}>
      <div style={{ marginBottom: 18 }}>
        <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700 }}>Players ({rows.length})</h3>
        <p style={{ color: "var(--faint)", fontSize: 13, margin: 0 }}>Click a player to view their full journey.</p>
      </div>

      <AdminPlayersList initialRows={rows} />
    </div>
  );
}
