# 0vo

**Your calm, private AI workspace.** 0vo is a local-first AI chat app for Android, built with a WebView UI and a small Java shell. It talks directly to the model providers you choose (OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI, Together AI, Perplexity, Ollama, LM Studio, or any OpenAI-compatible endpoint) and keeps your chats on your device.

**Version:** 1.2.0 (versionCode 3) · APK: [dist/0vo-1.2.0.apk](dist/0vo-1.2.0.apk)

## What is new in 1.2.0

- **Floating glass header and dock** – the header and bottom menu now float over the chat as rounded glass pills with a real blur (`backdrop-filter`), soft fade edges and safe-area padding. Messages blur smoothly behind them instead of colliding with them.
- **Instant page switches** – removed the view-transition light jump. Every section opens in one frame with no flash, no animation and no layout shift.
- **Chat model moved to Settings** – the composer no longer has a model picker.
  - **Auto · Fastest** picks the fastest connected model across all providers and API keys. It learns from real reply speed (time to first token) and connection tests, and switches when another model gets faster.
  - **Manual** lets you choose one model. Picking a model switches to Manual mode.
  - Providers without a key are never auto-selected.
- **Bigger header mascot** – the buddy in the floating header is now 84 px by default (52–112 px in Settings → Buddy size).
- **On-device dictation with tinyasr** – Settings → **Speech to text · tinyasr** installs a speech model (Persian, English/Russian/Ukrainian, Arabic, French/German, Spanish/Italian/Portuguese, Chinese, Hindi/Marathi/Urdu, Turkish/Azerbaijani, Japanese, Korean, Indonesian/Malay, Vietnamese). The mic in the message box records 16 kHz PCM, transcribes fully on the phone with the [tinyasr](https://github.com/dkaraush/tinyasr) WASM engine, and puts the text in the composer. Voice never leaves the device. If no model is installed, 0vo falls back to the system speech recogniser.
- **New full-screen Call UI** – voice call is now a proper full-screen overlay with an animated orb, wave, live status pill, muted state, transcript bubbles, and clear Mute/Unmute and End controls. Back closes the call.
- **Fixes** – left-over thinking UI after a fresh launch, error mood chip, dock/composer safe spacing, long-chat scrolling, and menu cleanup.

## Features

- Streaming chat with markdown, code blocks with copy, tables, images and file attachments.
- Tools: web search/fetch, calculator, and more through OpenAI-compatible tool calls.
- Conversation history, search, pin/rename/delete, projects, memories, library and upcoming items.
- Voice call mode with speech recognition and text-to-speech.
- Light, dark and system themes with accent colours, text size and density.
- Model providers with connection tests, model fetching and per-model speed tracking.
- Works on Android 8.0+ (API 26+, target 35).

## Screenshots

| Welcome | Chat | Chat (dark) |
| --- | --- | --- |
| ![Welcome](docs/screenshots/welcome.png) | ![Chat](docs/screenshots/chat.png) | ![Chat dark](docs/screenshots/chat-dark.png) |

| Settings · Model | Speech to text | Dictation |
| --- | --- | --- |
| ![Model settings](docs/screenshots/settings-model.png) | ![Speech to text](docs/screenshots/speech-to-text.png) | ![Dictation](docs/screenshots/dictating.png) |

| Voice call | Call · listening | Drawer (dark) |
| --- | --- | --- |
| ![Call](docs/screenshots/call.png) | ![Call listening](docs/screenshots/call-listen.png) | ![Drawer](docs/screenshots/drawer-dark.png) |

## Project layout

```
web/                 Web UI (plain HTML/CSS/JS, no build step)
  index.html         App shell and overlays
  app.css            Design system and all screens
  providers.js       Provider presets and helpers
  core.js            State, prefs, routing, sheets, chrome measuring, buddy
  asr.js             tinyasr engine (WASM worker, model manager, dictation)
  chat.js            Chat, attachments, tools, model selection, dictation
  workspace.js       Projects, memories, library, upcoming
  settings.js        Settings, appearance, model providers, chat model, speech
  call.js            Full-screen voice call
  tinyasr/           Bundled tinyasr WASM engine, VAD model, licence
android/             Android shell (MainActivity, manifest, resources)
  java/ai/ovo/app/MainActivity.java
                     WebView bridge, file/model download, PCM recorder,
                     local asset/model serving for the ASR worker
tools/build-apk.sh   Builds, aligns and signs the APK (no Gradle)
dist/                Signed release APKs
docs/screenshots/    App screenshots (v1.2.0)
```

## Build

Requirements: JDK 17, Android SDK build-tools and platform 35. Gradle is not used.

```bash
JAVA_HOME=/path/to/jdk-17 ANDROID_SDK_ROOT=/path/to/android-sdk bash tools/build-apk.sh
```

The script compiles `MainActivity.java`, packages the web assets and `web/tinyasr/`, zipaligns, and signs the APK with the debug keystore. Output: `dist/0vo-1.2.0.apk`.

## How tinyasr dictation works

- On Android, Settings → Speech to text downloads `<model>.tzf.gz` from the tinyasr repository, gunzips it into the app's private `files/models/<model>.tzf`, and serves it (plus the bundled WASM and VAD files) to the WebView through `shouldInterceptRequest` at `https://appassets.androidplatform.net/...`.
- The mic uses Android `AudioRecord` (16 kHz, mono, PCM16, max 45 s). The bridge returns base64 PCM to JS, which converts it to float audio and runs the tinyasr WASM worker with greedy decoding.
- In a browser, models are stored in IndexedDB (`ovo-asr`) and unpacked with `DecompressionStream`; the same worker runs.
- Models are downloaded only when you tap Install. Nothing is sent to a server for transcription.

## Privacy

- API keys, chats, settings and speech models stay on the device.
- Requests go only to the provider endpoints you configure.
- Dictation audio is processed on-device; speech-to-text models are fetched from the official tinyasr GitHub repository only when installed.

## Notes

- The release APK is signed with the project debug keystore for direct sideloading.
- Native-only paths (WebView asset interception, AudioRecord PCM, model download to app storage, status-bar insets, TTS) cannot be exercised on a desktop browser; verify them on an Android device.

## Licence

The bundled tinyasr engine files in `web/tinyasr/` are covered by their own licence (`web/tinyasr/LICENSE`). The rest of the project is provided as-is.
