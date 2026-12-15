# AI Contacts

Local-first web app for your Google mobile contacts: sync them, search them, and
attach searchable notes. Includes local AI search (semantic + conversational),
reverse number lookup, duplicate detection, and vCard export.

- **Server** — Node 20+ / Fastify / TypeScript / SQLite (local-first, one file)
- **Client** — React + Vite + Tailwind
- **Google** — People/Contacts API via OAuth 2.0 (PKCE)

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

- Everything lives in `data/contacts.sqlite` (contacts, notes, embeddings) and
  `data/google-token.json` (your OAuth token). Nothing is uploaded anywhere.
- Notes are stored locally. The optional **"Push to Google"** action writes
  your notes into Google's native biography field for that contact.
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
nomic-embed-text`) → **Gemini** → **OpenAI**. Magnitude has no embeddings
endpoint, so its embeddings come from Ollama's `nomic-embed-text`. Per-provider
model overrides: `MAGNITUDE_CHAT_MODEL`, `AI_CHAT_MODEL` / `AI_EMBED_MODEL`
(Ollama), `GEMINI_CHAT_MODEL` / `GEMINI_EMBED_MODEL`, `OPENAI_CHAT_MODEL` /
`OPENAI_EMBED_MODEL` — see `.env.example`.

## Roadmap

- [x] M1 — Google sync + contacts UI
- [x] M2 — notes (local, searchable, push to Google)
- [x] M3 — AI: provider interface (Ollama / Gemini / OpenAI), embeddings,
      hybrid semantic + keyword search, "ask your contacts" chat
- [x] M4 — reverse number lookup, duplicate detection, quick actions polish, vCard export
