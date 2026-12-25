# Product Requirements Document

## 1. Product Summary

Krikbuzz Live is a real-time cricket match centre for fans. It combines a live scorecard, ball-by-ball feed, over predictions, moderated fan chat, match-grounded AI Q&A, leaderboard, optional video, and push notifications.

## 2. Goals

- Deliver match updates to connected fans with no missed deliveries.
- Make fan participation immediate and understandable.
- Keep predictions fair by locking them before the relevant over starts.
- Prevent AI and moderation features from inventing match facts.
- Support desktop and mobile, including fixed mobile navigation.
- Preserve useful match data and a recent chat history after reconnects.

## 3. Users

### Fans

Fans can view matches, sign in, chat, react to messages, predict next-over runs, view the leaderboard, ask match questions, and enable optional push notifications.

### Administrators

Administrators can create matches and manually start, stop, or advance match simulation.

## 4. Core Experience

### Live Match View

- Show innings, runs, wickets, overs, run rate, chase information, batsmen, bowler, and last over.
- Replay the most recent balls and recover missed deliveries after reconnecting.
- Show innings summaries and final match results.
- Display connection status and offline state.

### Ball-by-Ball Feed

- Display deliveries newest first.
- Highlight boundaries and wickets.
- Show deterministic or AI-generated commentary tied to the ball.
- Indicate when commentary is still loading.

### Predictions

- Allow one prediction per fan for the currently open over.
- Offer buckets `0-5`, `6-10`, and `11+`.
- Lock predictions when the over starts.
- Score exact matches at 10 points and adjacent buckets at 3 points.
- Show personal prediction history and the leaderboard.

### Fan Chat

- Require authentication to post.
- Moderate messages before persistence.
- Stream new messages through WebSockets.
- Provide timestamps, one-tap cheer buttons, emoji reactions, reply-prefill, quick messages, and moderated composer validation.
- Clearly identify synthetic demo users.

Chat reactions are currently client-local UI feedback. The server contract does not persist individual emoji reactions.

### Ask the Match

- Answer from the match's stored ball data and scorecard only.
- Support quick suggestions and voice recognition where supported.
- Offer optional speech playback.
- Allow users to clear the conversation, copy an answer, and request a follow-up.
- Label whether an answer came from data, a refusal, or an error.

### Video

- Support an authorized HLS stream or a YouTube embed if configured.
- Fall back to the built-in animated pitch presentation.

## 5. Functional Requirements

| ID | Requirement |
|---|---|
| FR-1 | The system must expose match view, tail, chat, predictions, Ask, auth, and admin APIs documented in README.md. |
| FR-2 | A live delivery must be assigned a gap-free sequence number per match. |
| FR-3 | WebSocket clients must resume from `since` and recover gaps. |
| FR-4 | Chat must be limited to 280 characters and 5 messages per 10 seconds per authenticated fan. |
| FR-5 | Blocked chat messages must return HTTP 422. |
| FR-6 | Prediction submission must use the match advisory lock and reject started or closed overs. |
| FR-7 | The chat UI must preserve scroll position when already near the latest message and allow users to focus the input for replies. |
| FR-8 | Ask responses must reject questions outside recorded match data. |
| FR-9 | The app must show a connection banner and recover when network connectivity returns. |
| FR-10 | The UI must support keyboard navigation for match tabs and accessible status feedback. |

## 6. Non-Functional Requirements

- Plain WebSocket protocol at `/ws`; no Socket.IO dependency.
- Mobile-first layout with a bottom tab bar below 640px.
- No PII beyond account name and email in server records.
- JWT authentication for protected actions.
- Zod validation for API bodies and query values.
- PostgreSQL for durable state and Redis for pub/sub and shared limits.
- Nginx and two app instances for local distributed deployment.
- Reduced-motion support and accessible focus states.
- PWA shell caching and offline status messaging.

## 7. Success Measures

- No sequence gaps in normal WebSocket delivery or replay.
- One-ball delivery remains within the configured 2-3 second simulator cadence.
- Chat moderation blocks known harmful text before publishing.
- Ask the Match never reports values absent from match records.
- Production client build succeeds.
- Mobile and desktop match tabs remain reachable and operable.

## 8. Out of Scope

- Native mobile apps.
- Persistent chat reaction storage.
- Direct fan-to-fan private messages.
- Real-world cricket data ingestion.
- In-app video conferencing.
- Editing or deleting posted chat messages.

## 9. Future Work

- Persisted reactions and message threads.
- Typing presence and unread chat indicators.
- Rich emoji picker and media-safe reactions.
- Cached Ask answers keyed to match sequence.
- Redis-backed prediction and leaderboard scaling.
- Commentator or moderator roles.

## 10. Product Principles

1. **Live before perfect** - a delivery must reach the fan before secondary commentary or enrichment.
2. **Facts over fluency** - natural-language output may never replace the recorded cricket facts.
3. **Fast, understandable participation** - common actions require no navigation and stay under one tap.
4. **Fairness by construction** - prediction locking is enforced by the same transaction boundary as ball writes.
5. **Graceful degradation** - offline, provider, replay, and slow-consumer failures must remain understandable.
6. **One shared source of truth** - PostgreSQL determines match state, not a browser or individual app instance.

## 11. Detailed Functional Specifications

### Live match lifecycle

| State | User-visible behavior |
|---|---|
| Loading | Match shell or spinner is shown until initial REST data arrives. |
| Live | Connection indicator is green and deliveries append to the feed. |
| Reconnecting | Indicator warns that recovery is in progress. |
| Offline | Offline banner appears and the last available PWA state remains usable. |
| Innings end | Scoreboard, target, and summaries update; predictions for unbowled overs resolve. |
| Match end | Final result is shown and prediction submission closes. |

### Match identifiers and innings

- A match ID is the routing and persistence key.
- The simulator's innings number advances continuously.
- Odd innings represent the first team batting; even innings represent the second team batting.
- UI labels normalize continuous innings numbers to 1st or 2nd innings.
- Looping matches create additional innings cycles without changing the match ID.

### Chat rules

- Text is trimmed, limited to 280 characters, and validated by Zod.
- Only authenticated fans may post.
- Per-user chat limit is 5 messages within 10 seconds.
- HTTP 429 includes retry guidance.
- Moderation rejects unsafe content with HTTP 422.
- Successful messages are persisted and distributed through the live event bus.
- Synthetic users remain visibly marked with `DEMO`.

### Prediction rules

| Action | Rule |
|---|---|
| Open | The next not-yet-started over in the active innings. |
| Lock | Before or at the first delivery of that over. |
| Duplicate | One prediction per fan, match, innings, and over. |
| Exact result | 10 points. |
| Adjacent bucket | 3 points. |
| Other bucket | 0 points. |
| Unbowled over | 0 points when the innings closes. |

### Ask the Match rules

- Questions are limited to 300 characters.
- Answers are calculated from match data or denied as unsupported.
- The optional LLM can map phrasing to an approved intent; it cannot add answer text or numbers.
- Answers expose a source label so users understand the evidence level.
- Voice recognition and speech output are progressive enhancements.

## 12. Acceptance Criteria

| ID | Acceptance criterion |
|---|---|
| AC-01 | Initial REST and WebSocket state do not leave a visible sequence gap. |
| AC-02 | A reconnect at sequence `N` receives only stored balls after `N`, then live events in order. |
| AC-03 | A prediction submitted after the relevant over starts is rejected. |
| AC-04 | Duplicate fan predictions for the same over are rejected. |
| AC-05 | Known prohibited chat text is not persisted or broadcast. |
| AC-06 | Chat beyond the rate limit returns 429 and Retry-After behavior. |
| AC-07 | Ask refuses questions about outside matches or unsupported historical facts. |
| AC-08 | The same scorecard state is available after refreshing or reconnecting. |
| AC-09 | Mobile navigation remains usable while the chat log scrolls independently. |
| AC-10 | A keyboard user can select each tab and place focus in the panel. |
| AC-11 | Reduced-motion preference disables cosmetic animation. |
| AC-12 | The production client build completes without unresolved imports or compile errors. |

## 13. Performance and Reliability Targets

| Area | Target |
|---|---|
| Live REST boot | Resolve match detail and recent balls within normal local network conditions. |
| Delivery cadence | Delivery simulation between 2.0 and 2.8 seconds by default. |
| WebSocket replay | No duplicate or missing ball in catch-up or live fan-out. |
| Chat composer | Immediate local busy state; server errors surfaced within a request lifecycle. |
| AI commentary | Never block ball publication; fallback is template-based within scheduling bounds. |
| Reconnect | Jittered exponential retry from 500 ms up to 8 seconds. |
| Consumer buffer | Slow socket above 2 MB is terminated and allowed to replay. |

## 14. Observability and Support

- `/api/health` is the service liveness endpoint.
- `/api/stats` exposes instance ID and current WebSocket connection count.
- Server logs include API and commentary errors with service context.
- UI connection state exposes live, connecting, reconnecting, offline, and error conditions.
- Browser console logging must not expose auth tokens or PII.

## 15. Release Requirements

A release is ready when:

- [ ] Unit and contract suites pass.
- [ ] The Docker topology boots with both app instances.
- [ ] A WebSocket reconnect is verified from a known sequence.
- [ ] Prediction locking and scoring are verified.
- [ ] Chat moderation and limits are verified.
- [ ] Ask grounding cases pass.
- [ ] Production secrets are replaced.
- [ ] Client build and PWA assets are current.
