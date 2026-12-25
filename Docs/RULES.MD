# Development Rules

## 1. Scope and Change Quality

- Make precise, complete changes that address the requested behavior.
- Preserve existing API contracts unless a change is explicitly required.
- Fix tightly coupled bugs but do not alter unrelated behavior.
- Update directly related documentation and tests.
- Use the existing React, Express, PostgreSQL, Redis, and WebSocket patterns.

## 2. File and Naming Conventions

- Use 2-space indentation in JavaScript and JSX.
- Prefer existing modules and helpers instead of duplicate logic.
- Keep React components in `client/src`.
- Keep server route logic in `server/src/app.js` and domain behavior in focused modules.
- Use descriptive function, constant, and component names.
- Use uppercase markdown filenames for project-level documents.

## 3. Client Rules

- Use functional React components and hooks.
- Preserve accessibility attributes on tabs, dialogs, forms, logs, and status regions.
- Use existing `ui.jsx` primitives where applicable.
- Keep network calls in `api.js` or the existing match/auth hooks.
- Handle loading, empty, offline, and error states.
- Keep chat scrolling stable: auto-scroll only when the reader was already near the latest message.
- Do not add server writes through UI-only features unless an API contract is also implemented.
- Test in both light and dark themes and on mobile widths.
- Avoid animation for users who enable reduced motion.

## 4. Server Rules

- Validate request bodies with Zod.
- Return errors through the existing `HttpError` mechanism.
- Require authentication with `requireAuth` and authorization with `requireRole`.
- Use `optionalAuth` only for endpoints that intentionally support anonymous users.
- Keep AI and external providers outside critical match transactions.
- Never publish unmoderated chat text.
- Keep chat and prediction limits server-side.
- Use parameterized SQL; never concatenate query values.
- Preserve sequence-gap guarantees.

## 5. Real-Time Rules

- Every ball must retain `matchId` and a strictly increasing `seq`.
- WebSocket replay must use `since`, not a client-side assumption.
- Live events can be queued during catch-up and must be deduplicated.
- A sequence gap must trigger catch-up from PostgreSQL.
- Do not introduce Socket.IO or a second WebSocket protocol.
- Serialize payload once per fan-out event where practical.

## 6. AI and Content Grounding

- AI commentary may use only facts from the target ball.
- Ask the Match may use fixed data-backed intents and recorded statistics.
- AI output must not introduce a player, number, event, or other match fact absent from the provided record.
- Moderation must remain deterministic for known harmful patterns.
- External provider failures must fall back safely.
- Do not send secrets or unrestricted application state to providers.

## 7. Security Rules

- Never commit credentials or production secrets.
- Do not accept roles from untrusted request bodies or JWT claims.
- Read authorization role from database-backed user state.
- Keep password validation and hashing server-side.
- Preserve the demo-only label for synthetic chat users.
- Require secure configuration for push, HLS, and production JWT secrets.

## 8. Testing Rules

- Run the smallest relevant test command before broader validation.
- Add focused tests for behavior changes rather than implementation-only assertions.
- Cover sequence replay, auth, moderation, prediction locks, and grounding when those areas change.
- Use existing Node test patterns and test helpers.
- Do not rely on external services for unit tests.

## 9. Documentation Rules

Keep these project documents in sync:

- `PRD.MD`: product behavior and success criteria.
- `ARCHITECTURE.MD`: runtime and data flow.
- `RULES.MD`: implementation constraints.
- `DESIGN.MD`: UI and interaction details.
- `TASKS.MD`: work items and verification state.
- `MEMORY.MD`: durable project decisions and known context.

## 10. Completion Checklist

Before completing a change:

- [ ] Requirements are implemented end-to-end.
- [ ] Existing behavior is preserved.
- [ ] Build or test suite passes.
- [ ] API validation and errors are consistent.
- [ ] UI states are accessible and responsive.
- [ ] Related docs are updated.
- [ ] No temporary files or secrets are added.

## 11. API Compatibility Rules

- Preserve existing route names and HTTP methods unless the PRD approves a contract change.
- Add fields without changing existing field types.
- Never silently remove a response field used by the client.
- Use existing HTTP statuses for authentication, authorization, validation, conflict, lock, and moderation failures.
- Record every API change in `PRD.MD` and `ARCHITECTURE.MD`.
- Keep public API examples synchronized with actual Zod schemas.
- Do not expose password hashes, JWT secrets, provider keys, or private subscription payloads.

## 12. Database Rules

- Use parameterized SQL for every runtime value.
- Use migrations or schema declarations for durable schema changes.
- Add indexes only for demonstrated read or join patterns.
- Preserve uniqueness constraints for match/innings/over predictions.
- Preserve the match advisory lock when sequence or prediction behavior changes.
- Never reset match state to hide a test or replay defect.
- Backfill and migration behavior must be deterministic.

## 13. WebSocket Change Rules

- Event payload changes must preserve generic WebSocket compatibility.
- Keep `seq` monotonic and gap-free for ball events.
- Duplicates must be harmless.
- Catch-up must remain authoritative to PostgreSQL.
- Redis loss must not become a permanent blind spot.
- Unknown events must be ignored by clients.
- Compression must remain disabled unless fan-out and payload size are re-measured.

## 14. AI and External Provider Rules

- External calls must have a timeout and bounded resource usage.
- AI commentary must remain outside the delivery transaction.
- AI output must be validated against its source facts.
- Ask the Match must not return provider-authored match facts.
- Provider outages must use existing deterministic fallbacks.
- Provider usage must be disabled by missing or invalid configuration.
- Prompts must contain the minimum facts needed for the request.

## 15. UI Change Rules

- Reuse existing CSS variables and components.
- Mobile layout must remain usable below 640px.
- Chat scroll behavior must not trap users in automatic scrolling.
- Live updates must not remove or reorder focused controls.
- Every icon-only button requires an accessible name.
- Status indicators require text or an equivalent accessible label.
- Preserve keyboard tab order and panel focus behavior.
- Test animation behavior under reduced-motion settings.

## 16. Data and Privacy Rules

- Store account email and name only for app functionality.
- Synthetic demo accounts must remain clearly distinguishable.
- Do not log authorization headers or JWT values.
- Do not copy real-world player or match data into prompts unless approved.
- Push subscription endpoints are sensitive operational data.
- Clipboard operations must handle unavailable or denied browser APIs.

## 17. Review Rules

Every review should check:

- [ ] Requirements traceability.
- [ ] Concurrency and locking correctness.
- [ ] Replay and reconnect behavior.
- [ ] API and UI error states.
- [ ] Authentication and authorization boundaries.
- [ ] Accessibility and mobile behavior.
- [ ] Content grounding and moderation.
- [ ] Secret handling and logs.
- [ ] Test and documentation updates.

## 18. Change Levels

| Level | Examples | Required validation |
|---|---|---|
| Trivial | Copy or comment only | Documentation review |
| UI | Styling or interaction state | Client build and browser smoke |
| Server | Route or domain behavior | Unit and focused contract tests |
| Protocol | WebSocket or API contract | Contract plus reconnect/load tests |
| Data | Schema or migration | Migration, contract, and recovery test |
| AI | Prompt or grounding behavior | Unit grounding plus provider failure test |

## 19. Incident and Recovery Rules

- Pause broad changes during active data-loss or replay investigations.
- Preserve sequence data before repairs.
- Do not create synthetic balls to fill a detected gap.
- Rebuild derived state from PostgreSQL where possible.
- Surface unresolved reconnect or replay errors instead of silently smoothing them.
- Record architectural or operational decisions in `MEMORY.MD`.

## 20. Final Sign-Off Checklist

The change is ready to merge or deploy when:

- [ ] PRD acceptance criteria are met.
- [ ] Architecture and source maps remain accurate.
- [ ] Design states remain responsive and accessible.
- [ ] TASKS verification evidence is current.
- [ ] MEMORY records new decisions or constraints.
- [ ] No documentation contradicts the implemented contract.
