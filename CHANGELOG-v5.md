# v5 — Moderator analytics redesign

- Dark panels, lime-green charts, detailed tables and navigation inspired by the supplied KickLogz page.
- Moderator-only message and emote leaderboards; separate Kick emotes and Unicode emoji.
- Combined bans + timeouts by default, with separate chart and history filters.
- Round chart ticks and hover/focus exact values; no appended per-bar numbers.
- Daily per-moderator series, hourly activity and a daily heatmap.
- Global date, actor and current/former status filters; moderator profile dialogs.
- Prediction creators, pinning moderators, category editors, poll creators and additional action leaderboards, backed by a separate audit ingestion API.
- Prediction/poll lifecycle history, creator versus resolver identity, pinned-message author/content/actor, searchable paginated tables and CSV exports.
- Explicit coverage status: unsupported public-webhook actions require an actual authorized audit source. No private Kick audit-feed adapter is bundled or claimed to work.
- Existing v4 D1 data stays in place through an additive migration. Emote/text coverage begins at v5; old counts remain available.
- RSA verification, replay deduplication, owner exclusion from chat/ban tracking and badge-based roster discovery retained.
- Clearly labelled synthetic design preview works by double-clicking index.html after extracting the ZIP.
- README and audit connection instructions explain setup, upgrade and outstanding data access.

Validation: 15 automated collector/database/security tests; a separate DOM simulation checked preview loading, chart filters/tooltips, pagination, profiles, lifecycle details and logout cleanup. Worker bundling is checked with wrangler dry-run. Browser visual and live Kick/Cloudflare delivery checks still need to happen in the real deployment; no remote repository or live deployment was changed for this ZIP.
