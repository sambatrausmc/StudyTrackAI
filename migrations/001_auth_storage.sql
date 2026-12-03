CREATE TABLE studytrack.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username <> '' AND username = lower(btrim(username))),
  email text NOT NULL UNIQUE CHECK (email <> '' AND email = lower(btrim(email))),
  password_hash text NOT NULL CHECK (password_hash <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE studytrack.sessions (
  sid varchar PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);

CREATE INDEX sessions_expire_idx ON studytrack.sessions (expire);
