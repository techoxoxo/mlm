import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  boolean,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
  serial,
  numeric,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

/* ------------------------------------------------------------------ enums */

export const userRole = pgEnum("user_role", ["user", "admin"]);
export const userStatus = pgEnum("user_status", [
  "registered", // paid join fee, not yet activated
  "active", // activated into slab 1+
  "exited", // took an exit payout and left
  "completed", // cleared the final slab and cashed out
]);
export const slotStatus = pgEnum("slot_status", ["open", "filled"]);
export const txType = pgEnum("tx_type", [
  "join_fee",
  "id_pin_fee", // 10pt registration fee → system
  "royalty_fee", // 10pt registration contribution → royalty pool
  "activation_fee",
  "upgrade_fee",
  "slot_credit", // points earned when a downline fills your slot
  "referral_bonus", // points earned for a direct referral
  "exit_payout",
  "upgrade_take", // the % you pocket when you choose to upgrade
  "company_fee", // the house cut
  "royalty_payout", // rank-band royalty reward
  "royalty_reserve_reward", // 5% reserve reward to 6-month non-achievers
  "adjustment", // manual admin adjustment
  "usdt_deposit", // purchase points via NowPayments USDT
  "usdt_withdrawal", // convert points back to USDT payout
  "roi_investment", // moved from wallet balance into an ROI plan investment
  "roi_direct_income", // 10% paid to sponsor when a direct invests in the ROI plan
  "roi_daily_payout", // daily ROI credit on an active investment
  "roi_level_income", // "ROI of ROI" — share of a downline's daily ROI, 20 levels deep
]);
export const choiceStatus = pgEnum("choice_status", [
  "pending",
  "exited",
  "upgraded",
]);
export const cryptoTxStatus = pgEnum("crypto_tx_status", [
  "pending",
  "pending_admin_approval",
  "processing",
  "completed",
  "failed",
  "expired",
]);
export const cryptoTxType = pgEnum("crypto_tx_type", ["deposit", "withdrawal"]);

/* ------------------------------------------------------------------ settings (singleton) */

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  joinFee: integer("join_fee").notNull().default(10), // legacy; unused with split registration
  // registration breakdown — total = idPinFee + slab1.fee (autopool) + royaltyFee
  idPinFee: integer("id_pin_fee").notNull().default(10),
  // portion of the ID-PIN fee paid to the sponsor (rest is the system's take;
  // direct signups with no sponsor send the whole id_pin_fee to the system)
  sponsorReward: integer("sponsor_reward").notNull().default(5),
  royaltyFee: integer("royalty_fee").notNull().default(10),
  // % of the royalty pool held back on each distribution for the reserve fund
  royaltyReservePercent: integer("royalty_reserve_percent").notNull().default(5),
  // months of no stage-clear that qualifies a user for a reserve reward
  reserveInactivityMonths: integer("reserve_inactivity_months").notNull().default(6),
  // global default cut taken by the house on every slot credit (percent 0-100)
  companyPercent: integer("company_percent").notNull().default(0),
  // whether new activations auto-place into the global FIFO pool
  autoPlace: boolean("auto_place").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* ------------------------------------------------------------------ pools (singleton) */

export const pools = pgTable("pools", {
  id: integer("id").primaryKey().default(1),
  royaltyPool: integer("royalty_pool").notNull().default(0), // undistributed royalty points
  royaltyReserve: integer("royalty_reserve").notNull().default(0), // 5% safety fund
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ royalty rank tiers (admin-configurable) */

export const royaltyTiers = pgTable("royalty_tiers", {
  minDirects: integer("min_directs").primaryKey(), // 10, 25, 50, 100, 200
  percent: integer("percent").notNull(), // share of the pool for this band
  label: text("label").notNull(),
});

/* ------------------------------------------------------------------ royalty distribution audit */

export const royaltyRuns = pgTable("royalty_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  poolBefore: integer("pool_before").notNull(),
  reserveAdded: integer("reserve_added").notNull(),
  rankDistributed: integer("rank_distributed").notNull(),
  reserveDistributed: integer("reserve_distributed").notNull(),
  rankRecipients: integer("rank_recipients").notNull(),
  reserveRecipients: integer("reserve_recipients").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const royaltyPayouts = pgTable(
  "royalty_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").notNull(),
    userId: uuid("user_id").notNull(),
    kind: text("kind").notNull(), // 'rank' | 'reserve'
    directs: integer("directs"),
    bandPercent: integer("band_percent"),
    amount: integer("amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    runIdx: index("royalty_payouts_run_idx").on(t.runId),
    userIdx: index("royalty_payouts_user_idx").on(t.userId),
  }),
);

/* ------------------------------------------------------------------ slabs (admin-configurable) */

export const slabs = pgTable("slabs", {
  level: integer("level").primaryKey(), // 1..N
  name: text("name").notNull(),
  fee: integer("fee").notNull(), // cost to activate/upgrade into this slab
  slots: integer("slots").notNull(), // members required (2,4,8,16,32)
  referralBonus: integer("referral_bonus").notNull().default(0), // per direct referral
  // when this slab fills, what % of points collected the user may take
  exitPercent: integer("exit_percent").notNull().default(30),
  // if they upgrade instead, the % they pocket (rest funds the upgrade)
  upgradeTakePercent: integer("upgrade_take_percent").notNull().default(25),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

/* ------------------------------------------------------------------ users */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // human-friendly sequential member number → rendered as APX-000123
    serialNo: serial("serial_no").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    role: userRole("role").notNull().default("user"),
    status: userStatus("status").notNull().default("registered"),

    // Admin-initiated soft-delete/freeze — deliberately a separate boolean
    // rather than a new `status` value, so it never collides with the
    // lifecycle meaning of status (registered/active/exited/completed).
    // While true: login is rejected outright, and the user is excluded from
    // every earning/eligibility check across all plans (main plan slot
    // credits + referral bonuses, royalty, ROI plan). Nothing is deleted —
    // unfreezing restores normal behavior with all history intact.
    frozen: boolean("frozen").notNull().default(false),
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    frozenReason: text("frozen_reason"),

    // who referred this user (drives the referral bonus). null = root signup.
    sponsorId: uuid("sponsor_id"),
    referralCode: text("referral_code").notNull(),

    // 0 = registered only. 1..N = current active slab.
    currentSlab: integer("current_slab").notNull().default(0),
    // when the user's current slab is full, this holds the level awaiting a choice
    pendingChoiceSlab: integer("pending_choice_slab"),

    // cached balance; the ledger is the source of truth
    pointsBalance: integer("points_balance").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    exitedAt: timestamp("exited_at", { withTimezone: true }),
    // royalty bookkeeping
    lastStageClearedAt: timestamp("last_stage_cleared_at", { withTimezone: true }),
    lastReserveRewardAt: timestamp("last_reserve_reward_at", { withTimezone: true }),

    // automatic admin-driven slab upgrading
    autoUpgrade: boolean("auto_upgrade").notNull().default(false),

    // ROI plan bookkeeping — independent of the slab/autopool/royalty system above.
    // roiInvested is the lifetime sum of this user's active ROI-plan investments;
    // every payout from that plan (direct/daily/level income) is capped at
    // roiInvested * roiSettings.capMultiplier, tracked via roiEarned.
    roiInvested: integer("roi_invested").notNull().default(0),
    // full-precision lifetime earnings (direct + daily + level income combined),
    // used for cap math — daily/level rates on modest investments round to
    // literal $0/day as whole dollars, so this must stay fractional or the
    // plan pays nothing. This is NOT spendable balance — see
    // roiWithdrawableBalance for the whole-dollar portion actually available
    // to withdraw. Kept isolated from pointsBalance entirely: the ROI plan's
    // earnings are a separate wallet from the main plan's, on purpose.
    roiEarned: numeric("roi_earned", { precision: 18, scale: 6 }).notNull().default("0"),
    // lifetime whole dollars ever settled out of roiEarned — monotonic,
    // used only to compute the next whole-dollar threshold in accrueAndSettle.
    // NOT the spendable balance (that's roiWithdrawableBalance, which
    // decreases on withdrawal; this never does).
    roiWalletCredited: integer("roi_wallet_credited").notNull().default(0),
    // the ROI plan's own isolated spendable USDT-equivalent balance — settled
    // ROI earnings land here, never in pointsBalance. Withdrawn via a
    // separate flow from the main plan's wallet (see requestRoiWithdrawal).
    roiWithdrawableBalance: integer("roi_withdrawable_balance").notNull().default(0),
    // FROZEN/legacy field — the plan originally split every direct/daily/
    // level income event 50/50 USDT/Token; Token has since been retired and
    // no new income is ever added here (see accrueAndSettle in roiPlan.ts).
    // Still read for cap math (headroom()) and admin display, since some
    // users' historical earnings may still be recorded here if the one-time
    // conversion migration hasn't been run.
    roiTokenEarned: numeric("roi_token_earned", { precision: 18, scale: 6 }).notNull().default("0"),
    // cumulative investment total of this user's DIRECT referrals in the ROI
    // plan — crossing roiSettings.boostThresholdUsdt permanently unlocks the
    // boosted daily rate (roiBoosted stays true even if directs later change).
    roiDirectTotal: integer("roi_direct_total").notNull().default(0),
    roiBoosted: boolean("roi_boosted").notNull().default(false),
    roiBoostedAt: timestamp("roi_boosted_at", { withTimezone: true }),
  },
  (t) => ({
    emailIdx: uniqueIndex("users_email_idx").on(t.email),
    refCodeIdx: uniqueIndex("users_referral_code_idx").on(t.referralCode),
    serialIdx: uniqueIndex("users_serial_idx").on(t.serialNo),
    sponsorIdx: index("users_sponsor_idx").on(t.sponsorId),
  }),
);

/* ------------------------------------------------------------------ slots (the FIFO matrix queue) */

export const slots = pgTable(
  "slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id").notNull(), // upline who earns when this fills
    slabLevel: integer("slab_level").notNull(),
    position: integer("position").notNull(), // 1..slab.slots
    status: slotStatus("status").notNull().default("open"),
    occupantId: uuid("occupant_id"), // downline who filled it
    // monotonic ordering for FIFO — lower = earlier in queue
    queueSeq: serial("queue_seq").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    filledAt: timestamp("filled_at", { withTimezone: true }),
  },
  (t) => ({
    // the hot path: find the oldest open slot at a level
    fifoIdx: index("slots_fifo_idx").on(t.slabLevel, t.status, t.queueSeq),
    ownerIdx: index("slots_owner_idx").on(t.ownerId, t.slabLevel),
  }),
);

/* ------------------------------------------------------------------ ledger (append-only) */

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    type: txType("type").notNull(),
    points: integer("points").notNull(), // signed: +credit / -debit
    balanceAfter: integer("balance_after").notNull(),
    counterpartyId: uuid("counterparty_id"), // e.g. the member who filled the slot
    slabLevel: integer("slab_level"),
    note: text("note"),
    meta: jsonb("meta"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userIdx: index("tx_user_idx").on(t.userId, t.createdAt),
    // serves the per-slab "collected" sums in the engine and dashboard
    userSlabIdx: index("tx_user_slab_idx").on(t.userId, t.slabLevel),
    idemIdx: uniqueIndex("tx_idem_idx").on(t.idempotencyKey),
  }),
);

/* ------------------------------------------------------------------ slab completion choices */

export const slabCompletions = pgTable(
  "slab_completions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    slabLevel: integer("slab_level").notNull(),
    collected: integer("collected").notNull(), // points gathered at this slab
    status: choiceStatus("status").notNull().default("pending"),
    payout: integer("payout"), // points paid on the decision
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => ({
    userIdx: index("completions_user_idx").on(t.userId),
    uniqIdx: uniqueIndex("completions_uniq_idx").on(t.userId, t.slabLevel),
  }),
);

/* ------------------------------------------------------------------ relations */

export const usersRelations = relations(users, ({ one, many }) => ({
  sponsor: one(users, {
    fields: [users.sponsorId],
    references: [users.id],
    relationName: "sponsor",
  }),
  referrals: many(users, { relationName: "sponsor" }),
  transactions: many(transactions),
  ownedSlots: many(slots),
  cryptoTransactions: many(cryptoTransactions),
}));

export const slotsRelations = relations(slots, ({ one }) => ({
  owner: one(users, { fields: [slots.ownerId], references: [users.id] }),
  occupant: one(users, { fields: [slots.occupantId], references: [users.id] }),
}));

/* ------------------------------------------------------------------ crypto transactions */

export const cryptoGateway = pgEnum("crypto_gateway", [
  "razcrypto",
  "nowpayments",
  "oxapay",
  "cryptomus",
]);

export const cryptoTransactions = pgTable("crypto_transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  type: cryptoTxType("type").notNull(),
  // which wallet a withdrawal was debited from ("roi" for roiWithdrawableBalance,
  // "main" for pointsBalance) — the payout worker and reject-withdrawal admin
  // action both need this to refund a failed/rejected withdrawal to the
  // correct, isolated balance instead of always defaulting to the main one.
  source: text("source").notNull().default("main"),
  status: cryptoTxStatus("status").notNull().default("pending"),
  amountUsdt: numeric("amount_usdt", { precision: 18, scale: 6 }).notNull(),
  amountPoints: integer("amount_points").notNull(),
  feeUsdt: numeric("fee_usdt", { precision: 18, scale: 6 }).notNull().default("0.000000"),
  network: text("network").notNull(),
  gateway: cryptoGateway("gateway").notNull().default("razcrypto"),
  paymentId: text("payment_id"),
  txHash: text("tx_hash"),
  encryptedWalletAddress: text("encrypted_wallet_address"),
  hashedWalletAddress: text("hashed_wallet_address"),
  // admin audit trail for manual approval / rejection
  approvedByAdminId: uuid("approved_by_admin_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectedByAdminId: uuid("rejected_by_admin_id"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("crypto_tx_user_idx").on(t.userId),
  paymentIdx: uniqueIndex("crypto_tx_payment_idx").on(t.paymentId),
}));

export const cryptoTransactionsRelations = relations(cryptoTransactions, ({ one }) => ({
  user: one(users, { fields: [cryptoTransactions.userId], references: [users.id] }),
}));

/* ------------------------------------------------------------------ audit log (append-only admin action trail) */

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id").notNull(),
    action: text("action").notNull(), // e.g. 'update_settings', 'approve_withdrawal', 'reset_system'
    targetType: text("target_type"), // e.g. 'user', 'settings', 'slab', 'royalty_tier', 'crypto_transaction'
    targetId: text("target_id"), // id of the affected entity
    before: jsonb("before"), // snapshot before the change
    after: jsonb("after"), // snapshot after the change
    ipAddress: text("ip_address"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    adminIdx: index("audit_log_admin_idx").on(t.adminId),
    actionIdx: index("audit_log_action_idx").on(t.action),
    targetIdx: index("audit_log_target_idx").on(t.targetType, t.targetId),
    createdIdx: index("audit_log_created_idx").on(t.createdAt),
  }),
);

/* ------------------------------------------------------------------ balance reconciliation log */

export const reconciliationRuns = pgTable("reconciliation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  totalUsers: integer("total_users").notNull(),
  mismatchCount: integer("mismatch_count").notNull(),
  mismatches: jsonb("mismatches"), // [{ userId, cached, calculated, drift }]
  autoFixed: boolean("auto_fixed").notNull().default(false),
  triggeredBy: text("triggered_by").notNull(), // 'cron' | 'admin'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ ROI plan (independent of the slab/autopool/royalty system) */

export const roiSettings = pgTable("roi_settings", {
  id: integer("id").primaryKey().default(1),
  // master switch — while off, the dashboard shows "coming soon" and no
  // investment (manual, direct-payment, or otherwise) is accepted
  // "enabled" now means the DAILY PAYOUT runs (ROI + level income to existing investors).
  // Opening the plan to NEW investments is the separate investingOpen switch below.
  enabled: boolean("enabled").notNull().default(false),
  investingOpen: boolean("investing_open").notNull().default(false),
  minInvest: integer("min_invest").notNull().default(100),
  maxInvest: integer("max_invest").notNull().default(2000),
  investStep: integer("invest_step").notNull().default(100),
  // daily rate before/after the direct-investment boost, e.g. '0.300' = 0.3%/day
  baseDailyRoiPercent: numeric("base_daily_roi_percent", { precision: 5, scale: 3 }).notNull().default("0.300"),
  boostedDailyRoiPercent: numeric("boosted_daily_roi_percent", { precision: 5, scale: 3 }).notNull().default("0.500"),
  directIncomePercent: integer("direct_income_percent").notNull().default(10),
  // cumulative direct-referral investment (USDT) needed to permanently unlock the boosted rate
  boostThresholdUsdt: integer("boost_threshold_usdt").notNull().default(2500),
  // every income stream (direct + daily ROI + level income) stops once a
  // user's total ROI-plan earnings reach investment * capMultiplier
  capMultiplier: integer("cap_multiplier").notNull().default(3),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// "ROI of ROI" — a share of a downline's daily ROI payout, 20 levels deep.
export const roiLevelTiers = pgTable("roi_level_tiers", {
  level: integer("level").primaryKey(), // 1..20
  percent: numeric("percent", { precision: 5, scale: 3 }).notNull(),
});

export const roiInvestments = pgTable(
  "roi_investments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    amount: integer("amount").notNull(), // 100-2000 USDT, multiples of 100
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("roi_investments_user_idx").on(t.userId),
  }),
);

export const roiInvestmentsRelations = relations(roiInvestments, ({ one }) => ({
  user: one(users, { fields: [roiInvestments.userId], references: [users.id] }),
}));

export const roiTxType = pgEnum("roi_tx_type", ["direct_income", "daily_payout", "level_income"]);

/**
 * Full-precision, append-only decimal ledger for ROI plan earnings — separate
 * from the shared integer `transactions` table (used elsewhere in the app),
 * because daily/level percentages on modest investments are routinely worth
 * less than $1 and would round to $0 forever under integer-only accounting.
 * A row here is always inserted for every accrual event (even a $0.03 one),
 * which is also what makes daily distribution idempotent per calendar day —
 * see roiWalletCredited on `users` for how whole dollars get settled into the
 * real withdrawable balance.
 */
export const roiTransactions = pgTable(
  "roi_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    type: roiTxType("type").notNull(),
    points: numeric("points", { precision: 18, scale: 6 }).notNull(),
    counterpartyId: uuid("counterparty_id"),
    investmentId: uuid("investment_id"),
    level: integer("level"),
    note: text("note"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("roi_transactions_user_idx").on(t.userId, t.createdAt),
    idemIdx: uniqueIndex("roi_tx_idem_idx").on(t.idempotencyKey),
  }),
);

// One row per runRoiDailyDistribution() call (cron or manual) — audit trail
// of what actually ran, so admins can see whether/when a gap got caught up
// instead of only inferring it from the ledger.
export const roiDistributionRuns = pgTable("roi_distribution_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  triggeredBy: text("triggered_by").notNull(), // 'cron' | 'admin'
  fromDateKey: text("from_date_key"), // earliest calendar day (YYYY-MM-DD) this run evaluated, null if nothing was pending
  toDateKey: text("to_date_key"), // latest calendar day this run evaluated
  investmentsProcessed: integer("investments_processed").notNull().default(0),
  daysProcessed: integer("days_processed").notNull().default(0),
  dailyPaid: numeric("daily_paid", { precision: 18, scale: 6 }).notNull().default("0"),
  levelPaid: numeric("level_paid", { precision: 18, scale: 6 }).notNull().default("0"),
  dailyRecipients: integer("daily_recipients").notNull().default(0),
  levelPayouts: integer("level_payouts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ New income plan (np_*) — spec: docs/new-plan-spec.md */

export const npSettings = pgTable("np_settings", {
  id: integer("id").primaryKey().default(1),
  enabled: boolean("enabled").notNull().default(false),
  capNonWorking: integer("cap_non_working").notNull().default(2),
  capWorking: integer("cap_working").notNull().default(5),
  directPercent: numeric("direct_percent", { precision: 6, scale: 3 }).notNull().default("5"),
  spinBasePercent: numeric("spin_base_percent", { precision: 6, scale: 3 }).notNull().default("0.5"),
  spinMaxPercent: numeric("spin_max_percent", { precision: 6, scale: 3 }).notNull().default("1"),
  spinBonusProbability: numeric("spin_bonus_probability", { precision: 5, scale: 4 }).notNull().default("0.1"),
  minWithdraw: integer("min_withdraw").notNull().default(10),
  withdrawStep: integer("withdraw_step").notNull().default(10),
  greenWalletPercent: numeric("green_wallet_percent", { precision: 6, scale: 3 }).notNull().default("10"),
  poolPercent: numeric("pool_percent", { precision: 6, scale: 3 }).notNull().default("10"),
  maxLegPercent: integer("max_leg_percent").notNull().default(60),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  minPackage: integer("min_package").notNull().default(100),
  packageStep: integer("package_step").notNull().default(100),
  maxPackage: integer("max_package").notNull().default(100000),
  // First time the plan was switched on. Accounts created before this belong to the old plans.
  launchedAt: timestamp("launched_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ROI to ROI: share of a downline's credited spin. Empty table = the 15 default tiers.
export const npLevelTiers = pgTable("np_level_tiers", {
  level: integer("level").primaryKey(),
  percent: numeric("percent", { precision: 6, scale: 3 }).notNull(),
});

// Reward / salary / royalty steps. Empty table = the 9 default steps.
export const npRewardTiers = pgTable("np_reward_tiers", {
  step: integer("step").primaryKey(),
  teamBusiness: integer("team_business").notNull(),
  reward: integer("reward").notNull(),
  salaryPerDay: numeric("salary_per_day", { precision: 12, scale: 2 }).notNull(),
  royaltyPerWeek: numeric("royalty_per_week", { precision: 12, scale: 2 }).notNull().default("0"),
});

export const npMembers = pgTable("np_members", {
  userId: uuid("user_id").primaryKey(),
  // New-plan member number, counted from #1 in the order members joined the plan.
  memberNo: serial("member_no").notNull(),
  packageAmount: integer("package_amount").notNull().default(0), // total of active packages
  earned: numeric("earned", { precision: 18, scale: 6 }).notNull().default("0"), // counts toward the cap (all but bonanza)
  isWorking: boolean("is_working").notNull().default(false), // permanent once true
  workingAt: timestamp("working_at", { withTimezone: true }),
  incomeBalance: numeric("income_balance", { precision: 18, scale: 6 }).notNull().default("0"), // withdrawable
  greenBalance: numeric("green_balance", { precision: 18, scale: 6 }).notNull().default("0"), // locked: upgrade/top-up only
  rewardStep: integer("reward_step").notNull().default(0),
  // Admin switch: pauses salary and royalty for this member (used when the
  // company's new-business condition is explained and applied manually).
  salaryPaused: boolean("salary_paused").notNull().default(false),
  poolEligible: boolean("pool_eligible").notNull().default(false),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const npPackages = pgTable(
  "np_packages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    amount: integer("amount").notNull(),
    active: boolean("active").notNull().default(true),
    // How this package was activated (start or top-up):
    //   gateway      = paid through the payment gateway (crypto_tx_id and gateway_payment_id are then mandatory)
    //   admin        = started by an admin without a payment (bypass); activated_by holds the admin
    //   system       = started by the system without a payment (bypass)
    //   green_wallet = top-up paid from the member's own Green Wallet
    source: text("source").notNull().default("system"),
    cryptoTxId: uuid("crypto_tx_id"),
    gatewayPaymentId: text("gateway_payment_id"),
    gatewayInfo: jsonb("gateway_info"), // snapshot of the payment at activation time
    activatedBy: uuid("activated_by"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ userIdx: index("np_packages_user_idx").on(t.userId) }),
);

/**
 * Team business per leg, maintained incrementally: one row per (member, direct
 * leg), holding the total packages bought in that leg (the leg's root and
 * everyone below). Reward steps read these rows instead of walking the tree.
 */
export const npTeamLegs = pgTable(
  "np_team_legs",
  {
    userId: uuid("user_id").notNull(),
    legId: uuid("leg_id").notNull(), // the member's direct referral that roots this leg
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull().default("0"),
  },
  (t) => ({ pk: uniqueIndex("np_team_legs_pk").on(t.userId, t.legId) }),
);

export const npWithdrawalStatus = pgEnum("np_withdrawal_status", ["pending", "approved", "paid", "rejected"]);

export const npWithdrawals = pgTable(
  "np_withdrawals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    amount: numeric("amount", { precision: 18, scale: 6 }).notNull(), // gross, held from the income balance
    greenAmount: numeric("green_amount", { precision: 18, scale: 6 }).notNull(),
    poolAmount: numeric("pool_amount", { precision: 18, scale: 6 }).notNull(),
    netAmount: numeric("net_amount", { precision: 18, scale: 6 }).notNull(),
    destination: text("destination").notNull(),
    status: npWithdrawalStatus("status").notNull().default("pending"),
    payoutOn: text("payout_on").notNull(), // Monday this request is paid
    note: text("note"),
    // set when the admin marks it paid: the id of the transfer they made (mandatory for "paid")
    paidTxId: text("paid_tx_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ paidTxIdx: uniqueIndex("np_withdrawals_paid_tx_idx").on(t.paidTxId), userIdx: index("np_withdrawals_user_idx").on(t.userId, t.createdAt), statusIdx: index("np_withdrawals_status_idx").on(t.status, t.payoutOn) }),
);

// Single row: the pool reserve fed by 10% of every approved withdrawal.
export const npPool = pgTable("np_pool", {
  id: integer("id").primaryKey().default(1),
  balance: numeric("balance", { precision: 18, scale: 6 }).notNull().default("0"),
});

export const npTxType = pgEnum("np_tx_type", [
  "direct_income",
  "spin_roi",
  "level_income",
  "reward",
  "salary",
  "royalty",
  "pool",
  "bonanza",
  "withdrawal",
  "withdrawal_green",
  "withdrawal_pool",
  "adjustment",
]);

/**
 * Append-only decimal ledger. `amount` is what was actually credited (after
 * the cap); `cut` is what the cap removed. `releaseOn` (YYYY-MM-DD) is set for
 * items paid on a Monday (direct income, salary, royalty); `releasedAt` is when
 * it reached the withdrawable income balance.
 */
export const npLedger = pgTable(
  "np_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    type: npTxType("type").notNull(),
    amount: numeric("amount", { precision: 18, scale: 6 }).notNull(),
    cut: numeric("cut", { precision: 18, scale: 6 }).notNull().default("0"),
    counterpartyId: uuid("counterparty_id"),
    level: integer("level"),
    note: text("note"),
    releaseOn: text("release_on"),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("np_ledger_user_idx").on(t.userId, t.createdAt),
    idemIdx: uniqueIndex("np_ledger_idem_idx").on(t.idempotencyKey),
    releaseIdx: index("np_ledger_release_idx").on(t.releaseOn, t.releasedAt),
  }),
);

// One spin per member per local day. The drawn percent is stored for audit.
export const npSpins = pgTable(
  "np_spins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    claimDate: text("claim_date").notNull(), // YYYY-MM-DD in the plan timezone
    packageAmount: integer("package_amount").notNull(),
    percent: numeric("percent", { precision: 6, scale: 3 }).notNull(),
    bonus: boolean("bonus").notNull().default(false),
    credited: numeric("credited", { precision: 18, scale: 6 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ oncePerDay: uniqueIndex("np_spins_user_day_idx").on(t.userId, t.claimDate) }),
);

/* ------------------------------------------------------------------ support tickets */

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  subject: text("subject").notNull(),
  category: text("category").notNull(), // 'payment' | 'matrix' | 'bug' | 'other'
  status: text("status").notNull().default("open"), // 'open' | 'answered' | 'closed'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("support_ticket_user_idx").on(t.userId),
  statusIdx: index("support_ticket_status_idx").on(t.status),
}));

export const supportMessages = pgTable("support_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull(),
  senderId: uuid("sender_id").notNull(),
  role: text("role").notNull(), // 'user' | 'admin'
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  ticketIdx: index("support_msg_ticket_idx").on(t.ticketId),
}));

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
  user: one(users, { fields: [supportTickets.userId], references: [users.id] }),
  messages: many(supportMessages),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
  ticket: one(supportTickets, { fields: [supportMessages.ticketId], references: [supportTickets.id] }),
  sender: one(users, { fields: [supportMessages.senderId], references: [users.id] }),
}));

/* ------------------------------------------------------------------ inferred types */

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Slab = typeof slabs.$inferSelect;
export type Slot = typeof slots.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type SlabCompletion = typeof slabCompletions.$inferSelect;
export type Pools = typeof pools.$inferSelect;
export type RoyaltyTier = typeof royaltyTiers.$inferSelect;
export type RoyaltyRun = typeof royaltyRuns.$inferSelect;
export type RoyaltyPayout = typeof royaltyPayouts.$inferSelect;
export type CryptoTransaction = typeof cryptoTransactions.$inferSelect;
export type NewCryptoTransaction = typeof cryptoTransactions.$inferInsert;
export type AuditLog = typeof auditLog.$inferSelect;
export type ReconciliationRun = typeof reconciliationRuns.$inferSelect;
export type SupportTicket = typeof supportTickets.$inferSelect;
export type SupportMessage = typeof supportMessages.$inferSelect;
export type RoiSettings = typeof roiSettings.$inferSelect;
export type RoiLevelTier = typeof roiLevelTiers.$inferSelect;
export type RoiInvestment = typeof roiInvestments.$inferSelect;
export type RoiTransaction = typeof roiTransactions.$inferSelect;

export const sqlNow = sql`now()`;

/** Render a user's sequential number as a member code, e.g. 123 → "APX-000123". */
export function memberCode(serialNo: number): string {
  return `APX-${String(serialNo).padStart(6, "0")}`;
}
