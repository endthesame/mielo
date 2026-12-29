# Mielo Design System

## Design direction

Mielo is an iOS-first vocabulary app for building personal decks and practicing words in context. The experience should feel calm, direct, and easy to resume. Warm paper, forest green ink and a small terracotta stop after the lowercase wordmark give Mielo its identity. Reserve expressive artwork for deck covers and milestones. Keep the study surface quiet enough to read a single unfamiliar character.

- **Make the next action clear.** Open to the library, surface reviews due today, and give each step a clear primary action. Keep secondary actions close to the item they affect.
- **Put vocabulary first.** Give the prompt and the revealed word the strongest visual emphasis in a study session. Keep progress, input controls, and supporting material in a consistent hierarchy.
- **Make feedback specific.** Show what the learner entered or said and what the expected answer was. Give learners another way to act whenever a gesture or speech input is available.
- **Keep work visible and recoverable.** Preview entries before importing, keep unfinished entries available during the import, and explain what happened when an operation fails.

## Color and surfaces

| Role | Tokens | Use |
| --- | --- | --- |
| Canvas and controls | `background` #F8F6EF, `surface` #FFFDF8 | Warm ivory for screen backgrounds and pale paper for fields and grouped controls |
| Study card | `card` #FFFEF9 | Warm paper with a fine border and a soft shadow |
| Text | `text` #222F29, `muted` #566459 | Main content first, then metadata and supporting copy |
| Primary | `primary` #315745, `primaryDark` #234534, `primarySoft` #E0EADC | Forest green for primary actions, deep green for action text and sage for selection |
| Recording | `peach` #F7E3CF, `warmInk` #763312, `orange` #C85C34 | Peach microphone control with an orange outline while listening |
| Correct answer | `successCard` #E4F3E4, `successBorder` #A5C9AE, `success` #216440 | Pale green feedback paired with a check or explicit answer state |
| Missed answer | `cautionSoft` #F8E8D5, `caution` #874311 | Warm feedback paired with the expected answer |
| Structure | `border` #D9DDD1, `progressTrack` #E3E6DB | Dividers, outlines, and progress tracks |
| Destructive actions and errors | `danger` #A33829 | Destructive controls and actionable system errors |

Use borders and spacing to group content. Reserve shadows for surfaces that need a sense of depth, especially the study card. Reinforce status colors with text, icons, or shape.

## Typography and layout

- Use the native system font with script fallback. Base sizes are 32 pt for screen titles and study prompts, 36 pt for revealed words, 20 pt for section headings, 16 pt for body text and controls, and 14 pt for supporting copy.
- Support Dynamic Type. Let study words, deck names, and review ratings wrap. When compact folder tabs truncate, show the full name in the picker.
- Center the main content with 20 pt side insets and use the shared spacing scale between elements. Keep actions above the safe area and account for the keyboard on screens with text input.
- Use 14 pt corners for buttons, 12 pt for fields and 20 pt corners for study cards and covers, and circular controls for microphone and playback. Give icon actions a touch target of at least 44 × 44 pt.

## Component and interaction patterns

### Navigation and collections

Use eight paper and ink pairs for deck covers. Offer sage, terracotta, misty blue, lavender, sand, dusty rose, olive and linen. Preselect a color for new decks, mark the selected swatch with a check and let learners change it when editing. Store the palette key with the deck. For older decks derive the original color family from the deck ID. Repeat its language glyph on the spine-sized stamp and the full cover, where thin concentric lines frame the glyph. The color identifies the deck independently of its review status.

Show due decks in a circular horizontal fan above the library. Center a narrow cover between two visible neighbors and offset two paper layers beneath it. A single deck stays centered without scrolling. Tapping a cover starts spaced repetition. The list below opens deck details. Hide the fan in selection mode and when nothing is due. With up to three decks and no pending reviews, show full covers in the list. Use compact rows in larger collections.

Use flat folder silhouettes above the fan. A short tab and a rounded body share one fill. Reserve layered paper and shadows for the decks. Keep the row level. On selection, move the active folder down 4 pt and transition to forest green over 170 ms. Center it within the scroll range. With Reduce Motion, change the color instantly and keep all folders level. Group selection and the folder picker next to the list heading or folder actions. Keep Settings beside the wordmark. Use the iOS text prompt to create or rename a folder.

Use native navigation and contextual menus for back and secondary actions. Keep deck rows easy to scan with the name and metadata grouped on the left and the due count aligned to the right. When multi-select is active, replace the row menu with a checkbox and keep the rest of the row in place. Show the selection count and batch actions together. Leave enough scroll space for the last row to clear floating controls.

On a deck screen, give the deck name and language a clear identity in the cover. Place today’s review action ahead of other study modes and keep the word list easy to access from search or editing.

### Buttons, forms, and imports

Use filled forest green buttons for the primary action, outlined buttons for alternatives, and text buttons for lightweight or contextual actions. Label controls with the action they perform and give icon-only controls an accessible name.

Present deck and word editors in a sheet above the current list. Keep Cancel in the header and the save action after the fields. Confirm before discarding changes. Use a consistent selection field with a native menu for short lists and searchable language lists for larger choices.

Keep editable fields visually distinct from source material and feedback. In an import, show what is selected and ready to save before writing it to the deck. Preserve unfinished entries during partial saves. When all drafts are saved, show the import summary in the deck. When an operation fails, describe the outcome and show the next available action nearby.

### Study and feedback

Center the cue on the card. Place typing and microphone controls below it. Use equal slots for multi-word voice answers so progress is visible without revealing word lengths. Offer accessible alternatives to swipe gestures.

After revealing the answer, lead with the target word and its pronunciation control, followed by the translation and any reading, notes, or examples. Show the submitted and expected answers when they differ. Keep recording playback with the transcript. Place the success mark in the top right. Scale long headings based on their rendered lines without truncating them. Collapse notes longer than two lines behind an explicit expansion control. Keep photos on the question side, preserve their aspect ratio, and allow less image height for long prompts or multiple answer slots.

Show one example at a time on the back of a study card. Emphasize the target span in forest green and bold when its position is known. A small chevron marks sentences with a translation. Tap to reveal it. Swipe within the sentence or tap the page indicator to change examples. Use dots for two to five examples and a compact fraction above five. Omit pagination for a single sentence. Align both speakers along the right edge, with the smaller one beside the sentence. Keep the text centered and show a circular fill only on press or playback. Center the page indicator beneath the sentence and its translation. Respect Reduce Motion and keep the rating controls separate from example gestures.

Present spaced-repetition ratings with equal visual weight and their actual intervals. Reflow the ratings as text grows. In choice exercises, keep the options visible after selection and distinguish the chosen answer from the expected one. In fill-in-the-blank exercises, reveal the completed sentence and its translation when available.

### Motion

Use motion to explain a change of state. Let adjacent covers tilt with horizontal scrolling and keep them still with Reduce Motion. The study card flips in 240 ms, and a correct answer gets a subtle 460 ms scale response. Keep transitions brief and respect the system Reduce Motion setting.

Keep the first prompt still. Subsequent cards rise 7 pt from the stack in 140 ms while their controls stay available. In multiple choice and fill-in-the-blank exercises, tint the prompt over 140 ms as soon as the answer is known. Reserve the 380 ms paper fan opening for session completion. Show the final states immediately with Reduce Motion.

## Implementation

Use the shared palette and sizing tokens in `src/theme/index.ts` and reuse existing buttons, cards, and list patterns. Add interface strings through the localization helper. Check layouts with long translations, large system text, and VoiceOver, including selection, error, and completion states.
