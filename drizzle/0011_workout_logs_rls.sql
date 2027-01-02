-- Logging security rules.
--
-- Athletes log their own sets and weekly check-ins, only for their current
-- (active) block. Coaches can log on a client's behalf for any block of a
-- client they can see. Everyone who can see the client can read the logs.
-- Nothing is deleted: clearing a set saves empty values.

ALTER TABLE "workout_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workout_logs_select ON "workout_logs"
  FOR SELECT TO ptforge_app
  USING (
    tenant_id = app_tenant_id()
    AND EXISTS (SELECT 1 FROM "athlete_profiles" p WHERE p.id = "workout_logs".athlete_profile_id)
  );
--> statement-breakpoint
CREATE POLICY workout_logs_insert ON "workout_logs"
  FOR INSERT TO ptforge_app
  WITH CHECK (
    tenant_id = app_tenant_id()
    AND logged_by = app_user_id()
    AND EXISTS (
      SELECT 1 FROM "programs" pr
      JOIN "athlete_profiles" p ON p.id = pr.athlete_profile_id
      WHERE pr.id = "workout_logs".program_id
        AND p.id = "workout_logs".athlete_profile_id
        AND pr.tenant_id = app_tenant_id()
        AND (app_is_coach() OR (p.user_id = app_user_id() AND pr.status = 'active'))
    )
  );
--> statement-breakpoint
CREATE POLICY workout_logs_update ON "workout_logs"
  FOR UPDATE TO ptforge_app
  USING (
    tenant_id = app_tenant_id()
    AND EXISTS (
      SELECT 1 FROM "programs" pr
      JOIN "athlete_profiles" p ON p.id = pr.athlete_profile_id
      WHERE pr.id = "workout_logs".program_id
        AND p.id = "workout_logs".athlete_profile_id
        AND (app_is_coach() OR (p.user_id = app_user_id() AND pr.status = 'active'))
    )
  )
  WITH CHECK (tenant_id = app_tenant_id() AND logged_by = app_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "workout_logs" TO ptforge_app;
--> statement-breakpoint

ALTER TABLE "weekly_checkins" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY weekly_checkins_select ON "weekly_checkins"
  FOR SELECT TO ptforge_app
  USING (
    tenant_id = app_tenant_id()
    AND EXISTS (SELECT 1 FROM "athlete_profiles" p WHERE p.id = "weekly_checkins".athlete_profile_id)
  );
--> statement-breakpoint
CREATE POLICY weekly_checkins_insert ON "weekly_checkins"
  FOR INSERT TO ptforge_app
  WITH CHECK (
    tenant_id = app_tenant_id()
    AND logged_by = app_user_id()
    AND EXISTS (
      SELECT 1 FROM "programs" pr
      JOIN "athlete_profiles" p ON p.id = pr.athlete_profile_id
      WHERE pr.id = "weekly_checkins".program_id
        AND p.id = "weekly_checkins".athlete_profile_id
        AND pr.tenant_id = app_tenant_id()
        AND (app_is_coach() OR (p.user_id = app_user_id() AND pr.status = 'active'))
    )
  );
--> statement-breakpoint
CREATE POLICY weekly_checkins_update ON "weekly_checkins"
  FOR UPDATE TO ptforge_app
  USING (
    tenant_id = app_tenant_id()
    AND EXISTS (
      SELECT 1 FROM "programs" pr
      JOIN "athlete_profiles" p ON p.id = pr.athlete_profile_id
      WHERE pr.id = "weekly_checkins".program_id
        AND p.id = "weekly_checkins".athlete_profile_id
        AND (app_is_coach() OR (p.user_id = app_user_id() AND pr.status = 'active'))
    )
  )
  WITH CHECK (tenant_id = app_tenant_id() AND logged_by = app_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "weekly_checkins" TO ptforge_app;
