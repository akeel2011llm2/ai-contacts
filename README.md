# AI Contacts

Local-first web app for your Google mobile contacts: sync them, search them, and
attach searchable notes. Includes AI answers over your own contacts, reverse
number lookup, duplicate detection, guarded deletion, Excel/vCard export, and an
installable PWA UI.

- **Server** — Node 20+ / Fastify / TypeScript / SQLite (per-user DB)
- **Client** — React + Vite + Paper UI Kit (hand-written CSS)
- **Google** — People/Contacts API via OAuth 2.0 (PKCE)
- **AI** — Cloudflare Workers AI (default), Ollama, Magnitude, Gemini or OpenAI

## Quick start (dev)

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- API:    http://localhost:8787/api/health

## One-time: Google OAuth setup

1. Go to https://console.cloud.google.com → create (or pick) a project.
2. Enable APIs: **People API** and **Contacts API**.
3. *OAuth consent screen*: choose **External**, add your Google account as a
   **test user** (testing mode is fine for personal use).
4. *Credentials → Create credentials → OAuth client ID → Web application*
   - Authorized JavaScript origin: `http://localhost:5173`
   - Authorized redirect URI: `http://localhost:8787/api/auth/callback`
5. Copy the client ID + secret into `.env` (already created from `.env.example`):

   ```env
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

6. Restart `npm run dev`, open the app, click **Connect Google**, sign in, then
   **Sync contacts**.

## Production mode

```bash
npm run build
NODE_ENV=production npm start
# → http://localhost:8787 (server serves the built client)
```

## Data & privacy

- Each approved user gets a private SQLite DB and Google token. The owner uses
  `data/contacts.sqlite`; everyone else gets `data/users/<hash>/contacts.sqlite`.
  The shared approval registry lives in `data/app.sqlite`.
- Notes are stored privately. The optional **"Push to Google"** action writes
  your notes into Google's native biography field for that contact.
- Deleting a contact removes it locally and, when Google is connected, also
  removes it from Google Contacts so the next sync cannot bring it back.
  Deletes always require typing `DELETE` in the confirmation dialog.
- Delete `data/` to start completely fresh.

## API surface

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/auth/status` | configured / connected / email |
| GET | `/api/auth/url` | OAuth authorize URL |
| GET | `/api/auth/callback` | OAuth redirect target |
| POST | `/api/auth/disconnect` | clear stored token |
| GET | `/api/sync/status` | contact count, last sync time |
| POST | `/api/sync` | full sync from Google |
| GET | `/api/contacts?q=&limit=&offset=` | list + search |
| GET | `/api/contacts/lookup?number=` | reverse number lookup (partial/formatted numbers OK) |
| GET | `/api/contacts/vcard?ids=` | export all (or subset) as vCard |
| POST | `/api/contacts/xlsx` | export all, or `{ids}` (Ask AI results), as Excel |
| DELETE | `/api/contacts/:gId` | delete one contact (also in Google) |
| POST | `/api/contacts/delete` | bulk delete `{ids: [...]}` (also in Google) |
| GET | `/api/contacts/:gId` | contact + notes |
| GET | `/api/contacts/:gId/vcard` | export one contact as vCard |
| GET | `/api/duplicates` | groups sharing a phone number or email |
| GET/POST | `/api/contacts/:gId/notes` | list / create notes |
| PATCH/DELETE | `/api/notes/:id` | update / delete note |
| POST | `/api/contacts/:gId/notes/push` | push notes into Google biography |

## AI providers

`AI_PROVIDER=auto` (default) picks the first working provider: **Magnitude**
(local chat via `http://127.0.0.1:10100/inference/v1`, model =
`MAGNITUDE_CHAT_MODEL`) → **Ollama** (local, needs `ollama pull llama3.2
nomic-embed-text`) → **Cloudflare Workers AI** (cloud; the default for the
hosted app: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` + `@cf/baai/bge-m3`) →
**Gemini** → **OpenAI**. Magnitude has no embeddings endpoint, so its embeddings
come from Ollama's `nomic-embed-text`. Per-provider model overrides:
`MAGNITUDE_CHAT_MODEL`, `AI_CHAT_MODEL` / `AI_EMBED_MODEL` (Ollama),
`CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN`,
`GEMINI_CHAT_MODEL` / `GEMINI_EMBED_MODEL`, `OPENAI_CHAT_MODEL` /
`OPENAI_EMBED_MODEL` — see `.env.example`.

## Roadmap

- [x] M1 — Google sync + contacts UI
- [x] M2 — notes (local, searchable, push to Google)
- [x] M3 — AI: provider interface (Ollama / Gemini / OpenAI), embeddings,
      hybrid semantic + keyword search, "ask your contacts" chat
- [x] M4 — reverse number lookup, duplicate detection, quick actions polish, vCard export
