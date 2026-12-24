package dk.lense.salgsrobot.ai

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.graphics.Color
import dk.lense.salgsrobot.R
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Bro mellem appens skærme (JavaScript) og telefonen:
 *  - henter AI-modellen ned og gemmer den på telefonen
 *  - kører modellen lokalt (billede + tekst ind, tekst ud)
 *  - åbner søgesider i en usynlig browser og giver siden tilbage, så appen kan læse priserne
 */
@CapacitorPlugin(name = "LocalAi")
class LocalAiPlugin : Plugin() {
    private val aiThread = Executors.newSingleThreadExecutor()
    private val ioThread = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val cancelDownload = AtomicBoolean(false)
    @Volatile private var core: LocalLlmCore? = null
    private class Work(val id: String, val cancelled: AtomicBoolean = AtomicBoolean())
    private val pending = java.util.concurrent.atomic.AtomicReference<Work?>()

    private fun startWork(call: PluginCall, block: (Work) -> Unit) {
        val work = Work(call.getString("requestId") ?: "")
        if (!pending.compareAndSet(null, work)) return call.reject("Forrige analyse er stadig ved at stoppe.", "BUSY")
        keepScreenOn(true)
        aiThread.execute {
            try { block(work) } finally {
                if (pending.compareAndSet(work, null)) keepScreenOn(false)
            }
        }
    }

    @PluginMethod
    fun shellReady(call: PluginCall) {
        main.post { (activity as? dk.lense.salgsrobot.MainActivity)?.openingDone(); call.resolve() }
    }

    @PluginMethod
    fun cancelAnalysis(call: PluginCall) {
        val work = pending.get()
        if (work != null && work.id == call.getString("requestId")) {
            work.cancelled.set(true)
            keepScreenOn(false)
            runCatching { core?.cancel() }
        }
        call.resolve()
    }

    private fun modelDir(): File = File(context.filesDir, "models").apply { mkdirs() }
    private fun modelFile(name: String): File = File(modelDir(), name)
    // Hver model husker selv, om grafikchippen fejlede. Ellers gør et nedbrud med den store model også den lille langsom.
    private fun gpuPrefs(name: String) = context.getSharedPreferences("localai.$name", Context.MODE_PRIVATE)
    @Volatile private var coreName = ""
    private fun safeName(call: PluginCall): String? {
        val n = call.getString("fileName") ?: return null
        return if (n.matches(Regex("^[A-Za-z0-9._-]+\\.litertlm$"))) n else null
    }

    // ---------------- status ----------------
    @PluginMethod
    fun status(call: PluginCall) {
        val name = safeName(call) ?: return call.reject("Ugyldigt filnavn")
        val f = modelFile(name)
        val part = File(f.path + ".part")
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val stat = StatFs(context.filesDir.path)
        call.resolve(JSObject().apply {
            put("downloaded", f.exists())
            put("bytes", if (f.exists()) f.length() else 0L)
            put("partialBytes", if (part.exists()) part.length() else 0L)
            put("loaded", core?.isLoadedFor(f.path) == true)
            put("backend", core?.backendName ?: "ingen")
            put("gpuBad", gpuPrefs(name).getBoolean("gpu_bad", false))
            put("freeBytes", stat.availableBytes)
            put("totalRam", mem.totalMem)
            put("availRam", mem.availMem)
        })
    }

    // ---------------- download ----------------
    private fun fetchModelPart(url: String, part: File, expected: Long) {
        var current = URL(url)
        var conn: HttpURLConnection
        var redirects = 0
        while (true) {
            conn = current.openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 20_000
            conn.readTimeout = 60_000
            val have = if (part.exists()) part.length() else 0L
            if (have > 0) conn.setRequestProperty("Range", "bytes=$have-")
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location") ?: throw IllegalStateException("Download blev omdirigeret uden adresse")
                current = URL(current, loc)
                conn.disconnect()
                if (current.protocol != "https") throw IllegalStateException("Usikker omdirigering af model")
                if (++redirects > 8) throw IllegalStateException("For mange omdirigeringer")
                continue
            }
            if (code == 429) throw IllegalStateException("Hugging Face har travlt. Vent et par minutter og tryk Hent igen.")
            if (code != 200 && code != 206) throw IllegalStateException("Download fejlede (kode $code)")
            break
        }
        val resume = conn.responseCode == 206
        val start = if (resume) part.length() else 0L
        if (resume && conn.getHeaderField("Content-Range")?.startsWith("bytes $start-") != true) {
            conn.disconnect()
            throw IllegalStateException("Serveren kunne ikke fortsætte fra den gemte position.")
        }
        val total = expected
        RandomAccessFile(part, "rw").use { out ->
            out.setLength(start)
            out.seek(start)
            conn.inputStream.use { input ->
                val buf = ByteArray(1 shl 16)
                var done = start
                var lastTick = 0L
                while (true) {
                    if (cancelDownload.get()) throw InterruptedException("Stoppet")
                    val n = input.read(buf)
                    if (n < 0) break
                    if (done + n > expected) throw IllegalStateException("Modellen er større end forventet")
                    out.write(buf, 0, n)
                    done += n
                    val now = System.currentTimeMillis()
                    if (now - lastTick > 400) {
                        lastTick = now
                        notifyListeners("downloadProgress", JSObject().apply { put("bytes", done); put("total", total) })
                    }
                }
            }
        }
    }

    @PluginMethod
    fun download(call: PluginCall) {
        val name = safeName(call) ?: return call.reject("Ugyldigt filnavn")
        val url = call.getString("url") ?: return call.reject("Mangler adresse")
        if (!url.startsWith("https://huggingface.co/")) return call.reject("Modellen må kun hentes fra Hugging Face")
        val hash = call.getString("sha256")?.takeIf { it.matches(Regex("[a-f0-9]{64}")) }
            ?: return call.reject("Mangler kontrolsum")
        val expected = call.getLong("expectedBytes") ?: 0L
        val target = modelFile(name)
        val part = File(target.path + ".part")
        cancelDownload.set(false)
        call.setKeepAlive(true)
        keepScreenOn(true)
        ioThread.execute {
            try {
                val stat = StatFs(context.filesDir.path)
                val otherBytes = modelDir().listFiles().orEmpty().filter {
                    it != target && it != part && (it.name.endsWith(".litertlm") || it.name.endsWith(".litertlm.part"))
                }.sumOf { it.length() }
                if (expected <= 0L || expected > 7_000_000_000L - otherBytes) {
                    throw IllegalStateException("Modellerne må tilsammen højst fylde 7 GB. Fjern en ubrugt model først.")
                }
                if (part.length() > expected && !part.delete()) throw IllegalStateException("Kunne ikke nulstille en ugyldig download")
                val need = expected - (if (part.exists()) part.length() else 0L)
                if (need > 0 && stat.availableBytes < need + 300_000_000L) {
                    throw IllegalStateException("Der er ikke plads nok på telefonen. Frigør ca. ${(need / 1_000_000_000.0).let { "%.1f".format(it) }} GB og prøv igen.")
                }
                if (part.length() < expected) fetchModelPart(url, part, expected)
                if (expected > 0 && part.length() != expected) throw IllegalStateException("Filen blev ikke hentet helt (${part.length()} af $expected bytes). Tryk Hent igen for at fortsætte.")
                val digest = java.security.MessageDigest.getInstance("SHA-256")
                part.inputStream().use { input ->
                    val buffer = ByteArray(1 shl 20)
                    while (true) {
                        if (cancelDownload.get()) throw InterruptedException()
                        val n = input.read(buffer)
                        if (n < 0) break
                        digest.update(buffer, 0, n)
                    }
                }
                if (digest.digest().joinToString("") { "%02x".format(it) } != hash) {
                    part.delete()
                    throw IllegalStateException("Kontrollen af modellen fejlede. Hent modellen igen.")
                }
                if (!part.renameTo(target)) throw IllegalStateException("Kunne ikke gemme modellen")
                notifyListeners("downloadProgress", JSObject().apply { put("bytes", target.length()); put("total", target.length()) })
                call.resolve(JSObject().apply { put("bytes", target.length()) })
            } catch (e: InterruptedException) {
                call.reject("Download stoppet. Tryk Hent igen for at fortsætte, hvor den slap.", "CANCELLED")
            } catch (e: Throwable) {
                call.reject(e.message ?: "Download fejlede", "DOWNLOAD_FAILED")
            } finally {
                keepScreenOn(false)
                bridge.releaseCall(call)
            }
        }
    }

    @PluginMethod
    fun resetEngine(call: PluginCall) {
        aiThread.execute {
            core?.unload(); core = null
            modelDir().list()?.filter { it.endsWith(".litertlm") }?.forEach { gpuPrefs(it).edit().clear().apply() }
            call.resolve()
        }
    }

    @PluginMethod
    fun cancelDownload(call: PluginCall) {
        cancelDownload.set(true)
        call.resolve()
    }

    @PluginMethod
    fun deleteModel(call: PluginCall) {
        val name = safeName(call) ?: return call.reject("Ugyldigt filnavn")
        aiThread.execute {
            core?.unload(); core = null
            modelFile(name).delete(); File(modelFile(name).path + ".part").delete()
            call.resolve()
        }
    }

    // ---------------- AI ----------------
    @PluginMethod
    fun load(call: PluginCall) {
        val name = safeName(call) ?: return call.reject("Ugyldigt filnavn")
        val preferGpu = call.getBoolean("preferGpu", true) ?: true
        startWork(call) { work ->
            try {
                val f = modelFile(name)
                if (!f.exists()) throw IllegalStateException("AI-modellen er ikke hentet endnu")
                if (core?.isLoadedFor(f.path) != true) {
                    core?.unload()
                    core = null
                }
                val compact = call.getBoolean("compact", false) == true
                val c = core ?: LocalLlmCore(f.path, File(context.cacheDir, "litertlm").apply { mkdirs() }.path, compact).also { core = it }
                // Nødbremse: hvis appen døde sidst, mens grafikchippen var i brug, bruges processoren fremover.
                coreName = name
                val prefs = gpuPrefs(name)
                if (prefs.getBoolean("gpu_trying", false)) prefs.edit().putBoolean("gpu_bad", true).putBoolean("gpu_trying", false).commit()
                val useGpu = preferGpu && !prefs.getBoolean("gpu_bad", false)
                if (useGpu && !c.isLoaded()) prefs.edit().putBoolean("gpu_trying", true).commit()
                val t = System.currentTimeMillis()
                val backend = try { c.load(useGpu) } catch (e: Throwable) { prefs.edit().putBoolean("gpu_trying", false).commit(); throw e }
                if (backend != "gpu" || work.cancelled.get()) prefs.edit().putBoolean("gpu_trying", false).commit()
                if (work.cancelled.get()) {
                    core?.unload(); core = null
                    return@startWork call.reject("Stoppet")
                }
                call.resolve(JSObject().apply { put("backend", backend); put("ms", System.currentTimeMillis() - t) })
            } catch (e: Throwable) {
                core?.unload(); core = null
                android.util.Log.e("Salgsrobot", "load fejlede", e)
                call.reject((e.javaClass.simpleName + ": " + (e.message ?: "ukendt")).take(400), "LOAD_FAILED")
            }
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val system = call.getString("system") ?: ""
        val prompt = call.getString("prompt") ?: return call.reject("Mangler opgave")
        val maxTokens = call.getInt("maxTokens", 800) ?: 800
        val temperature = call.getDouble("temperature", 0.2) ?: 0.2
        val imgs = call.getArray("images") ?: JSArrayEmpty()
        startWork(call) { work ->
            try {
                val c = core ?: throw IllegalStateException("AI-modellen er ikke startet")
                val bytes = ArrayList<ByteArray>()
                for (i in 0 until imgs.length()) {
                    val s = imgs.getString(i)
                    bytes.add(Base64.decode(s.substringAfter(","), Base64.DEFAULT))
                }
                val t = System.currentTimeMillis()
                val text = c.generate(system, bytes, prompt, maxTokens, temperature, work.cancelled)
                val prefs = gpuPrefs(coreName)
                prefs.edit().putBoolean("gpu_trying", false).apply()
                if (c.lastFallback.isNotEmpty()) prefs.edit().putBoolean("gpu_bad", true).apply()
                call.resolve(JSObject().apply { put("text", text); put("ms", System.currentTimeMillis() - t); put("backend", c.backendName); put("fallback", c.lastFallback) })
            } catch (e: Throwable) {
                if (work.cancelled.get()) {
                    gpuPrefs(coreName).edit().putBoolean("gpu_trying", false).apply()
                    return@startWork call.reject("Stoppet")
                }
                android.util.Log.e("Salgsrobot", "generate fejlede", e)
                call.reject((e.javaClass.simpleName + ": " + (e.message ?: "ukendt")).take(400), "GENERATE_FAILED")
            }
        }
    }

    private fun JSArrayEmpty() = com.getcapacitor.JSArray()

    // ---------------- tekstlæser (OCR) ----------------
    // Læser al tekst på billederne (mærkater, typeskilte, vaskemærker) uafhængigt af AI-modellen,
    // så appen kan tjekke, at et modelnummer faktisk står på varen. Kører offline.
    private val ocrThread = Executors.newSingleThreadExecutor()
    private val recognizer by lazy {
        com.google.mlkit.vision.text.TextRecognition.getClient(com.google.mlkit.vision.text.latin.TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    @PluginMethod
    fun labelPhoto(call: PluginCall) {
        val image = call.getString("image") ?: return call.reject("Mangler billede")
        if (image.length > 2000000) return call.reject("For stort billede")
        ocrThread.execute {
            try {
                val b = Base64.decode(image.substringAfter(","), Base64.DEFAULT)
                val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
                android.graphics.BitmapFactory.decodeByteArray(b, 0, b.size, bounds)
                require(bounds.outWidth in 1..1280 && bounds.outHeight in 1..1280)
                val bmp = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.size) ?: error("Ugyldigt billede")
                val labeler = com.google.mlkit.vision.label.ImageLabeling.getClient(
                    com.google.mlkit.vision.label.defaults.ImageLabelerOptions.DEFAULT_OPTIONS)
                try {
                    val results = com.google.android.gms.tasks.Tasks.await(
                        labeler.process(com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0)),
                        15, java.util.concurrent.TimeUnit.SECONDS)
                    val labels = JSONArray()
                    for (result in results) if (result.confidence >= 0.75f) labels.put(result.text)
                    call.resolve(JSObject().apply { put("labels", labels) })
                } finally {
                    labeler.close()
                }
            } catch (e: Exception) {
                call.reject("Kunne ikke genkende varen lokalt")
            }
        }
    }

    @PluginMethod
    fun ocr(call: PluginCall) {
        val imgs = call.getArray("images") ?: JSArrayEmpty()
        ocrThread.execute {
            val t = System.currentTimeMillis()
            val out = JSONArray()
            for (i in 0 until imgs.length()) {
                val one = JSObject()
                try {
                    val b = Base64.decode(imgs.getString(i).substringAfter(","), Base64.DEFAULT)
                    val bmp = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.size)
                        ?: throw IllegalArgumentException("Billedet kunne ikke læses")
                    val res = com.google.android.gms.tasks.Tasks.await(
                        recognizer.process(com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0)),
                        30, java.util.concurrent.TimeUnit.SECONDS)
                    val lines = JSONArray()
                    for (block in res.textBlocks) for (line in block.lines) {
                        val r = line.boundingBox
                        lines.put(JSObject().apply {
                            put("text", line.text)
                            put("conf", line.confidence.toDouble())
                            if (r != null) put("box", JSONArray(listOf(r.left, r.top, r.width(), r.height())))
                        })
                    }
                    one.put("w", bmp.width); one.put("h", bmp.height); one.put("lines", lines)
                    bmp.recycle()
                } catch (e: Throwable) {
                    android.util.Log.w("Salgsrobot", "ocr fejlede for billede $i", e)
                    one.put("error", (e.javaClass.simpleName + ": " + (e.message ?: "ukendt")).take(200))
                    one.put("lines", JSONArray())
                }
                out.put(one)
            }
            call.resolve(JSObject().apply { put("images", out); put("ms", System.currentTimeMillis() - t); put("engine", "mlkit-latin-16.0.1") })
        }
    }

    // Går en sides browserproces ned (typisk for lidt RAM), lukker Android hele appen, medmindre hver WebView selv svarer.
    private open class PageClient(private val onGone: () -> Unit) : WebViewClient() {
        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
            onGone()
            return true
        }
    }

    // ---------------- usynlig browser ----------------
    @SuppressLint("SetJavaScriptEnabled")
    @PluginMethod
    fun fetchPage(call: PluginCall) {
        val url = call.getString("url") ?: return call.reject("Mangler adresse")
        val allowed = listOf("https://www.ebay.com/", "https://www.ebay.de/", "https://www.ebay.co.uk/", "https://www.dba.dk/", "https://www.guloggratis.dk/", "https://www.tradera.com/", "https://www.vinted.dk/catalog", "https://html.duckduckgo.com/")
        if (allowed.none { url.startsWith(it) }) return call.reject("Siden er ikke tilladt")
        val timeoutMs = (call.getInt("timeoutMs", 25_000) ?: 25_000).toLong()
        val settleMs = (call.getInt("settleMs", 1_200) ?: 1_200).toLong()
        main.post {
            val act = activity ?: return@post call.reject("Appen er ikke åben")
            val root = act.window.decorView as ViewGroup
            val web = WebView(act)
            // Egen profil giver egen browserproces. Ellers tager en prisside, der går ned, appens egen skærm med sig.
            if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.setProfile(web, "prices")
            val done = AtomicBoolean(false)
            fun finish(html: String?, error: String?) {
                if (!done.compareAndSet(false, true)) return
                val finalUrl = web.url ?: url
                val title = web.title ?: ""
                main.post {
                    try { root.removeView(web); web.stopLoading(); web.destroy() } catch (_: Throwable) {}
                }
                if (html != null) call.resolve(JSObject().apply { put("html", html); put("finalUrl", finalUrl); put("title", title) })
                else call.reject(error ?: "Siden kunne ikke hentes", "FETCH_FAILED")
            }
            web.settings.javaScriptEnabled = true
            web.settings.domStorageEnabled = true
            web.settings.loadsImagesAutomatically = false
            web.settings.blockNetworkImage = true
            web.setBackgroundColor(Color.TRANSPARENT)
            web.visibility = View.INVISIBLE
            web.webViewClient = object : PageClient({ finish(null, "Siden gik ned") }) {
                var pending: Runnable? = null
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val u = request.url.toString()
                    return !(u.startsWith("https://") || u.startsWith("http://"))
                }
                override fun onPageFinished(view: WebView, finishedUrl: String) {
                    pending?.let { main.removeCallbacks(it) }
                    val r = Runnable {
                        view.evaluateJavascript("(function(){return document.documentElement.outerHTML;})()") { value ->
                            try {
                                val html = JSONArray("[$value]").getString(0)
                                finish(html, null)
                            } catch (e: Throwable) {
                                finish(null, "Siden kunne ikke læses")
                            }
                        }
                    }
                    pending = r
                    main.postDelayed(r, settleMs)
                }
            }
            root.addView(web, FrameLayout.LayoutParams(1, 1))
            main.postDelayed({ finish(null, "Siden svarede ikke i tide") }, timeoutMs)
            web.loadUrl(url)
        }
    }

    private val loginProbe = """(function(){
        var shown = function(e){ return e.getClientRects().length > 0; };
        var password = Array.from(document.querySelectorAll('input[type=password]')).some(shown);
        var link = Array.from(document.querySelectorAll('a,button')).some(function(e){
            return shown(e) && /^(log ind|log på|login|sign in|log in|logga in)$/i.test((e.innerText || '').trim()); });
        return (password ? 'PASSWORD ' : '') + (link ? 'LINK' : '');
    })()"""

    // Åbner salgssidens "opret annonce" usynligt med sælgerens egen browserprofil og fortæller, hvor siden endte.
    // Intet udfyldes eller trykkes, og hverken cookies eller sidens indhold forlader metoden.
    @SuppressLint("SetJavaScriptEnabled")
    @PluginMethod
    fun checkLogin(call: PluginCall) {
        val url = call.getString("url") ?: return call.reject("Mangler adresse")
        val account = call.getString("account")?.takeIf { it.matches(Regex("a:[a-f0-9]{64}")) }
            ?: return call.reject("Log ind i appen først")
        val allowed = listOf("https://www.ebay.com/", "https://www.dba.dk/", "https://www.guloggratis.dk/", "https://www.tradera.com/", "https://www.facebook.com/marketplace/")
        if (allowed.none { url.startsWith(it) }) return call.reject("Siden er ikke tilladt")
        main.post {
            val act = activity ?: return@post call.reject("Appen er ikke åben")
            if (publisherView != null) return@post call.reject("Salgssiden er åben")
            val multiProfile = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
            if (!multiProfile) {
                val owner = context.getSharedPreferences("marketplace_session", Context.MODE_PRIVATE).getString("owner", null)
                if (owner != account) return@post call.reject("Kontoen er ikke brugt på salgssiderne endnu")
            }
            val root = act.window.decorView as ViewGroup
            val web = WebView(act)
            if (multiProfile) WebViewCompat.setProfile(web, "market-" + account.substring(2))
            val done = AtomicBoolean(false)
            var failed = false
            var pending: Runnable? = null
            fun finish(password: Boolean, loginLink: Boolean) {
                if (!done.compareAndSet(false, true)) return
                pending?.let { main.removeCallbacks(it) }
                val parsed = android.net.Uri.parse(web.url ?: url)
                call.resolve(JSObject().apply {
                    put("url", "https://" + parsed.host.orEmpty() + parsed.path.orEmpty())
                    put("failed", failed)
                    put("password", password)
                    put("loginLink", loginLink)
                })
                main.post { try { root.removeView(web); web.stopLoading(); web.destroy() } catch (_: Throwable) {} }
            }
            web.settings.javaScriptEnabled = true
            web.settings.domStorageEnabled = true
            web.settings.blockNetworkImage = true
            web.visibility = View.INVISIBLE
            web.webViewClient = object : PageClient({ failed = true; finish(false, false) }) {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.scheme != "https"
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                    if (request.isForMainFrame) failed = true
                }
                override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: android.webkit.WebResourceResponse) {
                    if (request.isForMainFrame) failed = true
                }
                override fun onPageFinished(view: WebView, finishedUrl: String) {
                    pending?.let { main.removeCallbacks(it) }
                    pending = Runnable {
                        if (done.get()) return@Runnable
                        view.evaluateJavascript(loginProbe) { value -> finish(value?.contains("PASSWORD") == true, value?.contains("LINK") == true) }
                    }.also { main.postDelayed(it, 2500) }
                }
            }
            root.addView(web, FrameLayout.LayoutParams(1, 1))
            main.postDelayed({ if (!done.get()) { failed = true; finish(false, false) } }, 20_000)
            web.loadUrl(url)
        }
    }

    // ---------------- salgsside-vindue ----------------
    private var publisherView: View? = null
    private var publisherWeb: WebView? = null
    private var publisherCookies: CookieManager? = null
    private var publisherCall: PluginCall? = null
    private var cancelFill: (() -> Unit)? = null
    private var loginRequired = false
    private var backCallback: androidx.activity.OnBackPressedCallback? = null

    @PluginMethod
    fun traderaWindow(call: PluginCall) {
        val path = if (call.getBoolean("listing") == true) "selling/new" else "login"
        // Tradera's own API login (token-login) may be opened too. Nothing else.
        val target = call.getString("url")?.takeIf { it.startsWith("https://api.tradera.com/token-login?") }
            ?: "https://www.tradera.com/$path"
        main.post {
            try {
                val tab = androidx.browser.customtabs.CustomTabsIntent.Builder().setShowTitle(true).build()
                tab.intent.data = android.net.Uri.parse(target)
                val provider = androidx.browser.customtabs.CustomTabsClient.getPackageName(context, null)
                    ?: return@post call.reject("Der mangler en browser til Google-login.")
                tab.intent.setPackage(provider)
                startActivityForResult(call, tab.intent, "traderaClosed")
            } catch (_: Exception) {
                call.reject("Kunne ikke åbne Tradera.")
            }
        }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private fun traderaClosed(call: PluginCall?, result: androidx.activity.result.ActivityResult) {
        call?.resolve()
    }

    // Chrome's own file picker shows the newest photos first. Only photos the seller picked are saved.
    @PluginMethod
    fun savePhotos(call: PluginCall) {
        val images = call.getArray("images")?.toList<String>().orEmpty()
            .filter { it.startsWith("data:image/jpeg;base64,") || it.startsWith("data:image/png;base64,") }.take(10)
        if (images.isEmpty()) return call.reject("Ingen billeder")
        if (android.os.Build.VERSION.SDK_INT < 29) return call.reject("Kræver Android 10 eller nyere", "OLD_ANDROID")
        Thread {
            val resolver = context.contentResolver
            var saved = 0
            images.forEachIndexed { i, image ->
                val png = image.startsWith("data:image/png")
                val values = android.content.ContentValues().apply {
                    put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, "salg-${System.currentTimeMillis()}-${i + 1}." + if (png) "png" else "jpg")
                    put(android.provider.MediaStore.Images.Media.MIME_TYPE, if (png) "image/png" else "image/jpeg")
                    put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Salgsassistent")
                    put(android.provider.MediaStore.Images.Media.IS_PENDING, 1)
                }
                val uri = runCatching { resolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) }.getOrNull()
                    ?: return@forEachIndexed
                val ok = runCatching {
                    resolver.openOutputStream(uri)!!.use { it.write(Base64.decode(image.substringAfter(","), Base64.DEFAULT)) }
                    resolver.update(uri, android.content.ContentValues().apply { put(android.provider.MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
                }.isSuccess
                if (ok) saved++ else runCatching { resolver.delete(uri, null, null) }
            }
            if (saved == 0) call.reject("Billederne kunne ikke gemmes") else call.resolve(JSObject().put("saved", saved))
        }.start()
    }

    @SuppressLint("SetJavaScriptEnabled")
    @PluginMethod
    fun openPublisher(call: PluginCall) {
        val url = call.getString("url") ?: return call.reject("Mangler adresse")
        val setup = call.getBoolean("setup") == true
        val hasNext = !setup && call.getBoolean("hasNext") == true
        val script = if (setup) "" else call.getString("script") ?: ""
        val cookieScript = call.getString("cookieScript") ?: ""
        val title = call.getString("title") ?: "Salgsside"
        val account = call.getString("account")?.takeIf { it.matches(Regex("a:[a-f0-9]{64}")) }
            ?: return call.reject("Log ind i appen først")
        val allowed = listOf("https://www.ebay.com/", "https://www.dba.dk/", "https://www.guloggratis.dk/", "https://www.tradera.com/", "https://www.facebook.com/marketplace/")
        if (allowed.none { url.startsWith(it) }) return call.reject("Siden er ikke tilladt")
        val sellerHost = android.net.Uri.parse(url).host
        val isSellerPage: (String?) -> Boolean = { target ->
            val uri = android.net.Uri.parse(target ?: "")
            val hostMatches = uri.host == sellerHost || (sellerHost == "www.facebook.com" && uri.host == "m.facebook.com")
            uri.scheme == "https" && hostMatches && (uri.port == -1 || uri.port == 443) && uri.userInfo == null
        }
        call.setKeepAlive(true)
        main.post {
            val act = activity as? androidx.appcompat.app.AppCompatActivity ?: return@post call.reject("Appen er ikke åben")
            if (publisherView != null) return@post call.reject("Luk først den åbne salgsside.")
            loginRequired = false
            val multiProfile = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
            if (!multiProfile) {
                val prefs = context.getSharedPreferences("marketplace_session", Context.MODE_PRIVATE)
                val firstOwner = prefs.getString("owner", null)
                if (firstOwner != null && firstOwner != account) {
                    return@post call.reject("Opdatér Android System WebView for at bruge salgssider med en anden konto.")
                }
                if (firstOwner == null) prefs.edit().putString("owner", account).apply()
            }
            publisherCall = call
            val density = act.resources.displayMetrics.density
            val dp = { v: Int -> (v * density).toInt() }
            val container = android.widget.LinearLayout(act).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setBackgroundColor(Color.WHITE)
                fitsSystemWindows = true
                isClickable = true
            }
            val ink = Color.parseColor("#16213A")
            val bar = android.widget.LinearLayout(act).apply {
                orientation = android.widget.LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(10), dp(9), dp(10), dp(9))
                setBackgroundColor(Color.WHITE)
                elevation = dp(2).toFloat()
            }
            fun action(text: String, description: String, icon: Int, primary: Boolean = false) =
                android.widget.Button(act).apply {
                    this.text = text
                    contentDescription = description
                    if (text.isEmpty()) tooltipText = description
                    isAllCaps = false
                    textSize = 14f
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setTextColor(if (primary) Color.WHITE else ink)
                    minWidth = dp(48)
                    minimumWidth = dp(48)
                    minHeight = dp(48)
                    minimumHeight = dp(48)
                    maxWidth = dp(136)
                    setPadding(dp(12), dp(5), dp(12), dp(5))
                    stateListAnimator = null
                    backgroundTintList = null
                    val shape = android.graphics.drawable.GradientDrawable().apply {
                        cornerRadius = dp(16).toFloat()
                        setColor(Color.parseColor(if (primary) "#197451" else "#F1F4F8"))
                        if (!primary) setStroke(dp(1), Color.parseColor("#DFE5ED"))
                    }
                    background = android.graphics.drawable.RippleDrawable(
                        android.content.res.ColorStateList.valueOf(0x22000000), shape, null)
                    if (icon != 0) {
                        val image = act.getDrawable(icon)?.mutate()
                        image?.setTint(if (primary) Color.WHITE else ink)
                        compoundDrawablePadding = if (text.isEmpty()) 0 else dp(6)
                        setCompoundDrawablesRelativeWithIntrinsicBounds(if (primary) null else image, null,
                            if (primary) image else null, null)
                    }
                    layoutParams = android.widget.LinearLayout.LayoutParams(
                        if (text.isEmpty()) dp(48) else ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT)
                }
            val close = action("", "Luk", R.drawable.market_close)
            val label = android.widget.TextView(act).apply {
                text = if (sellerHost == "www.facebook.com") "Facebook" else title
                textSize = 17f
                setTextColor(ink)
                typeface = android.graphics.Typeface.DEFAULT_BOLD
            }
            val origin = android.widget.TextView(act).apply {
                textSize = 12f
                setTextColor(Color.parseColor("#47566E"))
            }
            val identity = android.widget.LinearLayout(act).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setPadding(dp(10), 0, dp(8), 0)
                addView(label)
                addView(origin)
            }
            val compact = hasNext || act.resources.configuration.screenWidthDp < 360
            val refill = action(if (compact) "" else "Udfyld igen", "Udfyld igen", R.drawable.market_refresh)
            val confirm = action("Jeg er logget ind", "Jeg er logget ind", 0, true).apply { isEnabled = false }
            bar.addView(close)
            bar.addView(identity, android.widget.LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (setup) bar.addView(confirm) else bar.addView(refill)
            if (hasNext) bar.addView(action("Næste", "Gå til næste markedsplads", R.drawable.market_next, true).apply {
                (layoutParams as android.widget.LinearLayout.LayoutParams).marginStart = dp(8)
                setOnClickListener { closePublisher(true, next = true) }
            })
            val web = WebView(act)
            // Let the phone's password manager handle sign-in on the site's own form.
            web.importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_YES
            publisherCookies = if (multiProfile) {
                WebViewCompat.setProfile(web, "market-" + account.substring(2))
                WebViewCompat.getProfile(web).cookieManager
            } else CookieManager.getInstance()
            publisherCookies?.setAcceptCookie(true)
            publisherCookies?.setAcceptThirdPartyCookies(web, true)
            // Uden denne cookie sender GulogGratis hele siden forbi reklametjenesten gate.first-id.fr.
            // Er den blokeret på telefonens net, strander annoncen dér. "0" er intet sporings-id.
            if (sellerHost == "www.guloggratis.dk" && publisherCookies?.getCookie(url)?.contains("firstid=") != true) {
                publisherCookies?.setCookie("https://www.guloggratis.dk/", "firstid=0; Path=/; Secure")
            }
            web.settings.javaScriptEnabled = true
            web.settings.domStorageEnabled = true
            // Tradera's Google button opens a popup. It is caught below and never loaded here.
            web.settings.setSupportMultipleWindows(sellerHost == "www.tradera.com")
            web.settings.javaScriptCanOpenWindowsAutomatically = false
            // Kun nødvendige cookies. Køres fra sidens start, så boksen er væk før reklamer m.m. er hentet.
            // DBA's cookieboks ligger i en ramme fra cmpv2.dba.dk, som kun kan nås på denne måde.
            val cookiesAtStart = cookieScript.isNotEmpty() && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            if (cookiesAtStart) {
                val origins = when (sellerHost) {
                    "www.dba.dk" -> setOf("https://www.dba.dk", "https://cmpv2.dba.dk")
                    "www.facebook.com" -> setOf("https://www.facebook.com", "https://m.facebook.com")
                    else -> setOf("https://$sellerHost")
                }
                WebViewCompat.addDocumentStartJavaScript(web, cookieScript, origins)
            }
            val authPath = Regex("/(auth|login|log-in|signin|sign-in|challenge|checkpoint|captcha|checkout|payment)(/|$)", RegexOption.IGNORE_CASE)
            var failed = false
            fun needsLogin(target: String?) = failed || !isSellerPage(target) ||
                authPath.containsMatchIn(android.net.Uri.parse(target).path.orEmpty()) ||
                (sellerHost == "www.facebook.com" && !android.net.Uri.parse(target).path.orEmpty().startsWith("/marketplace/"))
            fun canFill(): Boolean {
                if (publisherWeb !== web || script.isEmpty() || needsLogin(web.url)) return false
                val path = android.net.Uri.parse(web.url).path.orEmpty()
                return when (sellerHost) {
                    "www.facebook.com" -> path.removeSuffix("/") in setOf("/marketplace/create/item", "/marketplace/selling/item")
                    "www.dba.dk" -> Regex("^/(create-item/start|recommerce/(create|delivery))(/|$)").containsMatchIn(path)
                    "www.guloggratis.dk" -> Regex("^/annonce/opret(/|$)").containsMatchIn(path)
                    "www.tradera.com" -> Regex("^/selling/(new|draft)(/|$)").containsMatchIn(path)
                    "www.ebay.com" -> Regex("^/(sl|lstng|sell)/").containsMatchIn(path) ||
                        (path == "/lstng" && android.net.Uri.parse(web.url).let {
                            it.getQueryParameter("mode") == "AddItem" &&
                                it.getQueryParameter("draftId").orEmpty().matches(Regex("[0-9]+"))
                        })
                    else -> false
                }
            }
            val status = android.widget.TextView(act).apply {
                textSize = 14f
                setTextColor(ink)
                typeface = android.graphics.Typeface.DEFAULT_BOLD
                text = "Åbner salgssiden…"
            }
            val progress = android.widget.ProgressBar(act, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100
                progressTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#197451"))
                progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#DEEAE5"))
            }
            val controls = android.widget.LinearLayout(act).apply {
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(dp(12), dp(3), dp(10), dp(4))
                val detail = android.widget.LinearLayout(act).apply {
                    orientation = android.widget.LinearLayout.VERTICAL
                    setPadding(0, 0, dp(14), 0)
                    addView(status)
                    addView(progress, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(12)))
                }
                addView(detail, android.widget.LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                addView(action("Start forfra", "Start forfra", 0).apply {
                    setOnClickListener {
                        android.app.AlertDialog.Builder(act)
                            .setTitle("Start forfra?")
                            .setMessage("Salgssiden lukker. Din annonce er gemt i Mine opslag.")
                            .setNegativeButton("Bliv her", null)
                            .setPositiveButton("Start forfra") { _, _ ->
                                if (publisherWeb === web) closePublisher(true, restart = true)
                            }.show()
                    }
                })
            }
            val update = object : Runnable {
                override fun run() {
                    if (!canFill()) return
                    web.evaluateJavascript("window.__saRunning ? (window.__saState?.progress || 10) : -(window.__saState?.progress || 10)") { value ->
                        if (!canFill()) return@evaluateJavascript
                        val raw = value?.toIntOrNull() ?: return@evaluateJavascript
                        val percent = kotlin.math.abs(raw.coerceIn(-100, 100))
                        progress.setProgress(percent, true)
                        status.text = when {
                            percent == 100 -> "100 % · Tjek annoncen"
                            raw < 0 -> "$percent % · Tjek felterne"
                            else -> "$percent % · Udfylder…"
                        }
                        if (raw > 0 || percent < 100) main.postDelayed(this, if (raw > 0) 400L else 1500L)
                    }
                }
            }
            val runFill = Runnable {
                if (canFill()) {
                    main.removeCallbacks(update)
                    web.evaluateJavascript(script, null)
                    main.postDelayed(update, 100)
                }
            }
            cancelFill = { main.removeCallbacks(runFill); main.removeCallbacks(update) }
            // Google blocks its sign-in in a WebView. Hand over to the browser and keep the draft in the app.
            fun unsupportedSignIn(uri: android.net.Uri): Boolean {
                if (sellerHost != "www.tradera.com" || uri.host != "accounts.google.com") return false
                main.post { if (publisherWeb === web) closePublisher(true, google = true) }
                return true
            }
            web.webViewClient = object : PageClient({ if (publisherWeb === web) closePublisher(true, crashed = true) }) {
                // Efter "Opret annonce" går GulogGratis selv til en reklame for betalt fremhævning (isNew=true).
                // Så er annoncen oprettet, og vinduet lukkes, før reklamen skal klikkes væk.
                override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                    val page = android.net.Uri.parse(url)
                    if (!setup && page.host == "www.guloggratis.dk" && page.path.orEmpty().startsWith("/annonce/fremhaev/") &&
                        page.getQueryParameter("isNew") == "true") {
                        main.post { if (publisherWeb === web) closePublisher(true, next = hasNext, published = true) }
                    }
                }
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.isForMainFrame && unsupportedSignIn(request.url)) return true
                    val u = request.url.toString()
                    // En browser åbner MitID-appen ved dette link; et WebView gør det ikke selv. Sælgeren godkender i MitID og vender tilbage.
                    if (u.startsWith("https://") && request.url.host in setOf("appswitch.mitid.dk", "appswitch.mitid.nets.eu")) {
                        return runCatching {
                            act.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, request.url).setPackage("dk.mitid.app.android"))
                        }.isSuccess
                    }
                    return !u.startsWith("https://")
                }
                override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                    if (publisherWeb !== web) return
                    main.removeCallbacks(runFill)
                    main.removeCallbacks(update)
                    status.text = "Åbner salgssiden…"
                    progress.progress = 0
                    if (unsupportedSignIn(android.net.Uri.parse(url))) {
                        view.stopLoading()
                        return
                    }
                    failed = false
                    confirm.isEnabled = false
                    refill.isEnabled = false
                    origin.text = android.net.Uri.parse(url).host.orEmpty()
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                    if (request.isForMainFrame) failed = true
                }
                override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: android.webkit.WebResourceResponse) {
                    if (request.isForMainFrame) failed = true
                }
                override fun onPageFinished(view: WebView, finishedUrl: String) {
                    if (publisherWeb !== web || web.url != finishedUrl) return
                    // A photo editor, consent screen or temporary network error is not a logout.
                    val blocked = needsLogin(finishedUrl)
                    loginRequired = isSellerPage(finishedUrl) &&
                        authPath.containsMatchIn(android.net.Uri.parse(finishedUrl).path.orEmpty()) &&
                        !Regex("/(checkout|payment)(/|$)").containsMatchIn(android.net.Uri.parse(finishedUrl).path.orEmpty())
                    confirm.isEnabled = setup && !blocked
                    refill.isEnabled = canFill()
                    status.text = if (canFill()) "Forbereder…" else "Fortsæt på siden"
                    origin.text = android.net.Uri.parse(finishedUrl).host.orEmpty() +
                        when {
                            failed -> " · Siden kunne ikke åbnes. Luk og prøv igen."
                            sellerHost == "www.tradera.com" && loginRequired -> " · Log ind med Google eller e-mail"
                            blocked -> " · Fortsæt på siden"
                            setup -> " · Log ind på siden"
                            else -> ""
                        }
                    if (!cookiesAtStart && cookieScript.isNotEmpty() && !failed && isSellerPage(finishedUrl)) web.evaluateJavascript(cookieScript, null)
                    main.removeCallbacks(runFill)
                    if (canFill()) main.postDelayed(runFill, 1500)
                }
            }
            web.webChromeClient = object : android.webkit.WebChromeClient() {
                // A popup gets a throwaway view that only reveals where it goes; it never shows a page.
                override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message): Boolean {
                    if (sellerHost != "www.tradera.com" || publisherWeb !== web) return false
                    val probe = WebView(act)
                    val decided = AtomicBoolean(false)
                    fun decide(uri: android.net.Uri) {
                        if (!decided.compareAndSet(false, true)) return
                        main.post { runCatching { probe.stopLoading(); probe.destroy() } }
                        if (!unsupportedSignIn(uri)) origin.text = "www.tradera.com · Vælg Google eller e-mail"
                    }
                    probe.webViewClient = object : PageClient({ if (decided.compareAndSet(false, true)) main.post { runCatching { probe.destroy() } } }) {
                        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean { decide(r.url); return true }
                        override fun onPageStarted(v: WebView, u: String, f: android.graphics.Bitmap?) { decide(android.net.Uri.parse(u)) }
                    }
                    (resultMsg.obj as WebView.WebViewTransport).webView = probe
                    resultMsg.sendToTarget()
                    return true
                }
            }
            container.addView(bar, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            if (!setup) container.addView(controls)
            container.addView(web, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
            close.setOnClickListener { closePublisher(true) }
            confirm.setOnClickListener {
                if (setup && !needsLogin(web.url)) closePublisher(true, confirmed = true)
            }
            refill.setOnClickListener {
                if (canFill()) {
                    web.evaluateJavascript("if(!window.__saRunning && window.__saState){window.__saState.manualRetry=true;window.__saState.bannerDismissed=false;window.__saState.done={};window.__saState.log=[];}", null)
                    runFill.run()
                }
            }
            val root = act.findViewById<ViewGroup>(android.R.id.content)
            root.addView(container, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            publisherView = container
            publisherWeb = web
            backCallback = object : androidx.activity.OnBackPressedCallback(true) {
                override fun handleOnBackPressed() { if (web.canGoBack()) web.goBack() else closePublisher(true) }
            }.also { act.onBackPressedDispatcher.addCallback(it) }
            web.loadUrl(url)
        }
    }

    @PluginMethod
    fun closePublisherWindow(call: PluginCall) { main.post { closePublisher(true); call.resolve() } }

    private fun closePublisher(notify: Boolean, next: Boolean = false, confirmed: Boolean = false, restart: Boolean = false, google: Boolean = false, crashed: Boolean = false, published: Boolean = false) {
        cancelFill?.invoke(); cancelFill = null
        backCallback?.remove(); backCallback = null
        publisherWeb?.let { try { publisherCookies?.flush(); it.stopLoading(); (it.parent as? ViewGroup)?.removeView(it); it.destroy() } catch (_: Throwable) {} }
        publisherView?.let { (it.parent as? ViewGroup)?.removeView(it) }
        publisherWeb = null; publisherView = null
        publisherCookies = null
        publisherCall?.let {
            if (notify) it.resolve(JSObject().apply {
                put("closed", true); put("next", next); put("confirmed", confirmed); put("loginRequired", loginRequired); put("restart", restart); put("google", google); put("crashed", crashed); put("published", published)
            })
            bridge.releaseCall(it)
        }
        publisherCall = null
    }

    private fun keepScreenOn(on: Boolean) {
        main.post {
            val w = activity?.window ?: return@post
            if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    override fun handleOnDestroy() {
        pending.get()?.cancelled?.set(true)
        runCatching { core?.cancel() }
        main.post { closePublisher(false) }
        cancelDownload.set(true)
        aiThread.execute { core?.unload(); core = null }
        super.handleOnDestroy()
    }
}
