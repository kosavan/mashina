package ru.mashina.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.SSLException;

public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;
    private final ExecutorService networkTasks = Executors.newFixedThreadPool(2);
    private WebView web;
    private FrameLayout content;
    private ScrollView messagePanel;
    private volatile String server;
    private ValueCallback<Uri[]> filePicker;
    private Download pendingDownload;
    private Uri sharedFile;
    private boolean locked;
    private boolean authenticating;
    private LinearLayout shell;

    private boolean protectedMode() {
        return Build.VERSION.SDK_INT >= 30 && getPreferences(MODE_PRIVATE).getBoolean("lock", false);
    }

    private void configureLock() {
        new AlertDialog.Builder(this).setMessage(R.string.lock_help)
                .setPositiveButton(android.R.string.yes, (dialog, which) -> authenticate(true))
                .setNegativeButton(android.R.string.no, (dialog, which) -> {
                    getPreferences(MODE_PRIVATE).edit().putBoolean("lock", false).apply();
                    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
                }).show();
    }

    private void authenticate(boolean enable) {
        if (authenticating || Build.VERSION.SDK_INT < 30) return;
        authenticating = true;
        new android.hardware.biometrics.BiometricPrompt.Builder(this)
                .setTitle(getString(R.string.unlock))
                .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                .build().authenticate(new android.os.CancellationSignal(), getMainExecutor(),
                new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                    @Override public void onAuthenticationSucceeded(
                            android.hardware.biometrics.BiometricPrompt.AuthenticationResult result) {
                        authenticating = false;
                        if (enable) getPreferences(MODE_PRIVATE).edit().putBoolean("lock", true).apply();
                        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
                        locked = false;
                        shell.setVisibility(View.VISIBLE);
                    }
                    @Override public void onAuthenticationError(int code, CharSequence error) {
                        authenticating = false;
                        Toast.makeText(MainActivity.this, error, Toast.LENGTH_SHORT).show();
                        if (locked) finish();
                    }
                });
    }

    @Override protected void onStop() {
        if (protectedMode() && !authenticating) {
            locked = true;
            shell.setVisibility(View.INVISIBLE);
        }
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        if (locked) authenticate(false);
    }


    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        server = getPreferences(MODE_PRIVATE).getString("server", null);
        LinearLayout layout = new LinearLayout(this);
        shell = layout;
        if (protectedMode()) {
            locked = true;
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            shell.setVisibility(View.INVISIBLE);
        }
        if (Intent.ACTION_SEND.equals(getIntent().getAction())) {
            android.os.Parcelable stream = getIntent().getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream instanceof Uri && "content".equals(((Uri) stream).getScheme())
                    && (getIntent().getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0
                    && checkCallingOrSelfUriPermission((Uri) stream, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                sharedFile = (Uri) stream;
            }
        }
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackgroundColor(getColor(R.color.graphite));
        layout.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                var keyboard = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, Math.max(safe.bottom, keyboard.bottom));
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPaddingRelative(dp(16), 0, dp(8), 0);
        TextView title = new TextView(this);
        title.setText(R.string.app_name);
        title.setTextColor(getColor(R.color.paper));
        title.setSingleLine(true);
        title.setAutoSizeTextTypeUniformWithConfiguration(11, 16, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        title.setLetterSpacing(-0.035f);
        title.setTypeface(getResources().getFont(R.font.unbounded));
        bar.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        Button settings = button(R.string.server, this::editServer);
        if (Build.VERSION.SDK_INT >= 30) bar.addView(button(R.string.protect, this::configureLock));
        bar.addView(settings);
        bar.setMinimumHeight(dp(54));
        layout.addView(bar, new LinearLayout.LayoutParams(-1, -2));
        content = new FrameLayout(this);
        layout.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(layout);

        if (server == null) {
            showMessage(R.string.connect_help, R.string.connect, this::editServer);
        } else {
            openServer();
        }
        if (state != null) {
            String url = state.getString("downloadUrl");
            if (url != null) {
                pendingDownload = new Download(url, state.getString("downloadAgent"));
            }
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private Button button(int label, Runnable action) {
        Button button = new Button(this, null, android.R.attr.borderlessButtonStyle);
        button.setText(label);
        button.setTextColor(getColor(R.color.lime));
        button.setTypeface(getResources().getFont(R.font.onest_semibold));
        button.setTextSize(14);
        button.setMinimumHeight(dp(48));
        button.setMinWidth(dp(64));
        button.setPadding(dp(12), 0, dp(12), 0);
        button.setAllCaps(false);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private void clearMessage() {
        if (messagePanel != null) content.removeView(messagePanel);
        messagePanel = null;
    }

    private void showMessage(int message, int actionLabel, Runnable action) {
        clearMessage();
        messagePanel = new ScrollView(this);
        messagePanel.setFillViewport(true);
        messagePanel.setBackgroundColor(getColor(R.color.graphite));
        LinearLayout center = new LinearLayout(this);
        center.setGravity(Gravity.CENTER);
        center.setPadding(dp(18), dp(16), dp(18), dp(16));
        messagePanel.addView(center, new ScrollView.LayoutParams(-1, -2));
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setBackgroundResource(R.drawable.glass_panel);
        card.setPadding(dp(24), dp(28), dp(24), dp(24));
        center.addView(card, new LinearLayout.LayoutParams(-2, -2));
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.app_icon);
        card.addView(mark, new LinearLayout.LayoutParams(dp(64), dp(64)));
        if (message == R.string.connect_help) {
            TextView headline = new TextView(this);
            headline.setTypeface(getResources().getFont(R.font.unbounded));
            headline.setText(R.string.connect_title);
            headline.setTextColor(getColor(R.color.paper));
            headline.setTextSize(21);
            headline.setLetterSpacing(-0.025f);
            headline.setGravity(Gravity.CENTER);
            headline.setPadding(0, dp(18), 0, 0);
            card.addView(headline);
        }
        TextView label = new TextView(this);
        label.setText(message);
        label.setTypeface(getResources().getFont(R.font.onest));
        label.setTextSize(16);
        label.setMaxWidth(dp(356));
        label.setLineSpacing(dp(3), 1f);
        label.setPadding(0, dp(14), 0, 0);
        label.setTextColor(getColor(R.color.muted));
        label.setGravity(Gravity.CENTER);
        label.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        card.addView(label);
        if (action != null) {
            Button primary = button(actionLabel, action);
            primary.setBackgroundResource(R.drawable.primary_action);
            primary.setTextColor(getColor(R.color.graphite));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
            params.topMargin = dp(24);
            card.addView(primary, params);
        }
        content.addView(messagePanel, new FrameLayout.LayoutParams(-1, -1));
    }

    private void editServer() {
        EditText address = new EditText(this);
        address.setSingleLine(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setTextDirection(View.TEXT_DIRECTION_LTR);
        address.setTypeface(getResources().getFont(R.font.onest));
        address.setHint("192.168.1.20:8000");
        address.setText(server);
        FrameLayout field = new FrameLayout(this);
        field.setPadding(dp(24), 0, dp(24), 0);
        field.addView(address);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(R.string.connect_title)
                .setMessage(R.string.connect_help)
                .setView(field)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.connect, null)
                .create();
        dialog.show();
        Button confirm = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        confirm.setAllCaps(false);
        confirm.setTypeface(getResources().getFont(R.font.onest_semibold));
        confirm.setOnClickListener(view -> {
            String candidate = ServerAddress.parse(address.getText().toString());
            if (candidate == null) {
                address.setError(getString(R.string.bad_address));
                return;
            }
            confirm.setEnabled(false);
            confirm.setText(R.string.connecting);
            address.setEnabled(false);
            networkTasks.submit(() -> {
                int error = checkServer(candidate);
                runOnUiThread(() -> {
                    if (isDestroyed() || !dialog.isShowing()) return;
                    confirm.setEnabled(true);
                    confirm.setText(R.string.connect);
                    address.setEnabled(true);
                    if (error != 0) {
                        address.setError(getString(error));
                        return;
                    }
                    dialog.dismiss();
                    server = candidate;
                    getPreferences(MODE_PRIVATE).edit().putString("server", server).apply();
                    openServer();
                });
            });
        });
    }

    private int checkServer(String candidate) {
        HttpURLConnection request = null;
        try {
            request = (HttpURLConnection) URI.create(candidate + "/api/v1/health")
                    .toURL().openConnection();
            request.setConnectTimeout(8000);
            request.setReadTimeout(8000);
            request.setInstanceFollowRedirects(false);
            if (request.getResponseCode() != 200) return R.string.server_failed;
            try (var stream = request.getInputStream()) {
                byte[] body = new byte[4097];
                int size = 0;
                while (size < body.length) {
                    int count = stream.read(body, size, body.length - size);
                    if (count == -1) break;
                    size += count;
                }
                if (size == body.length) return R.string.server_failed;
                JSONObject health = new JSONObject(new String(body, 0, size, java.nio.charset.StandardCharsets.UTF_8));
                if ("ok".equals(health.optString("status"))
                        && !health.optString("version").isEmpty() && !health.optString("schema").isEmpty()) {
                    return 0;
                }
                return R.string.server_failed;
            }
        } catch (SSLException failed) {
            return R.string.server_tls_failed;
        } catch (Exception failed) {
            return R.string.server_failed;
        } finally {
            if (request != null) request.disconnect();
        }
    }

    private void openServer() {
        closeWebView();
        showMessage(R.string.loading, 0, null);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.graphite));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new MashinaWebClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePicker != null) filePicker.onReceiveValue(null);
                filePicker = callback;
                if (sharedFile != null && !locked && server.equals(ServerAddress.origin(view.getUrl()))) {
                    Uri pending = sharedFile;
                    sharedFile = null;
                    new AlertDialog.Builder(MainActivity.this)
                            .setMessage(getString(R.string.shared, server))
                            .setPositiveButton(android.R.string.ok, (dialog, which) -> {
                                if (filePicker == callback) {
                                    filePicker = null;
                                    callback.onReceiveValue(new Uri[] {pending});
                                }
                            })
                            .setNegativeButton(R.string.choose_other, (dialog, which) -> {
                                filePicker = null;
                                onShowFileChooser(view, callback, params);
                            })
                            .setOnCancelListener(dialog -> {
                                filePicker = null;
                                callback.onReceiveValue(null);
                            }).show();
                    return true;
                }
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException missing) {
                    filePicker = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, R.string.no_picker, Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) ->
                offerDownload(url, agent, disposition, mime));
        content.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        String action = getIntent().getAction();
        String route = sharedFile != null ? "#quick"
                : ("fuel".equals(action) || "expense".equals(action) || "odometer".equals(action))
                ? "#" + action : "";
        getIntent().setAction(Intent.ACTION_MAIN);
        web.loadUrl(server + "/" + route);
    }

    private final class MashinaWebClient extends WebViewClient {
        private boolean failed;

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String target = ServerAddress.origin(request.getUrl().toString());
            if (!request.isForMainFrame()) return false;
            if (server.equals(target)) return false;
            if (request.hasGesture() && target != null && target.startsWith("https://")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException missing) {
                    showMessage(R.string.page_failed, R.string.retry, MainActivity.this::openServer);
                }
            } else if (request.isForMainFrame() && !request.hasGesture()) {
                fail(view);
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if ("http".equalsIgnoreCase(url.getScheme())
                    && !server.equals(ServerAddress.origin(url.toString()))) {
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (!server.equals(ServerAddress.origin(url))) {
                view.stopLoading();
                fail(view);
                return;
            }
            failed = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (view == web && !failed && server.equals(ServerAddress.origin(url))) clearMessage();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail(view);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request,
                WebResourceResponse response) {
            if (request.isForMainFrame()) fail(view);
        }

        private void fail(WebView view) {
            if (view != web) return;
            failed = true;
            showMessage(R.string.page_failed, R.string.retry, MainActivity.this::openServer);
        }
    }

    private static final class Download {
        final String url;
        final String userAgent;
        Download(String url, String userAgent) {
            this.url = url;
            this.userAgent = userAgent;
        }
    }

    private static boolean localCard(String url) {
        return url != null && url.length() <= 6000000 && url.startsWith("data:image/png;base64,iVBORw0KGgo");
    }

    private void offerDownload(String url, String agent, String disposition, String mime) {
        if (!localCard(url) && !server.equals(ServerAddress.origin(url))) {
            Toast.makeText(this, R.string.download_unavailable, Toast.LENGTH_LONG).show();
            return;
        }
        if (pendingDownload != null) return;
        pendingDownload = new Download(url, agent);
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime == null ? "application/octet-stream" : mime)
                .putExtra(Intent.EXTRA_TITLE, localCard(url) ? "MASHINA.png" : URLUtil.guessFileName(url, disposition, mime));
        try {
            startActivityForResult(save, SAVE_FILE);
        } catch (ActivityNotFoundException missing) {
            pendingDownload = null;
            Toast.makeText(this, R.string.no_picker, Toast.LENGTH_LONG).show();
        }
    }

    private void saveDownload(Download download, Uri destination) {
        HttpURLConnection request = null;
        try {
            if (localCard(download.url)) {
                try (var output = getContentResolver().openOutputStream(destination, "w")) {
                    if (output == null) throw new java.io.IOException("No destination");
                    output.write(android.util.Base64.decode(download.url.substring(22), android.util.Base64.DEFAULT));
                }
                runOnUiThread(() -> Toast.makeText(this, R.string.download_saved, Toast.LENGTH_LONG).show());
                return;
            }
            request = (HttpURLConnection) URI.create(download.url).toURL().openConnection();
            request.setInstanceFollowRedirects(false);
            request.setConnectTimeout(15000);
            request.setReadTimeout(30000);
            String cookie = CookieManager.getInstance().getCookie(download.url);
            if (cookie != null) request.setRequestProperty("Cookie", cookie);
            if (download.userAgent != null) request.setRequestProperty("User-Agent", download.userAgent);
            if (request.getResponseCode() != 200 || request.getHeaderField("Content-Disposition") == null) {
                throw new java.io.IOException("Expected a successful attachment response");
            }
            try (var input = request.getInputStream();
                    var output = getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new java.io.IOException("Could not open destination");
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            }
            runOnUiThread(() -> Toast.makeText(this, R.string.download_saved, Toast.LENGTH_LONG).show());
        } catch (Exception failed) {
            try {
                DocumentsContract.deleteDocument(getContentResolver(), destination);
            } catch (Exception cleanupFailed) {
                // Some document providers do not permit deletion.
            }
            runOnUiThread(() -> Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show());
        } finally {
            if (request != null) request.disconnect();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (pendingDownload == null || localCard(pendingDownload.url)) return;
        state.putString("downloadUrl", pendingDownload.url);
        state.putString("downloadAgent", pendingDownload.userAgent);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == SAVE_FILE) {
            Download download = pendingDownload;
            pendingDownload = null;
            Uri destination = data == null ? null : data.getData();
            if (result == RESULT_OK && download != null && destination != null
                    && server != null && (localCard(download.url) || server.equals(ServerAddress.origin(download.url)))) {
                networkTasks.submit(() -> saveDownload(download, destination));
            }
            return;
        }
        if (request != PICK_FILE || filePicker == null) return;
        filePicker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        filePicker = null;
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    private void closeWebView() {
        if (filePicker != null) {
            filePicker.onReceiveValue(null);
            filePicker = null;
        }
        if (web == null) return;
        content.removeView(web);
        web.destroy();
        web = null;
    }

    @Override
    protected void onDestroy() {
        closeWebView();
        networkTasks.shutdownNow();
        super.onDestroy();
    }
}
