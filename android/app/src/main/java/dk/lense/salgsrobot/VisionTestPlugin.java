package dk.lense.salgsrobot;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Only the dedicated preview build has a relay. Its device key never leaves Android Keystore. */
@CapacitorPlugin(name = "VisionTest")
public class VisionTestPlugin extends Plugin {
    private static final String ALIAS = "vision-test-v1";
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    private boolean enabled() {
        return "preview".equals(BuildConfig.FLAVOR) && BuildConfig.VISION_RELAY.startsWith("https://");
    }

    private KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA", "AndroidKeyStore");
            gen.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                .setKeySize(2048).setDigests(KeyProperties.DIGEST_SHA256)
                .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1).build());
            gen.generateKeyPair();
        }
        return store;
    }

    private String deviceId(byte[] key) throws Exception {
        StringBuilder id = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(key)) id.append(String.format("%02x", b));
        return id.toString();
    }

    @PluginMethod
    public void status(PluginCall call) {
        if (!enabled()) { call.resolve(new JSObject().put("enabled", false)); return; }
        io.execute(() -> {
            try {
                byte[] key = keyStore().getCertificate(ALIAS).getPublicKey().getEncoded();
                call.resolve(new JSObject().put("enabled", true).put("id", deviceId(key))
                    .put("spki", Base64.encodeToString(key, Base64.NO_WRAP)));
            } catch (Exception e) { call.reject("Kunne ikke klargøre enheden"); }
        });
    }

    @PluginMethod
    public void detect(PluginCall call) {
        String data = call.getString("image", "");
        if (!enabled() || !Boolean.TRUE.equals(call.getBoolean("consent")) ||
                !data.startsWith("data:image/jpeg;base64,") || data.length() > 1600023) {
            call.reject("Vælg et varefoto og giv tilladelse"); return;
        }
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                byte[] image = Base64.decode(data.substring(23), Base64.NO_WRAP);
                KeyStore store = keyStore();
                String time = Long.toString(System.currentTimeMillis());
                Signature sig = Signature.getInstance("SHA256withRSA");
                sig.initSign((PrivateKey) store.getKey(ALIAS, null));
                sig.update(time.getBytes(StandardCharsets.US_ASCII));
                sig.update(image);
                conn = (HttpURLConnection) new URL(BuildConfig.VISION_RELAY + "/web").openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(18000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(image.length);
                conn.setRequestProperty("Content-Type", "image/jpeg");
                conn.setRequestProperty("X-Device", deviceId(store.getCertificate(ALIAS).getPublicKey().getEncoded()));
                conn.setRequestProperty("X-Time", time);
                conn.setRequestProperty("X-Proof", Base64.encodeToString(sig.sign(), Base64.NO_WRAP));
                try (OutputStream out = conn.getOutputStream()) { out.write(image); }
                int status = conn.getResponseCode();
                if (status != 200) { call.reject("Vision-opslag afvist", Integer.toString(status)); return; }
                try (InputStream input = conn.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[2048];
                    int n;
                    while ((n = input.read(buf)) != -1) {
                        if (out.size() + n > 8192) throw new IllegalStateException();
                        out.write(buf, 0, n);
                    }
                    call.resolve(new JSObject(out.toString("UTF-8")));
                }
            } catch (Exception e) { call.reject("Ingen forbindelse til billedsøgning"); }
            finally { if (conn != null) conn.disconnect(); }
        });
    }

    // Tradera runs as its own worker next to the Vision relay, on the same Cloudflare subdomain.
    private static String traderaRelay() {
        return BuildConfig.VISION_RELAY.replaceFirst("^https://aisalg-vision-test\\.", "https://aisalg-tradera-test.");
    }

    /** Signed JSON call to the Tradera relay. The App Key and the seller's token stay on the server. */
    @PluginMethod
    public void tradera(PluginCall call) {
        String path = call.getString("path", "");
        JSObject data = call.getObject("data", new JSObject());
        if (!enabled() || !path.matches("^(start|status|categories|conditions|prepare|publish)$")) {
            call.reject("Tradera er ikke slået til i denne version", "OFF"); return;
        }
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                byte[] body = data.toString().getBytes(StandardCharsets.UTF_8);
                KeyStore store = keyStore();
                String time = Long.toString(System.currentTimeMillis());
                Signature sig = Signature.getInstance("SHA256withRSA");
                sig.initSign((PrivateKey) store.getKey(ALIAS, null));
                sig.update(time.getBytes(StandardCharsets.US_ASCII));
                sig.update(body);
                conn = (HttpURLConnection) new URL(traderaRelay() + "/tradera/" + path).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(90000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(body.length);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Device", deviceId(store.getCertificate(ALIAS).getPublicKey().getEncoded()));
                conn.setRequestProperty("X-Time", time);
                conn.setRequestProperty("X-Proof", Base64.encodeToString(sig.sign(), Base64.NO_WRAP));
                try (OutputStream out = conn.getOutputStream()) { out.write(body); }
                int status = conn.getResponseCode();
                InputStream stream = status < 400 ? conn.getInputStream() : conn.getErrorStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                if (stream != null) try (InputStream input = stream) {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = input.read(buf)) != -1) {
                        if (out.size() + n > 262144) throw new IllegalStateException();
                        out.write(buf, 0, n);
                    }
                }
                JSObject result = out.size() > 0 ? new JSObject(out.toString("UTF-8")) : new JSObject();
                if (status == 200) call.resolve(result);
                else call.reject(result.optString("detail", ""), result.optString("error", Integer.toString(status)));
            } catch (Exception e) { call.reject("Ingen forbindelse til Tradera-serveren", "NETWORK"); }
            finally { if (conn != null) conn.disconnect(); }
        });
    }

    @Override
    protected void handleOnDestroy() { io.shutdownNow(); }
}
