ALTER TABLE "np_settings" ADD COLUMN "launched_at" timestamp with time zone;--> statement-breakpoint
UPDATE "np_settings" SET "launched_at" = now() WHERE "enabled" AND "launched_at" IS NULL;
