-- Phase 10: performance indexes for chat tables
-- JPA @Table(indexes=...) generates these on a fresh schema; this migration
-- applies them to the existing production database that was baselined with V1.

CREATE INDEX IF NOT EXISTS ix_chat_sessions_user_id    ON chat_sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_chat_sessions_status     ON chat_sessions (status);
CREATE INDEX IF NOT EXISTS ix_chat_sessions_created_at ON chat_sessions (created_at);

CREATE INDEX IF NOT EXISTS ix_chat_messages_session_id ON chat_messages (session_id);
CREATE INDEX IF NOT EXISTS ix_chat_messages_user_id    ON chat_messages (user_id);
CREATE INDEX IF NOT EXISTS ix_chat_messages_created_at ON chat_messages (created_at);
