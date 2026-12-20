package dk.lense.salgsrobot;

import android.os.Bundle;
import android.webkit.WebView;
import android.graphics.Color;
import android.os.Build;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import dk.lense.salgsrobot.ai.LocalAiPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.show(WindowInsetsCompat.Type.navigationBars());
        bars.setAppearanceLightNavigationBars(true);
        bars.setAppearanceLightStatusBars(true);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalAiPlugin.class);
        registerPlugin(SalgsAccountPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(VisionTestPlugin.class);
        super.onCreate(savedInstanceState);
        // Den lyse WebView har sin egen farve, uanset Androids nattilstand.
        int surface = Color.rgb(237, 240, 244);
        findViewById(android.R.id.content).setBackgroundColor(surface);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setNavigationBarColor(surface);
            getWindow().setStatusBarColor(surface);
        }
        // Tilbage-knap og swipe-gesture (Android gesture-navigation) sender ellers
        // aktiviteten i finish() og lukker appen. Her navigeres der i stedet i
        // WebView'ens historik (appens skærme). Naar historikken er brugt op
        // (forsiden), sendes appen i baggrunden uden at lukke den - kladder,
        // historik og AI-model bevares. Salgsside-vinduet har sin egen
        // tilbage-callback i LocalAiPlugin (registreres senere og vinder derfor).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = bridge != null ? bridge.getWebView() : null;
                if (web != null && web.canGoBack()) {
                    web.goBack();
                    return;
                }
                moveTaskToBack(true);
            }
        });
    }
}
