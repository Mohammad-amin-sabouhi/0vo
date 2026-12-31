# 0vo — personal AI agent for Android

0vo is a personal AI agent app for Android, inspired by nanoMuse and the 0vo workspace design.
It has one place for providers, API keys and models, real streaming chat, agent tools, voice calls and a local workspace.

## What is real

- **Model Providers** — one unified section for providers, API keys and models. Presets for OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI, Together AI, Perplexity, Ollama, LM Studio and custom OpenAI-compatible endpoints.
  - Paste a key, tap **Test & fetch models**. 0vo calls the provider's real `/models` endpoint, shows latency and fills the model list.
  - Choose models with checkboxes, set a default model, and use the provider for chat.
  - API keys stay in the app's private storage on the device and are sent only to the provider you chose.
- **Chat** — real streaming responses (SSE) with Markdown, code blocks with copy, tables, lists, reasoning display, stop, regenerate, copy, share and save to Library.
  - Attach images (sent to vision models) and text files.
  - Agent tools: web search, web page reader, calculator and current time. Tools run in a loop with OpenAI-compatible and Anthropic providers; Gemini supports streaming chat and vision.
  - Multiple conversations with rename, pin, duplicate, export and delete.
- **Voice call** — real speech recognition, streaming reply and text-to-speech using the phone's system services.
- **Workspace** — Library, Ideas, Goals with steps, Projects (instructions shared with a linked chat), Memories (added to the system prompt), Automations (run a saved prompt as a new chat; optional daily run on open), Upcoming, Recent Activity and Search.
- **Settings** — Light / Dark / System theme, monochrome (white) accent by default, other accents, text size, density, chat options, custom system prompt, export/import backup and erase.
- **Assistant Appearance** — customize the mascot (white by default): color, default mood, size, motion intensity, particles and header visibility. Try every mood live before you pick one.

There is no demo content, no simulated replies and no placeholder data. A fresh install starts with an empty workspace until you connect a provider.

## Interface (version 1.1)

- **Assistant moods:** the mascot reacts to real state: `think` while planning, `work` while a tool runs, `speak` while text streams, `listen` and `speak` on voice calls, `sad` with a soft shake on errors, and a springy pop when an answer is ready. A subtle halo behind the header follows the same mood.
- **Safe area:** the native shell pads the whole page for the status bar, camera cutout, navigation bar and keyboard, so nothing sits under system bars.
- **Keyboard:** the page shrinks above the keyboard, the bottom bar hides while typing, and the composer and open sheets stay visible.
- **Smooth chat:** answers are updated in place and appended without rebuilding the thread. The thread follows new text only when you are at the bottom; a "jump to latest" button appears when you scroll up.
- **Bottom sheets:** dialogs slide up as rounded bottom sheets on phones and float on wide screens. The drawer has a profile header, quick tiles, conversation previews and a theme switch.
- **Navigation:** the bottom bar has a sliding indicator, and page changes cross-fade with the View Transition API where available.
- **Error card:** failed requests show a clean message with a **Try again** button instead of raw provider output.

## Project layout

```
web/                    Web UI bundled into the APK as assets
  index.html            App shell
  app.css               Design system and layout
  buddy.js              Morphing assistant mascot (custom element, moods and aura ring)
  markdown.js           Safe Markdown renderer
  providers.js          Network bridge, provider presets and streaming clients + agent tools
  core.js               State, persistence, navigation, sheets, drawer
  chat.js               Chat, streaming, tool loop, attachments, model picker
  workspace.js          Library, Ideas, Goals, Projects, Memories, Automations, Tools
  settings.js           Model Providers, Settings, Appearance, Profile, Help, About, Search
  call.js               Voice call
android/                Native Android shell (Java, no third-party dependencies)
  AndroidManifest.xml
  java/ai/ovo/app/MainActivity.java   WebView, edge-to-edge insets, HTTP bridge, file picker, speech, TTS, downloads
  res/                  Theme, adaptive icon
  ovo-release.keystore  Signing key (store/key password: android)
tools/build-apk.sh      Build script (aapt2 + javac + d8 + zipalign + apksigner)
dist/0vo-1.1.0.apk      Built APK (signed)
docs/screenshots/       UI screenshots
```

## Build the APK

Requirements: JDK 17 and Android SDK with `platforms;android-35` and `build-tools;35.0.0`.

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_SDK_ROOT=/path/to/android-sdk
bash tools/build-apk.sh
```

The script compiles resources with `aapt2`, compiles Java, dexes with `d8`, adds `classes.dex`, aligns, signs and verifies the APK at `dist/0vo-1.1.0.apk`.

## Run the UI in a browser (development)

```bash
cd web && python3 -m http.server 3000
```

Direct browser requests to providers must pass CORS; the Android app uses the native HTTP bridge in `MainActivity.java`, so any provider works there.

## Notes

- Minimum Android version: 8.0 (API 26). Target: Android 15 (API 35).
- The manifest requests `INTERNET`, `ACCESS_NETWORK_STATE` and `RECORD_AUDIO` (for voice call and dictation). Android asks for the microphone permission the first time you use voice.
- `usesCleartextTraffic` is enabled so local providers such as Ollama on your network work with `http://` URLs.
- Backups exported from Settings do not include API keys.
