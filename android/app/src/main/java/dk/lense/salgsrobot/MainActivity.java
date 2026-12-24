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
    private static final int INK = Color.rgb(22, 33, 58);
    private static final int SURFACE = Color.rgb(241, 243, 248);
    // Aabningen er moerk helt ud til kanten. Appen selv er lys.
    private boolean opening = true;

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) showBars();
    }

    public void openingDone() {
        opening = false;
        showBars();
    }

    private void showBars() {
        int colour = opening ? INK : SURFACE;
        findViewById(android.R.id.content).setBackgroundColor(colour);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setNavigationBarColor(colour);
            getWindow().setStatusBarColor(colour);
        }
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.show(WindowInsetsCompat.Type.navigationBars());
        bars.setAppearanceLightNavigationBars(!opening);
        bars.setAppearanceLightStatusBars(!opening);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalAiPlugin.class);
        registerPlugin(SalgsAccountPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(VisionTestPlugin.class);
        super.onCreate(savedInstanceState);
        // Egne farver, uanset Androids nattilstand. www/opening.js melder klar via
        // shellReady. Timeren er kun til for det tilfaelde, at siden ikke svarer.
        showBars();
        if (bridge != null) {
            bridge.getWebView().setBackgroundColor(INK);
            bridge.getWebView().postDelayed(this::openingDone, 6000);
        }
        // Tilbage lukker aldrig appen. appBack() i www/shell.js gaar et skridt
        // tilbage og bliver paa forsiden, naar der ikke er flere. Kun hvis siden
        // ikke svarer, sendes appen i baggrunden. Salgsside-vinduet har sin egen
        // tilbage-callback i LocalAiPlugin (registreres senere og vinder derfor).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = bridge != null ? bridge.getWebView() : null;
                if (web == null) { moveTaskToBack(true); return; }
                web.evaluateJavascript("!!(window.appBack && window.appBack())", done -> {
                    if (!"true".equals(done)) moveTaskToBack(true);
                });
            }
        });
    }
}
