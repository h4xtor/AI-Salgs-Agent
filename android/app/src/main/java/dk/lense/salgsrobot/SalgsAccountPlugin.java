package dk.lense.salgsrobot;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SalgsAccount")
public class SalgsAccountPlugin extends Plugin {
    @PluginMethod
    public void configuration(PluginCall call) {
        boolean preview = "preview".equals(BuildConfig.FLAVOR);
        com.getcapacitor.JSArray markets = new com.getcapacitor.JSArray();
        if (preview && !BuildConfig.SALGS_TEST_BROWSER_MARKETS.isEmpty()) {
            for (String market : BuildConfig.SALGS_TEST_BROWSER_MARKETS.split(",")) markets.put(market);
        }
        call.resolve(new JSObject().put("origin", BuildConfig.SALGS_API_ORIGIN)
            .put("preview", preview).put("previewBrowserMarkets", markets));
    }

    @PluginMethod
    public void openLogin(PluginCall call) {
        String id = call.getString("id");
        String origin = BuildConfig.SALGS_API_ORIGIN;
        if (origin.isEmpty() || id == null || !id.matches("[A-Za-z0-9_-]{43}")) {
            call.reject("Login er ikke tilgængeligt");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(origin + "/app-login/" + id));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("En browser er nødvendig for at logge ind");
        }
    }
}
