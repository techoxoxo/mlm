import { sql } from "drizzle-orm";
import { schema } from "@/db";

/**
 * "New-plan accounts": normal members with no old-plan history (no slots, no ROI investment)
 * who either already have a new-plan record, or are unpaid and registered after the plan launched
 * (np_settings.launched_at). Unpaid accounts from before the launch belong to the old plans. Keeps old-plan data out of the new-plan admin pages.
 */
export const newPlanUserScope = sql`${schema.users.role} = 'user'
  AND NOT EXISTS (SELECT 1 FROM slots s WHERE s.owner_id = ${schema.users.id})
  AND NOT EXISTS (SELECT 1 FROM roi_investments r WHERE r.user_id = ${schema.users.id})
  AND (${schema.users.status} = 'registered' AND ${schema.users.createdAt} >= (SELECT launched_at FROM np_settings WHERE id = 1) OR EXISTS (SELECT 1 FROM np_members m WHERE m.user_id = ${schema.users.id}))`;
