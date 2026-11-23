package dk.lense.salgsrobot;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import dk.lense.salgsrobot.ai.LocalAiPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalAiPlugin.class);
        registerPlugin(SalgsAccountPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
