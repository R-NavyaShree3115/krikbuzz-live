# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over predictions
with a leaderboard, moderated fan chat, and "Ask the match" Q&A that can only answer from stored data.

**Live demo:** [add your link] · **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)

```mermaid
flowchart LR
    F["Fans<br/>React PWA"] <-- "REST + WebSocket" --> A["Node.js app<br/>API, hub, simulator"]
    A --> P[("PostgreSQL")]
    A <--> R[("Redis")]
    A -. "optional" .-> L["LLM"]
```

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | [demo fan email] | [demo fan password] |
| Admin | [demo admin email] | [demo admin password] |

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and roles | Done, tested locally |
| M2 Sequenced live feed and scorecard | Done, tested locally |
| M3 Realtime fan-out and replay | Done, tested locally |
| M4 Next-over predictions and leaderboard | Done, tested locally |
| M5 Chat, rate limit and moderation | Done; [tested / not tested] with a real AI key |
| M6 Commentary and Ask the match | Done; [tested / not tested] with a real AI key |
| M7 Mobile UI and accessibility basics | Done |
| G1 Two instances with Redis | Done, tested locally |
| G2 Innings summary | Done, tested locally |
| Bonus: voice Ask | Built; [tested / not tested] with a microphone |
| Bonus: offline scorecard | Built; [tested / not tested] on the live link |
| Bonus: wicket push | Built; [tested / not tested] with VAPID keys |

## AI usage log

| Where | What AI did | How it was checked |
|---|---|---|
| Original build | [which tool, and what it wrote] | [what you checked] |
| Fixes | Claude reworked Ask grounding, moderation, commentary checks, replay pacing, input limits, offline caching and the next-over rule | Automated tests |
| Match animation and deploy file | Claude wrote them | [what you checked] |
| Documentation | Claude wrote the architecture document and edited this README | [what you checked] |
| Inside the app | LLM for commentary, question classification, summaries and moderation | Server validation and rule fallbacks |

Scoring, sequence numbers and every number in an Ask answer come from server code, not from AI.

## Documentation

The project handbook is maintained in [`Docs/`](Docs/):

- [Product Requirements](Docs/PRD.MD) - goals, users, requirements, acceptance criteria, and success measures.
- [Architecture](ARCHITECTURE.md) - runtime topology, data model, protocols, transactions, and failure behavior.
- [Development Rules](Docs/RULES.MD) - implementation, API, database, security, testing, and review constraints.
- [Interface Design](Docs/DESIGN.MD) - layout, components, interaction states, motion, and accessibility.
- [Tasks](Docs/TASKS.MD) - completed work, verification, delivery phases, and implementation backlog.
- [Project Memory](Docs/MEMORY.MD) - durable decisions, recent changes, open questions, and handoff context.

**Stack:** Node 22 · Express · `ws` (plain WebSockets at `/ws`) · PostgreSQL · Redis (pub/sub + shared rate limits) · React + Vite.

> The contract requires a plain WebSocket endpoint (`/ws?matchId=&since=`), so the hub uses the `ws` library, not Socket.IO
> (Socket.IO speaks its own protocol and generic WebSocket test clients cannot connect to it).

## Run it

```bash
# everything: nginx -> 2 app instances -> Postgres + Redis   (http://localhost:8080)
docker compose up --build

# or locally (needs Postgres + Redis running)
cp .env.example .env     # then export the vars, or inline them below
cd client && npm ci && npm run build && cd ..
cd server && npm ci
CLIENT_DIR=../client/dist ADMIN_EMAIL=admin@krikbuzz.live ADMIN_PASSWORD=admin12345 \
  DATABASE_URL=postgres://postgres@localhost:5432/krikbuzz REDIS_URL=redis://localhost:6379 npm start
# dev with hot reload: `npm run dev` in server/ and `npm run dev` in client/ (Vite proxies /api and /ws)
```

The `demo` match starts on boot and loops forever (randomized 2-2.8 s between deliveries by default, 5-over innings, innings alternate).
Set `BALL_INTERVAL_MIN_MS` and `BALL_INTERVAL_MAX_MS` to change the inclusive delivery-gap range. Keep the maximum under `3000` to meet the one-ball-every-3-seconds requirement.
Docker Compose enables clearly labeled synthetic fans (`DEMO_ACTIVITY=true`) for sample chat and predictions; set it to `false`
to show only real users. Synthetic users are visibly marked `DEMO` in the UI.
To show an authorized HLS live feed, set `VITE_VIDEO_STREAM_URL` to its `.m3u8` URL before building. For Docker Compose,
put it in the project `.env`; for local Vite development, put it in `client/.env.local`. The stream host must allow CORS
from the app's origin. No video is bundled or supplied by this project.
The built-in animated match view acts out each simulated ball (runs, extras, boundaries, wickets) with the recorded score. Optionally set
`VITE_YOUTUBE_VIDEO_ID` to embed a video with permission to embed; YouTube footage is independent and cannot be synchronized
to this simulator's generated deliveries.
Admin login for `POST /api/matches/:id/simulate` is whatever you set in `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
Sign-up can only ever create `fan` accounts; the role is read from the database on every request, never from the token.

## API (contract)

| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` / `POST /api/auth/login` | `{token,user}`; `Authorization: Bearer <token>` |
| `GET /api/matches` · `GET /api/matches/:id` | list / detail (scoreboard, scorecard, innings summaries) |
| `GET /api/matches/:id/balls?since=<seq>` | `{balls:[...]}` every ball with `seq > since`. Also `?tail=N` (latest N) |
| `WS /ws?matchId=<id>&since=<seq>` | messages: `ball` (`type:"ball"`, increasing integer `seq`), `commentary`, `chat`, `over_result`, `leaderboard`, `innings_summary`, `match_result` |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | bucket `0-5` \| `6-10` \| `11+`; **`over` is 0-based** (over 0 = first over). 201 / 409 duplicate / 423 locked / 400 invalid |
| `GET /api/matches/:id/leaderboard` | `{leaderboard:[{rank,userId,name,points,predictions,correct}]}` |
| `GET\|POST /api/matches/:id/chat` | 201 / 429 (5 msgs per 10 s per user, `Retry-After`) / 422 (blocked by moderation) |
| `POST /api/matches/:id/ask` `{question}` | `{answer, source}`; `source` is `data` or `refusal` |
| `POST /api/matches/:id/simulate` | **admin only** (401 / 403 otherwise). `{balls:n}` bowls n now; `{action:"start"\|"stop"}` toggles autoplay |
| `POST /api/matches` | admin only; create a match `{id,title,overs,loop}` |
| `GET /api/matches/:id/innings/:n/summary` | AI innings summary with 3 highlights |

Ball JSON: `{type:"ball", seq, matchId, innings, over, ball, overLabel, legal, batter, bowler, runs, extras, extraType, totalRuns, wicket, wicketKind, score:{runs,wickets,overs,runRate,...}, commentary, ts}`.
`innings` increases forever in the looping demo (1 = first innings of game 1, 3 = first innings of game 2, ...); the UI shows 1st/2nd.

## How the hard parts work

**Reconnect without missing a ball.** Every delivery is stored with a per-match, gap-free `seq` (assigned inside a transaction
that holds a per-match advisory lock, so two writers can never collide). A client connects with `since=<last seq it saw>`.
The hub puts the socket in *catch-up* mode: live events are queued, stored balls with `seq > since` are streamed in order from Postgres,
then the queue is flushed (duplicates dropped by `seq`) and the socket flips to *live*. If a live ball ever arrives with a hole
before it (Redis hiccup, slow consumer) the connection drops back into catch-up and refills from the database. A 5 s reconciler
heals sockets that stayed behind, and sockets with >2 MB buffered are terminated so they reconnect and replay.

**Realtime fan-out.** After the ball transaction commits it is published first, before commentary or anything else. The message is serialised once and the same
string is written to every socket. Local delivery is direct; Redis `PUBLISH krik:m:<match>` carries it to other instances
(each instance ignores its own echo). In a local test with 50 clients, every ball arrived within 9 ms (`npm run loadtest` measures any deployment).

**Predictions.** Only the next over is open (the first one with no delivery yet; during an innings' last over that is over 1 of
the following innings), and it closes at that over's first delivery. Anything further ahead is rejected with 423. The check and insert run under the same advisory lock as
ball writes, so a prediction can never slip in after the over starts. One per fan per over (unique index). When an over completes
(6 legal balls or the innings ends) the same transaction scores it: 10 for the exact bucket, 3 for an adjacent bucket, else 0.
Predictions for overs that will never be bowled score 0. Then `over_result` and `leaderboard` events are broadcast.

**AI never invents stats.**
1. *Commentary* is generated from the single ball record only, off the critical path (the ball is already on the wire),
   with a 3 s timeout, bounded concurrency and a circuit breaker. Every number in the line must exist in the ball record,
   otherwise a deterministic template is used. `commentarySource` says which one you got.
2. *Ask the match* answers are always written by server code from stored deliveries. With `LLM_API_KEY` set, the LLM only
   maps unusual phrasing onto a fixed list of intents; its text and numbers are never shown. Other players, other matches,
   rules, history and predictions are refused. Without a key, common phrasings still work.
3. *Moderation*: normalising rules (leetspeak, spaced letters, repeats, English + Hindi abuse, threats) run first and block with 422; an LLM
   classifier is a second layer and fails open (rules still apply) if the provider is down.
4. *Innings summary* (G2): 3 highlights built from stats; the LLM may only reword, validated the same way.

**What breaks first at 100,000 fans?** These are estimates, not tested at that size. In order: (1) *open sockets per instance*: file descriptors and ~tens of KB of memory each, so run many
small instances behind a load balancer with sticky-less WS and raised `ulimit`; (2) *fan-out CPU*: spreading 100k writes per ball across instances should
keep this manageable, which is why messages are serialised once and compression is off; shard rooms and have Redis carry one message per instance, not per fan;
(3) *the reconnect storm*: a deploy drops everyone at once and `since` replays hit Postgres, so add random jitter to the client's backoff, cache the last
N balls in Redis and serve replay from memory; (4) *Postgres writes*: ball inserts are tiny (0.5/s) but chat and predictions scale with fans, so batch chat writes,
queue predictions through Redis streams, and read the leaderboard from a Redis sorted set; (5) *Redis pub/sub*: single channel per match is fine to ~100k msg/s, shard channels beyond that; (6) *LLM cost/latency*: already isolated (async,
bounded, breaker); cache `ask` answers per `seq`.

## Tests

```bash
cd server
npm run test:unit        # engine, scoring, moderation, limiter, grounding (no services needed)
createdb krikbuzz_test   # once; contract tests use TEST_DATABASE_URL (default postgres://postgres@localhost:5432/krikbuzz_test)
npm test                 # + contract tests: auth/roles, seq & since, WS replay ordering, 50 clients < 1 s,
                         #   predictions lock/score, chat 429/422, ask grounding, summaries, 2-instance Redis fan-out
npm run loadtest -- http://localhost:3000 100 6   # N-client latency report against any deployment
```

## Configuration

See `.env.example`. Key ones: `DATABASE_URL`, `JWT_SECRET` (required in production), `REDIS_URL`, `ADMIN_EMAIL`/`ADMIN_PASSWORD`,
`LLM_API_KEY` (+ `LLM_BASE_URL`/`LLM_MODEL`; Groq defaults to `openai/gpt-oss-20b`, or use an OpenAI-compatible provider),
`DEMO_ACTIVITY`,
`VAPID_*` for wicket push. `BALL_INTERVAL_MIN_MS` and `BALL_INTERVAL_MAX_MS` control the randomized simulator pace (defaults `2000` and `2800`); `VITE_VIDEO_STREAM_URL`
configures the optional HLS player; `VITE_YOUTUBE_VIDEO_ID` selects an optional YouTube embed.

## Bonus features

* **Wicket push notifications** — set `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`); the bell appears in the header.
* **Offline PWA** — service worker caches the shell and the last scorecard; an offline banner shows while disconnected.
* **Voice "Ask the match"** — mic button (Web Speech API) plus optional read-aloud.

## Deploy

`render.yaml` is a Render Blueprint (Docker web service + Postgres + Key Value). Use an always-on plan: the simulator lives in the web
process and the `demo` match must keep running. Exactly one instance simulates at a time (Postgres advisory-lock leader election); the rest just serve.