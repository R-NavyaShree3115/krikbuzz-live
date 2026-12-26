# 🏏 Krikbuzz Live
 
**A real-time cricket match centre with AI.** Every ball is saved, sequenced and pushed to all connected fans. A fan who drops off the network catches up without missing one.
 
![Node](https://img.shields.io/badge/Node-22-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-ws-010101)
![Tests](https://img.shields.io/badge/tests-30%20passing-brightgreen)
 
**[▶ Live demo](https://krikbuzz-live-production-6efc83d6.up.railway.app/)** · [Health check](https://krikbuzz-live-production-6efc83d6.up.railway.app/api/health) · [Architecture](ARCHITECTURE.md)
 
---
 
## Screenshots
 
| Live score | Ball-by-ball feed | Predictions |
|:---:|:---:|:---:|
| <img src="Docs/screenshots/live.png" alt="Live score" width="260"> | <img src="Docs/screenshots/feed.png" alt="Ball-by-ball feed" width="260"> | <img src="Docs/screenshots/predict.png" alt="Predictions" width="260"> |
 
| Leaderboard | Fan chat | Ask the match |
|:---:|:---:|:---:|
| <img src="Docs/screenshots/leaderboard.png" alt="Leaderboard" width="260"> | <img src="Docs/screenshots/chat.png" alt="Fan chat" width="260"> | <img src="Docs/screenshots/ask.png" alt="Ask the match" width="260"> |
 
<sub>Captured from a local run with demo fans on and no AI key (template commentary).</sub>
 
## Try it in 60 seconds
 
1. Open the [live demo](https://krikbuzz-live-production-6efc83d6.up.railway.app/). The `demo` match is already running.
2. Sign up, then predict the runs in the next over (`0-5`, `6-10` or `11+`).
3. Send a chat message. Six quick messages will trigger the rate limit.
4. Ask *"Who is the top scorer?"*, then ask about a player who isn't in the match. The second question is refused, not guessed.
5. Turn your network off for 20 seconds, then on again. The missed balls replay in order.
 
## Features
 
| | |
|---|---|
| 📡 **Live scoreboard and feed** | Ball-by-ball over a plain WebSocket, with commentary and an animated match view |
| 🔁 **No missed balls** | Gap-free sequence numbers, `since=` replay and automatic gap healing |
| 🎯 **Predictions and leaderboard** | Next over only; locks at the first delivery; 10 / 3 / 0 points |
| 💬 **Moderated fan chat** | 5 messages per 10 s, English and Hindi abuse rules, optional LLM second pass |
| 🤖 **Ask the match** | Server code writes every answer from stored balls, so the AI cannot invent a stat |
| 📝 **Innings summaries** | Three highlights built from match statistics |
| 📱 **Mobile-first PWA** | Offline shell and last scorecard, voice questions, wicket push alerts |
 
## Architecture
 
```mermaid
flowchart LR
    F["Fans<br/>React PWA"] <-- "REST + WebSocket" --> A["Node.js app<br/>API · hub · simulator"]
    A --> P[("PostgreSQL<br/>source of truth")]
    A <--> R[("Redis<br/>pub/sub · rate limits")]
    A -. "optional" .-> L["LLM<br/>OpenAI-compatible"]
```
 
**Stack:** React 19 + Vite · Node 22 + Express 5 · `ws` · PostgreSQL 16 · Redis 7 · Docker
 
Full diagrams, data model and trade-offs are in [ARCHITECTURE.md](ARCHITECTURE.md).
 
## The hard parts
 
**Ordering.** Each ball is written in a transaction holding a per-match advisory lock, so `seq` stays gap-free even with several writers.
 
**Reconnect.** A client connects with `/ws?matchId=demo&since=<seq>`. Live events queue while stored balls stream from PostgreSQL, duplicates are dropped by `seq`, and the socket then goes live. A gap sends it back to catch-up.
 
**Speed.** A ball is broadcast as soon as it is committed. AI commentary runs afterwards, with a 3 s timeout and a circuit breaker.
 
**Fair predictions.** Predictions take the same lock as ball writes, so none can slip in after an over starts.
 
**Grounded AI.**
- *Commentary* may only use numbers found in that ball's record, otherwise a template is used.
- *Ask* uses the LLM only to map unusual phrasing onto fixed intents. Its text is never shown.
- *Moderation* runs rules first. If the provider is down, the rules still apply.
 
**Trade-off:** plain `ws` instead of Socket.IO, because the contract needs a standard WebSocket. Reconnect and replay are therefore our own code.
 
## Performance
 
| Test | Result |
|---|---|
| 500 WebSocket clients, 6 live balls | 3,000 deliveries, **p50 9 ms · p95 16 ms · max 18 ms** |
| Missed balls / gaps / duplicates | **0 / 0 / 0** |
 
Measured on one instance over localhost. This is not an internet latency or production capacity figure. Run it against any deployment:
 
```bash
cd server && npm run loadtest -- https://krikbuzz-live-production-6efc83d6.up.railway.app 100 6
```
 
## API
 
| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` · `POST /api/auth/login` | `{email,password,name}` / `{email,password}` → `{token,user}` |
| `GET /api/matches` · `GET /api/matches/:id` | List · scoreboard, scorecard, summaries |
| `GET /api/matches/:id/balls?since=<seq>` | Balls with `seq > since`; `?tail=N` for the latest |
| `WS /ws?matchId=<id>&since=<seq>` | `ball`, `commentary`, `chat`, `over_result`, `leaderboard`, `innings_summary`, `match_result` |
| `POST /api/matches/:id/predictions` | `{innings,over,bucket}`, `over` is 0-based. 201 / 400 / 409 / 423 |
| `GET /api/matches/:id/leaderboard` | Ranked fans |
| `GET` · `POST /api/matches/:id/chat` | 201 / 422 blocked / 429 rate limited |
| `POST /api/matches/:id/ask` | `{question}` → `{answer, source}`; `source` is `data` or `refusal` |
| `GET /api/matches/:id/innings/:n/summary` | Innings highlights |
| `POST /api/matches` · `POST /api/matches/:id/simulate` | Admin only (401 / 403) |
 
Protected routes use `Authorization: Bearer <token>`. Sign-up only creates `fan` accounts, and the role is read from the database on every request.
 
## Run locally
 
**With Docker** (Nginx → 2 app instances → PostgreSQL + Redis):
 
```bash
git clone https://github.com/R-NavyaShree3115/krikbuzz-live.git
cd krikbuzz-live
docker compose up --build      # http://localhost:8080
```
 
**Without Docker** (Node 22, PostgreSQL and Redis running):
 
```bash
createdb krikbuzz
cp .env.example .env           # set DATABASE_URL, JWT_SECRET, ADMIN_*
 
cd client && npm ci && npm run build
cd ../server && npm ci
CLIENT_DIR=../client/dist node --env-file=../.env src/index.js   # http://localhost:3000
```
 
For hot reload, run the server as above and `npm run dev` in `client/` (http://localhost:5173).
 
## Configuration
 
See [`.env.example`](.env.example). Never commit `.env`.
 
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `JWT_SECRET` | Required in production |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeds the admin account |
| `REDIS_URL` | Multi-instance fan-out and shared rate limits |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | AI provider (Groq by default) |
| `BALL_INTERVAL_MIN_MS` / `MAX_MS` | Ball pacing, default 2000–2800 |
| `DEMO_ACTIVITY` | Adds synthetic fans, labelled `Demo:` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Wicket push alerts |
 
## Test logins
 
| Role | Access |
|---|---|
| Fan | Sign up on the live demo with any email and a password of 8+ characters |
| Admin | Set through `ADMIN_EMAIL` / `ADMIN_PASSWORD`; not published, to protect the live demo |
 
## Tests
 
```bash
createdb krikbuzz_test
cd server
npm run test:unit                                  # engine, scoring, moderation, grounding
REDIS_URL=redis://localhost:6379 npm test          # adds API, WebSocket replay and 2-instance fan-out
```
 
All 30 tests passed with PostgreSQL 16 and Redis. Set `TEST_DATABASE_URL` if your database differs from `postgres://postgres@localhost:5432/krikbuzz_test`.
 
## Feature status
 
| Requirement | Status |
|---|---|
| M1 Auth and roles | ✅ Done |
| M2 Sequenced live feed and scorecard | ✅ Done |
| M3 Realtime fan-out and replay | ✅ Done |
| M4 Predictions and leaderboard | ✅ Done |
| M5 Chat, rate limit and moderation | ✅ Done (LLM layer needs an API key) |
| M6 Commentary and Ask the match | ✅ Done (AI commentary needs an API key; templates otherwise) |
| M7 Mobile UI and accessibility basics | ✅ Done |
| G1 Two instances with Redis | ✅ Done (Docker Compose setup) |
| G2 Innings summary | ✅ Done |
| Bonus: voice Ask, offline scorecard, wicket push | 🧪 Built; depends on browser support; push needs VAPID keys |
 
## Scaling to 100,000 fans
 
Estimates, not tested at that size:
 
1. **Sockets per instance:** more instances behind a load balancer.
2. **Reconnect storms:** backoff jitter and recent balls cached in Redis.
3. **Chat and prediction writes:** batching and a Redis sorted-set leaderboard.
4. **AI cost:** cache Ask answers until the next ball.
 
## Project structure
 
```
client/    React PWA (scoreboard, feed, predict, chat, ask)
server/    API, WebSocket hub, simulator, AI, tests, load test
Docs/      PRD, design, rules, tasks, project notes
```
 
## AI Tools & Usage Disclosure

AI tools were used as development assistants throughout the project.

| AI Tool | How it was used |
|---|---|
| Claude | Assisted with application implementation, debugging, code improvements, architecture documentation, and test preparation. |
| ChatGPT | Assisted with understanding requirements, planning implementation, debugging errors, reviewing code, and preparing technical explanations. |

### Developer Responsibility

- Reviewed and tested AI-assisted code before including it in the project.
- Verified API behavior, authentication, WebSocket communication, predictions, chat, and database operations.
- Used automated tests and Docker-based local testing to validate functionality.
- Reviewed the architecture and implementation to understand the decisions and trade-offs.
- Can explain the implementation, code flow, and design decisions during the technical walkthrough.

AI tools assisted development, but the final implementation, testing, verification, and understanding of the submitted project are the developer's responsibility.

Scoring, sequence numbers and every number in an Ask answer come from server code, not from AI.
 