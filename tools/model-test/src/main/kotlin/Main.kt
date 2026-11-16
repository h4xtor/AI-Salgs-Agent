import dk.lense.salgsrobot.ai.LocalLlmCore
import java.io.File

// Brug: Main <model> <opgave.json> [billede ...]
// opgave.json: {"system":"...","prompt":"...","maxTokens":600,"temperature":0.2}
fun main(args: Array<String>) {
    val model = args[0]
    val task = com.google.gson.JsonParser.parseString(File(args[1]).readText()).asJsonObject
    val images = args.drop(2).map { File(it).readBytes() }
    val core = LocalLlmCore(model, "/tmp/ltcache")
    File("/tmp/ltcache").mkdirs()
    var t = System.currentTimeMillis()
    val backend = core.load(preferGpu = false)
    println("LOAD backend=$backend ms=${System.currentTimeMillis() - t}")
    t = System.currentTimeMillis()
    val out = core.generate(
        task["system"].asString, images, task["prompt"].asString,
        task["maxTokens"].asInt, task["temperature"].asDouble,
    )
    println("GEN ms=${System.currentTimeMillis() - t}")
    println("-----OUT-----")
    println(out)
    println("-----END-----")
    core.unload()
}
