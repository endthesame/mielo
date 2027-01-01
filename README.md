# Mielo

Mielo is an iOS-first vocabulary app for building flashcard decks and practicing words in context. Decks, cards, examples, and review history are stored on the device in SQLite. Core study features work offline without an account.

## Features

- **Study** with FSRS spaced repetition, repeatable flashcard practice, multiple choice, and fill-in-the-blank exercises. Practice one deck, several decks, or a folder together. Spaced rounds prioritize due cards and include up to 20 cards. The daily allowance defaults to 10 new cards across all decks. Adjust it in **Settings → Learning** or choose a one-off session from the study menu.
- **Fill in the blank** by choosing an answer or typing the missing word or phrase. Typing works with a single eligible example. Reveal choices for a hint or check the original sentence. Optional Korean and Japanese packs detect inflected words in examples and recognize other forms in typed answers. Only the form in the example earns full credit. These rounds do not affect FSRS.
- **Answer** by typing, speaking, or swiping to assess your recall. Mielo uses Apple’s on-device speech recognizer by default on iOS and offers TinyASR as an optional offline engine. TinyASR supports 12 languages on iOS. Pronunciation playback uses system voices.
- **Glance at words** in a square or wide Home Screen widget, or below the clock on the iPhone Lock Screen. Choose a deck in **Settings → Widgets**, enable Lock Screen visibility separately, then add Mielo from the iOS widget gallery. Each size has its own translation and text length settings. The square and Lock Screen widgets default to words that fit. The wide widget includes all words. Widgets share a schedule and only substitute a word when it does not fit a filtered format. Tapping a word opens its details without changing review progress.
- **Build decks** by entering one or more cards or importing CSV, TSV, or TXT from a file or pasted text. Cards can include readings, notes, alternative answers, images, and example sentences.
- **Import Korean words from photos** with on-device Apple Vision OCR. Open **+ → Words from a photo** to scan a list or tap words to build phrases. Review uncertain lines and printed translations, optionally keep the source sentence as an example, and combine multiple photos before saving. Only the current photo is kept during import. Drafts retain card content, not photos.
- **Resume unfinished cards** from **+ → Continue draft**. Each deck keeps one local draft shared by manual entry, photo import, and AI generation. Starting a new batch replaces it once there is content. Saving ready cards keeps the rest in the draft.
- **Fill in translations** with on-device machine translation powered by Apple’s Translation framework. On a physical iPhone running iOS 18 or later, translate a word while adding a card or fill empty fields in a photo draft individually or in bulk. Review and edit the results before saving. iOS manages language downloads, and supported pairs work offline once their language packs are installed.
- **Find Korean examples** using exact matches in a downloadable SQLite corpus. An optional Kiwi pass finds dictionary forms. Supported translation languages for the corpus are English and Russian. [Sentence dataset](https://huggingface.co/datasets/endthesame/korean-learning-sentences) · [Kiwi native module](https://github.com/endthesame/kiwi-nlp-expo)

The interface supports English, Russian, and Korean. The default translation language for new decks follows the device and can be changed in **Settings → Learning**. Each deck has its own translation language.

## Optional AI tools

In **Settings → Artificial intelligence**, choose Gemini, Claude, or an OpenAI-compatible Chat Completions endpoint. Enter your model and personal API key, then test the connection. For custom endpoints, use an HTTPS base URL including the version prefix (for example, `https://example.org/v1`). Enable JSON Schema and image input only if the model supports them.

Use **+ → Create from prompt** to draft up to 100 cards with optional examples. You can also translate empty fields, suggest examples for existing words, or extract vocabulary from selected OCR text or an image. Review the drafts before saving. TSV copies include words and translations only.

Mielo checks generated words against your deck locally. Later batches and manual retries include recent terms suggested by the model, including skipped duplicates. You can save the available cards or request the missing ones. Additional requests beyond the displayed batch count require your confirmation.

To override the number of cards per generation request, set these values in `.env.local` and restart Metro or rebuild. Both accept whole numbers from 1 to 100. The defaults are shown below.

```dotenv
EXPO_PUBLIC_AI_BATCH_SIZE_WITH_EXAMPLES=50
EXPO_PUBLIC_AI_BATCH_SIZE_WITHOUT_EXAMPLES=100
```

The key is stored in the iOS Keychain. AI requests send the selected content and instructions directly to the configured provider and may incur charges. Check the recipient and image preview before sending. Deleting the connection removes the local key. Revoke it separately with your provider.

## Text import format

File, photo and AI imports skip matching word–translation pairs within the deck. For another translation of the same word, choose **Add separately** to give it its own review history.

Use one entry per row with no header. The columns are **word or phrase**, **translation**, **reading**, and **note**. The last two are optional. Choose a comma, semicolon, or tab as the delimiter. Quote fields that contain delimiters, line breaks, or quotes, and escape a quote inside a quoted field as `""`. The app accepts UTF-8 input up to 5 MiB and 5,000 entries.

```csv
고양이,cat
도서관,library,,A place to borrow books
학교에 가다,to go to school
```

## Run on iOS

Mielo uses Expo SDK 58, React Native, TypeScript, and Expo Router. Install Xcode, CocoaPods, Node.js, and npm on macOS. Run these commands from the repository root to build and start the app on the simulator.

```sh
npm ci
npm run ios
```

If an existing iOS project predates the widget, run `npx expo prebuild --platform ios --no-install` and `(cd ios && pod install)` before rebuilding. Sign both Mielo and MieloWords with the same team and enable the shared App Group `group.com.mielo.vocabulary` for both targets.

For a physical iPhone, connect and trust the device, enable Developer Mode, and select your development team in Xcode if prompted. [Expo local build guide](https://docs.expo.dev/guides/local-app-development/)

```sh
npm run ios -- --device
```

After installing the development build, use `npm start` for JavaScript and TypeScript changes. Rebuild after changing native modules. To test without Metro, build with `npm run ios -- --device --configuration Release`.

### Optional downloads

To enable Korean example lookup in a local build, add the following settings to `.env.local`. Each artifact is checked against its expected size in bytes and SHA-256 before installation. Restart Metro after editing the file. For a Release build, rebuild to apply changes.

```dotenv
EXPO_PUBLIC_KIWI_MODEL_URL=https://github.com/endthesame/kiwi-nlp-expo/releases/download/v0.3.0/kiwi_model_v0.26.0_base.tgz
EXPO_PUBLIC_KIWI_MODEL_SIZE=98444456
EXPO_PUBLIC_KIWI_MODEL_SHA256=544210d3570ab29d7de1bc9b0f386a7bc1858c795a7ae0db7b0000671aabe198
EXPO_PUBLIC_KOREAN_CORPUS_URL=https://huggingface.co/datasets/endthesame/korean-learning-sentences/resolve/9dc6522acdf478bda6aebb233425168c0642602e/packages/korean-learning-sentences.sqlite
EXPO_PUBLIC_KOREAN_CORPUS_SIZE=31551488
EXPO_PUBLIC_KOREAN_CORPUS_SHA256=861435f55365863f2e2efa159488c0a6333f9d544794e67b6dfd6637c0e05a89
```

### Word forms and example libraries

In **Settings → Downloads**, choose a language under **Word forms** for offline analysis. The Japanese pack uses [Lindera + IPADIC](https://github.com/endthesame/lindera-expo/releases/tag/v0.1.0). Rebuild iOS after adding the native module. Pin the verified ZIP in `.env.local` using the matching package release.

```dotenv
EXPO_PUBLIC_LINDERA_IPADIC_URL=https://github.com/endthesame/lindera-expo/releases/download/v0.1.0/lindera-ipadic-7.5.0.zip
EXPO_PUBLIC_LINDERA_IPADIC_SIZE=10519913
EXPO_PUBLIC_LINDERA_IPADIC_SHA256=23bd946f916af2e0a3e92452d34c7c926cdfa6c27b8f6385f81ff2e7c70513b5
```

**Example library** manages sentence collections separately. Download the Korean corpus and optional Kiwi ConG 0.26.0 model in **Settings → Downloads** or during example search. Existing ConG 0.25.0 installations remain usable. To switch versions, delete and download the model again in Settings.

### TinyASR pilot (iOS)

The [tinyasr-expo release](https://github.com/endthesame/tinyasr-expo/releases/tag/v0.1.0) includes the arm64 engine. Rebuild after installing it. To enable language downloads, add the following pinned [Telegram model](https://huggingface.co/TelegramMessenger/TinyASR/tree/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models) descriptors to `.env.local` and restart Metro.

```dotenv
EXPO_PUBLIC_TINYASR_KO='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/ko.tzf.gz","archiveSize":37771646,"archiveHash":"90628502ceb88b0d06f7d47a0d01f2a2c5be7ff5df940050c8a58837396a24f0","size":42241406,"hash":"e35c44fd5da9f41daed7a7a2f18ef5cf3c00946a828de698258a28dce367dc4b"}'
EXPO_PUBLIC_TINYASR_EN_RU_UK='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/en-ru-uk.tzf.gz","archiveSize":33400935,"archiveHash":"5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53","size":38257705,"hash":"78ab8bfdf294829dcc804ec9403283bb9ce4e69483ea59812c49ea5934b7ee69"}'
EXPO_PUBLIC_TINYASR_JA='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/ja.tzf.gz","archiveSize":38764152,"archiveHash":"a45ae9ceefd835f445129186d305162ee40a2c7603b2c8bd762e4a51cbb303d7","size":43302166,"hash":"a26b9d0a81371d26fd8bb53feff6488051496d9843da86a74f5838dc560b6da8"}'
EXPO_PUBLIC_TINYASR_ZH='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/zh.tzf.gz","archiveSize":37248428,"archiveHash":"533cd1ccf30fc6f4e0308dfa81f80f0323bacc51a927c1850a24e7a8e176bb59","size":49852403,"hash":"77e634e6b16298862169df056b9f279dc9d4fd13f982eccc4f690c86a35e1bdd"}'
EXPO_PUBLIC_TINYASR_EN_ES_IT_PT='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/en-es-it-pt.tzf.gz","archiveSize":32201841,"archiveHash":"7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20","size":36923569,"hash":"93d31b5893148bc52012611ad0075fd84d1b51eee5b32bac8fca39fa1c8afdf3"}'
EXPO_PUBLIC_TINYASR_FR_DE='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/fr-de.tzf.gz","archiveSize":32274593,"archiveHash":"bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226","size":37013290,"hash":"18d414e8063fc51930fde88790432d1072043f8a23962c494371471d3cdbb4dc"}'
EXPO_PUBLIC_TINYASR_AR='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/ar.tzf.gz","archiveSize":31288180,"archiveHash":"ab77dcb6a17fd2b4b0d0ecf1534f6b1147ab28dbabcd6e5a4c4340bdd5eeb4e3","size":47732701,"hash":"9d7104277ee5cb5e6e2b66ad135ea1eea841ea43b1eb4108227e1ad47bcfaf41"}'
EXPO_PUBLIC_TINYASR_VAD='{"url":"https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/silero_vad.onnx.gz","archiveSize":1936861,"archiveHash":"4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13","size":2204103,"hash":"f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31"}'
```

Select TinyASR in Voice settings. Install a pack via Settings → Downloads → Add language or tap the microphone during review. Use the menu next to an installed pack to verify or delete it. The first pack includes the shared voice activity detector. Available packs cover Korean, Japanese, Chinese, Arabic, French/German, English/Russian/Ukrainian and English/Spanish/Italian/Portuguese. Either multilingual English pack works for English cards. Recognition runs offline. Removing the last pack removes the detector. In development builds, use Settings → Debug → Test speech recognition to compare the same recording across engines.

## Development checks

```sh
npm run typecheck
npm test
```

## License

See [LICENSE](LICENSE). External sentence sources are documented in the [dataset card](https://huggingface.co/datasets/endthesame/korean-learning-sentences).
