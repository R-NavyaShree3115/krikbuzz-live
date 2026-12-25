# Architecture

## 1. System Overview

Krikbuzz Live is an Nginx-fronted Node.js/Express application with a React/Vite client. PostgreSQL stores durable state and Redis distributes real-time events and shared rate limits.

```text
Browser
  | HTTP / REST
  | WebSocket /ws
  v
Nginx
  +--> App Instance 1
  +--> App Instance 2
         |       |
         |       +--> Redis (pub/sub, limits)
         +----------> PostgreSQL
```

## 2. Runtime Components

### Client

- React 19 single-page application.
- Vite builds static assets.
- `useMatchStream` owns REST bootstrapping and WebSocket reconnect state.
- `useAuth` stores a JWT in local storage and validates it with `/api/auth/me`.
- Match sections are tabs backed by `Tabs` and mobile bottom navigation.
- Service worker provides offline shell caching.

### Server

Primary modules:

- `index.js`: process startup and dependency wiring.
- `app.js`: Express routes, authentication, validation, moderation, and errors.
- `hub.js`: plain WebSocket rooms, replay, gap healing, and heartbeat.
- `bus.js`: Redis and local event fan-out abstraction.
- `matchService.js`: transactional match, ball, prediction, chat, and leaderboard persistence.
- `engine.js`: pure cricket simulation.
- `live.js`: autoplay and delivery scheduling.
- `commentary.js`: deterministic templates and bounded AI commentary.
- `ask.js`: grounded question intent and answer generation.
- `moderation.js`: local rules and optional LLM classification.
- `summary.js`: innings summary generation.
- `push.js`: VAPID push subscription handling.

### Data Stores

PostgreSQL tables include users, matches, balls, predictions, chat messages, innings summaries, and push subscriptions.

Redis provides pub/sub and shared rate-limit state. The service worker and browser cache cover client offline behavior.

## 3. Real-Time Delivery

1. The client loads match detail and the latest ball tail.
2. The client opens `/ws?matchId=<id>&since=<lastSeq>`.
3. The hub enters catch-up mode.
4. Stored balls are sent in sequence order.
5. Live events that arrive during catch-up are queued.
6. Queue entries are checked for gaps and duplicates.
7. The connection enters live mode.
8. A 5-second reconciler heals connections that remain behind.

The hub serializes shared payload once and sends the same string to every room participant. Redis broadcasts events to other app instances.

## 4. Sequence and Consistency

Ball writes use a PostgreSQL transaction and a per-match advisory lock based on `balls:<matchId>`.

Within the same transaction, the system:

- Reads the latest match state.
- Assigns the next sequence number.
- Inserts the ball.
- Scores completed-over predictions.
- Voids predictions in a completed innings.
- Updates match state and result.

Predictions use the same advisory lock. A prediction that arrives after the first delivery or after the over is otherwise closed is rejected.

## 5. AI and Grounding

### Commentary

Commentary is generated outside the delivery critical path. It is limited to one delivery and bounded by timeout and concurrency. Every number is validated against the source ball record; invalid output falls back to a template.

### Ask the Match

Ask maps questions to fixed, server-side intents. Answers derive from stored stats and recent balls. It refuses unrelated players, history, rules, predictions, or matches.

### Innings Summary

An innings summary uses stored statistics and a fixed highlight shape. Optional LLM text is reworded and validated.

### Moderation

Chat normalization and abuse rules run first. Optional LLM classification is a second layer and fails open only for provider errors while local rules remain active.

## 6. Deployment

Docker Compose runs PostgreSQL 16, Redis 7, two app containers, and Nginx.

- Nginx listens on port 8080.
- App instances share database and Redis state.
- Only the elected simulator leader advances the demo match.
- Sticky WebSocket sessions are not required because Redis carries cross-instance events.

## 7. Security

- JWT secret must be replaced in production.
- Passwords use bcrypt-compatible hashing.
- Protected routes require authentication and role checks.
- API bodies are validated with Zod.
- Helmet and CORS are enabled.
- Demo-only accounts use synthetic identities and visible DEMO badges.
- HLS and YouTube content are optional and must be configured securely.

## 8. Failure Behavior

| Failure | Behavior |
|---|---|
| WebSocket disconnect | Exponential backoff reconnect using the latest sequence |
| Redis unavailable | Server-side shared pub/sub or limits degrade according to process configuration |
| Postgres unavailable | API or boot operations fail and are retried or surfaced |
| LLM unavailable | Deterministic commentary, Ask, summary, or moderation fallbacks remain available |
| Network offline | Offline banner appears; cached scorecard shell remains visible |
| Slow WebSocket consumer | Buffer threshold terminates the socket so it reconnects and replays |

## 9. Source Map

| Concern | Primary files |
|---|---|
| Server startup | `server/src/index.js`, `server/src/config.js` |
| HTTP routes | `server/src/app.js` |
| Match and prediction writes | `server/src/matchService.js`, `server/src/predictionLogic.js` |
| Cricket state | `server/src/engine.js`, `server/src/stats.js` |
| WebSocket hub | `server/src/hub.js`, `server/src/bus.js` |
| Live simulator | `server/src/live.js`, `server/src/simulator.js` |
| Chat moderation | `server/src/moderation.js` |
| Grounded Ask | `server/src/ask.js`, `server/src/llm.js` |
| Client boot and stream | `client/src/useMatchStream.js`, `client/src/App.jsx` |
| Authentication | `client/src/useAuth.jsx`, `server/src/auth.js` |
| UI components | `client/src/ui.jsx`, `client/src/styles.css` |
| Database schema | `server/src/schema.sql` |
| Container topology | `docker-compose.yml`, `nginx.conf` |

## 10. REST Request Lifecycle

```text
Request
  -> Helmet/CORS/JSON limit
  -> Zod validation
  -> Authentication or optional authentication
  -> Shared/ad hoc rate limit
  -> Domain operation
  -> PostgreSQL/Redis
  -> JSON response
  -> Existing HttpError middleware on failure
```

Protected operations read roles from the database-backed user record rather than trusting a role in a request or token.

## 11. WebSocket Event Contract

| Event | Purpose |
|---|---|
| `ball` | Sequenced delivery and resulting score snapshot |
| `commentary` | AI or template commentary for a known sequence |
| `chat` | Moderated persisted fan message |
| `leaderboard` | Updated fan ranking |
| `over_result` | Completed-over scoring result |
| `innings_summary` | Completed innings summary |
| `match_result` | Final match outcome |

Clients must ignore unknown event types and never infer missing balls from commentary or chat events.

## 12. Data Model

```text
users
  id -> fan/admin identity and password hash

matches
  id -> title, teams, over limit, loop, status, simulator state

balls
  match_id + seq -> immutable sequenced deliveries
  innings + over_no -> cricket grouping

predictions
  match_id + user_id + innings + over_no -> unique prediction

chat_messages
  match_id + user_id -> persistent fan message

innings_summaries
  match_id + innings -> summary and source

push_subscriptions
  endpoint -> match and subscription payload
```

## 13. Transaction Boundaries

### Ball transaction

1. Acquire match advisory lock.
2. Read match state.
3. Assign sequence.
4. Insert ball.
5. Score completed-over predictions.
6. Resolve or void innings state.
7. Update match state/result.
8. Commit.
9. Publish in live bus.

### Chat transaction

1. Validate authentication and body.
2. Count shared rate limit.
3. Run moderation.
4. Insert chat message.
5. Publish to match bus.

### Prediction transaction

1. Acquire match advisory lock.
2. Verify match, innings, and over state.
3. Verify no first delivery exists.
4. Insert unique prediction.
5. Return success or conflict/lock error.

## 14. Scaling Strategy

The current architecture scales horizontally with shared PostgreSQL and Redis services.

Near-term scaling:

- Cache recent balls for replay.
- Move chat writes through bounded batching.
- Read leaderboard from Redis sorted sets.
- Queue AI work behind bounded workers.
- Cache grounded Ask answers until match sequence changes.
- Shard high-volume Redis channels by match or match range.

Scale limits:

- Open WebSockets consume file descriptors and memory.
- Redis pub/sub does not persist missed events.
- PostgreSQL remains the replay and consistency source.
- Reconnect storms amplify replay database reads.

## 15. Deployment Readiness

Required production controls:

- Strong `JWT_SECRET`.
- Strong admin credentials.
- Persistent PostgreSQL storage.
- Persistent Redis or a managed Redis service.
- Nginx WebSocket upgrade support.
- HTTPS for authentication, push, and voice APIs.
- Health checks that verify process readiness.
- Secret-backed HLS host policy and VAPID credentials.

## 16. Architecture Decision Records

### ADR-001: Plain WebSocket instead of Socket.IO

The contract requires generic WebSocket clients and a plain `/ws` protocol. `ws` is used as the server implementation.

### ADR-002: PostgreSQL as replay authority

Redis pub/sub is for fan-out, not durable replay. PostgreSQL holds every sequenced ball and is the gap-healing source.

### ADR-003: Advisory lock for ordering

The per-match advisory lock is the coordination mechanism for sequence assignment and prediction locking.

### ADR-004: Grounded AI

LLMs may classify intent or reword approved values, but server code controls answer construction and fact selection.

### ADR-005: Progressive UI enhancements

Voice, push, HLS, YouTube, and PWA features remain optional and must not prevent core match viewing.
