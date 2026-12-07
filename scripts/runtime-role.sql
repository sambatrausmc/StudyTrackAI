DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'studytrack_app') THEN
    CREATE ROLE studytrack_app LOGIN NOINHERIT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles AS role
    WHERE role.rolname = 'studytrack_app'
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit OR NOT rolcanlogin
        OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE member = role.oid))
  ) THEN
    RAISE EXCEPTION 'The existing studytrack_app login has unexpected role settings';
  END IF;

  IF has_schema_privilege('studytrack_app', 'studytrack', 'CREATE') THEN
    RAISE EXCEPTION 'The existing studytrack_app login can change the app schema';
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA studytrack TO studytrack_app;
GRANT SELECT, INSERT ON studytrack.users, studytrack.quizzes, studytrack.attempts TO studytrack_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON studytrack.sessions TO studytrack_app;
GRANT SELECT, INSERT, UPDATE ON studytrack.quiz_generation_daily, studytrack.quiz_generation_daily_users TO studytrack_app;
GRANT EXECUTE ON FUNCTION studytrack.reserve_quiz_generation(uuid, integer, integer) TO studytrack_app;
