# Mielo

Mielo is an iOS-first vocabulary app for building your own flashcard decks and practicing words and phrases in context. Choose a language to study, then add cards individually or import a word list.

Decks, cards, examples, and review history are stored in SQLite on the device. Core study modes work offline without an account. Optional downloads enable on-device speech recognition and automatic Korean example suggestions.

## Organize and study decks

Use **+** on **My decks** to create a deck or folder. A deck can stay in the main list or belong to one folder. Use a deck’s actions menu to move it. Deleting a folder returns its decks to the main list with their cards and review history.

Open a folder and tap **Study folder**, or tap **Select** to study or move several decks at once. Selecting a folder selects its decks. In a combined study session, each card keeps its own language and spaced repetition schedule, including words found in more than one deck.

## Study modes

| Mode | How it works |
| --- | --- |
| Spaced repetition | Review cards due today and rate your recall. FSRS uses those ratings to schedule future reviews. |
| Review all cards | Practice all cards in your selection and restart the round whenever you like. This mode leaves the spaced repetition schedule unchanged. |
| Multiple choice | Answer up to 20 questions. Each question draws choices from selected decks that share its study and translation languages. Practice words, translations, or a mix of both directions. Single-deck sessions save the direction for that deck. Combined sessions keep it for the current study selection. |
| Fill in the blank | Choose the missing word or phrase in an example sentence. The mode uses sentences with a usable blank and enough distinct answer choices. |

In flashcard reviews, type or say your answer, swipe to assess your recall, or tap the card to reveal it. After revealing the answer, use the speaker button to hear it with an available system voice. When answering a phrase aloud, say its words in any order. Each recognized word fills its slot, and the card flips as soon as all slots are filled. A repeated word needs a separate spoken occurrence for each slot.

On iOS, Mielo prefers Apple's offline speech recognizer. Some languages require an Apple language pack. The downloadable multilingual Whisper model can be selected in Settings and can serve as a fallback for unsupported Apple locales. Settings also let you control pause-based stopping and deck vocabulary hints. Recordings for playback are temporary and FSRS ratings are always chosen manually.

Cards can include a reading, notes, accepted alternative answers, an image, and multiple example sentences.

Open a deck for spaced repetition or expand **Other modes** for the other study modes. On iOS, tap the gear in the top-right corner of **My decks** to open Settings. Under **App language**, choose **Use device language**, **English** or **Русский**. Mielo follows your device’s preferred languages by default and falls back to English. Your selection is saved on this device.

## Import vocabulary

Open a deck and choose **Import words**. Select a UTF-8 CSV, TSV, or TXT file, or paste a list directly. Select a comma, semicolon, or tab as the delimiter.

Use one record per entry, without a header. The columns are **word or phrase**, **translation**, **reading**, and **note**, in that order. The last two columns are optional.

```csv
고양이,cat
도서관,library,,A place to borrow books
학교에 가다,to go to school
```

Wrap fields that contain a delimiter, line break, or double quote in double quotes. Escape a double quote inside a quoted field as `""`. Text imports accept up to 5,000 records and 5 MiB. The preview reports invalid rows and skips duplicate words and phrases.

### Korean vocabulary from photos

In a Korean deck on supported iOS devices, choose **Import words → From photo**. Take a picture or select one from your library. For a page with several columns, select a single vocabulary column before tapping **Recognize text**. Apple Vision processes the image on the device.

Check the suggestions, correct any mistakes, and use **Show source text** to select missed phrases. Tap **Add to draft** and enter translations manually. You can combine several photos in a draft of up to 5,000 entries. **Add ready entries** saves checked words with translations. Other entries stay in memory until you close the import.

## Automatic Korean examples

On iOS, decks that teach Korean with English or Russian translations offer **Find examples**. On first use, Mielo offers to download a roughly 32 MB SQLite corpus and starts searching after verifying the download. You can preview suggestions before adding them.

Mielo checks for exact matches first. If some entries have no exact match, you can start a second pass that uses Kiwi to look up dictionary forms of words and phrases. The app integrates the native Core build of [kiwi-nlp-expo](https://github.com/endthesame/kiwi-nlp-expo) and downloads the Korean model on demand. The sentences come from the [Korean Learning Sentences dataset on Hugging Face](https://huggingface.co/datasets/endthesame/korean-learning-sentences), packaged as an indexed SQLite database.

Imported examples highlight the matching word or phrase. Examples with a usable blank can also appear in **Fill in the blank** rounds. The corpus and Kiwi model can be removed separately in Settings. Saved examples stay with their cards.

## Build and run on iOS

### Requirements

- macOS with Xcode and its command line tools
- An iOS Simulator runtime installed in Xcode, or an iPhone for device testing
- CocoaPods, Node.js, and npm. The project has been tested with Node.js 26.

Mielo uses Expo SDK 58, React Native, TypeScript, and Expo Router. It requires its own development build because it uses native modules such as Whisper and Kiwi.

### iOS Simulator

```sh
git clone https://github.com/endthesame/mielo.git
cd mielo
npm ci
npm run ios
```

The first run generates the native iOS project, builds and installs the app, and starts Metro. For everyday JavaScript and TypeScript changes, use `npm start` and press `i` to open the existing build in the simulator. Rebuild with `npm run ios` after changing native dependencies or configuration.

### Physical iPhone

Connect and trust the iPhone, enable Developer Mode, and select your Apple development team in Xcode if signing setup is required. If the bundle identifier is unavailable under your team, set a unique `expo.ios.bundleIdentifier` in `app.json`.

```sh
npm run ios -- --device
```

Select your iPhone when prompted. The development build connects to Metro for JavaScript changes. To install a local Release build with the JavaScript bundle embedded for testing without Metro, use:

```sh
npm run ios -- --device --configuration Release
```

For more on signing and local builds, see [Expo's guide to building locally](https://docs.expo.dev/guides/local-app-development/).

### Configure model and corpus downloads

Add these model download settings to `.env.local` in the project root. Each URL must serve the pinned model artifact expected by the app. The app verifies the file size and SHA-256 before installation.

```dotenv
EXPO_PUBLIC_WHISPER_MODEL_URL=https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.bin
EXPO_PUBLIC_WHISPER_MODEL_SIZE=77691713
EXPO_PUBLIC_WHISPER_MODEL_SHA256=be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21
EXPO_PUBLIC_KIWI_MODEL_URL=https://github.com/endthesame/kiwi-nlp-expo/releases/download/v0.1.1/kiwi_model_v0.25.0_base.tgz
EXPO_PUBLIC_KIWI_MODEL_SIZE=87967198
EXPO_PUBLIC_KIWI_MODEL_SHA256=2b32096ce9f48da6aaaf486db01ff46834e7e3dcb92f507879d35e3d2180a2dc
```

To enable automatic Korean examples, create `.env.local` in the project root using the public SQLite release values below. The URL points to a specific Hugging Face revision. The size in bytes and SHA-256 must match that exact file.

```dotenv
EXPO_PUBLIC_KOREAN_CORPUS_URL=https://huggingface.co/datasets/endthesame/korean-learning-sentences/resolve/9dc6522acdf478bda6aebb233425168c0642602e/packages/korean-learning-sentences.sqlite
EXPO_PUBLIC_KOREAN_CORPUS_SIZE=31551488
EXPO_PUBLIC_KOREAN_CORPUS_SHA256=861435f55365863f2e2efa159488c0a6333f9d544794e67b6dfd6637c0e05a89
```

Expo embeds these public values in the JavaScript bundle. Restart Metro and reload the app after editing the file, or rebuild if you are testing a Release build. Decks and study modes remain available without downloads. For cloud App Store builds, set the same public variables in the [EAS production environment](https://docs.expo.dev/eas/environment-variables/usage/). See [Expo's environment variables guide](https://docs.expo.dev/guides/environment-variables/).

## Development checks

```sh
npm run typecheck
npm test
```

## License

See [LICENSE](LICENSE) for the repository's license. For details about the external sentence sources, see the [dataset card](https://huggingface.co/datasets/endthesame/korean-learning-sentences).
