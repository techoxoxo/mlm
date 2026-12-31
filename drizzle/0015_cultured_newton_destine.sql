CREATE TYPE "public"."np_tx_type" AS ENUM('direct_income', 'spin_roi', 'level_income', 'reward', 'salary', 'royalty', 'pool', 'bonanza', 'withdrawal', 'withdrawal_green', 'withdrawal_pool', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."np_withdrawal_status" AS ENUM('pending', 'approved', 'paid', 'rejected');--> statement-breakpoint
CREATE TABLE "np_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "np_tx_type" NOT NULL,
	"amount" numeric(18, 6) NOT NULL,
	"cut" numeric(18, 6) DEFAULT '0' NOT NULL,
	"counterparty_id" uuid,
	"level" integer,
	"note" text,
	"release_on" text,
	"released_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_level_tiers" (
	"level" integer PRIMARY KEY NOT NULL,
	"percent" numeric(6, 3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"package_amount" integer DEFAULT 0 NOT NULL,
	"earned" numeric(18, 6) DEFAULT '0' NOT NULL,
	"is_working" boolean DEFAULT false NOT NULL,
	"working_at" timestamp with time zone,
	"income_balance" numeric(18, 6) DEFAULT '0' NOT NULL,
	"green_balance" numeric(18, 6) DEFAULT '0' NOT NULL,
	"reward_step" integer DEFAULT 0 NOT NULL,
	"salary_paused" boolean DEFAULT false NOT NULL,
	"pool_eligible" boolean DEFAULT false NOT NULL,
	"activated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_pool" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"balance" numeric(18, 6) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_reward_tiers" (
	"step" integer PRIMARY KEY NOT NULL,
	"team_business" integer NOT NULL,
	"reward" integer NOT NULL,
	"salary_per_day" numeric(12, 2) NOT NULL,
	"royalty_per_week" numeric(12, 2) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"cap_non_working" integer DEFAULT 2 NOT NULL,
	"cap_working" integer DEFAULT 5 NOT NULL,
	"direct_percent" numeric(6, 3) DEFAULT '5' NOT NULL,
	"spin_base_percent" numeric(6, 3) DEFAULT '0.5' NOT NULL,
	"spin_max_percent" numeric(6, 3) DEFAULT '1' NOT NULL,
	"spin_bonus_probability" numeric(5, 4) DEFAULT '0.1' NOT NULL,
	"min_withdraw" integer DEFAULT 10 NOT NULL,
	"withdraw_step" integer DEFAULT 10 NOT NULL,
	"green_wallet_percent" numeric(6, 3) DEFAULT '10' NOT NULL,
	"pool_percent" numeric(6, 3) DEFAULT '10' NOT NULL,
	"max_leg_percent" integer DEFAULT 60 NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"min_package" integer DEFAULT 100 NOT NULL,
	"package_step" integer DEFAULT 100 NOT NULL,
	"max_package" integer DEFAULT 100000 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_spins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"claim_date" text NOT NULL,
	"package_amount" integer NOT NULL,
	"percent" numeric(6, 3) NOT NULL,
	"bonus" boolean DEFAULT false NOT NULL,
	"credited" numeric(18, 6) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_team_legs" (
	"user_id" uuid NOT NULL,
	"leg_id" uuid NOT NULL,
	"amount" numeric(18, 2) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "np_withdrawals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" numeric(18, 6) NOT NULL,
	"green_amount" numeric(18, 6) NOT NULL,
	"pool_amount" numeric(18, 6) NOT NULL,
	"net_amount" numeric(18, 6) NOT NULL,
	"destination" text NOT NULL,
	"status" "np_withdrawal_status" DEFAULT 'pending' NOT NULL,
	"payout_on" text NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "np_ledger_user_idx" ON "np_ledger" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "np_ledger_idem_idx" ON "np_ledger" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "np_ledger_release_idx" ON "np_ledger" USING btree ("release_on","released_at");--> statement-breakpoint
CREATE INDEX "np_packages_user_idx" ON "np_packages" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "np_spins_user_day_idx" ON "np_spins" USING btree ("user_id","claim_date");--> statement-breakpoint
CREATE UNIQUE INDEX "np_team_legs_pk" ON "np_team_legs" USING btree ("user_id","leg_id");--> statement-breakpoint
CREATE INDEX "np_withdrawals_user_idx" ON "np_withdrawals" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "np_withdrawals_status_idx" ON "np_withdrawals" USING btree ("status","payout_on");