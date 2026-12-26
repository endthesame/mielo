# Mielo Design System

## Design direction

Mielo is an iOS-first vocabulary app for building personal decks and practicing words in context. The experience should feel calm, direct, and easy to resume. Cool neutrals give the library a clear structure, cobalt draws attention to primary actions, and warm paper tones distinguish the study space.

- **Make the next action clear.** Open to the library, surface reviews due today, and give each step a clear primary action. Keep secondary actions close to the item they affect.
- **Put vocabulary first.** Give the prompt and the revealed word the strongest visual emphasis in a study session. Keep progress, input controls, and supporting material in a consistent hierarchy.
- **Make feedback specific.** Show what the learner entered or said and what the expected answer was. Give learners another way to act whenever a gesture or speech input is available.
- **Keep work visible and recoverable.** Preview entries before importing, keep unfinished entries available during the import, and explain what happened when an operation fails.

## Color and surfaces

| Role | Tokens | Use |
| --- | --- | --- |
| Canvas and controls | `background` #F4F6F9, `surface` #FFFFFF | Cool gray for screen backgrounds and white for fields and grouped controls |
| Study card | `card` #FFFEFB | Warm paper with a fine border and a soft shadow |
| Text | `text` #0F172A, `muted` #475569 | Main content first, then metadata and supporting copy |
| Primary | `primary` #2B44FF, `primaryDark` #1D32C6, `softBlue` #E0E7FF | Cobalt for primary actions, dark cobalt for action text, and pale blue for selected surfaces |
| Recording | `peach` #FFEDD5, `warmInk` #763312, `orange` #FF6B35 | Peach microphone control with an orange outline while listening |
| Correct answer | `successCard` #F4FBF7, `successBorder` #BDDDCF, `success` #16724B | Pale green feedback paired with a check or explicit answer state |
| Missed answer | `cautionSoft` #FFF1DB, `caution` #8F480B | Warm feedback paired with the expected answer |
| Structure | `border` #D9E0EB, `progressTrack` #E1E5F1 | Dividers, outlines, and progress tracks |
| Destructive actions and errors | `danger` #B42318 | Destructive controls and actionable system errors |

Use borders and spacing to group content. Reserve shadows for surfaces that need a sense of depth, especially the study card. Reinforce status colors with text, icons, or shape.

## Typography and layout

- Use the native system font with script fallback. Base sizes are 32 pt for screen titles and study prompts, 36 pt for revealed words, 20 pt for section headings, 16 pt for body text and controls, and 14 pt for supporting copy.
- Support Dynamic Type. Let study words, deck names, and review ratings wrap. When compact folder tabs truncate, show the full name in the picker.
- Center the main content with 24 pt side insets and use the shared spacing scale between elements. Keep actions above the safe area and account for the keyboard on screens with text input.
- Use 14 pt corners for buttons and fields, 23 pt corners for study cards and covers, and circular controls for microphone and playback. Give icon actions a touch target of at least 44 × 44 pt.

## Component and interaction patterns

### Navigation and collections

Use native navigation and contextual menus for back and secondary actions. Keep deck rows easy to scan with the name and metadata grouped on the left and the due count aligned to the right. When multi-select is active, replace the row menu with a checkbox and keep the rest of the row in place. Show the selection count and batch actions together. Leave enough scroll space for the last row to clear floating controls.

On a deck screen, give the deck name and language a clear identity in the cover. Place today’s review action ahead of other study modes and keep the word list easy to access from search or editing.

### Buttons, forms, and imports

Use filled cobalt buttons for the primary action, outlined buttons for alternatives, and text buttons for lightweight or contextual actions. Label controls with the action they perform and give icon-only controls an accessible name.

Keep editable fields visually distinct from source material and feedback. In an import, show what is selected and ready to save before writing it to the deck. Preserve unfinished entries during partial saves. When an operation fails, describe the outcome and show the next available action nearby.

### Study and feedback

Center the cue on the card. Place typing and microphone controls below it. Use equal slots for multi-word voice answers so progress is visible without revealing word lengths. Offer accessible alternatives to swipe gestures.

After revealing the answer, lead with the target word and its pronunciation control, followed by the translation and any reading, notes, or examples. Show the submitted and expected answers when they differ. Keep recording playback with the transcript.

Present spaced-repetition ratings with equal visual weight and their actual intervals. Reflow the ratings as text grows. In choice exercises, keep the options visible after selection and distinguish the chosen answer from the expected one. In fill-in-the-blank exercises, reveal the completed sentence and its translation when available.

### Motion

Use motion to explain a change of state. The study card flips in 240 ms, and a correct answer gets a subtle 460 ms scale response. Keep transitions brief and respect the system Reduce Motion setting.

## Implementation

Use the shared palette and sizing tokens in `src/theme/index.ts` and reuse existing buttons, cards, and list patterns. Add interface strings through the localization helper. Check layouts with long translations, large system text, and VoiceOver, including selection, error, and completion states.
