package ai.ovo.app;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.GZIPInputStream;

public class MainActivity extends Activity {
    private static final int REQ_FILE = 4101;
    private static final int REQ_MIC = 4102;
    private static final int REQ_REC_PCM = 4103;
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private WebView web;
    private FrameLayout root;
    private ValueCallback<Uri[]> fileCallback;
    private boolean lastKeyboard = false;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final Map<String, HttpURLConnection> active = new ConcurrentHashMap<>();

    private SpeechRecognizer recognizer;
    private boolean pendingListen = false;
    private volatile boolean pcmRecording = false, pcmCancel = true, pcmPending = false;
    private volatile AudioRecord audioRecord;
    private volatile boolean updateBusy = false;
    private File pendingUpdate = null;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingSpeech = null;

    @SuppressWarnings("deprecation")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            window.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        if (Build.VERSION.SDK_INT >= 30) {
            // Draw edge to edge, but pad the root view so no page sits under the status bar,
            // the navigation bar, a camera cutout or the keyboard.
            window.setDecorFitsSystemWindows(false);
            final int safeTypes = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(safeTypes);
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                boolean keyboard = insets.isVisible(WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                if (keyboard != lastKeyboard) {
                    lastKeyboard = keyboard;
                    js("window.__ime && window.__ime(" + keyboard + ")");
                }
                return WindowInsets.CONSUMED;
            });
            root.post(() -> root.requestApplyInsets());
        } else {
            // Older versions lay the window out between the system bars on their own.
            root.setFitsSystemWindows(true);
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost())) return serveLocal(uri);
                return null;
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && uri.getScheme() != null && (uri.getScheme().startsWith("http") || uri.getScheme().startsWith("https"))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    String[] accept = params.getAcceptTypes();
                    if (accept != null && accept.length > 0 && accept[0] != null && !accept[0].isEmpty()) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, accept);
                        if (accept[0].contains("/") || accept[0].startsWith(".")) intent.setType(accept[0].startsWith(".") ? "*/*" : accept[0]);
                    }
                    startActivityForResult(Intent.createChooser(intent, "Choose file"), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker available", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "OvoNative");
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    List<Uri> list = new ArrayList<>();
                    for (int i = 0; i < clip.getItemCount(); i++) list.add(clip.getItemAt(i).getUri());
                    result = list.toArray(new Uri[0]);
                } else if (data.getData() != null) {
                    result = new Uri[]{ data.getData() };
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingListen && granted) startListeningInternal();
            else if (pendingListen) js("window.__speechError && window.__speechError('Microphone permission denied')");
            pendingListen = false;
        }
        if (requestCode == REQ_REC_PCM) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            boolean pending = pcmPending;
            pcmPending = false;
            if (!pending) return;
            if (pcmCancel) js("window.__pcmCancel && window.__pcmCancel()");
            else if (granted) startPcmInternal();
            else js("window.__pcmError && window.__pcmError('Microphone permission denied')");
        }
    }

    @Override
    protected void onDestroy() {
        pcmRecording = false; pcmCancel = true; pcmPending = false;
        try { AudioRecord r = audioRecord; if (r != null) r.stop(); } catch (Exception ignored) { }
        try { if (recognizer != null) { recognizer.destroy(); recognizer = null; } } catch (Exception ignored) { }
        try { if (tts != null) { tts.stop(); tts.shutdown(); tts = null; } } catch (Exception ignored) { }
        for (HttpURLConnection c : active.values()) { try { c.disconnect(); } catch (Exception ignored) { } }
        active.clear();
        try { web.destroy(); } catch (Exception ignored) { }
        pool.shutdownNow();
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingUpdate != null && canInstallPackages()) {
            File f = pendingUpdate;
            pendingUpdate = null;
            installApk(f);
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){try{return !!(window.App&&App.handleBack&&App.handleBack())}catch(e){return false}})()", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    private static String jsQuote(String s) {
        if (s == null) return "null";
        return JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private void js(final String code) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(code, null);
        });
    }

    private void setSystemTheme(boolean dark) {
        runOnUiThread(() -> {
            int bg = dark ? 0xFF121316 : 0xFFFFFFFF;
            root.setBackgroundColor(bg);
            web.setBackgroundColor(bg);
            Window w = getWindow();
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    c.setSystemBarsAppearance(dark ? 0 : mask, mask);
                }
            } else {
                View decor = w.getDecorView();
                int flags = decor.getSystemUiVisibility();
                int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                decor.setSystemUiVisibility(dark ? (flags & ~light) : (flags | light));
            }
        });
    }

    /* ---------------- Local files for tinyasr (models + wasm/VAD assets) ---------------- */
    private WebResourceResponse localError(Map<String, String> headers, int code, String reason) {
        return new WebResourceResponse("text/plain", null, code, reason, headers, new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse serveLocal(Uri uri) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Expose-Headers", "Content-Length");
        headers.put("Cache-Control", "no-store");
        String path = uri.getPath();
        try {
            InputStream in;
            long len = -1;
            String mime = "application/octet-stream";
            if (path != null && path.startsWith("/models/")) {
                String name = path.substring("/models/".length());
                if (!name.matches("[a-z0-9-]+\\.tzf")) return localError(headers, 403, "Forbidden");
                File f = new File(new File(getFilesDir(), "models"), name);
                if (!f.isFile()) return localError(headers, 404, "Not installed");
                len = f.length();
                in = new FileInputStream(f);
            } else if (path != null && path.startsWith("/assets/")) {
                String rel = path.substring("/assets/".length());
                if (rel.contains("..") || rel.startsWith("/")) return localError(headers, 403, "Forbidden");
                if (rel.endsWith(".wasm")) mime = "application/wasm";
                String asset = "www/" + rel;
                in = getAssets().open(asset);
                try (android.content.res.AssetFileDescriptor afd = getAssets().openFd(asset)) { len = afd.getLength(); } catch (Exception ignored) { }
            } else {
                return localError(headers, 404, "Not found");
            }
            if (len >= 0) headers.put("Content-Length", String.valueOf(len));
            return new WebResourceResponse(mime, null, 200, "OK", headers, in);
        } catch (Exception e) {
            return localError(headers, 404, "Not found");
        }
    }

    /* ---------------- tinyasr PCM recorder ---------------- */
    private void startPcmInternal() {
        if (pcmRecording) return;
        pcmCancel = false;
        pool.execute(() -> {
            final int rate = 16000;
            AudioRecord rec = null;
            try {
                if (pcmCancel) { js("window.__pcmCancel && window.__pcmCancel()"); return; }
                int min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                if (min <= 0) min = rate;
                rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min * 2, rate * 2));
                if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new Exception("Microphone is busy");
                audioRecord = rec;
                pcmRecording = true;
                rec.startRecording();
                js("window.__pcmStarted && window.__pcmStarted()");
                ByteArrayOutputStream out = new ByteArrayOutputStream(rate * 2 * 16);
                byte[] buf = new byte[3200];
                int maxBytes = rate * 2 * 45;
                while (pcmRecording && !pcmCancel && out.size() < maxBytes) {
                    int n = rec.read(buf, 0, buf.length);
                    if (n > 0) out.write(buf, 0, n);
                }
                try { rec.stop(); } catch (Exception ignored) { }
                pcmRecording = false;
                if (pcmCancel) {
                    js("window.__pcmCancel && window.__pcmCancel()");
                } else {
                    byte[] data = out.toByteArray();
                    js("window.__pcmResult && window.__pcmResult(" + jsQuote(Base64.encodeToString(data, Base64.NO_WRAP)) + "," + rate + ",'')");
                }
            } catch (Exception e) {
                pcmRecording = false;
                if (pcmCancel) { js("window.__pcmCancel && window.__pcmCancel()"); return; }
                String msg = e.getMessage() == null ? "Microphone unavailable" : e.getMessage();
                js("window.__pcmError && window.__pcmError(" + jsQuote(msg) + ")");
            } finally {
                if (rec != null) { try { rec.release(); } catch (Exception ignored) { } }
                if (audioRecord == rec) audioRecord = null;
            }
        });
    }

    /* ---------------- Speech ---------------- */
    private void startListeningInternal() {
        runOnUiThread(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                    js("window.__speechError && window.__speechError('Speech recognition is not available on this device')");
                    return;
                }
                if (recognizer == null) {
                    recognizer = SpeechRecognizer.createSpeechRecognizer(this);
                    recognizer.setRecognitionListener(new RecognitionListener() {
                        @Override public void onReadyForSpeech(Bundle params) { js("window.__speechStart && window.__speechStart()"); }
                        @Override public void onBeginningOfSpeech() { }
                        @Override public void onRmsChanged(float rmsdB) { }
                        @Override public void onBufferReceived(byte[] buffer) { }
                        @Override public void onEndOfSpeech() { }
                        @Override public void onError(int error) {
                            String msg;
                            switch (error) {
                                case SpeechRecognizer.ERROR_NO_MATCH: msg = "No speech recognized"; break;
                                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: msg = "No speech heard"; break;
                                case SpeechRecognizer.ERROR_AUDIO: msg = "Audio error"; break;
                                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: msg = "Microphone permission denied"; break;
                                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: msg = "Recognizer busy"; break;
                                case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: msg = "Speech service needs a network connection"; break;
                                default: msg = "Speech error " + error;
                            }
                            js("window.__speechError && window.__speechError(" + jsQuote(msg) + ")");
                            js("window.__speechEnd && window.__speechEnd()");
                        }
                        @Override public void onResults(Bundle results) {
                            ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                            String text = (list != null && !list.isEmpty()) ? list.get(0) : "";
                            js("window.__speechResult && window.__speechResult(" + jsQuote(text) + ", true)");
                            js("window.__speechEnd && window.__speechEnd()");
                        }
                        @Override public void onPartialResults(Bundle partialResults) { }
                        @Override public void onEvent(int eventType, Bundle params) { }
                    });
                }
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
                recognizer.startListening(intent);
            } catch (Exception e) {
                js("window.__speechError && window.__speechError(" + jsQuote("Speech failed: " + e.getMessage()) + ")");
            }
        });
    }

    private void speakInternal(final String text) {
        runOnUiThread(() -> {
            try {
                if (tts == null) {
                    pendingSpeech = text;
                    tts = new TextToSpeech(this, status -> {
                        ttsReady = status == TextToSpeech.SUCCESS;
                        if (ttsReady && tts != null) {
                            tts.setLanguage(Locale.getDefault());
                            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                                @Override public void onStart(String utteranceId) { }
                                @Override public void onDone(String utteranceId) { js("window.__ttsDone && window.__ttsDone()"); }
                                @Override public void onError(String utteranceId) { js("window.__ttsDone && window.__ttsDone()"); }
                            });
                            if (pendingSpeech != null) {
                                String p = pendingSpeech; pendingSpeech = null;
                                tts.speak(p, TextToSpeech.QUEUE_FLUSH, null, "ovo-" + System.currentTimeMillis());
                            }
                        } else {
                            js("window.__ttsDone && window.__ttsDone()");
                        }
                    });
                    return;
                }
                if (ttsReady) {
                    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ovo-" + System.currentTimeMillis());
                } else {
                    pendingSpeech = text;
                }
            } catch (Exception e) {
                js("window.__ttsDone && window.__ttsDone()");
            }
        });
    }

    /* ---------------- Native bridge ---------------- */
    private class Bridge {
        @JavascriptInterface
        public void setTheme(boolean dark) { setSystemTheme(dark); }

        @JavascriptInterface
        public void netRequest(final String id, final String method, final String url, final String headersJson, final String body, final int timeoutMs) {
            pool.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = open(method, url, headersJson, body, timeoutMs);
                    int status = conn.getResponseCode();
                    InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    String text = readAll(is);
                    String headers = headersJson(conn);
                    js("window.__netResponse && window.__netResponse(" + jsQuote(id) + "," + status + "," + jsQuote(headers) + "," + jsQuote(text) + "," + jsQuote("") + ")");
                } catch (Exception e) {
                    String msg = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                    js("window.__netResponse && window.__netResponse(" + jsQuote(id) + ",0," + jsQuote("{}") + "," + jsQuote("") + "," + jsQuote(friendly(e, msg)) + ")");
                } finally {
                    if (conn != null) try { conn.disconnect(); } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void netStream(final String id, final String method, final String url, final String headersJson, final String body, final int timeoutMs) {
            pool.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = open(method, url, headersJson, body, timeoutMs);
                    active.put(id, conn);
                    int status = conn.getResponseCode();
                    String headers = headersJson(conn);
                    js("window.__netHead && window.__netHead(" + jsQuote(id) + "," + status + "," + jsQuote(headers) + ")");
                    InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    if (is != null) {
                        InputStreamReader reader = new InputStreamReader(is, StandardCharsets.UTF_8);
                        char[] buf = new char[2048];
                        int n;
                        while ((n = reader.read(buf)) != -1) {
                            String chunk = new String(buf, 0, n);
                            js("window.__netChunk && window.__netChunk(" + jsQuote(id) + "," + jsQuote(chunk) + ")");
                        }
                        reader.close();
                    }
                    js("window.__netClose && window.__netClose(" + jsQuote(id) + "," + status + "," + jsQuote("") + "," + jsQuote("") + ")");
                } catch (Exception e) {
                    String msg = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                    js("window.__netClose && window.__netClose(" + jsQuote(id) + ",0," + jsQuote("") + "," + jsQuote(friendly(e, msg)) + ")");
                } finally {
                    active.remove(id);
                    if (conn != null) try { conn.disconnect(); } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void netAbort(String id) {
            HttpURLConnection c = active.remove(id);
            if (c != null) try { c.disconnect(); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("0vo", text == null ? "" : text));
            });
        }

        @JavascriptInterface
        public void share(final String text, final String title) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title == null ? "0vo" : title);
                    i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                    startActivity(Intent.createChooser(i, "Share"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Nothing can receive the share", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String saveFile(String name, String text) {
            try {
                String safe = name == null ? "0vo.txt" : name.replaceAll("[^\\w.\\- ]+", "_");
                byte[] bytes = (text == null ? "" : text).getBytes(StandardCharsets.UTF_8);
                String mime = safe.endsWith(".json") ? "application/json" : safe.endsWith(".md") ? "text/markdown" : "text/plain";
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/0vo");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "";
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os != null) os.write(bytes);
                    }
                    return "Downloads/0vo/" + safe;
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "0vo");
                    if (!dir.exists()) dir.mkdirs();
                    File f = new File(dir, safe);
                    try (FileOutputStream fos = new FileOutputStream(f)) { fos.write(bytes); }
                    return f.getAbsolutePath();
                }
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void startPcmRecording() {
            if (pcmRecording) return;
            pcmCancel = false;
            if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pcmPending = true;
                runOnUiThread(() -> requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_REC_PCM));
                return;
            }
            startPcmInternal();
        }

        @JavascriptInterface
        public void stopPcmRecording() {
            pcmPending = false;
            pcmRecording = false;
            pcmCancel = true;
        }

        @JavascriptInterface
        public boolean modelInstalled(String file) {
            if (file == null || !file.matches("[a-z0-9-]+\\.tzf")) return false;
            File f = new File(new File(getFilesDir(), "models"), file);
            return f.isFile() && f.length() > 0;
        }

        @JavascriptInterface
        public void deleteModel(String file) {
            if (file == null || !file.matches("[a-z0-9-]+\\.tzf")) return;
            File dir = new File(getFilesDir(), "models");
            try { new File(dir, file).delete(); } catch (Exception ignored) { }
            try { new File(dir, file + ".part").delete(); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void installModel(final String file, final String url) {
            if (file == null || !file.matches("[a-z0-9-]+\\.tzf")) return;
            if (url == null || !url.startsWith("https://raw.githubusercontent.com/dkaraush/tinyasr/")) {
                js("window.__asrDone && window.__asrDone(" + jsQuote(file) + ",false,'Invalid model URL')");
                return;
            }
            pool.execute(() -> {
                File dir = new File(getFilesDir(), "models");
                if (!dir.exists()) dir.mkdirs();
                File part = new File(dir, file + ".part");
                File out = new File(dir, file);
                HttpURLConnection conn = null;
                try {
                    if (out.isFile() && out.length() > 0) {
                        js("window.__asrDone && window.__asrDone(" + jsQuote(file) + ",true,'')");
                        return;
                    }
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(90000);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("Accept-Encoding", "identity");
                    conn.setRequestProperty("Cache-Control", "no-cache");
                    conn.setUseCaches(false);
                    // Keep-Alive keeps the TCP window open and the download fast.
                    try { conn.setRequestProperty("Connection", "Keep-Alive"); } catch (Exception ignored) { }
                    int status = conn.getResponseCode();
                    if (status < 200 || status >= 300) throw new Exception("Download failed (HTTP " + status + ")");
                    final long total = Math.max(0, conn.getContentLengthLong());
                    final long[] got = { 0 }, lastAt = { 0 };
                    FilterInputStream counter = new FilterInputStream(conn.getInputStream()) {
                        @Override public int read(byte[] b, int off, int len) throws IOException {
                            int n = super.read(b, off, len);
                            if (n > 0) {
                                got[0] += n;
                                long now = System.currentTimeMillis();
                                if (now - lastAt[0] > 120) {
                                    lastAt[0] = now;
                                    js("window.__asrProgress && window.__asrProgress(" + jsQuote(file) + "," + got[0] + "," + total + ")");
                                }
                            }
                            return n;
                        }
                        @Override public int read() throws IOException {
                            int c = super.read();
                            if (c >= 0) got[0]++;
                            return c;
                        }
                    };
                    try (GZIPInputStream gz = new GZIPInputStream(counter, 65536); FileOutputStream fos = new FileOutputStream(part)) {
                        byte[] buf = new byte[262144];
                        int n;
                        while ((n = gz.read(buf)) != -1) fos.write(buf, 0, n);
                        fos.flush();
                    }
                    if (!part.renameTo(out)) throw new Exception("Could not save the model file");
                    js("window.__asrDone && window.__asrDone(" + jsQuote(file) + ",true,'')");
                } catch (Exception e) {
                    try { part.delete(); } catch (Exception ignored) { }
                    String msg = e.getMessage() == null ? "Download failed" : e.getMessage();
                    js("window.__asrDone && window.__asrDone(" + jsQuote(file) + ",false," + jsQuote(msg) + ")");
                } finally {
                    if (conn != null) try { conn.disconnect(); } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void startListening() {
            if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pendingListen = true;
                runOnUiThread(() -> requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_MIC));
                return;
            }
            startListeningInternal();
        }

        @JavascriptInterface
        public void stopListening() {
            runOnUiThread(() -> { try { if (recognizer != null) recognizer.stopListening(); } catch (Exception ignored) { } });
        }

        @JavascriptInterface
        public void speak(String text) { speakInternal(text); }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(() -> { try { if (tts != null) tts.stop(); } catch (Exception ignored) { } });
        }

        @JavascriptInterface
        public void installUpdate(final String url, final String version) {
            if (url == null) { updateJs("error", 0, 0, "Missing update URL"); return; }
            Uri u = Uri.parse(url);
            String scheme = u.getScheme(), host = u.getHost();
            if (!"https".equals(scheme) || host == null || !(host.equals("github.com") || host.endsWith(".githubusercontent.com"))) {
                updateJs("error", 0, 0, "Update URL is not from GitHub");
                return;
            }
            if (updateBusy) { updateJs("error", 0, 0, "An update is already downloading"); return; }
            updateBusy = true;
            String cleanVersion = version == null ? "new" : version.replaceAll("[^0-9A-Za-z._-]", "");
            final String safeVersion = cleanVersion.isEmpty() ? "new" : cleanVersion;
            try {
                pool.execute(() -> downloadUpdate(url, safeVersion));
            } catch (Exception e) {
                updateBusy = false;
                updateJs("error", 0, 0, "Could not start the update");
            }
        }

        @JavascriptInterface
        public String platform() { return "android"; }

        @JavascriptInterface
        public void toast(String text) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, text == null ? "" : text, Toast.LENGTH_SHORT).show());
        }
    }

    /* ---------------- App update from GitHub Releases ---------------- */
    private void updateJs(String phase, long got, long total, String msg) {
        js("window.__updateProgress && window.__updateProgress(" + jsQuote(phase) + "," + got + "," + total + "," + jsQuote(msg == null ? "" : msg) + ")");
    }

    private boolean canInstallPackages() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private void installApk(final File file) {
        runOnUiThread(() -> {
            if (file == null || !file.isFile()) { updateJs("error", 0, 0, "The update file is missing"); return; }
            if (!canInstallPackages()) {
                pendingUpdate = file;
                updateJs("permission", 0, 0, "");
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    updateJs("error", 0, 0, "Open Settings and allow 0vo to install apps");
                }
                return;
            }
            try {
                Uri uri = UpdateProvider.uriFor(this, file);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                updateJs("install", 0, 0, "");
            } catch (Exception e) {
                updateJs("error", 0, 0, "Could not open the Android installer");
            }
        });
    }

    private void downloadUpdate(final String url, final String version) {
        HttpURLConnection conn = null;
        File tmp = null;
        try {
            File dir = new File(getCacheDir(), "updates");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Cannot create the update folder");
            String name = "ovo-update-" + version + ".apk";
            File out = new File(dir, name);
            tmp = new File(dir, name + ".part");
            conn = open("GET", url, null, null, 60000);
            conn.setRequestProperty("Accept", "application/octet-stream");
            conn.setRequestProperty("User-Agent", "0vo-Android");
            int code = conn.getResponseCode();
            if (code != 200) throw new IOException("Download failed (HTTP " + code + ")");
            final long total = Math.max(0, conn.getContentLengthLong());
            long got = 0, lastAt = 0;
            updateJs("downloading", 0, total, "");
            try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(tmp)) {
                byte[] buf = new byte[262144];
                int n;
                while ((n = in.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    got += n;
                    long now = System.currentTimeMillis();
                    if (now - lastAt >= 200) { lastAt = now; updateJs("downloading", got, total, ""); }
                }
                fos.flush();
            }
            if (out.exists()) out.delete();
            if (!tmp.renameTo(out)) throw new IOException("Could not save the update file");
            tmp = null;
            updateJs("downloading", got, total > 0 ? total : got, "");
            installApk(out);
        } catch (Exception e) {
            if (tmp != null) { try { tmp.delete(); } catch (Exception ignored) { } }
            String msg = e.getMessage();
            updateJs("error", 0, 0, msg == null || msg.isEmpty() ? "Download failed" : msg);
        } finally {
            updateBusy = false;
            if (conn != null) try { conn.disconnect(); } catch (Exception ignored) { }
        }
    }

    private HttpURLConnection open(String method, String url, String headersJson, String body, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestMethod(method == null || method.isEmpty() ? "GET" : method.toUpperCase(Locale.US));
        conn.setConnectTimeout(Math.min(Math.max(timeoutMs, 5000), 30000));
        conn.setReadTimeout(Math.max(timeoutMs, 5000));
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept-Charset", "utf-8");
        if (headersJson != null && !headersJson.isEmpty()) {
            try {
                JSONObject h = new JSONObject(headersJson);
                java.util.Iterator<String> keys = h.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    conn.setRequestProperty(k, h.optString(k, ""));
                }
            } catch (Exception ignored) { }
        }
        if (body != null && !body.isEmpty() && !"GET".equalsIgnoreCase(method)) {
            conn.setDoOutput(true);
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream os = conn.getOutputStream()) { os.write(bytes); }
        }
        conn.connect();
        return conn;
    }

    private static String headersJson(HttpURLConnection conn) {
        JSONObject o = new JSONObject();
        try {
            Map<String, List<String>> fields = conn.getHeaderFields();
            for (Map.Entry<String, List<String>> e : fields.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                String joined = String.join(", ", e.getValue());
                try { o.put(e.getKey().toLowerCase(Locale.US), joined); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
        return o.toString();
    }

    private static String readAll(InputStream is) throws Exception {
        if (is == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8), 8192)) {
            char[] buf = new char[4096];
            int n;
            while ((n = r.read(buf)) != -1) sb.append(buf, 0, n);
        }
        return sb.toString();
    }

    private static String friendly(Exception e, String msg) {
        if (e instanceof java.net.SocketTimeoutException) return "Request timed out";
        if (e instanceof java.net.UnknownHostException) return "Cannot reach the server. Check your internet connection.";
        if (e instanceof javax.net.ssl.SSLException) return "Secure connection failed: " + msg;
        if (e instanceof java.net.ConnectException) return "Connection refused by the server.";
        return msg == null || msg.isEmpty() ? "Network request failed" : msg;
    }
}
