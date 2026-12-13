package dk.lense.salgsrobot.ai

import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Conversation
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.SamplerConfig

/**
 * Den lokale AI-motor. Samme kode bruges i appen og i testen på computeren.
 * Én motor indlæses ad gangen; hver forespørgsel får sin egen samtale, så de ikke blander sig.
 */
class LocalLlmCore(private val modelPath: String, private val cacheDir: String, private val compact: Boolean = false) {
    private val conversationLock = Any()
    private var active: Conversation? = null
    // sendMessage holds the engine monitor. Cancellation must not wait on it.
    fun cancel() = synchronized(conversationLock) { active?.cancelProcess() }
    @Volatile private var engine: Engine? = null
    var backendName: String = "ingen"
        private set

    @Synchronized
    fun load(preferGpu: Boolean): String {
        engine?.let { return backendName }
        val attempts = if (preferGpu) listOf("gpu", "cpu") else listOf("cpu")
        var last: Throwable? = null
        for (name in attempts) {
            try {
                val backend: Backend = if (name == "gpu") Backend.GPU() else Backend.CPU()
                // Billeddelen kører altid på processoren: den er kun i gang et par sekunder pr. billede,
                // og grafikchippens billedmotor er den del, der oftest fejler på Samsung/Adreno.
                val e = Engine(
                    EngineConfig(
                        modelPath = modelPath,
                        backend = backend,
                        visionBackend = Backend.CPU(),
                        audioBackend = null,
                        maxNumTokens = if (compact) 3072 else 4096,
                        maxNumImages = if (compact) 1 else 4,
                        cacheDir = cacheDir,
                    )
                )
                e.initialize()
                engine = e
                backendName = name
                return name
            } catch (t: Throwable) {
                last = t
            }
        }
        throw IllegalStateException("Modellen kunne ikke indlæses: ${last?.message}", last)
    }

    fun isLoaded(): Boolean = engine != null
    fun isLoadedFor(path: String): Boolean = modelPath == path && isLoaded()

    @Synchronized
    fun unload() {
        try { engine?.close() } catch (_: Throwable) {}
        engine = null
        backendName = "ingen"
    }

    var lastFallback: String = ""
        private set

    /** Kører opgaven. Fejler grafikchippen, genstartes modellen på processoren, og opgaven prøves igen. */
    @Synchronized
    fun generate(system: String, images: List<ByteArray>, prompt: String, maxTokens: Int, temperature: Double, cancelled: AtomicBoolean = AtomicBoolean()): String {
        lastFallback = ""
        try {
            return generateOnce(system, images, prompt, maxTokens, temperature, cancelled)
        } catch (first: Throwable) {
            if (cancelled.get() || backendName != "gpu" || first is OutOfMemoryError) throw first
            lastFallback = "Grafikchippen fejlede (${first.message}). Skiftede til processoren."
            unload()
            load(preferGpu = false)
            return generateOnce(system, images, prompt, maxTokens, temperature, cancelled)
        }
    }

    private fun generateOnce(system: String, images: List<ByteArray>, prompt: String, maxTokens: Int, temperature: Double, cancelled: AtomicBoolean): String {
        if (cancelled.get()) throw CancellationException()
        val e = engine ?: throw IllegalStateException("Modellen er ikke indlæst")
        val config = ConversationConfig(
            systemInstruction = Contents.of(system),
            samplerConfig = SamplerConfig(topK = 40, topP = 0.95, temperature = temperature, seed = 1),
            maxOutputToken = maxTokens,
        )
        e.createConversation(config).use { conv ->
            val parts = ArrayList<Content>()
            images.forEach { parts.add(Content.ImageBytes(it)) }
            parts.add(Content.Text(prompt))
            synchronized(conversationLock) {
                if (cancelled.get()) throw CancellationException()
                active = conv
            }
            val reply = try { conv.sendMessage(Contents.of(parts)) }
                finally { synchronized(conversationLock) { active = null } }
            if (cancelled.get()) throw CancellationException()
            return reply.contents.contents
                .filterIsInstance<Content.Text>()
                .joinToString("") { it.text }
                .trim()
        }
    }
}
