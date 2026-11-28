# Extended audit connection

This package contains a working receiver, database schema, aggregations, histories and UI for normalized moderator audit records. **It does not contain a verified adapter for Kick's private Mod Actions Feed.** A source with authorized access must provide actual events and actual actor IDs. No dummy audit records are enabled on the live route.

## What the user needs to supply later

Access to an authorized audit source/export that reports ODEDSVR moderator actions, including stable event IDs, event timestamps and the acting moderator's Kick user ID. We must inspect an actual permitted example before mapping that source. Account/mod access alone does not establish that an export or API exists. Do not expose cookies or passwords in GitHub or the dashboard.

The public `livestream.metadata.updated` webhook contains the broadcaster and metadata, not the moderator who changed it. Public Kick webhook docs have no pin, prediction, poll or full mod-audit event. The official `kicks.gifted` field `pinned_time_seconds` is a paid-gift pin duration and is **not evidence** of which moderator pinned an ordinary chat message.

## Enable receiver only after choosing a source

Set a separate strong secret:

```sh
npx wrangler secret put INGEST_KEY
```

POST `https://YOUR_WORKER/ingest/audit` with `Authorization: Bearer INGEST_KEY` and `Content-Type: application/json`. One event or an array of at most 50. The endpoint is disabled without this secret. READ_KEY cannot write. The relay key belongs on a trusted backend, never in frontend JavaScript or a browser extension published to others.

```json
{
  "id": "SOURCE_STABLE_EVENT_ID",
  "channel": "odedsvr",
  "kind": "prediction.created",
  "ts": "2026-11-28T08:00:00Z",
  "entity_id": "KICK_PREDICTION_ID",
  "actor": { "user_id": "ACTUAL_KICK_NUMERIC_USER_ID", "username": "ACTUAL_USERNAME" },
  "title": "Actual question from the source",
  "data": {
    "outcomes": ["Outcome A", "Outcome B"],
    "duration": 120,
    "status": "open"
  }
}
```

This example is documentation, not an importable real event. Substitute actual source values. `actor` may be `null` if unknown; then the event stays out of moderator rankings. A new ID for the same source event defeats deduplication, so retain original stable IDs on retries.

Prediction/poll changes must share the same `entity_id` and have a different `id` per lifecycle action. Never make up missing creator or moderator fields. Use a globally unique or kind-prefixed entity ID if source entity IDs can overlap between predictions and polls.

## Supported event kinds and data fields

| Kind | Common `data` fields |
|---|---|
| prediction.created | outcomes, duration, status |
| prediction.locked | status |
| prediction.resolved | outcomes (title/points/votes), winner, total_points, total_votes, status |
| prediction.cancelled | status, reason |
| poll.created | options, duration, status |
| poll.closed | options (title/votes), total_votes, status |
| poll.deleted | reason |
| pin.created / pin.removed | message, message_author, duration, status |
| category.changed | previous, category |
| title.changed | previous, title |
| message.deleted / chat.cleared | message, reason |
| chat.mode.changed | mode, enabled, value |
| unban / timeout.removed | reason |
| reward.accepted / reward.rejected | reward_title, cost, redeemer |
| host.created | channel, viewers, message |
| blocked_term.added / blocked_term.removed | term |

Optional top-level fields: `target`, `title`, `entity_id`. Target can be a username for unbans/deletions or the destination of a host. Missing values are displayed as unknown. A source is responsible for reporting only actions it actually observed, with actor attribution supported by its records.

## Sending an existing normalized export

PowerShell:

```powershell
$env:MODSTATS_WORKER_URL='https://YOUR_WORKER.workers.dev'
$env:MODSTATS_INGEST_KEY='YOUR_PRIVATE_RELAY_KEY'
node scripts/relay-audit.mjs normalized-events.json
Remove-Item Env:MODSTATS_INGEST_KEY,Env:MODSTATS_WORKER_URL
```

The script also accepts newline-delimited JSON from a real event pipeline:

```sh
YOUR_AUTHORIZED_SOURCE | node scripts/relay-audit.mjs --stdin
```

`YOUR_AUTHORIZED_SOURCE` is a placeholder for an adapter that still needs to be identified and implemented against verified source data, **not a command included in this ZIP**. The script validates, batches and retries transport; it does not discover or scrape a private feed.

For continuous collection while the user's PC is off, run both the authorized source and relay on a suitable always-on cloud service. Deploying only the dashboard cannot turn unsupported public events into private audit events.
