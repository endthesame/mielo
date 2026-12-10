# Mielo

A mobile vocabulary learning app with spaced repetition. Decks, cards, and progress are stored locally. Mielo uses FSRS for scheduling and Whisper for speech recognition.

## Running on iOS

Requires macOS, Xcode with iOS Simulator, CocoaPods, and Node.js. The project has been tested with Node.js 26.

```sh
npm install
npm run ios
```

`npm run ios` builds and installs a development build on the simulator. After the first build, start the development server with:

```sh
npm start
```

Run `npm run ios` again after adding or changing native dependencies. Expo Go cannot run this project because Whisper requires a native module.

Download the speech model once from the app settings to use voice input. After that, speech recognition runs locally without an internet connection. Answer playback uses system voices, whose availability depends on the language.

## Importing words

Import words into a deck from a UTF-8 CSV, TXT, or TSV file, or paste text directly. Supported delimiters are comma, semicolon, and tab. Each import is limited to 5,000 entries and 5 MiB; duplicate words in the deck are skipped.

Fields without a header: **word; translation; reading; comment**. The last two fields are optional:

```text
食べる;to eat;たべる;about eating
猫;cat;ねこ
```

Enclose fields containing a delimiter or line break in double quotes. Escape a double quote inside a field as `""`.

## Checks

```sh
npm run typecheck
npm test
```

## Korean examples on iOS

For Korean decks with English or Russian translations, use **Find examples** to preview and add sentences. On first use, Mielo offers to download the SQLite corpus from Hugging Face and starts searching once the download is verified. Mielo offers the Kiwi model download when a search needs dictionary forms. Both downloads can be removed from Settings. See the [corpus build and setup guide](docs/korean-example-import.md).
