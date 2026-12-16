# Branchefy — Private Media Center

## Product contract

Branchefy is a private, local-only media center. It is not a social network and does not require an online identity.

### Required experience
- Launch directly into a local profile picker.
- Allow local profile creation, editing and deletion.
- Do not require email, password, registration, login or account recovery.
- Keep profiles, viewing progress, continue watching, history, My List/favorites and playback preferences on the current device in SQLite.
- Treat each installation as independent. Do not sync personal profiles or viewing state across devices.
- Preserve catalog discovery, universal search, title details, movies, TV series, cartoons and playback.
- Preserve external catalog/provider requests and stream resolution; these are service integrations, not personal accounts.

### Keep
- Local profile picker and profile management.
- SQLite-backed per-profile playback progress, history, My List and preferences.
- Catalog boot cache, background catalog refresh, external provider/add-on catalog integrations.
- HLS.js and Shaka Player, including DASH/Widevine where supported.
- Playback controls, seek, quality, audio/subtitles, resume and next episode.
- Chromecast only if it remains independent of removed social/account functionality.

### Remove completely
- Email/password authentication, registration, cloud personal profiles and cross-device personal-state sync.
- Watch Party: rooms, host/guest roles, heartbeat, drift correction, remote sync/seeks and party UI.
- Friends, chat, online presence, invitations, achievements, donations and broadcasts.
- Guest/public-account systems, bans/moderation and admin dashboard.
- Prank overlays and related admin controls.
- Manga and Sport sections and their provider-specific UI/flows.

### Architecture constraints
- SQLite is the sole persistence layer for personal application state.
- Do not introduce a new backend for profiles or viewing state.
- Keep external provider/catalog integrations operational; do not remove provider credentials or service requests merely because Supabase-backed personal accounts are being removed.
- Do not remove HLS.js or Shaka Player as part of the player simplification.
- New features must directly support catalog discovery or playback.

## Implementation sequence

1. **Persistence and profile boundary**
   - Audit existing SQLite profile, progress, favorites and settings tables.
   - Make local profile APIs the sole source of identity and profile state.
   - Remove cloud-sync event coupling from profile selection.
   - Ensure local profile IDs scope every personal playback/list record.
2. **Application entry and account removal**
   - Remove auth gates, login/register/reset/confirmation routes and account UI.
   - Remove account-ban, presence and cloud-profile bootstrap dependencies.
   - Keep provider integrations that do not depend on personal accounts.
3. **Local viewing state**
   - Move streaming continue/history/My List and playback preferences to SQLite.
   - Preserve per-profile isolation and safe progress-write throttling.
4. **Player simplification**
   - Remove Watch Party state, synchronization handlers, room callbacks and UI.
   - Retain HLS.js, Shaka, core controls, resume, subtitles/audio, quality and next episode.
5. **Social/admin feature removal**
   - Remove friends, chat, presence, invitations, achievements, donations, broadcasts, bans, admin/prank surfaces and their backend commands.
6. **Catalog scope cleanup**
   - Remove Manga and Sport navigation, pages, search facets and provider flows.
   - Preserve film, series and cartoon discovery.
7. **Verification and dependency cleanup**
   - Run TypeScript, lint, Rust checks and production builds.
   - Search for residual account/social/party symbols and verify none are reachable.
   - Remove dependencies, env variables, migrations and deployment configuration only after confirming they are no longer used by catalog/provider services.

## Safety rules for the migration

- Work on a dedicated branch; do not rewrite `main` directly.
- Do not delete existing SQLite data or cloud schema as part of the client migration.
- Do not remove provider integrations based only on their use of Supabase infrastructure.
- Each stage must build and preserve catalog loading and playback before the next stage begins.
