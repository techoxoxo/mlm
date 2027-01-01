CREATE SEQUENCE "np_members_member_no_seq";--> statement-breakpoint
ALTER TABLE "np_members" ADD COLUMN "member_no" integer;--> statement-breakpoint
UPDATE "np_members" m SET "member_no" = r.n FROM (SELECT "user_id", row_number() OVER (ORDER BY "created_at", "user_id") AS n FROM "np_members") r WHERE m."user_id" = r."user_id";--> statement-breakpoint
SELECT setval('np_members_member_no_seq', COALESCE((SELECT max("member_no") FROM "np_members"), 0) + 1, false);--> statement-breakpoint
ALTER TABLE "np_members" ALTER COLUMN "member_no" SET DEFAULT nextval('np_members_member_no_seq');--> statement-breakpoint
ALTER TABLE "np_members" ALTER COLUMN "member_no" SET NOT NULL;
