-- New database for dynamic tracking. No historical import.
CREATE TABLE IF NOT EXISTS mods (
 user_id TEXT PRIMARY KEY, username TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)),
 first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, last_mod TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS observations (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL, is_mod INTEGER NOT NULL,
 ts TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS role_history (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('unmod','remod')),
 ts TEXT NOT NULL, previous_mod_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS role_history_ts ON role_history(ts DESC);
CREATE TABLE IF NOT EXISTS activity (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('message','ban','timeout')), ts TEXT NOT NULL,
 day TEXT NOT NULL, hour INTEGER NOT NULL, target TEXT, duration INTEGER
);
CREATE INDEX IF NOT EXISTS activity_day_kind ON activity(day,kind,user_id,hour);
CREATE INDEX IF NOT EXISTS activity_ts ON activity(ts DESC);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
-- Atomic role changes and counting; retries never double count. Late events count
-- messages but cannot roll back the latest observed role.
CREATE TRIGGER IF NOT EXISTS observation_insert AFTER INSERT ON observations BEGIN
 INSERT OR IGNORE INTO role_history(id,user_id,username,kind,ts,previous_mod_seen)
 SELECT NEW.id,NEW.user_id,NEW.username,CASE NEW.is_mod WHEN 1 THEN 'remod' ELSE 'unmod' END,NEW.ts,last_mod
 FROM mods WHERE user_id=NEW.user_id AND active<>NEW.is_mod AND NEW.ts>last_seen;
 INSERT INTO mods(user_id,username,active,first_seen,last_seen,last_mod)
 SELECT NEW.user_id,NEW.username,NEW.is_mod,NEW.ts,NEW.ts,NEW.ts WHERE NEW.is_mod=1
 ON CONFLICT(user_id) DO NOTHING;
 UPDATE mods SET username=NEW.username,active=NEW.is_mod,last_seen=NEW.ts,
 last_mod=CASE WHEN NEW.is_mod=1 THEN NEW.ts ELSE last_mod END
 WHERE user_id=NEW.user_id AND NEW.ts>last_seen;
 UPDATE mods SET first_seen=MIN(first_seen,NEW.ts) WHERE user_id=NEW.user_id AND NEW.is_mod=1;
 INSERT OR IGNORE INTO activity(id,user_id,username,kind,ts,day,hour)
 SELECT NEW.id,NEW.user_id,NEW.username,'message',NEW.ts,NEW.day,NEW.hour WHERE NEW.is_mod=1;
END;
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
