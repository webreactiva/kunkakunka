// What this project and the one of the web have in common, read from contract/. The build puts those files in `ContractFiles`.
// Nothing here ignores a key it does not know: if the contract changes and this does not, the tests fail.
package com.webreactiva.kunkakunka

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

object Contract {
    private val mcp by lazy { Json.decodeFromString<Mcp>(ContractFiles.MCP) }
    val tools: List<JsonObject> get() = mcp.tools
    val says: Says get() = mcp.says
    val ffmpeg by lazy { Json.decodeFromString<Ffmpeg>(ContractFiles.FFMPEG) }
    val model by lazy { Json.decodeFromString<Model>(ContractFiles.ASR_ASSETS) }
    val look by lazy { Json.decodeFromString<Look>(ContractFiles.LOOK) }
    val texts: Map<String, Texts> by lazy {
        mapOf("en" to ContractFiles.EN, "es" to ContractFiles.ES, "it" to ContractFiles.IT, "pt" to ContractFiles.PT).mapValues { Json.decodeFromString(it.value) }
    }
}

@Serializable private data class Mcp(val tools: List<JsonObject>, val says: Says)
/** What an MCP server answers, apart from the text of the audio. */
@Serializable data class Says(
    val needs: String, val oneOf: String, val notAbsolute: String, val network: String, val folder: String, val noFile: String,
    val noFfmpeg: String, val noSpeech: String, val noSound: String, val unreadable: String, val failed: String, val progress: String,
)
@Serializable data class Ffmpeg(val about: String, val args: List<String>)
@Serializable data class Model(val version: String, val source: String, val langs: List<String>, val files: Map<String, ModelFile>)
@Serializable data class ModelFile(val from: String, val bytes: Long, val sha256: String)
/** Each colour is [day, night]. */
@Serializable data class Look(val about: String, val cell: Int, val pixelFont: Int, val colours: Colours)
@Serializable data class Colours(
    val paper: List<String>, val ink: List<String>, val soft: List<String>, val fill: List<String>, val lcd: List<String>, val px: List<String>,
    val pxSoft: List<String>, val pxOff: List<String>, val lcdKey: List<String>, val rec: List<String>, val red: List<String>, val mark: List<String>,
)
/** What the screens of both say with the same words. */
@Serializable data class Texts(
    val notes: String, val emptyTitle: String, val record: String, val openFile: String, val untitled: String, val notTranscribed: String, val back: String, val close: String,
    val cancel: String, val pause: String, val resume: String, val finish: String, val discard: String, val recording: String, val noSound: String, val paused: String,
    val discardAsk: String, val micMissing: String, val recovered: String, val titleLabel: String, val spokenLang: String, val auto: String, val transcribe: String,
    val transcribeAgain: String, val transcribeAgainAsk: String, val privacyLine: String, val queued: String, val starting: String, val noSpeech: String, val play: String,
    val pausePlayback: String, val position: String, val copy: String, val copied: String, val deleteNote: String, val deleteNoteAsk: String, val language: String,
    val tooShort: String, val writing: String, val pickNote: String, val errors: Map<String, String>,
)

private val PLACE = Regex("""\{(\w+)\}""")
/** Puts the values in the `{places}` of a text. */
fun fill(text: String, vararg values: Pair<String, String>): String = values.toMap().let { v -> PLACE.replace(text) { v[it.groupValues[1]] ?: it.value } }
fun decodeArgs(path: String): List<String> = Contract.ffmpeg.args.map { fill(it, "path" to path) }

/** The arguments of a tool, with the ones left out, or what is wrong with them. Every argument is a text. */
fun readArgs(tool: JsonObject, given: JsonObject): Result<Map<String, String>> {
    val schema = tool.getValue("inputSchema").jsonObject
    val required = (schema["required"] as? JsonArray).orEmpty().map { it.jsonPrimitive.content }
    val args = mutableMapOf<String, String>()
    for ((name, f) in schema.getValue("properties").jsonObject) {
        val v = given[name].takeUnless { it is JsonNull } ?: f.jsonObject["default"] ?: if (name in required) JsonNull else continue
        val text = (v as? JsonPrimitive)?.takeIf { it.isString }?.content
        val options = f.jsonObject["enum"]?.jsonArray?.map { it.jsonPrimitive.content }
        if (options != null && text !in options) return wrong(fill(Contract.says.oneOf, "name" to name, "values" to options.joinToString(", ")))
        args[name] = text ?: return wrong(fill(Contract.says.needs, "name" to name))
    }
    return Result.success(args)
}
private fun wrong(text: String) = Result.failure<Map<String, String>>(IllegalArgumentException(text))
