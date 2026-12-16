# Branchefy Web

Branchefy is a private, local-first media center. There are no online personal accounts, sign-up flows, friend lists, chat, Watch Party or cloud viewing-progress sync.

## Local development

From the repository root:

```bash
npm ci
npm run dev:browser
```

The browser build uses the local Rust API for catalog/provider requests. Personal profile and viewing data stay on the current device and are never uploaded or synchronized between installations.

## Build

```bash
npm run build:web
```

## Runtime configuration

- `VITE_BRANCHEFY_WEB=1` enables the browser API runtime.
- `BRANCHEFY_API_URL` configures the Rust API base URL for server-side/provider operations.
- `VITE_BRANCHEFY_API_URL` optionally configures the API base URL used by the browser client.

The API is for catalog discovery, metadata and stream resolution. It must not be used to store personal profiles, favorites, watch history or playback progress.

External catalog and streaming providers remain supported. Their requests are separate from personal account functionality.
