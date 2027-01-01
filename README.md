# 0vo

**Your calm, private AI workspace.** 0vo is a local-first AI chat app for Android, built with a WebView UI and a small Java shell. It talks directly to the model providers you choose (OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI, Together AI, Perplexity, Ollama, LM Studio, or any OpenAI-compatible endpoint) and keeps your chats on your device.

**Version:** 1.5.0 (versionCode 6) · APK: [dist/0vo-1.5.0.apk](dist/0vo-1.5.0.apk)

## What is new in 1.5.0

- **Much faster web search** – the `web_search` tool now races several free engines at once (FreeSerp, DuckDuckGo html + lite, Bing RSS, SearX instances, Mojeek, Google News RSS, Wikipedia, DuckDuckGo Instant Answers) and answers with the first good result. If an engine is slow or down, the others still answer, so search never stalls. The app also remembers which engines win most often and tries those first.
- **Model rotation / always an answer** – generation now tries up to 4 models in order of measured speed. If the selected model fails, 0vo automatically retries on the next fastest one (with a 90-second cool-down for models that just failed) and shows the switch in the steps card. No more dead ends when one provider is down.
- **Better answer-length detection** – adaptive detail now always produces a real answer (short, medium or deep); it never puts the model into a silent "no answer" mode, even for unclear input.
- **Faster speech model downloads** – the ~35 MB dictation models now download in 4 parallel range parts with automatic mirror fallback (jsDelivr, gitmirror, ghproxy), several times faster on fast connections. The Android downloader uses larger buffers too, and app-update downloads are buffered at 256 KB.
- **Calendar (like Google Calendar)** – new Tools → **Calendar** page with Month, Week and Day views, an Agenda sheet, colored all-day/timed events, today highlight and tap-to-add on an empty hour. The AI can manage it with three new tools: `add_event`, `list_events`, `delete_event`. Events also show on the Upcoming page and ride along in backups.
- **Upcoming page** – now also shows the next calendar events.
- **Free built-in model** – 0vo now ships with **0vo Free** (Pollinations, no API key). It is added automatically when you have no providers, and Settings has an **Add 0vo Free model (no key needed)** button. The app works out of the box.
- **Stronger real web search** – the web search tool now uses the FreeSerp API (`freeserp.ai`, no key) with a DuckDuckGo scrape fallback, so results are real and current.
- **Connections** – new Tools → **Connections** page. Connect Gmail, Google Tasks, Google Sheets, Google Calendar and Google Drive with an access token you paste in; each connection adds AI tools (search mail, list/add tasks, read/append sheets, upcoming events, search Drive). Tokens stay on your device and are not part of an export.
- **Tasks page** – daily tasks are now a real section, not only part of Upcoming: add, edit, complete and delete tasks, repeating tasks refresh on their own, and the AI can add or complete tasks with tools.
- **AI can act for you** – new agent tools: save a memory, create/cancel/list automations, add/complete/list tasks, save a goal. The assistant fills your Memories automatically when you share preferences, facts or projects (switch in Settings → Smart features).
- **Smart features** – new Settings section: **Adaptive detail** (short answers to quick questions, deeper answers to hard ones) and **Auto memories**.
- **Better chat UX** – copy and edit buttons on your own messages, a redesigned drawer with quick tiles and chat search, richer tool labels.
- **Smoother scrolling** – chat content uses lazy rendering and the app pauses effects and shadows while scrolling, so long chats no longer lag.
- **Fixed Tools visuals** – the Tools page groups and cards render correctly again.

## What is new in 1.3.0

- **Separate floating top controls** – the header no longer has an outer frame. The menu button, the assistant mascot and the call button each float on their own glass circle with blur, like Muse. Chat messages blur and fade behind them.
- **In-app updates from GitHub Releases** – Tools → **App Updates** checks the latest release in `Mohammad-amin-sabouhi/0vo`, shows the version and release notes, downloads the APK and opens the Android installer. Android may ask you to allow 0vo to install apps the first time.
- **Projects, Memories and Automation now open and work** – fixed the page routing bug that sent all three back to Chat.
  - **Projects:** create a project with instructions, attach Library files and chats, and start a new chat from the project card. Project instructions and file text go to the model in every chat of that project. Chats also have a **Project** option in their menu and show a project tag above the thread.
  - **Memories:** add, edit, pin and delete memories; they are shared with the model in every chat. Settings → Chat has a **Use memories** switch.
  - **Automation:** create automations with a prompt and a trigger (Manual, Daily, every 6 or 12 hours), run them now with the play button, enable or disable them, and see the last run. Scheduled automations run in a new chat when 0vo opens and their interval is due.
  - The drawer now has tiles for Projects, Memories, Automation, Library, Upcoming and Tools.
- **Themes, backgrounds and color effects** in Settings:
  - 7 color themes: Default, Aurora, Midnight, Sepia, Rose, Forest and AMOLED.
  - 9 accents: Mono, Ocean, Forest, Amber, Violet, Rose, Sky, Coral and Plum.
  - 7 backgrounds: Plain, Glow, Aurora, Mesh, Dots, Grid and Photo. A photo is resized on the phone and saved in IndexedDB only on this device.
  - Effects: color glow, accent gradients, background motion, glass opacity and glass blur.
- **General fixes** – Projects list hides the unused filter, update tag shows one `v`, records get a glass card over custom backgrounds for readability, and the background fade under the top controls is softer.

## Features

- Streaming chat with markdown, code blocks with copy, tables, images and file attachments.
- Agent tools: web search/fetch, calculator and current time.
- Conversation history, search, pin/rename/duplicate/delete, projects, memories, automation.
- Workspace pages: Library, Ideas, Goals, Projects, Memories, Automation, Upcoming, Activity, Tools.
- Voice call mode with a full-screen call UI, speech recognition and text-to-speech.
- On-device dictation with tinyasr: install a speech model in Settings → Speech to text and tap the mic in the message box.
- Light, dark and system mode plus color themes, backgrounds, accents and glass controls.
- Model providers with connection tests, model fetching and per-model speed tracking. Chat model uses Auto (fastest) or Manual selection in Settings.
- Works on Android 8.0+ (API 26+, target 35).

## Screenshots

| Welcome | Chat in a project | Drawer |
| --- | --- | --- |
| ![Welcome](docs/screenshots/welcome.png) | ![Chat in a project](docs/screenshots/chat-project.png) | ![Drawer](docs/screenshots/drawer.png) |

| Settings · themes | Background & effects | App Updates |
| --- | --- | --- |
| ![Themes](docs/screenshots/settings-themes.png) | ![Background and effects](docs/screenshots/settings-background.png) | ![App Updates](docs/screenshots/update.png) |

| Projects | Automation | Call |
| --- | --- | --- |
| ![Projects](docs/screenshots/projects.png) | ![Automation](docs/screenshots/automation.png) | ![Call](docs/screenshots/call.png) |

## Project layout

```
web/                 Web UI (plain HTML/CSS/JS, no build step)
  index.html         App shell and overlays
  app.css            Design system, themes, backgrounds and screens
  providers.js       Provider presets and model clients
  core.js            State, prefs, routing, sheets, chrome measuring, buddy
  asr.js             tinyasr engine (WASM worker, model manager, dictation)
  chat.js            Chat, attachments, tools, model selection, dictation
  workspace.js       Library, Ideas, Goals, Projects, Memories, Automation, Tools
  settings.js        Settings, appearance, providers, chat model, speech
  update.js          GitHub Releases update check and install flow
  call.js            Full-screen voice call
  tinyasr/           Bundled tinyasr WASM engine, VAD model, licence
android/             Android shell
  java/ai/ovo/app/MainActivity.java
                     WebView bridge, network, audio, speech, TTS,
                     model and update downloads, local asset serving
  java/ai/ovo/app/UpdateProvider.java
                     Read-only content provider for the update APK
  AndroidManifest.xml
tools/build-apk.sh   Builds, aligns and signs the APK (no Gradle)
dist/                Signed release APKs
docs/screenshots/    App screenshots (v1.3.0)
```

## Build

Requirements: JDK 17, Android SDK build-tools and platform 35. Gradle is not used.

```bash
JAVA_HOME=/path/to/jdk-17 ANDROID_SDK_ROOT=/path/to/android-sdk bash tools/build-apk.sh
```

The script compiles the Java files, packages the web assets and `web/tinyasr/`, zipaligns, and signs the APK with `android/ovo-release.keystore`. Output: `dist/0vo-1.3.0.apk`.

Keep the same keystore for later versions. Android only installs an update over an existing app when both APKs have the same signing key and the new version has a higher version code.

## How app updates work

- Open **Tools → App Updates** and tap **Check now**. 0vo requests `https://api.github.com/repos/Mohammad-amin-sabouhi/0vo/releases/latest`.
- If the release tag is newer than the installed version, 0vo shows the notes and a **Download & install** button.
- On Android, the APK is downloaded from the release asset URL on GitHub to the app cache, then handed to the system package installer through `UpdateProvider`. If the app lacks install permission, 0vo opens the Android permission screen and continues when you return.
- Put the new signed APK in GitHub Releases (for example tag `v1.5.0` with asset `0vo-1.5.0.apk`) and raise `VERSION` and the version code in `tools/build-apk.sh` and `android/AndroidManifest.xml`.
- In a desktop browser, the button opens the GitHub release page instead.

## How tinyasr dictation works

- Settings → Speech to text downloads `<model>.tzf.gz` from the tinyasr repository, gunzips it into the app's private `files/models/<model>.tzf`, and serves it (plus the bundled WASM and VAD files) to the WebView through `shouldInterceptRequest`.
- The mic uses Android `AudioRecord` (16 kHz, mono, PCM16, max 45 s). The bridge returns base64 PCM to JS, which converts it to float audio and runs the tinyasr WASM worker.
- In a browser, models are stored in IndexedDB and unpacked with `DecompressionStream`; the same worker runs.
- Models download only when you tap Install. Nothing is sent to a server for transcription.

## Privacy

- API keys, chats, settings, backgrounds and speech models stay on the device.
- Requests go only to the provider endpoints you configure, GitHub when you check for updates, and the tinyasr GitHub repository when you install a speech model.
- Dictation audio is processed on-device.

## Notes

- Release APKs are signed with the project keystore in `android/` for direct sideloading.
- Native-only paths (installer handoff, WebView asset interception, AudioRecord PCM, model and update downloads, status-bar insets, TTS) cannot be exercised on a desktop browser; verify them on an Android device.

## Licence

The bundled tinyasr engine files in `web/tinyasr/` are covered by their own licence (`web/tinyasr/LICENSE`). The rest of the project is provided as-is.
