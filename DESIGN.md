# Mielo design system

Mielo is an iOS-first vocabulary app. Its visual reference is [Mielo in Figma Make](https://www.figma.com/make/KugMpIaWVUbnBhExISbOiW/). Open straight to the library. Keep library and settings surfaces quiet, make the study word the focus, and reserve expressive motion for the card.

## Foundations

| Role | Token and value |
|---|---|
| Screen and controls | `background` #F4F6F9, `surface` #FFFFFF |
| Study card | `card` #FFFEFB with a fine outline and soft downward shadow |
| Ink and secondary copy | `text` #0F172A, `muted` #475569 |
| Primary | `primary` #2B44FF, `primaryDark` #1D32C6, `softBlue` #E0E7FF |
| Recording | `peach` #FFEDD5 with `warmInk` #763312, orange outline when listening |
| Correct answer | `successCard` #F4FBF7, `successBorder` #BDDDCF, `success` #16724B |
| Missed answer | `cautionSoft` #FFF1DB with `caution` #8F480B |
| Dividers and progress | `border` #D9E0EB, `progressTrack` #E1E5F1 |
| Destructive actions and system errors | `danger` #B42318 |

The app uses native system type and script fallback for multilingual text. The main screen title and the card prompt use 32pt with a heavy weight. The revealed word uses 36pt, controls use 16pt, and secondary copy uses 14pt. Keep Dynamic Type enabled. Favor wrap over truncation for study words, deck names in rows, and ratings. Folder tabs may truncate visually and expose their full labels in the folder picker.

Use the spacing scale in `src/theme/index.ts`. Main content is centered with 24pt side insets. Buttons use 14pt corners, study cards and covers use 23pt corners, and microphone and speaker controls are circular. Give icon actions a minimum 44pt touch target. Secondary buttons have quiet outlines and primary actions use cobalt with a small press response.

## Library and deck

- **My decks.** The title and settings gear sit above the daily due total. The horizontal folder strip filters in place. All decks shows the full library. With more than three folders, the folder icon opens a vertically scrolling picker with full names. The selection control remains outside the strip.
- **Deck rows.** Place the name above the language and total cards. Align the clock and due count on the right, with an independent actions menu beyond them. Use a divider between rows. A filled blue checkbox indicates selection.
- **Creation and selection.** The blue plus floats over the bottom-right of the list and opens creation actions. End padding lets the last row scroll completely above the button. Multi-select keeps row order, deck badges, and counts in place. A square checkbox takes the place of each row menu, and the bottom bar shows the count and batch actions. Within a folder, a compact toolbar gives access to folder study and management, or selects all visible decks while in selection mode.
- **Deck overview.** The cobalt cover carries the deck name, language, and total. Korean decks use a small stacked-card illustration. The spaced repetition entry shows today's count and a single start action. Other study modes use aligned icon rows with a single trailing chevron. The current multiple-choice direction appears as a separate indented menu below the mode. The word list expands and collapses below the study modes. Header search and adding a word open the same virtualized list, with import, editing, and materials available there.
- **Supporting screens.** Use separated rows for vocabulary and example suggestions, quiet bordered groups for settings, and outlined fields for editing and import. The existing navigation and native menus provide back and contextual actions.

## Study

- **Before an answer.** Center the cue on a warm paper face. For multi-word answers, show equal slots in the card with fixed placeholders. Recognized words fill their slots in cobalt. Position the answer field and peach microphone below. Check is available with nonblank text and Reveal is also accessible by tapping the card.
- **Gestures.** Drag left to mark remembered and right to mark forgotten. The face previews green or peach as the drag progresses. The header overflow and VoiceOver actions provide the same recall choices. A plain reveal has a neutral face.
- **Reveal.** Flip to the target word with the speaker adjacent, translation below, and available reading, note, and example. Exact answers and remembered swipes get a pale green face and small check. Misses have a warm face. The spoken comparison highlights differences below the card and the transcript disclosure contains recording playback. Typed mismatches show the submitted and expected answers directly.
- **Ratings.** Spaced repetition displays four equally weighted choices with the actual FSRS intervals. Use a row at standard sizes, two columns as space decreases, and a single column at the largest sizes. All Cards uses a next action and restart instead of ratings.
- **Choice and gap.** Use the same progress header and prompt card. Keep choices visible after selection, mark the selected and expected options, and use the card face to signal the result. The gap mode reveals the completed sentence and its available translation. The round action sits above the bottom safe area.
- **Motion.** A flashcard flips in 240ms. The successful back face adds a small 460ms scale response based on the Figma export. The result check and answer slot fill have short entrances. Respect Reduce Motion for flips, scale responses, and entrances.

## Implementation

- `src/theme/index.ts` holds shared palette, sizing, and paper card styles.
- `src/decks/DecksScreen.tsx` controls folder filters and selection. `DeckCover` and `ModeRow` are shared with combined study.
- `src/review/` owns flashcard gestures, voice presentation, and FSRS choices. `src/practice/` supplies shared question cards, progress, options, and round summaries.
- Use localized copy with `t()`, real accessibility labels for icon actions, and shape or text alongside answer colors. Include bottom safe area and keyboard insets on scrollable input screens.
