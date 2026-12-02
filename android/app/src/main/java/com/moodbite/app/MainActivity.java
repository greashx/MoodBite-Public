package com.moodbite.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private Boolean overrideIsDark = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KitchenLivePlugin.class);
        super.onCreate(savedInstanceState);
        setupEdgeToEdge();
        registerThemeBridge();
        registerWakeLockBridge();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        setupEdgeToEdge();
    }

    private void registerThemeBridge() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void setDarkTheme(final boolean isDark) {
                    runOnUiThread(() -> {
                        overrideIsDark = isDark;
                        applySystemBarsAppearance(isDark);
                    });
                }
            }, "MoodBiteNativeTheme");
        }
    }

    private void registerWakeLockBridge() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void setKeepScreenOn(final boolean keepOn) {
                    runOnUiThread(() -> {
                        Window window = getWindow();
                        if (window == null) return;
                        if (keepOn) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        }
                    });
                }
            }, "MoodBiteNativeWakeLock");
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyTransparentSystemBars(Window window) {
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
    }

    private void setupEdgeToEdge() {
        Window window = getWindow();
        if (window == null) return;

        // Enable edge-to-edge content rendering behind system bars
        WindowCompat.setDecorFitsSystemWindows(window, false);

        // Pre-API 35 transparent status and navigation bar colors (API 35+ enforces edge-to-edge automatically)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            applyLegacyTransparentSystemBars(window);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }

        boolean isNightMode = overrideIsDark != null
            ? overrideIsDark
            : (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) ==
              Configuration.UI_MODE_NIGHT_YES;

        applySystemBarsAppearance(isNightMode);
    }

    private void applySystemBarsAppearance(boolean isNightMode) {
        Window window = getWindow();
        if (window == null) return;
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isNightMode);
            controller.setAppearanceLightNavigationBars(!isNightMode);
        }
    }
}
