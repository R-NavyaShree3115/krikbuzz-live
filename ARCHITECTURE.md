# Krikbuzz Live: Architecture

A real-time cricket match centre. One simulator bowls balls, PostgreSQL records them, and a WebSocket hub pushes each one to every connected fan.

**Three promises the design keeps**

1. Every ball has a gap-free sequence number per match, so a fan can always ask for what they missed.
2. A ball is sent as soon as it is saved. AI work never delays it.
3. The AI never supplies a number to "Ask the match". Server code writes every answer from stored data.

## Contents

1. [System overview](#1-system-overview)
2. [Components](#2-components)
3. [Life of a ball](#3-life-of-a-ball)
4. [Reconnect and replay](#4-reconnect-and-replay)
5. [Predictions](#5-predictions)
6. [AI and grounding](#6-ai-and-grounding)
7. [Chat](#7-chat)
8. [Data model](#8-data-model)
9. [Interfaces](#9-interfaces)
10. [Security](#10-security)
11. [Failure behaviour](#11-failure-behaviour)
12. [Deployment](#12-deployment)
13. [Trade-offs](#13-trade-offs)
14. [Scaling to 100,000 fans](#14-scaling-to-100000-fans)

## 1. System overview

```mermaid
flowchart LR
    subgraph Client["Browser (React PWA)"]
        UI["Scoreboard, feed, predict,<br/>chat, leaderboard, ask"]
        SW["Service worker"]
    end

    subgraph App["App instance (Node.js), run 1 or more"]
        API["REST API<br/>Express"]
        HUB["WebSocket hub<br/>/ws"]
        SIM["Ball simulator<br/>one leader only"]
    end

    PG[("PostgreSQL<br/>source of truth")]
    RD[("Redis<br/>pub/sub, rate limits")]
    LLM["LLM provider<br/>(optional)"]

    UI -- "HTTP" --> API
    HUB -- "live events" --> UI
    SW -. "cached scorecard" .-> UI
    SIM --> PG
    API --> PG
    HUB -- "replay" --> PG
    API <--> RD
    HUB <--> RD
    API -. "moderation, ask" .-> LLM
    SIM -. "commentary, summaries" .-> LLM
```

| Layer | Technology |
|---|---|
| Client | React 19, Vite, service worker |
| Server | Node.js, Express 5, `ws` |
| Storage | PostgreSQL 16 |
| Fan-out and limits | Redis 7 (optional for a single instance) |
| AI | Any OpenAI-compatible endpoint; Groq by default (optional) |

## 2. Components

| File | Responsibility |
|---|---|
| `server/src/index.js` | Startup and wiring |
| `server/src/app.js` | HTTP routes, validation, rate limits, errors |
| `server/src/auth.js` | Password hashing, tokens, roles |
| `server/src/hub.js` | WebSocket rooms, replay, gap healing, heartbeat |
| `server/src/bus.js` | Local delivery plus Redis pub/sub |
| `server/src/simulator.js` | Leader election and ball timing |
| `server/src/engine.js` | Pure cricket rules, no input or output |
| `server/src/live.js` | Publishes a saved ball, then starts side tasks |
| `server/src/matchService.js` | Database transactions and reads |
| `server/src/stats.js`, `predictionLogic.js` | Scorecard statistics and prediction scoring |
| `server/src/ask.js` | "Ask the match" |
| `server/src/commentary.js`, `summary.js`, `llm.js` | AI text and the LLM client |
| `server/src/moderation.js`, `limiter.js` | Chat safety and rate limiting |
| `server/src/push.js` | Wicket push notifications |
| `client/src/useMatchStream.js` | Loading, live stream, reconnect |
| `client/src/pitch.js`, `VideoPlayer.jsx` | Animated match view |

## 3. Life of a ball

```mermaid
sequenceDiagram
    autonumber
    participant S as Simulator (leader)
    participant DB as PostgreSQL
    participant L as live.js
    participant R as Redis
    participant H as Hubs
    participant F as Fans
    participant AI as LLM

    S->>DB: BEGIN, lock this match
    S->>DB: save ball with next seq
    S->>DB: score the over if complete
    S->>DB: save match state, COMMIT
    S->>L: saved ball
    L->>H: deliver locally
    L->>R: PUBLISH krik:m:matchId
    R->>H: other instances
    H->>F: ball
    Note over L,F: The ball is already on its way. The rest runs afterwards.
    L->>AI: one line about this ball (3 s limit)
    AI-->>L: text, or a template is used
    L->>F: commentary
    L->>F: over_result and leaderboard (end of over)
    L->>F: innings_summary (end of innings)
```

**Simulator.** Every instance tries to take one PostgreSQL advisory lock. The winner bowls a ball every 2 to 2.8 seconds. If its connection drops, another instance takes over. The `demo` match loops forever.

## 4. Reconnect and replay

A client remembers the last `seq` it saw and reconnects with `/ws?matchId=demo&since=<seq>`.

```mermaid
sequenceDiagram
    participant F as Fan
    participant H as Hub
    participant DB as PostgreSQL

    Note over F: network lost after seq 40
    F->>H: connect with since=40
    H->>H: state = catch-up, queue live events
    H->>DB: balls where seq > 40
    DB-->>H: 41, 42, 43
    H-->>F: 41, 42, 43 in order
    H-->>F: queued events, duplicates dropped
    H->>H: state = live
    H-->>F: 44 onwards
```

```mermaid
stateDiagram-v2
    [*] --> CatchUp: connect
    CatchUp --> Live: stored balls and queue sent
    Live --> CatchUp: gap in seq
    Live --> CatchUp: reconciler finds it behind
    Live --> Closed: too slow or no heartbeat
    CatchUp --> Closed: disconnect
    Closed --> [*]
```

| Safeguard | Behaviour |
|---|---|
| Gap check | A live ball with `seq > last + 1` sends the socket back to catch-up |
| Reconciler | Every 5 s, heals sockets that stayed behind |
| Slow reader | More than 2 MB buffered closes the socket; the client replays on return |
| Long replay | Sent in batches of 500, waiting for each to drain |
| Server heartbeat | Ping every 25 s; silent sockets are closed |
| Client heartbeat | Ping every 15 s; 45 s of silence forces a reconnect |
| Client retry | Exponential backoff, capped at 8 s |

## 5. Predictions

Fans predict the runs in the **next over**: `0-5`, `6-10` or `11+`.

```mermaid
stateDiagram-v2
    [*] --> Open: over is next, no ball yet
    Open --> Locked: first delivery of the over
    Locked --> Scored: six legal balls, or innings ends
    Open --> Voided: innings ends before the over starts
    Scored --> [*]
    Voided --> [*]
```

| Rule | How it is enforced |
|---|---|
| Only the next over is open | `openOver` in `matchService.js`; anything else returns 423 |
| Locked once the over starts | Prediction and ball writes share one per-match advisory lock |
| One per fan per over | Unique key `(match_id, user_id, innings, over_no)`; returns 409 |
| Scoring | Exact bucket 10, adjacent bucket 3, otherwise 0; voided 0 |

## 6. AI and grounding

### Ask the match

```mermaid
flowchart TD
    Q["Fan's question"] --> S{"Do the built-in rules<br/>understand it?"}
    S -- yes --> C["Server code computes the answer<br/>from stored balls"]
    S -- no --> K{"LLM configured?"}
    K -- yes --> M["LLM picks one intent<br/>from a fixed list"]
    K -- no --> X["Polite refusal"]
    M -- "known intent" --> C
    M -- "none" --> X
    C --> A["Answer"]
```

The LLM's own words are never shown. Questions about other players, matches, history or the future are refused.

### Other AI uses

| Use | Guard | If the AI fails |
|---|---|---|
| Commentary | Sees one ball only; every number must appear in that ball's facts; 3 s limit; at most 4 at once | Template line |
| Innings summary | Exactly 3 highlights; numbers checked against the computed facts | Built from statistics |
| Moderation | Runs only after the rules pass | Rules alone decide |

Each use has its own circuit breaker: three failures pause it for 30 seconds without affecting the others.

## 7. Chat

```mermaid
flowchart LR
    P["POST chat"] --> A{"Signed in?"}
    A -- no --> E1["401"]
    A -- yes --> R{"Within 5 per 10 s?"}
    R -- no --> E2["429 + Retry-After"]
    R -- yes --> M{"Rules allow it?"}
    M -- no --> E3["422"]
    M -- yes --> L{"LLM flags it?"}
    L -- yes --> E3
    L -- "no or unavailable" --> S["Save, then broadcast"]
```

The rate limit is counted before moderation, so spam cannot run up AI calls.

## 8. Data model

```mermaid
erDiagram
    USERS ||--o{ PREDICTIONS : makes
    USERS ||--o{ CHAT_MESSAGES : writes
    MATCHES ||--o{ BALLS : has
    MATCHES ||--o{ PREDICTIONS : collects
    MATCHES ||--o{ CHAT_MESSAGES : hosts
    MATCHES ||--o{ INNINGS_SUMMARIES : produces
    MATCHES ||..o{ PUSH_SUBSCRIPTIONS : "alerts for"

    USERS {
        serial id PK
        text email UK
        text name
        text password_hash
        text role "fan or admin"
    }
    MATCHES {
        text id PK
        text title
        int overs_limit
        text status
        boolean loop
        boolean autoplay
        jsonb sim_state
        text result
    }
    BALLS {
        bigserial id PK
        text match_id FK
        int seq "unique per match"
        int innings
        int over_no
        boolean legal
        int total_runs
        boolean wicket
        jsonb score
        text commentary
    }
    PREDICTIONS {
        bigserial id PK
        text match_id FK
        int user_id FK
        int innings
        int over_no
        text bucket
        int points "empty until scored"
    }
    CHAT_MESSAGES {
        bigserial id PK
        text match_id FK
        int user_id FK
        text text
    }
    INNINGS_SUMMARIES {
        text match_id PK
        int innings PK
        jsonb summary
        text source
    }
    PUSH_SUBSCRIPTIONS {
        text endpoint PK
        text match_id
        jsonb sub
    }
```

The diagram shows the main columns; `server/src/schema.sql` is complete.

## 9. Interfaces

### REST

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup`, `/login` | Public | Returns token and user |
| `GET /api/auth/me` | Fan | Current user |
| `GET /api/matches`, `/:id` | Public | List and scorecard |
| `GET /api/matches/:id/balls?since=` | Public | Balls after `since` |
| `POST /api/matches/:id/predictions` | Fan | `{innings, over, bucket}`; `over` starts at 0 |
| `GET /api/matches/:id/predictions/mine` | Fan | Own predictions |
| `GET /api/matches/:id/leaderboard` | Public | Ranking |
| `GET /api/matches/:id/chat` | Public | History |
| `POST /api/matches/:id/chat` | Fan | Send a message |
| `POST /api/matches/:id/ask` | Public | `{question}` returns `{answer, source}` |
| `GET /api/matches/:id/innings/:n/summary` | Public | Innings highlights |
| `POST /api/matches`, `/:id/simulate` | Admin | Create a match, bowl or pause |
| `GET /api/push/key`, `POST /api/matches/:id/push` | Public | Wicket alerts |
| `GET /api/stats` | Public | Instance id and socket count |

### WebSocket events

| `type` | Sent when |
|---|---|
| `ball` | A delivery is saved (carries `seq` and score) |
| `commentary` | Text for a `seq` is ready |
| `chat` | A message passes moderation |
| `over_result` | An over is complete |
| `leaderboard` | Predictions were scored |
| `innings_summary` | An innings ends |
| `match_result` | A match that does not loop finishes |

Only `ball` events are replayed. After reconnecting, the client fetches chat, leaderboard and scorecard over REST.

## 10. Security

| Area | Measure |
|---|---|
| Passwords | bcrypt hashes |
| Sessions | Signed JWT (HS256), 7 days, stored in the browser |
| Roles | Read from the database on every request, never from the token; sign-up creates fans only |
| Input | Zod validation, 10 KB body limit |
| Rate limits | Sign-up and login 120 per minute per IP, chat 5 per 10 s, ask 20 per minute |
| Secrets | Environment variables only; `.env` is ignored by Git; production refuses to start without `JWT_SECRET` |
| Headers | Helmet |

Known limits: the content security policy is off, CORS accepts any origin, and the login limit is generous.

## 11. Failure behaviour

| Failure | What happens |
|---|---|
| Fan loses network | Reconnects with `since` and replays |
| Redis down | Local delivery continues, rate limits move to memory, the reconciler fills gaps from PostgreSQL |
| PostgreSQL down | Requests fail and no balls are bowled; `/api/health` does not check the database |
| LLM down or slow | Templates, built-in question rules and moderation rules |
| Leader instance dies | Another instance wins the lock |
| App offline in the browser | Service worker serves the app and the last saved scorecard |

## 12. Deployment

### Local (Docker Compose)

```mermaid
flowchart TB
    B["Browser"] -- "localhost:8080" --> N["Nginx"]
    N --> A1["app1 :3000"]
    N --> A2["app2 :3000"]
    A1 --> PG[("PostgreSQL 16")]
    A2 --> PG
    A1 <--> RD[("Redis 7")]
    A2 <--> RD
```

No sticky sessions are needed: replay comes from the database and live events cross instances through Redis.

### Hosted (Render)

`render.yaml` describes a Docker web service, a PostgreSQL database and a Key Value (Redis-compatible) store. The simulator runs inside the web process, so the service must stay awake.

## 13. Trade-offs

| Decision | Why | What it costs |
|---|---|---|
| Plain `ws`, not Socket.IO | The contract needs a standard WebSocket | Reconnect and replay are our own code |
| Replay from PostgreSQL | Redis pub/sub does not keep messages | Reconnect storms hit the database |
| One advisory lock per match | Gap-free `seq` and safe prediction locking | Writes for a match run one at a time |
| Server writes Ask answers | No invented statistics | Fewer kinds of question are answered |
| Rules before AI moderation | Instant, and works without a provider | Fixed lists miss new abuse |
| Fail open on AI moderation | Chat survives a provider outage | Some abuse may pass while it is down |
| Simulator inside the web process | One thing to deploy | The service cannot sleep |

## 14. Scaling to 100,000 fans

Expected order of failure, and the response. These are estimates, not load-test results at that size.

| Order | Bottleneck | Response |
|---|---|---|
| 1 | Open sockets and memory per instance | More instances behind a load balancer; raise file limits |
| 2 | CPU to write each ball to every socket | Already serialised once; spread fans across instances |
| 3 | Reconnect storm after a deploy | Add random jitter to backoff; cache recent balls in Redis |
| 4 | Chat and prediction writes | Batch writes; keep the leaderboard in a Redis sorted set |
| 5 | Redis pub/sub throughput | Shard channels |
| 6 | AI cost and latency | Cache Ask answers until the next ball |