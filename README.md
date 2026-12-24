# Crown Draft — Private Clash Royale-Style Draft Battles

A browser-based, real-time 1v1 private battle game inspired by Clash Royale's draft modes. Two friends can create a private room, share a code or invite link, draft or build decks, and fight a server-authoritative battle in seconds. Every card and mode is unlocked from the start. There are no accounts, levels, chests, trophies, or progression.

Fan-made tribute using original placeholder emoji/CSS art. Not affiliated with Supercell.

---

## Features

- **Real-time 1v1 private rooms** — 5-character room codes, shareable `?room=CODE` invite links, quick join, copy buttons.
- **Server-authoritative simulation** — the Node/Socket.IO server owns elixir, hands, damage, tower health, crowns, drafts, and match results. Clients send only intents (`handIndex`, `x`, `y`, `cardId`, `deck`) and receive full room snapshots.
- **Reconnection and disconnect handling** — a dropped player keeps their seat for a grace period. The battle pauses while a seat is disconnected. Valid resume tokens reclaim the seat on a new socket and unbind any stale socket so only one connection controls a team. After the grace period the remaining player wins by forfeit.
- **Room lifecycle** — rooms expire after 30 minutes (configurable), empty rooms close, and leaving a draft or deck builder frees the seat for a newcomer.
- **Seven game modes:**
  | Mode | Rules |
  | --- | --- |
  | **Triple Draft** | 8 rounds; each player gets independent 3-card offers and picks simultaneously. The opponent's card stays hidden until both lock in. |
  | **Mega Draft** | One shared 36-card pool, 16 picks in snake order (`A, B, B, A, A, B, B, A, ...`). No card can be taken twice. |
  | **Classic 1v1** | Build any 8-card deck from all 60 unlocked cards. Battle starts when both confirm. |
  | **Sudden Death Draft** | Triple Draft into sudden death: the first tower destroyed wins instantly. |
  | **Random Deck** | Instant balanced random 8-card decks; no draft. |
  | **Mirror Draft** | 8 alternating picks from 3 shared offers; each pick goes into both decks. |
  | **Double Elixir Draft** | Triple Draft with 2× elixir generation. |
- **Draft timers** — 30 seconds per Triple/Mirror round and 20 seconds per Mega pick; timeouts auto-pick a card for the player who has not chosen.
- **60 playable cards plus 6 hidden spawn tokens** in a data-driven card system (`shared/cards.ts`): troops, buildings, spells, tanks, swarms, spawners, splash, charges, inferno beams, death damage, zones, graveyard fields, rolling The Log, air/ground targeting, and tower-only targeting. Easy to add or tune cards by editing data.
- **Battle engine** (`shared/engine.ts`) — fixed 50 ms ticks, 18×32 tile arena, two lanes, river, two bridges, Princess and King Towers, tower activation, projectiles, pathing over bridges, deployment rules, forward deployment after an enemy Princess Tower falls, overtime, sudden death, and victory conditions.
- **Polished responsive UI** — main menu, lobby, draft boards (Triple, Mirror, Mega), deck builder, battle HUD, interactive arena, card hand with next-card preview, elixir bar, placement ghost, animations, canvas-free DOM/CSS rendering, and Victory/Defeat overlays with rematch voting.
- **Firebase-ready deployment** — Firebase Hosting config, Firestore rules/indexes, optional anonymous Auth, optional Firestore room mirror, Cloud Run Dockerfile and deploy script.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 7, plain CSS (no game framework; DOM/CSS keeps rendering fast, crisp, and responsive, and avoids a large canvas engine dependency).
- **Shared simulation:** deterministic TypeScript `BattleEngine` used by the server and unit tests.
- **Backend:** Node.js, Express 5, Socket.IO 4, `tsx` in dev, esbuild bundle for production.
- **Tests:** Vitest for engine and Socket.IO integration tests; `playwright-core` + an installed Chrome/Edge for the two-browser end-to-end test.
- **Firebase (optional pieces):** Firebase Hosting, Firestore rules/indexes, anonymous Auth via the Firebase JS SDK, and `firebase-admin` for the optional room mirror.

---

## Quick Start

Requirements: **Node.js 20 or newer** and npm.

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173**. The command starts:

- the authoritative game server on **http://127.0.0.1:8080** (`tsx watch server/index.ts`), and
- the Vite web client on **http://127.0.0.1:5173**, which proxies `/socket.io` and `/api` to port 8080.

To play with a friend on the same network or online, share the invite link/code from the lobby. Locally on one machine, open a second browser window or a private/incognito window and paste the invite link.

### Separate server command

```bash
npm run dev:server   # multiplayer server only (port 8080)
npm run dev:client   # Vite client only (expects the server on 8080)
```

### Production build locally

```bash
npm run build        # typecheck + Vite build to dist/ + esbuild server bundle to dist-server/
npm start            # runs dist-server/index.js on port 8080
```

`npm start` serves the built game itself when `dist/index.html` exists: the page at `/` and Socket.IO on the same origin. For a split deployment (Firebase Hosting page + separate game server), set `VITE_SERVER_URL` to the public server URL **before** `npm run build`. If it is empty, the browser connects to the same origin.

---

## How to Use

1. Enter a battle name and click **Create Private Room**.
2. Send the room code or invite link to a friend.
3. The friend opens the link (or uses **Join with Code**) and joins the same room instantly.
4. The host picks one of the 7 modes. Both click **Ready Up**.
5. Draft cards or build a deck. Both lock in and the battle starts.
6. Click a hand card (or press `1`–`4`), then click the arena to deploy or cast. Your half is marked **YOUR SIDE** in the arena (bottom for the blue host, top for the red guest).
7. When the match ends, both players see the result and may **Rematch** (returns both to the lobby with the same mode) or start a **New Room**.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run game server and Vite client together. |
| `npm run dev:server` | Run the Socket.IO server with auto-reload. |
| `npm run dev:client` | Run the Vite client. |
| `npm run build` | Typecheck, build the frontend, and bundle the server. |
| `npm run build:client` / `npm run build:server` | Build one side only. |
| `npm start` | Run the bundled production server. |
| `npm run typecheck` | Run `tsc --noEmit`. |
| `npm test` | Run all Vitest engine and server integration tests. |
| `npm run test:e2e` | Run the real two-browser multiplayer test (see below). |
| `npm run preview` | Preview the built frontend with Vite on port 4173 (proxies to the game server on port 8080, so run `npm run dev:server` or `npm start` alongside it). |

---

## Project Structure

```
shared/
  types.ts          Shared network, draft, card, and battle types; mode definitions
  cards.ts          Data-driven card library (60 cards + hidden spawn tokens)
  engine.ts         Deterministic authoritative BattleEngine and arena rules
server/
  index.ts          Entrypoint, env loading, timers, optional Firestore mirror
  app.ts            Express + Socket.IO event handlers, rooms, tick loop, E2E hook
  GameRoom.ts       Lobby/draft/deck/battle/result state machine per room
  firebaseSync.ts   Optional debounced Firestore room summary mirror
src/
  App.tsx           Client session, socket lifecycle, invite links, routing by phase
  components/       Menu, Lobby, Draft, DeckBuilder, Arena, Battle, CardTile
  lib/              Socket client, session storage, hooks, optional Firebase Auth
  styles/           Base, menu, lobby, draft, deck builder, battle CSS
tests/
  engine.test.ts    Elixir, deployment, targeting, spells, spawners, towers, win rules
  server.test.ts    Socket.IO integration: rooms, isolation, drafts, sync, disconnect, resume, rematch
scripts/
  e2e.mjs           Real Chrome/Edge two-context multiplayer end-to-end test
  deploy-cloud-run.sh
firebase.json / firestore.rules / firestore.indexes.json / .firebaserc.example
Dockerfile / .dockerignore / render.yaml / .env.example
```

### Card data model

Each card in `shared/cards.ts` defines `id`, `name`, `cost`, `hp`, `damage`, `hitSpeed`, `speed`, `range`, `sight`, `target`, `count`, `radius`, and optional abilities: `splash`, `projectileSpeed`, `flying`, `charge`, `inferno`, `spawn`, `deathSpawn`, `deathDamage`, `deployDamage`, `composition`, `jumpRiver`, `explodeOnAttack`, and `spell` (radius, tower factor, delay, stun, knockback, zone, graveyard, roll). Add a card by adding one object; `LIBRARY` and `MEGA` pool/random decks pick it up automatically. `MEGA_POOL_SIZE` is 36 and `MEGA_SEQUENCE` defines snake order.

### Multiplayer protocol (Socket.IO)

Client → server events (all use acknowledgements):

| Event | Payload | Notes |
| --- | --- | --- |
| `room:create` | `{ name }` | Returns `{ code, playerId, token, team, state }`. |
| `room:join` | `{ code, name }` | Fails with `ROOM_NOT_FOUND` / `ROOM_FULL` / `ROOM_IN_PROGRESS`. |
| `room:resume` | `{ code, playerId, token }` | Reclaims a seat after reload/disconnect; invalidates a stale socket. |
| `room:setMode` | `{ mode }` | Host only. |
| `room:ready` | `{ ready }` | Both ready starts the draft, deck builder, or random battle. |
| `room:draftPick` | `{ cardId }` | Validated against offers/pool/turn. |
| `room:submitDeck` | `{ deck }` | 8 unique visible cards. |
| `room:play` | `{ handIndex, x, y }` | Team comes from the bound socket, never from the payload. |
| `room:rematch` | `{}` | Both votes return the room to the lobby. |
| `room:leave` | `{}` | Leaves the room; concedes a live battle. |

Server → client: `room:state` (sanitized public room state, different per seat), `room:closed`, plus acknowledgements with `{ ok, data }` or `{ ok: false, error: { code, message } }`.

Session data is stored in `sessionStorage` (`crown-draft-session-v1`); the battle name is stored in `localStorage`. Resume tokens are never exposed in public room state or Firestore.

---

## Testing

### Automated tests

```bash
npm test          # Vitest: engine + Socket.IO integration suites
npm run typecheck
npm run build
```

`tests/engine.test.ts` covers the card library and spawn references, elixir generation/cap/double elixir, hand cycling, elixir spending, deployment validation, forward deployment, bridge pathing, tower targeting, health/damage, splash, projectiles, spells (Fireball, Arrows, Zap, The Log, Poison, Graveyard, Earthquake, Lightning, Rocket), buildings and spawner tokens, tower destruction, King Tower activation, overtime, sudden death, and victory conditions.

`tests/server.test.ts` starts real Socket.IO servers on ephemeral ports and checks room creation/joining, capacity, private match isolation, unknown/wrong tokens, room expiry, Triple Draft lock-in hiding and deck building, Mega Draft snake order and shared pool, Classic deck validation, Mirror Draft, auto-pick timeouts with Double Elixir, server-authoritative play validation, synchronization of units/elixir/damage/towers/timers across two clients, disconnect pausing, reconnect resume, stale-socket takeover, forfeit after grace, result reveal, rematch into a new battle, and leaving during a draft.

### Two-browser end-to-end test

```bash
npm run test:e2e
```

`scripts/e2e.mjs`:

1. Starts its own game server and Vite client on free local ports with `E2E_TEST_HOOKS=true` and a short disconnect grace (or uses `E2E_BASE_URL` if you provide one).
2. Launches **two isolated browser contexts** (two separate sessions) using an installed Chrome/Edge (`CHROME_PATH` can override detection).
3. **Match 1 (Sudden Death Draft):** host creates a room → guest joins via the invite link → host selects Sudden Death → both ready → 8 synchronized Triple Draft rounds (verifying each side sees the other's offers and locked picks stay hidden) → both receive hands matching their drafted cards.
4. Verifies both clients show the same timer countdown, synchronized units after each player deploys, and consistent spent elixir.
5. Uses the **test-only** `POST /api/test/weaken-team` hook to set the opposing towers to 1 HP (damage still comes from real gameplay), then casts a drafted spell or lets troops destroy a weakened tower through the real UI. Verifies both clients see matching VICTORY/DEFEAT overlays.
6. Both vote Rematch → lobby → ready → fresh draft starts immediately → both leave to the menu.
7. **Match 2 (Classic 1v1):** new room → guest joins by code → host selects Classic → both build an 8-card deck in the UI → battle starts with the exact chosen hands → host deploys a Knight visible with the same unit ID on both clients → guest casts Fireball on a Princess Tower and both clients show HP `3052 → 2776`, with matching elixir and timer. Fails if the browser reports any page or console error.

Screenshots are saved to `test-results/e2e/` (ignored by git).

> **Warning:** `E2E_TEST_HOOKS=true` exposes `POST /api/test/weaken-team`, which can modify a live battle's tower HP. It exists only for automated testing. Never enable it in a public deployment.

---

## Environment Variables

Copy `.env.example` to `.env` for local runs. Vite loads `VITE_*` values from `.env`; the game server loads non-empty `KEY=VALUE` lines from `.env` only when the same variable is not already set in the shell. Existing shell variables always win.

| Variable | Side | Default | Description |
| --- | --- | --- | --- |
| `GAME_SERVER_PORT` | server | `8080` | Listen port for local runs. |
| `PORT` | server | — | Used only when `NODE_ENV=production` (Cloud Run sets this). |
| `NODE_ENV` | server | — | Set to `production` in containers; enables `PORT`. |
| `CLIENT_ORIGIN` | server | any origin | Comma-separated allowed browser origins for Socket.IO/CORS. Set to your Hosting origin in production. |
| `DISCONNECT_GRACE_MS` | server | `45000` | Time a disconnected seat is held before forfeit. |
| `ROOM_TTL_MS` | server | `1800000` | Room lifetime in milliseconds (default 30 minutes). |
| `PICK_TIMEOUT_MS` | server | `30000` | Draft round timeout for Triple/Mirror. |
| `POOL_PICK_TIMEOUT_MS` | server | `20000` | Mega Draft pick timeout. |
| `FIREBASE_ROOM_SYNC` | server | `false` | Enables the optional Firestore room summary mirror (needs ADC). |
| `FIREBASE_PROJECT_ID` | server | auto | Optional project id for the Firestore mirror (falls back to `GCLOUD_PROJECT`). |
| `E2E_TEST_HOOKS` | server | `false` | Test-only tower weakening endpoint. Never enable in production. |
| `VITE_SERVER_URL` | client | empty | Public game server URL baked at build time. Empty = same origin (Vite proxy in dev). |
| `VITE_PROXY_TARGET` | Vite dev | `http://127.0.0.1:8080` | Dev proxy target. |
| `VITE_FIREBASE_API_KEY` / `VITE_FIREBASE_AUTH_DOMAIN` / `VITE_FIREBASE_PROJECT_ID` / `VITE_FIREBASE_APP_ID` | client | empty | Optional public Firebase web config for anonymous Auth only. No secret keys belong in the frontend. |

---

## Deploy Online

The `Dockerfile` builds the whole game into one image: React client to `dist/`, Socket.IO server to `dist-server/`. When `dist/index.html` exists the server serves the client itself, so one service gives one public HTTPS URL and same-origin WebSockets.

### Render (one Docker web service)

1. Put this folder in a GitHub repo. A public repo works with Blueprints without extra GitHub permissions.
2. In the Render Dashboard choose **New → Blueprint** and pick the repo. Render reads `render.yaml` and creates a Docker web service named `crown-draft` with health check `/health`.
   - Manual alternative: **New → Web Service**, runtime **Docker**, Dockerfile `./Dockerfile`, health check `/health`.
3. Wait for the build and open `https://<service-name>.onrender.com`.

Notes:

- **Keep one instance.** Rooms live in one server process's memory.
- `render.yaml` uses `plan: free`. Render's free plan sleeps after 15 minutes without traffic, which ends open rooms; the first visitor then waits for a cold start. Change to `plan: starter` for an always-on service.
- No environment variables are needed for same-origin play. The image sets `NODE_ENV=production`, and the server honors Render's `PORT`.
- Never set `E2E_TEST_HOOKS=true` on a public service.

---

## Firebase Deployment — step by step

Firebase Hosting is a static CDN and cuts each request at 60 seconds. It does not reliably pass WebSocket upgrades to Cloud Run. For this game there are two working designs:

- **Path A — Cloud Run only (simplest).** One Cloud Run service runs the full game and serves the page. You get a `https://...run.app` URL. You still use your Firebase/Google Cloud project, but you do not need Firebase Hosting.
- **Path B — Firebase Hosting page + Cloud Run game server.** Firebase Hosting serves the `web.app` address and static files. After loading that page, the browser opens Socket.IO **directly** to the Cloud Run URL (baked in with `VITE_SERVER_URL`). Do **not** add a Hosting rewrite for `/socket.io`.

```
Path A:  Browser ──HTTPS/WSS──▶ Cloud Run (page + Socket.IO, one service)
Path B:  Browser ──HTTPS──▶ Firebase Hosting (static page)
             └────WSS─────▶ Cloud Run (Socket.IO + /api, direct URL)
```

### 0. Before you deploy

- You need a Google account and a Firebase/Google Cloud project on the **Blaze (pay-as-you-go)** plan. Cloud Run, Cloud Build, and Artifact Registry charge that project; small private games usually stay within free allowances.
- Install the **Google Cloud SDK (`gcloud`)**: https://cloud.google.com/sdk/docs/install
- Install the **Firebase CLI**: `npm install -g firebase-tools`
- Sign in and pick your project. In Git Bash, macOS, or Linux:

```bash
gcloud auth login
gcloud config set project PROJECT_ID
firebase login
cp .firebaserc.example .firebaserc   # then edit the project id inside
```

  On Windows PowerShell: `Copy-Item .firebaserc.example .firebaserc`, then edit the file.

- Enable the APIs once:

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firebasehosting.googleapis.com --project PROJECT_ID
```

  If you want the optional Firestore room mirror, also add `firestore.googleapis.com`.

- Create the project in the Firebase console first if it does not exist. Add Firebase to the existing Google Cloud project if needed.

### Path A — full game on Cloud Run (recommended for the fastest launch)

From this project folder:

```bash
PROJECT_ID=your-project-id bash scripts/deploy-cloud-run.sh
```

Or without the script:

```bash
gcloud run deploy crown-draft --source . --project PROJECT_ID --region us-central1 \
  --allow-unauthenticated --port 8080 \
  --min-instances 0 --max-instances 1 --concurrency 200 --timeout 3600
```

Open the printed `https://...run.app` URL. That URL serves the game and handles Socket.IO. Share it, or its `?room=CODE` invite links, with friends. No CORS setup is needed because page and server share one origin.

- Keep `--max-instances 1`. Rooms exist in one process's memory.
- `--min-instances 0` is cheapest; the first visit after idle has a cold start. Use `1` for instant joins (costs more).
- `--timeout 3600` keeps long WebSocket connections alive up to one hour. Socket.IO reconnects automatically.
- On Windows, run the commands in Git Bash, or run `PROJECT_ID=... bash scripts/deploy-cloud-run.sh` from Git Bash.

### Path B — Firebase Hosting page + Cloud Run game server

**B1. Deploy the server to Cloud Run.** Create `cloudrun-env.yaml` in this folder (no secrets in it):

```yaml
NODE_ENV: production
CLIENT_ORIGIN: "https://PROJECT_ID.web.app,https://PROJECT_ID.firebaseapp.com"
```

Replace `PROJECT_ID` in the origins. Keep the quotes. No trailing slash after an origin. Then deploy:

```bash
gcloud run deploy crown-draft-server --source . --project PROJECT_ID --region us-central1 \
  --allow-unauthenticated --port 8080 \
  --min-instances 0 --max-instances 1 --concurrency 200 --timeout 3600 \
  --env-vars-file cloudrun-env.yaml
```

Copy the service URL that the command prints (or read it again):

```bash
gcloud run services describe crown-draft-server --project PROJECT_ID --region us-central1 --format='value(status.url)'
```

**B2. Build the frontend with that server URL baked in.**

Git Bash, macOS, Linux:

```bash
VITE_SERVER_URL=https://YOUR-SERVICE-URL.a.run.app npm run build
```

Windows PowerShell:

```powershell
$env:VITE_SERVER_URL="https://YOUR-SERVICE-URL.a.run.app"; npm run build
```

Use the real URL from B1, with no trailing slash. `npm run build` also runs the typecheck and builds the server again; that is normal.

**B3. Deploy Firebase Hosting.**

```bash
firebase deploy --only hosting --project PROJECT_ID
```

To deploy Firestore rules and indexes at the same time (optional):

```bash
firebase deploy --only hosting,firestore:rules,firestore:indexes --project PROJECT_ID
```

**B4. Check the live site.**

1. Open `https://PROJECT_ID.web.app`.
2. Create a room in one browser and join with the invite link in another browser or a private window.
3. In the browser developer tools, open **Network → WS**. The Socket.IO connection must go to `YOUR-SERVICE-URL.a.run.app`, not to the Hosting site.
4. If the connection fails, check that `CLIENT_ORIGIN` in `cloudrun-env.yaml` matches the Hosting origin exactly, then redeploy the Cloud Run service.

**B5. Custom domain (optional).** In the Firebase console open **Hosting → Add custom domain** and follow the DNS steps. After the domain is active, add `https://your-domain` to `CLIENT_ORIGIN` (comma-separated), then update the Cloud Run service with the same `--env-vars-file cloudrun-env.yaml` deploy command. A new frontend build is not needed unless the Cloud Run URL changes.

### Optional Firestore room mirror

The game never needs Firestore to run. If you want sanitized room summaries in Firestore:

1. Create a Firestore database in Native mode in the Firebase console.
2. Give the Cloud Run service account write access, for example `roles/datastore.user`. The default compute service account is `PROJECT_NUMBER-compute@developer.gserviceaccount.com`.
3. Add these lines to `cloudrun-env.yaml` and deploy again:
   ```yaml
   FIREBASE_ROOM_SYNC: "true"
   FIREBASE_PROJECT_ID: "PROJECT_ID"
   ```
4. Deploy the rules: `firebase deploy --only firestore:rules,firestore:indexes --project PROJECT_ID`.

The mirror writes only room code, mode, phase, host team, timestamps, and public player summaries. It never writes tokens, hands, or decks. See `firestore.rules`.

### Firebase and Cloud Run rules to remember

- Never set `E2E_TEST_HOOKS=true` on a public service. It is only for local tests.
- Keep `--max-instances 1` on Cloud Run and one instance on Render. Two instances would split rooms and break joining.
- Do not proxy `/socket.io` through Firebase Hosting. Connect the browser to Cloud Run directly.
- Do not put secret keys in `VITE_*` variables. Those values are public.
- If you later enable anonymous Firebase Auth, add the public web config values from the Firebase console to `.env` / your build environment as `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. It is optional.

---

## Architecture Notes and Limits

- **In-memory registry:** rooms are stored in the Node process. They expire automatically after `ROOM_TTL_MS` and on empty rooms. A server restart ends live rooms; players get a "room no longer available" message and return to the menu.
- **Server authority:** clients cannot pick their team; the server binds a socket to a seat. Every play validates turn/seat, elixir (floored), card ownership, placement (bounds, river, half, tower/building footprints, forward deployment only into an opened lane), and battle end state. All damage, healing, targeting, crown updates, and timers run in `BattleEngine`.
- **Clock handling:** the server steps the engine by wall-clock delta between ticks (clamped for stalls). Draft timers are computed from server deadlines; client countdowns are display only.
- **Battle pausing and grace:** when either seat is disconnected during a battle the server stops stepping the simulation until the player reconnects or the grace period expires. In lobby, deck-build, and draft phases the seat is held for the grace period, draft timers keep running, and if the player does not return the seat is freed and the remaining player goes back to the lobby.
- **Stale sockets:** resuming with a valid token on a new socket unbinds the old socket and notifies it. The old socket's actions fail with `NOT_IN_ROOM`.
- **Firestore mirror is additive:** the real-time match never waits for Firestore. Writes are debounced up to 5 seconds per room during battles.
- **Art:** all visuals are original CSS/emoji placeholders. No Clash Royale assets are bundled.
- **Mobile:** layouts include responsive breakpoints and touch-friendly card selection, but desktop browsers were the focus and the automated browser test runs at a desktop viewport (1440×1000).
- **Not implemented:** accounts/profiles, progression (intentionally absent), global matchmaking, spectators, chat, clans, or multiple simultaneous server instances.

---

## Verified During Development

The following checks were run locally on Windows with Node 23 and system Chrome:

- `npm run typecheck` — passed.
- `npm test` — 25 engine tests and 11 Socket.IO integration tests passed.
- `npm run build` — client and server builds passed.
- `npm run test:e2e` — passed with two isolated Chrome contexts; screenshots were reviewed for the menu, lobby, Triple Draft, battle HUD/arena, result overlays, and Classic deck builder. Testing exposed and fixed two real bugs: missing hidden `goblin` / `spear_goblin` spawn tokens (which broke Goblin Hut and Goblin Gang) and the red player seeing the wrong "YOUR SIDE" arena labels.
- The single-service production server (`NODE_ENV=production` with `PORT`) served the built client and passed the same two-browser E2E test through `E2E_BASE_URL`.
- Docker image building and cloud deployment (Render, Cloud Run, Firebase Hosting, Firestore) were **not executed** in the local test environment because Docker, the Firebase/Google Cloud CLIs, and cloud credentials were not available there. The configuration files, Dockerfile, rules, and deployment script are provided and ready to use.

---

## License / Disclaimer

Fan-made, non-commercial tribute project for learning and private play. Clash Royale is a trademark of Supercell. This project is not affiliated with, endorsed by, or sponsored by Supercell, and it ships no Supercell assets.
