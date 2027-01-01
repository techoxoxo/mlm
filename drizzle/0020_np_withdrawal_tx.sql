ALTER TABLE "np_withdrawals" ADD COLUMN "paid_tx_id" text;--> statement-breakpoint
ALTER TABLE "np_withdrawals" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "np_withdrawals_paid_tx_idx" ON "np_withdrawals" USING btree ("paid_tx_id");