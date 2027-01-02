// The MCP server, over stdio, like the one in api/mcp.ts. What it shows and says is in contract/mcp.json, for both.
// Nothing else can be written to the standard output: it is where the protocol goes. Whatever a library writes goes to the error one.
package com.webreactiva.kunkakunka.mcp

import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.Paragraph
import com.webreactiva.kunkakunka.VERSION
import com.webreactiva.kunkakunka.fill
import com.webreactiva.kunkakunka.hasFfmpeg
import com.webreactiva.kunkakunka.hms
import com.webreactiva.kunkakunka.plainText
import com.webreactiva.kunkakunka.readArgs
import com.webreactiva.kunkakunka.toSrt
import com.webreactiva.kunkakunka.toTimed
import io.modelcontextprotocol.kotlin.sdk.server.ClientConnection
import io.modelcontextprotocol.kotlin.sdk.server.Server
import io.modelcontextprotocol.kotlin.sdk.server.ServerOptions
import io.modelcontextprotocol.kotlin.sdk.server.StdioServerTransport
import io.modelcontextprotocol.kotlin.sdk.types.*
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import kotlinx.io.asSink
import kotlinx.io.asSource
import kotlinx.io.buffered
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement

private val says = Contract.says
/** As Node does: Java looks at the list of users, and not at HOME. */
private val home = System.getenv("HOME")?.takeIf { it.isNotEmpty() && File.separatorChar == '/' } ?: System.getProperty("user.home")
private val formats = mapOf<String, (List<Paragraph>) -> String>("text" to ::plainText, "timed" to ::toTimed, "srt" to ::toSrt)
private fun answer(text: String, isError: Boolean = false) = CallToolResult(listOf(TextContent(text)), isError)
private fun error(text: String, vararg values: Pair<String, String>) = answer(fill(text, *values), true)

fun main() = runBlocking {
    val out = System.out
    System.setOut(System.err)
    val queue = Queue()
    val server = Server(Implementation("kunkakunka", VERSION), ServerOptions(ServerCapabilities(tools = ServerCapabilities.Tools())))
    for (json in Contract.tools) server.addTool(McpJson.decodeFromJsonElement<Tool>(json)) { request -> transcribe(json, request, this, queue) }
    val gone = CompletableDeferred<Unit>()
    val client = StdioServerTransport(System.`in`.asSource().buffered(), out.asSink().buffered())
    client.onClose { gone.complete(Unit) }
    server.createSession(client)
    gone.await() // whoever started it has gone
    Runtime.getRuntime().halt(0)
}

private suspend fun transcribe(tool: JsonObject, request: CallToolRequest, client: ClientConnection, queue: Queue): CallToolResult {
    val args = readArgs(tool, request.params.arguments ?: JsonObject(emptyMap())).getOrElse { return answer(it.message!!, true) }
    if (!hasFfmpeg()) return answer(says.noFfmpeg, true)
    val path = args.getValue("path").replace(Regex("^~(?=/)"), Regex.escapeReplacement(home))
    val file = File(path)
    if (!file.isAbsolute) return answer(says.notAbsolute, true)
    // In Windows, looking at one would call that computer
    if (Regex("""^[\\/]{2}""").containsMatchIn(path)) return answer(says.network, true)
    if (!file.isFile) return error(if (file.isDirectory) says.folder else says.noFile, "file" to path)
    return try {
        val token = request.params.meta?.progressToken
        val paragraphs = queue.transcribe(path, args["language"]) { s ->
            if (token != null) client.notification(ProgressNotification(ProgressNotificationParams(token, s, message = fill(says.progress, "clock" to hms(s)))))
        }
        answer(if (paragraphs.isEmpty()) says.noSpeech else formats.getValue(args.getValue("format"))(paragraphs))
    } catch (e: CancellationException) { throw e } catch (e: Throwable) { error(says.failed, "reason" to (e.message ?: "$e")) }
}
