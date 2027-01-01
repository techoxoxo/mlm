ALTER TABLE "np_packages" ADD COLUMN "source" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "np_packages" ADD COLUMN "crypto_tx_id" uuid;--> statement-breakpoint
ALTER TABLE "np_packages" ADD COLUMN "gateway_payment_id" text;--> statement-breakpoint
ALTER TABLE "np_packages" ADD COLUMN "gateway_info" jsonb;--> statement-breakpoint
ALTER TABLE "np_packages" ADD COLUMN "activated_by" uuid;--> statement-breakpoint
ALTER TABLE "np_packages" ADD COLUMN "note" text;
--> statement-breakpoint
UPDATE "np_packages" SET "note" = 'Before activation tracking' WHERE "note" IS NULL;--> statement-breakpoint
ALTER TABLE "np_packages" ADD CONSTRAINT "np_packages_source_chk" CHECK ("source" IN ('gateway','admin','system','green_wallet'));--> statement-breakpoint
ALTER TABLE "np_packages" ADD CONSTRAINT "np_packages_gateway_chk" CHECK ("source" <> 'gateway' OR ("crypto_tx_id" IS NOT NULL AND "gateway_payment_id" IS NOT NULL));
