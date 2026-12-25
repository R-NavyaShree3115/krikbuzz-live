# Project Memory

## Durable Context

- The project is a full-stack real-time cricket match centre named Krikbuzz Live.
- The workspace root is not a Git repository.
- The server is Node/ESM with Express 5 and PostgreSQL.
- Redis is used for pub/sub and shared limit state.
- The client is React 19 and Vite.
- Plain WebSockets are required; do not replace them with Socket.IO.
- The demo match uses a looping cricket simulator by default.
- Docker Compose starts two app instances behind Nginx on port 8080.
- Synthetic users are named `Demo: ...` and receive a visible `DEMO` badge.

## Important Implementation Decisions

- PostgreSQL advisory locks serialize match ball writes and prediction submissions.
- A per-match gap-free `seq` is the source of WebSocket replay ordering.
- The client bootstraps REST state and continues through WebSocket events.
- AI commentary is off the critical delivery path.
- Ask the Match answers come from server-side recorded data and fixed intents.
- Chat moderation runs before persistence and publication.
- Prediction state uses `0-5`, `6-10`, and `11+` buckets.
- Exact prediction matches score 10 points; adjacent buckets score 3 points.
- The UI uses `prefers-color-scheme` but exposes no separate theme picker.
- Mobile tabs become fixed bottom navigation below 640px.

## Current UI Additions

- Chat messages show timestamps.
- Chat includes one-tap cheer controls.
- Chat supports client-local emoji reaction toggles.
- Reply actions prefill the chat composer with `@Name`.
- Chat includes quick-message presets.
- Ask supports clearing conversation history.
- Ask supports copying completed answers.
- Ask supports a contextual follow-up action.
- These chat reactions and cheered effects are not persisted by the server.

## Known Constraints

- A production JWT secret must be explicitly configured.
- HLS stream and YouTube embed IDs are optional environment configuration.
- Push notifications require VAPID keys.
- LLM features degrade to deterministic or server-grounded fallbacks.
- Chat rate limiting is 5 messages per 10 seconds per authenticated fan.
- Chat text is capped at 280 characters.
- Ask questions are capped at 300 characters.
- The demo match cadence is intended to remain under 3 seconds per delivery.

## Verification Context

- Client dependencies were installed with `npm ci`.
- The latest client production build completed successfully with Vite.
- Server test commands are defined in `server/package.json`.
- Contract tests require PostgreSQL and Redis test services.

## Recent Change Record

### Interactive Chat

- Chat now displays message timestamps.
- Users can send preset quick messages.
- One-tap cheers and client-local emoji toggles are available.
- Reply-prefill inserts `@Name ` into the composer.
- Current implementation does not persist reactions.

### Interactive Ask

- Completed answers can be copied.
- A conversation can be cleared.
- A data-backed answer exposes a contextual last-ball follow-up.
- Source labels show data, refusal, or error state.

### Documentation

- Project documentation is maintained under `Docs/`.
- The core set is PRD, architecture, rules, design, tasks, and memory.
- Documentation changes do not alter runtime code.

## Decisions Still Under Debate

| Topic | Current choice | Open question |
|---|---|---|
| Chat reactions | Client-local | Whether to persist, aggregate, or require authenticated-only counts |
| Chat threading | Reply-prefill only | Whether to add durable parent message IDs |
| Ask follow-ups | Last-ball shortcut | Whether to support broader conversational context |
| Theme | OS preference | Whether to add explicit light/dark control |
| Push | Optional VAPID | Whether to expand notification categories |
| Match video | HLS or YouTube fallback | Whether to synchronize a real authorized feed |

## Known Documentation Drift Risks

Update docs when any of these change:

- API status codes or response shapes.
- WebSocket event names or sequence semantics.
- Database table names or unique constraints.
- Cricket innings or prediction rules.
- Chat limits or moderation behavior.
- LLM provider fallback behavior.
- Mobile breakpoint or navigation structure.
- Docker services or deployment topology.

## Handoff Checklist

Before continuing work:

1. Read `README.md` for run and API context.
2. Read `PRD.MD` for product behavior.
3. Read `ARCHITECTURE.MD` for runtime boundaries.
4. Read `RULES.MD` for change constraints.
5. Read `DESIGN.MD` for UI patterns.
6. Read `TASKS.MD` for active work.
7. Update `MEMORY.MD` after decisions or verification results.

## Session Guidance

- Read `README.md` before deployment or API changes.
- Follow `RULES.MD` for implementation decisions.
- Update `TASKS.MD` when significant work is completed or a verification result changes.
- Update this file when architectural decisions or durable project constraints change.
