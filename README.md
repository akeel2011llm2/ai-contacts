# AI Contacts

Local-first web app for your Google mobile contacts: sync them, search them, and
attach searchable notes. Includes AI answers over your own contacts, reverse
number lookup with optional Caller ID providers, duplicate detection, guarded
deletion, Excel/vCard export, and an installable PWA UI.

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
| GET | `/api/contacts/lookup?number=&provider=` | reverse number lookup; local saved-contact matches (plus an external result if an explicit Truecaller `provider` is passed) |
| GET | `/api/callerid/lookup?number=&provider=` | external Caller ID result for the selected Truecaller provider |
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
| GET | `/api/callerid/status` | identifier providers, connection state, current selection |
| POST | `/api/callerid/settings` | select provider `{provider: "local" \| "benojir" \| "truecallerjs"}` |
| POST | `/api/callerid/:provider/otp/request` | send a Truecaller login OTP `{phoneNumber}` |
| POST | `/api/callerid/:provider/otp/verify` | verify the OTP `{otp}` and store the session token |
| POST | `/api/callerid/:provider/logout` | forget the stored session token for that provider |
| GET | `/api/callerid/recent` | last 15 searched and last 15 viewed/dialed numbers for the current user |
| DELETE | `/api/callerid/recent` | clear recent lists: `?kind=searched` or `?kind=viewed` (omit to clear both) |
| POST | `/api/callerid/viewed` | record an explored or dialed number `{number, name?, contactId?, source}` |

## Caller ID providers

Searching a phone number in the contacts search box always returns matches from
your saved contacts and can also query an external Caller ID identifier. Pick
the identifier from the **Caller ID** panel shown for number searches, or from
**Account → Caller ID**. Each user connects their own account; credentials are
stored only in that user's private SQLite settings.

| Provider | Source | How it works |
|---|---|---|
| **My contacts** (default) | built in | Reverse lookup against your saved Google/synced contacts |
| **Truecaller Lite** (`benojir`) | [Benojir/Caller-ID](https://github.com/Benojir/Caller-ID) | OTP onboarding + direct Truecaller search endpoints copied from that Android app |
| **TruecallerJS** (`truecallerjs`) | [ni554n/truecallerjs_bot](https://github.com/ni554n/truecallerjs_bot) / [truecallerjs](https://www.npmjs.com/package/truecallerjs) | OTP login via the `truecallerjs@2.2.0` library used by that bot, plus onboarding completion for new accounts |

- Connect a provider in the **Caller ID** dialog with the phone number
  registered with Truecaller. Enter the OTP Truecaller sends you; the resulting
  installation token is saved for your user only and OTP codes are never stored.
- Optional server-wide fallback: set `TRUECALLER_INSTALLATION_ID` (or
  `CALLERID_BENOJIR_INSTALLATION_ID` / `CALLERID_TRUECALLERJS_INSTALLATION_ID`)
  to reuse a pre-existing installation token instead of connecting through the
  UI. `CALLERID_COUNTRY_CODE` (default `IN`) is the region assumed for numbers
  entered without a country code, and `CALLERID_PROVIDER` sets the initial
  default.
- External matches are cached in memory for 10 minutes per user/provider/number
  and the UI debounces external lookups (~700 ms) to reduce rate limiting.
- The **Recent** section is always shown on the main screen (desktop overview
  and mobile home, plus number-search views) with two tabs:
  - **Searched** — the last 15 numbers looked up (number, result, provider and
    time); click an entry to run the lookup again.
  - **Viewed** — the last 15 numbers explored (contact opened) or dialed (tap a
    `tel:` phone link), with the contact name and action shown; click an entry
    to look the number up. On first run after this feature shipped, existing
    search history seeds the Viewed list so prior numbers are not lost.
  Recent lists are stored per user in that user's private SQLite settings, are
  capped at 15 entries each, and each tab has its own Clear button. Both the
  Caller ID panel and the Recent card have a collapse button (chevron) that
  hides their contents to save space; the collapsed/expanded state is
  remembered per browser.
- These providers use Truecaller's **unofficial** mobile API (or open-source
  clients built on it). They are not affiliated with Truecaller, may be
  rate-limited or blocked, and can change without notice. Only use them with
  your own account and in line with applicable laws and privacy expectations.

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

Ask AI result lists support **Select** mode: tap **Select**, choose one or more
matches, then use the sticky bar to delete them through the same guarded
confirmation (typing `DELETE`) used elsewhere. Deleted matches disappear from
the result list immediately.

## Roadmap

- [x] M1 — Google sync + contacts UI
- [x] M2 — notes (local, searchable, push to Google)
- [x] M3 — AI: provider interface (Ollama / Gemini / OpenAI), embeddings,
      hybrid semantic + keyword search, "ask your contacts" chat
- [x] M4 — reverse number lookup, duplicate detection, quick actions polish, vCard export
