CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  team_a      TEXT NOT NULL,
  team_b      TEXT NOT NULL,
  overs_limit INT  NOT NULL DEFAULT 5,
  status      TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','completed')),
  loop        BOOLEAN NOT NULL DEFAULT false,
  autoplay    BOOLEAN NOT NULL DEFAULT false,
  sim_state   JSONB,
  result      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS balls (
  id                BIGSERIAL PRIMARY KEY,
  match_id          TEXT NOT NULL REFERENCES matches(id),
  seq               INT  NOT NULL,
  innings           INT  NOT NULL,
  over_no           INT  NOT NULL,
  ball              INT  NOT NULL,
  legal             BOOLEAN NOT NULL,
  batter            TEXT NOT NULL,
  bowler            TEXT NOT NULL,
  runs_bat          INT  NOT NULL,
  extras            INT  NOT NULL,
  extra_type        TEXT,
  total_runs        INT  NOT NULL,
  wicket            BOOLEAN NOT NULL,
  wicket_kind       TEXT,
  dismissed         TEXT,
  score             JSONB NOT NULL,
  commentary        TEXT,
  commentary_source TEXT,
  ts_ms             BIGINT NOT NULL,
  UNIQUE (match_id, seq)
);
CREATE INDEX IF NOT EXISTS balls_over_idx ON balls (match_id, innings, over_no);

CREATE TABLE IF NOT EXISTS predictions (
  id          BIGSERIAL PRIMARY KEY,
  match_id    TEXT NOT NULL REFERENCES matches(id),
  user_id     INT  NOT NULL REFERENCES users(id),
  innings     INT  NOT NULL,
  over_no     INT  NOT NULL,
  bucket      TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points      INT,
  actual_runs INT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  scored_at   TIMESTAMPTZ,
  UNIQUE (match_id, user_id, innings, over_no)
);
CREATE INDEX IF NOT EXISTS predictions_over_idx ON predictions (match_id, innings, over_no);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         BIGSERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    INT  NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_match_idx ON chat_messages (match_id, id);

CREATE TABLE IF NOT EXISTS innings_summaries (
  match_id   TEXT NOT NULL REFERENCES matches(id),
  innings    INT  NOT NULL,
  summary    JSONB NOT NULL,
  source     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, innings)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  match_id   TEXT NOT NULL,
  sub        JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
