package de.triple1gang.darts;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.CalendarContract;
import android.speech.tts.TextToSpeech;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Zeigt die Web-App aus den Assets an. Bewusst ohne Bibliotheken, damit sie ab Android 5 läuft.
 */
public class MainActivity extends Activity {
    /** Feste Adresse: Daran hängen die gespeicherten Daten, nie ändern. */
    private static final String HOST = "localhost";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int MIN_WEBVIEW = 57;
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;

    private WebView web;
    private ValueCallback<Uri[]> picked;
    private String pendingSave;
    /** Startet erst bei der ersten Ansage, damit sie sonst keinen Speicher belegt */
    private TextToSpeech speech;
    private boolean speechReady;
    private final List<String> unspoken = new ArrayList<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 35) keepClearOfBars();
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            // WebView fehlt oder wird gerade aktualisiert
            showHint(getString(R.string.no_webview));
            return;
        }
        WebSettings s = web.getSettings();
        int version = chromeVersion(s.getUserAgentString());
        if (version > 0 && version < MIN_WEBVIEW) {
            web.destroy();
            web = null;
            showHint(getString(R.string.old_webview, version));
            return;
        }
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setBackgroundColor(0xFF171614);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(), "T1G");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 36) listenForBack();
        if (state == null || web.restoreState(state) == null) web.loadUrl(START);
    }

    /** Ab Android 15 liegt die App immer hinter Leisten, Kameraloch und Tastatur. Der Rand hält sie wie bisher davon frei. */
    @TargetApi(35)
    private void keepClearOfBars() {
        View content = findViewById(android.R.id.content);
        content.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    /** Ab Android 16 ruft das System onBackPressed nicht mehr auf. */
    @TargetApi(36)
    private void listenForBack() {
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
    }

    private static int chromeVersion(String agent) {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(agent == null ? "" : agent);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    private void showHint(String message) {
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(pad, pad, pad, pad);
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextSize(20);
        text.setPadding(0, 0, 0, pad);
        Button store = new Button(this);
        store.setText(R.string.open_store);
        store.setOnClickListener(v -> open(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")));
        box.addView(text);
        box.addView(store, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(box);
    }

    private void open(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // kein Browser installiert
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (speech != null) speech.shutdown();
        speech = null;
        if (web != null) {
            ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        goBack();
    }

    private void goBack() {
        web.evaluateJavascript("window.t1gBack ? window.t1gBack() : false", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK_FILE && picked != null) {
            picked.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picked = null;
        } else if (request == SAVE_FILE) {
            boolean ok = uri != null && pendingSave != null && write(uri, pendingSave);
            pendingSave = null;
            saved(ok);
        }
    }

    private boolean write(Uri uri, String text) {
        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            if (out == null) return false;
            out.write(text.getBytes(Charset.forName("UTF-8")));
            return true;
        } catch (IOException | SecurityException e) {
            return false;
        }
    }

    private void saved(boolean ok) {
        if (web != null) web.evaluateJavascript("window.t1gSaved && window.t1gSaved(" + ok + ")", null);
    }

    private void say(String text, boolean after) {
        if (isDestroyed()) return;
        if (speechReady) {
            speech.speak(text, after ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH, null, null);
            return;
        }
        if (!after) unspoken.clear();
        unspoken.add(text);
        // Der Rückruf kann schon im Konstruktor kommen, darum erst danach auswerten
        if (speech == null) speech = new TextToSpeech(this, status -> web.post(() -> speechStarted(status)));
    }

    private void speechStarted(int status) {
        if (speech == null) return;
        if (status == TextToSpeech.SUCCESS) {
            speech.setLanguage(Locale.GERMANY);
            speechReady = true;
            for (String text : unspoken) say(text, true);
        } else {
            // Keine Sprachausgabe installiert, bei der nächsten Ansage neu versuchen
            speech.shutdown();
            speech = null;
        }
        unspoken.clear();
    }

    private final class Bridge {
        @JavascriptInterface
        public void say(String text, boolean after) {
            runOnUiThread(() -> MainActivity.this.say(text, after));
        }

        @JavascriptInterface
        public void save(String name, String data) {
            runOnUiThread(() -> {
                pendingSave = data;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(i, SAVE_FILE);
                } catch (ActivityNotFoundException e) {
                    pendingSave = null;
                    saved(false);
                }
            });
        }

        /** Öffnet den Kalender mit ausgefülltem Termin, gespeichert wird dort. Braucht darum keine Berechtigung. */
        @JavascriptInterface
        public boolean calendar(String title, double begin, double end, boolean allDay) {
            Intent i = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.Events.TITLE, title)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) begin)
                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (long) end)
                    .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, allDay);
            try {
                startActivity(i);
                return true;
            } catch (ActivityNotFoundException e) {
                return false;
            }
        }

        @JavascriptInterface
        public String android() {
            return Build.VERSION.RELEASE;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picked != null) picked.onReceiveValue(null);
            picked = callback;
            String[] types = params.getAcceptTypes();
            boolean image = types != null && types.length > 0 && types[0].startsWith("image");
            // Sicherungen meldet nicht jede Dateiverwaltung als JSON, darum dort alle Dateien zeigen
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image ? "image/*" : "*/*");
            try {
                startActivityForResult(i, PICK_FILE);
            } catch (ActivityNotFoundException e) {
                picked = null;
                callback.onReceiveValue(null);
            }
            return true;
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!HOST.equals(uri.getHost())) return null;
            String path = uri.getPath() == null ? "" : uri.getPath().substring(1);
            try {
                return new WebResourceResponse(mime(path), "UTF-8", getAssets().open(path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }
        }

        // Alte Signatur: Android 5 und 6 kennen nur diese
        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri uri = Uri.parse(url);
            if (HOST.equals(uri.getHost())) return false;
            open(uri);
            return true;
        }

        /** Auf Geräten mit wenig Speicher beendet Android den WebView. Die Daten sind gespeichert, also neu laden. */
        @Override
        @TargetApi(26)
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        return "application/json";
    }
}
