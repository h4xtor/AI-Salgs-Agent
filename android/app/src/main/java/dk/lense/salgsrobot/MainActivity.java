package dk.lense.salgsrobot;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import dk.lense.salgsrobot.ai.LocalAiPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalAiPlugin.class);
        registerPlugin(SalgsAccountPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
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
