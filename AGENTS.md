# Mielo

Mielo is an iOS-first, offline-first vocabulary app built with Expo, React Native,
TypeScript and SQLite. See [README.md](README.md) for setup, signing and optional downloads.

## Where changes belong

- Keep Expo Router files in `src/app/` focused on navigation and route parameters.
  Put screens and behavior in the owning feature. Follow nearby code before adding abstractions.
- `src/study/` coordinates single-deck, multi-deck and folder sessions.
  Check all applicable entry points when changing how a session starts or resumes.
  Reuse `src/practice/` for controls and behavior shared across exercises.
- Only spaced repetition updates FSRS scheduling. Preserve independent review histories
  for cards that share a word, including cards from different decks.
- Keep language-specific analysis in `src/languages/`. Use the deck's study and
  translation languages independently of the interface locale.
- Local Expo modules live in `modules/`. The WidgetKit extension lives in `targets/words/`.
  Keep its Swift decoder compatible with snapshots published by `src/widgets/`.
  Make durable native changes in tracked sources and Expo configuration. Expo can regenerate `ios/`.

## Data and optional services

- Use the repositories in `src/database/` for library access. For schema changes,
  append a migration in `database.ts`, bump `DATABASE_VERSION` and advance
  `PRAGMA user_version`. Update affected Drizzle definitions in `schema.ts`.
  Check both a fresh database and an upgrade with existing cards and review history.
- Respect soft deletion. For operations that refresh library subscribers, call
  `libraryChanged` once after a successful commit, including bulk imports.
- Manual entry, photo import and AI generation share one draft per deck.
  Preserve unfinished entries when saving a partial batch.
- Keep core study and manual entry usable when a provider, model or native API is
  unavailable. Load heavy models on demand and release session resources on exit.
  Reuse `src/downloads/` for integrity checks and download errors.
- Keep provider keys in SecureStore via `src/ai/connection.ts`. Treat `EXPO_PUBLIC_*`
  values as public. Keep credentials out of logs, SQLite and version control.
  Validate AI responses before showing drafts and preserve user confirmation for extra requests.

## Interface

- Follow [DESIGN.md](DESIGN.md). Reuse `src/theme/` tokens and existing components.
  Check long translations, large text, VoiceOver labels and Reduce Motion where relevant.
- Use English source strings with `t()`. Add matching keys and placeholders to
  `src/i18n/ru.json` and `src/i18n/ko.json`. Widget strings use separate
  English, Russian and Korean `Localizable.strings` files in `targets/words/`.

## Verification and delivery

- Run `npm run typecheck` and `npm test` for application code changes.
  Cover behavior changes with focused regression tests in `tests/` where needed.
- Use `npm start` with an installed development build for JS/TS changes.
  Rebuild with `npm run ios` after native changes. Check UI flows in the simulator.
  Apple Translation requires a physical iPhone running iOS 18 or later.
- Report checks run and any remaining device verification. Keep edits scoped to the task
  and preserve unrelated work. Write code comments and technical documentation in English.
- Commit or push only when explicitly requested. Use English Conventional Commits.
