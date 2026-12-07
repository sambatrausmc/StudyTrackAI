CREATE TABLE studytrack.quiz_generation_daily (
  day date PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);

CREATE TABLE studytrack.quiz_generation_daily_users (
  user_id uuid NOT NULL REFERENCES studytrack.users (id) ON DELETE CASCADE,
  day date NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (user_id, day)
);

CREATE FUNCTION studytrack.reserve_quiz_generation(account_id uuid, account_limit integer, site_limit integer)
RETURNS text
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  usage_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  site_requests integer;
BEGIN
  IF coalesce(account_limit, 0) <= 0 OR coalesce(site_limit, 0) <= 0 THEN
    RAISE EXCEPTION 'Quiz generation limits must be positive';
  END IF;

  INSERT INTO studytrack.quiz_generation_daily (day)
    VALUES (usage_day)
    ON CONFLICT (day) DO NOTHING;

  -- The site row serializes reservations for all accounts on this UTC day.
  SELECT request_count INTO STRICT site_requests
    FROM studytrack.quiz_generation_daily
    WHERE day = usage_day
    FOR UPDATE;

  IF site_requests >= site_limit THEN
    RETURN 'site_limit';
  END IF;

  INSERT INTO studytrack.quiz_generation_daily_users AS usage (user_id, day, request_count)
    VALUES (account_id, usage_day, 1)
    ON CONFLICT (user_id, day) DO UPDATE
      SET request_count = usage.request_count + 1
      WHERE usage.request_count < account_limit;

  IF NOT FOUND THEN
    RETURN 'account_limit';
  END IF;

  UPDATE studytrack.quiz_generation_daily
    SET request_count = request_count + 1
    WHERE day = usage_day;

  RETURN 'reserved';
END;
$$;

REVOKE ALL ON FUNCTION studytrack.reserve_quiz_generation(uuid, integer, integer) FROM PUBLIC;
