-- Additive upgrade from v4. Keep the existing database, tables and triggers.
CREATE TABLE IF NOT EXISTS message_details (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ts TEXT NOT NULL, day TEXT NOT NULL,
 hour INTEGER NOT NULL, content TEXT NOT NULL, emotes INTEGER NOT NULL,
 emojis INTEGER NOT NULL, reply_to TEXT
);
CREATE INDEX IF NOT EXISTS message_details_day ON message_details(day,user_id);
CREATE TABLE IF NOT EXISTS emote_usage (
 message_id TEXT NOT NULL, user_id TEXT NOT NULL, day TEXT NOT NULL,
 token TEXT NOT NULL, label TEXT NOT NULL, type TEXT NOT NULL,
 count INTEGER NOT NULL, PRIMARY KEY(message_id,token)
);
CREATE INDEX IF NOT EXISTS emote_usage_day ON emote_usage(day,user_id,type);
CREATE TABLE IF NOT EXISTS audit_events (
 id TEXT PRIMARY KEY, user_id TEXT, username TEXT, kind TEXT NOT NULL,
 ts TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL,
 entity_id TEXT, target TEXT, title TEXT, data TEXT NOT NULL, source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_day ON audit_events(day,user_id,kind);
CREATE INDEX IF NOT EXISTS audit_ts ON audit_events(ts DESC,id);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_events(entity_id,ts);
CREATE TABLE IF NOT EXISTS channel_updates (
 id TEXT PRIMARY KEY, ts TEXT NOT NULL, title TEXT, category TEXT
);
CREATE INDEX IF NOT EXISTS channel_updates_ts ON channel_updates(ts DESC);
CREATE TABLE IF NOT EXISTS source_health (
 source TEXT PRIMARY KEY, last_received TEXT NOT NULL, events INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO meta(key,value) VALUES('v5_started',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
