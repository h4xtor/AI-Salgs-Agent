package dk.lense.salgsrobot.ai

import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.SamplerConfig

/**
 * Den lokale AI-motor. Samme kode bruges i appen og i testen på computeren.
 * Én motor indlæses ad gangen; hver forespørgsel får sin egen samtale, så de ikke blander sig.
 */
class LocalLlmCore(private val modelPath: String, private val cacheDir: String) {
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
                        maxNumTokens = 4096,
                        maxNumImages = 4,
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
    fun generate(system: String, images: List<ByteArray>, prompt: String, maxTokens: Int, temperature: Double): String {
        lastFallback = ""
        try {
            return generateOnce(system, images, prompt, maxTokens, temperature)
        } catch (first: Throwable) {
            if (backendName != "gpu") throw first
            lastFallback = "Grafikchippen fejlede (${first.message}). Skiftede til processoren."
            unload()
            load(preferGpu = false)
            return generateOnce(system, images, prompt, maxTokens, temperature)
        }
    }

    private fun generateOnce(system: String, images: List<ByteArray>, prompt: String, maxTokens: Int, temperature: Double): String {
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
            val reply = conv.sendMessage(Contents.of(parts))
            return reply.contents.contents
                .filterIsInstance<Content.Text>()
                .joinToString("") { it.text }
                .trim()
        }
    }
}
