-- Per-user chat storage for the agentic chat app (Neon Postgres).
-- The app also applies this on first use; run it by hand to set a database up ahead of time.
-- user_id is the Neon Auth (Better Auth) user id of the row's owner.

CREATE TABLE IF NOT EXISTS chat_sessions (
  id            text PRIMARY KEY,
  user_id       text NOT NULL,
  title         text NOT NULL DEFAULT 'New chat',
  model_id      text NOT NULL,
  companion_id  text,
  system_prompt text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_sessions_user_updated_idx ON chat_sessions (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id          text PRIMARY KEY,
  session_id  text NOT NULL REFERENCES chat_sessions (id) ON DELETE CASCADE,
  user_id     text NOT NULL,
  role        text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content     text NOT NULL DEFAULT '',
  model       text,
  tool_calls  jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_session_created_idx ON chat_messages (session_id, created_at);

CREATE TABLE IF NOT EXISTS chat_companions (
  id                 text PRIMARY KEY,
  user_id            text NOT NULL,
  name               text NOT NULL,
  emoji              text NOT NULL DEFAULT '',
  description        text NOT NULL DEFAULT '',
  system_prompt      text NOT NULL DEFAULT '',
  preferred_model_id text NOT NULL,
  knowledge_base     jsonb NOT NULL DEFAULT '[]'::jsonb,
  starter_prompts    jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_companions_user_idx ON chat_companions (user_id, created_at);

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS suggestions jsonb NOT NULL DEFAULT '[]'::jsonb;
