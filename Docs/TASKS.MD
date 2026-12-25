# Tasks

## Completed

- [x] Create Express API and WebSocket application.
- [x] Add PostgreSQL match, ball, chat, prediction, summary, and subscription persistence.
- [x] Add Redis pub/sub and shared limit support.
- [x] Implement gap-free ball sequence assignments.
- [x] Implement WebSocket catch-up and reconnect replay.
- [x] Implement live scoreboard and ball-by-ball feed.
- [x] Implement prediction locking and scoring.
- [x] Implement leaderboard.
- [x] Implement authentication and role checks.
- [x] Implement chat moderation and chat history.
- [x] Implement grounded Ask the Match.
- [x] Implement template and bounded AI commentary.
- [x] Implement innings summaries.
- [x] Implement push subscription support.
- [x] Implement PWA shell and offline indicator.
- [x] Implement optional HLS and YouTube video surfaces.
- [x] Add mobile bottom navigation.
- [x] Add chat timestamps.
- [x] Add chat quick messages.
- [x] Add one-tap chat cheers.
- [x] Add client-local chat emoji reactions.
- [x] Add chat reply-prefill behavior.
- [x] Add Ask clear, copy, and follow-up controls.
- [x] Add docs for product, architecture, rules, design, tasks, and memory.

## Verification

- [x] Client production build succeeds.
- [ ] Run complete server unit suite.
- [ ] Run complete contract and Redis suite.
- [ ] Run WebSocket load test.
- [ ] Run a browser smoke test for chat and Ask.
- [ ] Verify mobile layout at representative narrow widths.
- [ ] Verify keyboard navigation for every match tab.

## Next Priority

### Chat

- [ ] Persist emoji reactions and expose reaction counts.
- [ ] Add message deletion or moderation tools for authorized roles.
- [ ] Add typing presence and unread indicators.
- [ ] Replace demo chat seeding where real activity is unavailable.

### Match Experience

- [ ] Add user-facing over countdown or lock timer.
- [ ] Improve prediction result animation and notification.
- [ ] Add shareable match state links.
- [ ] Improve empty and reconnect states for new matches.

### AI and Data

- [ ] Cache Ask answers by question intent and match sequence.
- [ ] Expose commentary source consistently in feed metadata.
- [ ] Add stricter provider failure metrics and fallback reporting.
- [ ] Expand grounded Ask intents with test coverage.

### Operations

- [ ] Replace compose development secrets with enforced production validation.
- [ ] Add health/readiness details per dependency.
- [ ] Add Redis replay cache for reconnect storms.
- [ ] Add structured application metrics.

## Backlog

- [ ] Private fan messages.
- [ ] Rich emoji picker.
- [ ] Image or media chat.
- [ ] Club or team rooms.
- [ ] Real-world cricket data ingestion.
- [ ] Native mobile applications.

## Delivery Plan

### Phase 1 - Product Foundation

- [x] Establish match model and scoreboard.
- [x] Implement authentication and role boundaries.
- [x] Establish PostgreSQL schema and data access.
- [x] Establish Docker topology.

**Exit gate:** A match can be viewed and live deliveries persist across restart.

### Phase 2 - Engagement

- [x] Add chat.
- [x] Add predictions.
- [x] Add leaderboard.
- [x] Add Ask the Match.
- [x] Add interactive chat controls.

**Exit gate:** Signed-in fans can participate safely and predictions resolve.

### Phase 3 - Resilience

- [x] Add replay and reconnect behavior.
- [x] Add offline PWA shell.
- [x] Add optional AI fallbacks.
- [ ] Complete Redis replay cache.
- [ ] Complete dependency readiness checks.

**Exit gate:** Disconnect and provider failures do not corrupt match state.

### Phase 4 - Scale and Operations

- [ ] Cache replay state.
- [ ] Add metrics and structured logs.
- [ ] Queue or batch write-heavy interactions.
- [ ] Add production deployment automation.

**Exit gate:** Repeated reconnect and moderate fan load remain stable.

## Sprint-ready Task Breakdown

| Task | Area | Priority | Estimate | Dependencies | Verification |
|---|---|---|---|---|---|
| Persist chat reactions | Server + client | High | M | Schema migration | Toggle, refresh, reload |
| Add reaction counts | Server + client | High | M | Reaction persistence | Count and dedupe test |
| Implement over countdown | Client | Medium | S | Live match state | Lock behavior at boundary |
| Cache Ask answers | Server | Medium | M | Match sequence | Cache invalidation test |
| Add readiness endpoint | Server | Medium | S | DB and Redis checks | Docker unhealthy/ready test |
| Add replay cache | Server/Redis | High | L | Hub changes | Gap/reconnect test |
| Add message moderation log | Server | Medium | M | Admin role | 422 and audit test |
| Add browser smoke test | Client | High | M | Stable test environment | Core fan flow |

Estimate scale: S = small, M = medium, L = large.

## Test Matrix

| Feature | Unit | Contract | Browser | Load |
|---|---|---|---|---|
| Engine | Required | Required | Optional | No |
| Prediction lock | Required | Required | Required | Optional |
| Chat moderation | Required | Required | Required | Required |
| Ask grounding | Required | Required | Required | Optional |
| WebSocket replay | No | Required | Required | Required |
| Auth and roles | Required | Required | Required | No |
| PWA/offline | No | Optional | Required | No |
| Push | No | Optional | Required | No |

## Verification Commands

```bash
# Client
cd client
npm ci
npm run build

# Server unit tests
cd server
npm ci
npm run test:unit

# Contract tests
createdb krikbuzz_test
npm test

# WebSocket load
npm run loadtest -- http://localhost:8080 100 6
```

## Definition of Done

A task is complete only when:

- [ ] The behavior is implemented end-to-end.
- [ ] API and UI contract changes are documented.
- [ ] Focused tests cover the changed behavior.
- [ ] Existing behavior remains intact.
- [ ] The client build succeeds.
- [ ] Server unit tests pass for server changes.
- [ ] Contract tests pass for persistence or protocol changes.
- [ ] Documentation and memory files are current.
- [ ] No credentials or temporary debug data are introduced.
