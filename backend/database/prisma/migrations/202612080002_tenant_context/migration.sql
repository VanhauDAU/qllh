-- The application connects using qllh_app, a non-owner role without BYPASSRLS.
ALTER TABLE "Workspace" ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_owner ON "Workspace" FOR ALL
USING ("ownerId"=current_setting('app.user_id',true) AND id=current_setting('app.workspace_id',true))
WITH CHECK ("ownerId"=current_setting('app.user_id',true) AND id=current_setting('app.workspace_id',true));
GRANT USAGE ON SCHEMA public TO qllh_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "User","Account","Session","Verification","RateLimit","Workspace" TO qllh_app;
