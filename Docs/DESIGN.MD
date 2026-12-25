# Interface and Interaction Design

## 1. Design Direction

The interface is a mobile-first match centre. Green surfaces evoke the cricket field, amber provides the primary action and live accent, and boundary/wicket colors communicate match events quickly.

## 2. Layout

### Desktop

- Maximum app width: 820px.
- Sticky header contains brand, connection status, notifications, and auth action.
- Main content is a vertical match column.
- Match tabs appear above the selected panel.

### Mobile

- Header and content adapt to narrow widths.
- Match tabs become a fixed bottom navigation bar.
- Bottom padding keeps content above the navigation.
- Controls use at least 44px targets where practical.

## 3. Color and State

Variables are defined in `client/src/styles.css`:

- Background: dark or light theme based on `prefers-color-scheme`.
- Panels: two surface levels for hierarchy.
- Accent: amber.
- Success: green.
- Warning: amber.
- Error: red.
- Boundary colors: blue for fours and violet for sixes.
- Wickets: red.

Status colors must remain accessible and never be the only signal; labels and text accompany the state.

## 4. Component Patterns

### Cards

Cards use a consistent radius, border, and subtle shadow. The score card provides a stronger gradient because it is the primary live surface.

### Tabs

Tabs support:

- Mouse and touch.
- Arrow, Home, and End keys.
- `aria-selected`, `aria-controls`, and a roving tab index.

### Composer

Chat and Ask composers use a flex row with a flexible input and fixed action button. Quick-message or suggested-question rows remain horizontally accessible.

### Empty and Loading States

Use existing `Empty`, `Spinner`, and `ErrorBox` components for predictable state presentation.

### Dialog

Authentication uses a native dialog-style panel with backdrop and close behavior.

## 5. Live Feed

Ball entries show:

- Over label.
- Outcome chip.
- Bowler and batter.
- Commentary or loading placeholder.

The newest ball arrives first. Wickets and boundaries receive distinct border and surface treatments.

## 6. Chat Interaction

### Message Card

Each message contains:

- Fan name.
- Optional demo label.
- Timestamp.
- Message text.
- Reactions.
- Reply-prefill action.

Own messages receive a subtle success-tinted surface.

### Quick Participation

- Four one-tap cheers.
- Three quick-message presets.
- Three emoji reaction controls.
- Reply action that prefills `@Name`.

### Behavior

- Keep the most recent message visible if the user was already at the bottom.
- Do not force a scrolling user back to the bottom.
- Disable sending when empty or while a request is in flight.
- Surface moderation and rate-limit feedback using status or alert regions.

Chat emoji reactions are visual feedback in the current UI session. They are not currently persisted.

## 7. Ask the Match

- Show data-source guidance beneath the heading.
- Quick suggestions run immediately.
- Conversation answers appear in chronological order.
- Pending answers use a clear loading state.
- Copy, clear, and contextual follow-up actions appear for completed answers.
- Speech recognition and read-aloud controls appear only when supported.

## 8. Prediction Interaction

- Three large radio-card buckets.
- A selected bucket receives a border and tinted surface.
- Already-predicted and signed-out states explain the next action.
- Submit feedback distinguishes locked, duplicate, and successful predictions.

## 9. Responsive and Accessibility Rules

- Provide `:focus-visible` outlines.
- Preserve a skip link to main content.
- Use semantic labels and `aria-live` for status changes.
- Keep all text readable at 16px base size.
- Avoid rapid flashing and support `prefers-reduced-motion`.
- Do not encode status only through color.

## 10. Interaction States

| Surface | Idle | Active | Success | Warning/Error |
|---|---|---|---|---|
| Chat send | Enabled with text | Busy | Composer cleared | 429 or 422 notice |
| Prediction | Bucket choice | Locking | Prediction stored | Already locked or duplicate |
| Ask | Prompt available | Checking scorecard | Answer shown | Refusal or network error |
| Feed | Waiting or displaying | Live update | Delivery rendered | Reconnect/offline |
| Tabs | Selected state | Keyboard navigation | Panel shown | Not applicable |

## 11. Chat Design Specification

### Desktop

- Chat log is independently scrollable.
- Messages use full-width cards with a muted timestamp.
- Reaction controls appear below message text.
- Reply-prefill focuses the composer input.

### Mobile

- Preserve the same message structure in a narrower column.
- Quick-message chips remain horizontally scrollable.
- Long names and message text wrap with `overflow-wrap: anywhere`.
- The bottom tab bar must not cover the composer or final messages.

### Message anatomy

```text
+------------------------------------------------+
| [Fan name]                         [timestamp] |
| Message text                                   |
| [Clap] [Fire] [Target]            [Reply]      |
+------------------------------------------------+
```

### Chat states

| State | Visual behavior |
|---|---|
| Empty | Friendly first-message prompt |
| Sending | Composer button displays ellipsis state |
| Sent | Text clears and live message appears |
| Rate limited | Warning alert includes retry seconds when available |
| Moderated | Error alert explains that text was blocked |
| Network failure | Existing API error message is shown |

## 12. Ask the Match Design Specification

Answers are grouped in question/answer pairs. A pending answer remains visibly tied to the request that created it.

```text
Question
  Answer
  [Source label]
  [Copy] [Follow-up]
```

The follow-up control asks what happened on the last ball. It is intentionally match-specific and never presents itself as a general cricket question.

## 13. Component Inventory

| Component | Responsibility |
|---|---|
| `App` | Match selection, stream state, tabs, auth shell |
| `Scoreboard` | Match score and innings context |
| `Feed` | Reverse-chronological ball feed |
| `Predict` | Over choice and personal predictions |
| `Leaderboard` | Ranked fan scores |
| `Chat` | Messages, reactions, quick participation |
| `Ask` | Grounded question/answer conversation |
| `Notify` | Push subscription controls |
| `VideoPlayer` | HLS, YouTube, or animated fallback |
| `AuthDialog` | Sign-in/sign-up flow |
| `Tabs` | Keyboard-accessible match section navigation |
| `Empty`, `Spinner`, `ErrorBox` | Shared state presentation |

## 14. Typography and Density

- Base size: 16px.
- Compact metadata: 0.68-0.85rem.
- Heading hierarchy: h1 brand, h3 section/card heading.
- Scores use tabular numerals and tightly controlled sizing.
- Chat and feed prioritize readable line length over dense desktop columns.
- Buttons use bold labels for a clear primary action.

## 15. Motion

- Ball feed entries animate in briefly when content arrives.
- Live connection status pulses while connected.
- Cheer controls use a short 650 ms burst state.
- Spinner and loading indicators are intentionally simple.
- Reduced-motion mode disables animation and transitions.

## 16. Accessibility Checklist

- [ ] Skip link moves focus to main content.
- [ ] Inputs have associated labels.
- [ ] Dialog and status regions expose semantic behavior.
- [ ] Tabs implement arrow-key and Home/End navigation.
- [ ] Emoji buttons include action labels.
- [ ] Live logs use `role="log"` and polite updates.
- [ ] Error and warning text is not color-only.
- [ ] Interactive elements have visible focus and 44px targets where practical.
- [ ] Chat timestamps and demo badges do not obscure message meaning.
- [ ] Video fallback remains useful without media playback.
