# CLAUDE.md — AudioVault

Developer guide for Claude Code sessions on this project.

## Project overview

AudioVault is a self-hosted audio management app. It watches a directory for MP4/MKV recordings, transcribes them via Scriberr (Parakeet), and summarizes them with an LLM (Google Gemini or OpenAI). Single-binary deployment: the Fastify backend serves the React frontend's static build.

## Stack

| Layer | Tech |
|---|---|
| Backend | Node.js 20, Fastify 4, SQLite (better-sqlite3), Drizzle ORM, TypeScript |
| Frontend | React 18, Vite, TailwindCSS, TanStack React Query, React Router |
| LLM | `@google/generative-ai` (Gemini) or `openai` SDK |
| Process mgmt | PM2 (`ecosystem.config.js`) or Docker Compose |

## Repo layout

```
backend/src/
  index.ts              — entry point: env validation (zod), Fastify setup, DB settings load, scheduler start
  db/
    schema.ts           — Drizzle table definitions (records, tags, recordTags, processingLog, dailyLimits, settings)
    index.ts            — better-sqlite3 + Drizzle client singleton
  routes/
    records.ts          — /api/records/* (CRUD, transcribe, summarize, export, import, scan)
    tags.ts             — /api/tags/*
    audio.ts            — /api/audio/:id (streaming with Range support)
    stats.ts            — /api/stats, /api/limits/today, /api/settings GET+PATCH, /api/logs
    logs.ts             — /api/logs (SSE log stream)
    projectFolders.ts   — /api/project-folders/* (single-level folders for organising the projects list)
    mcp.ts              — POST /mcp (Streamable HTTP MCP endpoint, bearer-token auth via MCP_TOKEN)
  services/
    llm.ts              — generateSummary(): branches on LLM_PROVIDER → Gemini or OpenAI
    stt.ts              — Scriberr STT integration (polling-based)
    file.ts             — audio file helpers
    limits.ts           — daily LLM call counting (dailyLimits table)
    logStore.ts         — in-memory ring buffer for log SSE
  mcp/
    server.ts           — buildMcpServer(): the 8 read-only tools and their descriptions
    queries.ts          — data access for the tools (compact rows only; bodies via dedicated calls)
    documentText.ts     — text extraction for pdf/docx/pptx/xlsx/txt
    format.ts           — compact JSON output, text slicing and excerpt search
  scheduler/
    transcription.ts    — node-cron job (TRANSCRIPTION_CRON, default 4 AM)
    summarizer.ts       — polling loop (LLM_POLL_INTERVAL minutes)
  watcher.ts            — chokidar directory watcher + manual scanDirectory(); applies the `<base>.json` sidecar

frontend/src/
  App.tsx               — top bar (nav, LLM quota, Scan, Logs/Settings) + routes; PlayerProvider wraps everything
  index.css             — colour tokens (warm "reader" palette) + shared classes (.field-input, .tag-pill, .reading…)
  pages/
    RecordingsPage.tsx  — views + tag folders | inbox list | reader; `/` and `/recordings/:id` (nested route, list state survives)
    RecordDetail.tsx    — the reader: summary/transcript/info, tags (TagPicker), participants, actions menu, rename
    CalendarView.tsx    — month/week/day; clicking an event goes to /recordings/:id
    ProjectsPage.tsx / ProjectDetail.tsx, TagsPage.tsx, ContactsPage.tsx, SettingsPage.tsx, LogsPage.tsx
  components/
    ui.tsx              — Button, IconButton, MenuItem, PageHeader, Card, Segmented, EmptyState, Avatar, useDismiss
    Player.tsx          — app-wide audio dock (wavesurfer); usePlayer().playRecord(record)
    TagPicker.tsx       — searchable tag checklist grouped by folder, with "create in folder"
    recordings/         — SourcesPane (views + tag folders), SearchBar (title search + tag and people tokens)
    tagColors.ts        — one colour per tag family, applied through the CSS var --c
  lib/
    tags.ts             — tag tree (folders = root tags with children), filter tokens ("12" / "f:12" = whole folder)
    records.ts          — recordTitle() (title = display_name minus the date base), list previews
  api/                  — typed fetch wrappers (records, tags, settings, stats, projects, contacts…)
```

Design reference: `docs/redesign-B.html` (static mockup of every screen). Fonts are self-hosted via
`@fontsource-variable/*` (no external requests). Folder tag filters are OR-only: `/api/records` cannot AND
whole folders, so "All" is disabled when a folder token is present (`canUseAllMode` in `lib/tags.ts`).
People filters (`contacts=1,2`, store `contactFilter`) are always AND, among themselves and with the tags.

## Key architectural patterns

### Settings system
Runtime config lives in two places that mirror each other:
1. `process.env` — source of truth at runtime
2. `settings` DB table — persisted across restarts

At boot (`index.ts`), DB values are loaded into `process.env`. On PATCH `/api/settings`, both DB and `process.env` are updated simultaneously. The `ALLOWED_KEYS` set in `stats.ts` controls what can be mutated via API.

Keys that DB always overrides (even if env is set): `LLM_PROMPT`, `LLM_PROVIDER`, `GEMINI_MODEL`, `OPENAI_MODEL`.

### LLM provider switching
`backend/src/services/llm.ts` reads `process.env['LLM_PROVIDER']` at call time (not at startup), so switching provider via Settings takes effect on the next summarization without restart. The same `parseResponse()` and prompt logic is shared by both providers.

### Participants in the summary prompt
`buildPrompt()` in `llm.ts` puts a participants block before the template (so customised prompts get it
too): the owner (`OWNER_NAME` / `OWNER_ROLE`, Settings → You: implicit in every recording, never a
contact) plus the recording's `record_contacts`. Only name and role are sent, never email, phone or
notes. Project reports do not read contacts.

### Record status lifecycle
```
pending → transcribing → transcribed → processing → done
                                                  ↘ error
```
The summarizer poller picks up `transcribed` records. The transcription scheduler picks up `pending` records.

### File naming convention
Watcher only accepts filenames matching `/^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.(mp4|mkv)$/`. This is how `recorded_at` is derived — there is no other timestamp source.

### Sidecar JSON (from AudioProbe)
After inserting a record, `processFile` reads `<base>.json` next to the audio if present (contract:
`AudioProbe/SPEC.md`, "Consegna al vault"). `title` → `renameAudioFile()` (same as the UI rename, so
the file becomes `<base> <title>.mkv`); `tags` → matched case-insensitively, missing ones created
(lower-cased, like `/api/tags`); `participants` → contact matched by email, then name, else created,
linked in `record_contacts`. Tags and participants go in one synchronous transaction. Missing or
invalid JSON → warning in the log, audio imported anyway. The JSON is never deleted.

## Dev commands

```bash
# Backend (hot reload via tsx watch)
cd backend && npm run dev

# Frontend (Vite HMR on :5173, proxies /api → :3000)
cd frontend && npm run dev

# Production build
cd frontend && npm run build
cd backend && npm run build

# DB migrations
cd backend && npm run db:migrate

# Type-check backend
cd backend && npx tsc --noEmit

# Backend test (summary prompt)
cd backend && npm test
```

## Docker image and deploy

- `backend/Dockerfile` builds with the **repo root** as context. Stages 1-2 run on `$BUILDPLATFORM`
  (their output is platform-independent); only the final stage is built per target platform.
- Release = push a `vX.Y.Z` tag → `.github/workflows/docker-publish.yml` publishes
  `ghcr.io/canada87/audiovault:X.Y.Z` / `X.Y` / `X` / `latest` (amd64 + arm64). Manual runs
  (workflow_dispatch) publish only `:<branch>` and `:sha-…`, never `:latest`.
- `deploy/` is the self-contained full stack for someone else's machine (AudioVault + parakeet.cpp
  + model download), README in Italian. Keep it in sync when env vars or the STT API change.
- The root `docker-compose.yml` is app-only (external STT).

## Environment variables

All LLM-related vars can be changed at runtime via Settings UI — no restart needed.

| Variable | Default | Notes |
|---|---|---|
| `AUDIO_DIR` | — | Required for watcher |
| `STT_API_URL` | — | Scriberr endpoint |
| `LLM_PROVIDER` | `gemini` | `gemini` or `openai` |
| `GEMINI_API_KEY` | — | Required if provider=gemini |
| `GEMINI_MODEL` | `gemini-2.5-flash` | |
| `OPENAI_API_KEY` | — | Required if provider=openai |
| `OPENAI_MODEL` | `gpt-4o` | |
| `LLM_DAILY_LIMIT` | `5` | Enforced via dailyLimits table |
| `LLM_PROMPT` | — | Set by Settings UI, overrides file |
| `OWNER_NAME`, `OWNER_ROLE` | — | Who records; set in Settings → You |
| `LLM_PROMPT_FILE` | — | Path to .txt prompt template |
| `TRANSCRIPTION_CRON` | `0 4 * * *` | node-cron expression |
| `LLM_POLL_INTERVAL` | `30` | Minutes |
| `PORT` | `3000` | |
| `DB_PATH` | `./data/audiovault.db` | |
| `MCP_TOKEN` | — | Enables `/mcp` when set (min 16 chars); otherwise it answers 503 |

## Database schema (summary)

- `records` — core table: `id`, `original_name`, `display_name`, `recorded_at` (unix), `file_path`, `audio_deleted`, `transcription`, `summary`, `notes`, `status`, timestamps
- `tags` / `record_tags` — many-to-many tagging
- `contacts` / `project_contacts` — people; `project_contacts` are the ones added to a project by hand
- `record_contacts` — participants of a recording (sidecar JSON or record detail UI). A project's
  contacts = `project_contacts` ∪ participants of its `included` `project_records`, computed on read by
  `projectContactLinks()` in `services/projects.ts` (used by the contacts routes and MCP). Only manual
  links can be removed from a project; `GET /api/projects/:id/contacts` returns `manual` + `recordings`
- `project_folders` — single-level folders; `projects.folder_id` points to one (NULL = no folder, `ON DELETE SET NULL` so deleting a folder keeps its projects)
- `processingLog` — audit trail for transcription and summarization (scheduler vs manual, success vs error)
- `dailyLimits` — one row per UTC date, `llm_count` incremented per call
- `settings` — key/value pairs persisted from Settings UI

## Things to watch out for

- **Local run vs `.env`**: `index.ts` loads `.env` with `override: true`, so env vars set on the command
  line lose to `.env` (except `DB_PATH`, read when `db/index.ts` is imported). For a throwaway test run,
  start it from a folder without `.env`.
- **SQLite concurrency**: better-sqlite3 is synchronous. Avoid parallel writes from multiple async paths; the existing code sequences DB operations carefully.
- **`process.env` mutation**: settings are patched directly into `process.env` at runtime. This works in a single-process deployment (PM2 single instance, Docker single container). Do not assume env is immutable.
- **LLM_PROVIDER read at call time**: `generateSummary()` reads `process.env['LLM_PROVIDER']` on every call. Keep it that way — it's what enables runtime switching.
- **File paths**: `watcher.ts` normalizes all paths to forward slashes via `normalizePath()`. Always use normalized paths when querying `records.file_path`.
- **MCP server**: read-only and stateless (new server + transport per request, JSON replies). Keep tool output compact — listings must not carry bodies, long text goes through offset/`query` windows. Import `z` from `'zod/v3'` in `mcp/server.ts`: the root `'zod'` export makes `tsc` fail with TS2589 / run out of memory against the MCP SDK types. `pdfjs-dist` is ESM-only, hence the `dynamicImport` helper in `documentText.ts`.
- **Frontend `EDITABLE_KEYS`**: adding a new setting to the backend `ALLOWED_KEYS` set also requires adding it to `EDITABLE_KEYS` in `SettingsPage.tsx` for it to appear in the UI (its `section` picks the settings tab; none = "Other").
