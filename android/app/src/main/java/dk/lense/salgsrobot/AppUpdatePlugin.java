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
            .put("code", BuildConfig.VERSION_CODE)
            .put("version", BuildConfig.VERSION_NAME));
    }

    private volatile long offeredCode;

    @PluginMethod
    public void checkRelease(PluginCall call) {
        if (!enabled()) {
            call.reject("Opdatering er ikke konfigureret");
            return;
        }
        offeredCode = 0;
        FirebaseAppDistribution sdk = FirebaseAppDistribution.getInstance();
        if (sdk.isTesterSignedIn()) {
            check(sdk, call);
        } else if (Boolean.TRUE.equals(call.getBoolean("interactive"))) {
            sdk.signInTester().addOnSuccessListener(unused -> check(sdk, call))
                .addOnFailureListener(e -> call.reject("Testerlogin mislykkedes"))
                .addOnCanceledListener(() -> call.reject("Login afbrudt"));
        } else {
            call.reject("Testerlogin kræves");
        }
    }

    private void check(FirebaseAppDistribution sdk, PluginCall call) {
        sdk.checkForNewRelease().addOnSuccessListener(release -> {
            if (release == null || release.getVersionCode() <= BuildConfig.VERSION_CODE) {
                call.resolve(new JSObject().put("available", false));
                return;
            }
            offeredCode = release.getVersionCode();
            call.resolve(new JSObject().put("available", true)
                .put("version", release.getDisplayVersion()).put("code", offeredCode));
        }).addOnFailureListener(e -> call.reject("Kunne ikke søge efter opdateringer"))
          .addOnCanceledListener(() -> call.reject("Søgning afbrudt"));
    }

    @PluginMethod
    public void installRelease(PluginCall call) {
        if (!enabled() || offeredCode <= BuildConfig.VERSION_CODE ||
                call.getInt("code", -1).longValue() != offeredCode) {
            call.reject("Søg efter en ny version først");
            return;
        }
        offeredCode = 0;
        FirebaseAppDistribution.getInstance().updateApp()
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> call.reject("Installation mislykkedes"))
            .addOnCanceledListener(() -> call.reject("Installation afbrudt"));
    }
}
