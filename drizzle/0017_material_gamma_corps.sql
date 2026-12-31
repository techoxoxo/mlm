ALTER TABLE "roi_settings" ADD COLUMN "investing_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "roi_settings" SET "investing_open" = "enabled";
