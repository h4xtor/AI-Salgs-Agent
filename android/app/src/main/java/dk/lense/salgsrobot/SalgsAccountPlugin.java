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
        call.resolve(new JSObject()
            .put("origin", BuildConfig.SALGS_API_ORIGIN)
            .put("variant", BuildConfig.FLAVOR)
            .put("version", BuildConfig.VERSION_NAME));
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
