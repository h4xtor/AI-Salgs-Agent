package dk.lense.salgsrobot;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appdistribution.FirebaseAppDistribution;

/**
 * Kun Test-appen (preview) opdaterer sig selv via Firebase App Distribution.
 * Prod har kun Firebase' tomme API-pakke, så kaldene gør intet dér.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private boolean enabled() {
        // Firebase starter kun, når CI har givet Test-appen et Firebase-app-ID.
        return "preview".equals(BuildConfig.FLAVOR) && !FirebaseApp.getApps(getContext()).isEmpty();
    }

    @PluginMethod
    public void status(PluginCall call) {
        boolean on = enabled();
        call.resolve(new JSObject()
            .put("enabled", on)
            .put("signedIn", on && FirebaseAppDistribution.getInstance().isTesterSignedIn())
            .put("version", BuildConfig.VERSION_NAME));
    }

    /** Logger ind første gang, tjekker, henter og åbner Androids installer, hvis der er en nyere version. */
    @PluginMethod
    public void update(PluginCall call) {
        if (!enabled()) {
            call.reject("Opdatering er ikke sat op i denne app");
            return;
        }
        FirebaseAppDistribution.getInstance().updateIfNewReleaseAvailable()
            .addOnSuccessListener(unused -> call.resolve(new JSObject().put("upToDate", true)))
            .addOnFailureListener(e -> call.reject("Opdateringen lykkedes ikke: " + e.getMessage()));
    }
}
