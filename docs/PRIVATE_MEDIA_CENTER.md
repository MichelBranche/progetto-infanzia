# Branchefy — Private Media Center

Branchefy is a private, local-only media center. It does not require an online identity.

## Keep
- Local profile picker with create/edit/delete.
- Device-local profiles, viewing progress, continue watching, history, My List and preferences.
- Catalog browsing, universal search, title details, movies, TV series and cartoons.
- External catalog/provider integrations and stream resolution.
- HLS.js and Shaka Player, including DASH/Widevine where supported.
- Playback controls, seek, quality, audio/subtitles, resume and next episode.
- Chromecast only if independent of removed social/account functionality.

## Remove completely
- Email/password authentication, registration, login, reset and cloud personal profiles/sync.
- Watch Party rooms, host/guest sync, heartbeat, drift correction and remote seeks.
- Friends, chat, online presence, invitations, achievements, donations and broadcasts.
- Guest/public-account systems, bans/moderation, admin dashboard and prank overlays.
- Manga and Sport sections and their provider-specific UI/flows.

## Architecture constraints
- SQLite is the sole persistence layer for personal state in the desktop app.
- Browser builds keep their local state scoped to that browser/device; never scope it to an online account.
- Do not introduce a new backend for profiles or viewing state.
- Keep provider/catalog services operational; do not remove provider credentials solely because personal accounts are removed.
- Keep HLS.js and Shaka Player.
- New features must directly support catalog discovery or playback.

## Migration order
1. Establish local-only profiles and viewing state; preserve existing local browser profiles.
2. Remove account onboarding/auth routes and cloud personal-state sync.
3. Move continue/history/My List/preferences to device-local persistence.
4. Remove Watch Party code while preserving player functionality.
5. Remove social/admin/guest features and their backend commands.
6. Remove Manga and Sport.
7. Run TypeScript, lint, Rust checks and production builds; clean dependencies only after auditing provider use.

Never rewrite main directly. Do not delete user databases or cloud schema during client migration.
