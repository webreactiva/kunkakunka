// The screens: the list with its dock, and the note. On a phone, one at a time; where there is room, both.
package com.webreactiva.kunkakunka.app

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.keepScreenOn
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.NoteData
import com.webreactiva.kunkakunka.Paragraph
import com.webreactiva.kunkakunka.paragraphText
import com.webreactiva.kunkakunka.plainText
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop

/** 1:02:03, or 2:03 */
fun clock(s: Double): String {
    val v = s.toLong()
    fun z(n: Long) = n.toString().padStart(2, '0')
    return if (v >= 3600) "${v / 3600}:${z(v / 60 % 60)}:${z(v % 60)}" else "${v / 60}:${z(v % 60)}"
}

/** `copy` puts a text in the clipboard. */
@Composable fun App(store: Store, device: Device, copy: (String) -> Unit, night: Boolean? = null, copies: Copies? = null) {
    val content = @Composable {
        val c = LocalPalette.current
        val chosen by store.chosen.collectAsState()
        val notes by store.notes.collectAsState()
        val note = notes?.find { it.id == chosen }
        BoxWithConstraints(Modifier.fillMaxSize().background(if (note == null) c.lcd else c.paper)) {
            val wide = maxWidth >= 760.dp
            device.Back(note != null && !wide) { store.chosen.value = null }
            Row(Modifier.fillMaxSize()) {
                if (wide || note == null) Column((if (wide) Modifier.width(360.dp) else Modifier.fillMaxWidth()).fillMaxHeight().background(c.lcd).safeDrawingPadding()) {
                    CompositionLocalProvider(LocalInk provides c.px) { Home(store, device, notes, chosen, copies) }
                }
                if (wide || note != null) Box(Modifier.weight(1f).fillMaxHeight().background(c.paper).safeDrawingPadding()) {
                    CompositionLocalProvider(LocalInk provides c.ink) {
                        if (note != null) NotePage(store, note, wide, copy) else Say(store.say.collectAsState().value.t.pickNote, Modifier.align(Alignment.Center).padding(24.dp), style(color = c.soft))
                    }
                }
            }
            Message(store, Modifier.align(Alignment.TopCenter))
            // Phones stop what an app is doing a moment after the screen goes off
            if (store.work.collectAsState().value.isNotEmpty() || store.opening.collectAsState().value > 0) Box(Modifier.keepScreenOn())
        }
    }
    if (night == null) Look(content = content) else Look(night, content)
}

@Composable private fun Message(store: Store, modifier: Modifier) {
    val c = LocalPalette.current
    val say by store.say.collectAsState()
    val message by store.message.collectAsState()
    val m = message ?: return
    LaunchedEffect(m) { delay(8000); store.message.compareAndSet(m, null) }
    CompositionLocalProvider(LocalInk provides c.paper) {
        Say(m(say), modifier.safeDrawingPadding().padding(16.dp).widthIn(max = 480.dp).background(c.ink).clickable { store.message.value = null }.padding(16.dp, 12.dp)
            .semantics { liveRegion = LiveRegionMode.Polite }, style(color = c.paper))
    }
}

// The list

@Composable private fun ColumnScope.Home(store: Store, device: Device, notes: List<Note>?, chosen: String?, copies: Copies?) {
    val c = LocalPalette.current
    val say by store.say.collectAsState()
    val work by store.work.collectAsState()
    Row(Modifier.fillMaxWidth().padding(16.dp, 12.dp, 8.dp, 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Logo(Modifier.size(40.dp, 32.dp))
        Say("kunkakunka", Modifier.padding(start = 10.dp).weight(1f).semantics { heading() }, pixels(), 1)
        if (copies != null) FolderKey(copies, say)
        Choice(say.t.language, say.locale.uppercase(), LOCALES.map { it.name to { store.speak(it) } })
    }
    if (notes?.isEmpty() == true) Column(Modifier.weight(1f).padding(16.dp, 32.dp).verticalScroll(rememberScrollState()), Arrangement.spacedBy(12.dp, Alignment.CenterVertically)) {
        Say(say.t.emptyTitle, Modifier.semantics { heading() }, pixels())
        Say(say.emptyBody)
        Say(say.t.privacyLine, style = style(color = c.pxSoft))
    } else LazyColumn(Modifier.weight(1f).fillMaxWidth().semantics { contentDescription = say.t.notes }) {
        items(notes.orEmpty(), { it.id }) { Line(it, it.id == chosen, say, work[it.id]) { store.chosen.value = it.id } }
    }
    val opening by store.opening.collectAsState()
    if (opening > 0) Say("${say.opening}…", Modifier.padding(16.dp, 8.dp).semantics { liveRegion = LiveRegionMode.Polite })
    Dock(store, device, say)
}

@Composable private fun Line(note: Note, on: Boolean, say: Say, work: Work?, onChoose: () -> Unit) {
    val c = LocalPalette.current
    val n = note.data
    // As in the menu of a small screen: the chosen one is in negative
    CompositionLocalProvider(LocalInk provides if (on) c.lcd else c.px) {
        Column(Modifier.fillMaxWidth().background(if (on) c.px else c.lcd).selectable(on, onClick = onChoose).padding(16.dp, 12.dp), Arrangement.spacedBy(4.dp)) {
            Say(n.title.ifBlank { n.paragraphs?.firstOrNull()?.let(::paragraphText) ?: say.t.untitled }, style = style(bold = true), maxLines = 1)
            val cols = waveCols(n.duration)
            Wave(n.peaks, Modifier.size((cols * 4).dp, 32.dp), 8, cols)
            val soft = style(15.sp, color = if (on) c.lcd else c.pxSoft)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Say(day(n.createdAt, say.locale), style = soft); Say(clock(n.duration), style = soft)
                if (work != null) Say(progress(work, say), style = soft, maxLines = 1) else if (n.paragraphs == null) Say(say.t.notTranscribed, style = soft, maxLines = 1)
            }
        }
    }
}
private fun progress(w: Work, say: Say) = if (w.queued) say.t.queued else w.percent?.let { "${say.t.writing}: $it %" } ?: "${say.t.starting}…"

/** Recording, always within reach of the thumb. */
@Composable private fun Dock(store: Store, device: Device, say: Say) {
    val c = LocalPalette.current
    val recording by store.recording.collectAsState()
    val files = device.files(store::open)
    val start = device.microphone { if (it) store.record() else store.message.value = Say::micDenied }
    val r = recording
    if (r == null) return Row(Modifier.fillMaxWidth().padding(16.dp, 12.dp, 16.dp, 16.dp), Arrangement.spacedBy(12.dp)) {
        Key(say.t.record, start, Modifier.weight(1f).heightIn(56.dp), Icon.Mic, main = true, fill = c.px, ink = c.lcd, size = 19.sp)
        Key(say.t.openFile, files, Modifier.weight(1f).heightIn(56.dp), Icon.Open, fill = c.lcdKey)
    }
    var discarding by remember { mutableStateOf(false) }
    CompositionLocalProvider(LocalInk provides c.onRec) {
        // On a phone held sideways, the wave gives its place to the keys
        BoxWithConstraints(Modifier.background(c.rec)) { val short = maxHeight < 300.dp; Column(Modifier.fillMaxWidth().padding(16.dp, 12.dp, 16.dp, 16.dp), Arrangement.spacedBy(12.dp)) {
            val deaf = !r.paused && r.levels.size >= 30 && r.levels.takeLast(30).all { it < SILENCE }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                Say(if (r.paused) say.t.paused else if (deaf) say.t.noSound else say.t.recording, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, style(bold = true))
                Say(clock(r.seconds), style = pixels(if (short) 2 else 4))
            }
            Meter(r.levels, Modifier.fillMaxWidth().weight(1f, fill = false).height(96.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Key(say.t.discard, { discarding = true }, Modifier.weight(1f), Icon.Trash, tall = true, fill = Color(0x59ffffff))
                Key(if (r.paused) say.t.resume else say.t.pause, { store.pause(!r.paused) }, Modifier.weight(1f), if (r.paused) Icon.Play else Icon.Pause, tall = true, fill = Color(0x59ffffff))
                Key(say.t.finish, store::finish, Modifier.weight(1f), Icon.Check, tall = true, main = true, fill = c.onRec, ink = Color.White)
            }
        } }
    }
    if (discarding) Ask(say.t.discardAsk, say.t.discard, say, { discarding = false }) { store.discard() }
}

// The note

@Composable private fun NotePage(store: Store, note: Note, wide: Boolean, copy: (String) -> Unit) {
    val c = LocalPalette.current
    val say by store.say.collectAsState()
    val work by store.work.collectAsState()
    val n = note.data
    val busy = work[note.id]
    val player = remember(note.id) { store.player(note.id) }
    DisposableEffect(player) { onDispose { player.close() } }
    var at by remember(note.id) { mutableStateOf(0.0) }
    var playing by remember(note.id) { mutableStateOf(false) }
    LaunchedEffect(player, playing) { while (playing) { at = player.position; if (!player.playing) playing = false; delay(50) } }
    fun seek(s: Double) = try { player.position = s.coerceIn(0.0, n.duration); at = player.position } catch (e: Trouble) { store.message.value = e.say }
    fun play(on: Boolean) = try { if (on) player.play() else player.pause(); playing = on } catch (e: Trouble) { store.message.value = e.say }

    LazyColumn(Modifier.fillMaxSize().then(if (playing) Modifier.keepScreenOn() else Modifier), horizontalAlignment = Alignment.CenterHorizontally) {
        val column = Modifier.widthIn(max = 704.dp).fillMaxWidth()
        item {
            Column(column.padding(16.dp, 16.dp, 16.dp, 16.dp)) {
                if (!wide) Row(Modifier.clickable { store.chosen.value = null }.heightIn(44.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                    Picture(Icon.Back); Say(say.t.back, style = style().copy(textDecoration = TextDecoration.Underline))
                }
                val title = remember(note.id) { TextFieldState(n.title) }
                LaunchedEffect(title) { snapshotFlow { title.text.toString() }.drop(1).collect { store.rename(note.id, it) } }
                val big = style(26.sp, true)
                BasicTextField(title, Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics { contentDescription = say.t.titleLabel }, textStyle = big, lineLimits = TextFieldLineLimits.SingleLine,
                    cursorBrush = SolidColor(c.ink), decorator = { field -> Box { if (title.text.isEmpty()) Say(say.t.untitled, style = big, maxLines = 1); field() } })
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    for (s in listOfNotNull(day(n.createdAt, say.locale), clock(n.duration), n.lang?.let { langName(it, say.locale) })) Say(s, style = style(15.sp, color = c.soft))
                }
            }
        }
        // It stays on top: in a long note the pause is never far
        stickyHeader {
            CompositionLocalProvider(LocalInk provides c.px) {
                Column(column.background(c.lcd).padding(16.dp, 12.dp), Arrangement.spacedBy(8.dp)) {
                    Track(n, at, say, ::seek)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Key(if (playing) say.t.pausePlayback else say.t.play, { play(!playing) }, Modifier.widthIn(120.dp), if (playing) Icon.Pause else Icon.Play, main = true, fill = c.px, ink = c.lcd)
                        Say(clock(at), style = pixels())
                    }
                }
            }
        }
        item {
            var asking by remember { mutableStateOf<String?>(null) }
            var lang by remember(note.id) { mutableStateOf<String?>(null) }
            FlowRow(column.padding(16.dp), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
                n.paragraphs?.takeIf { it.isNotEmpty() }?.let { ps -> Key(say.t.copy, { copy(plainText(ps)); store.message.value = { it.t.copied } }, icon = Icon.Copy) }
                if (busy == null) {
                    Key(if (n.paragraphs == null) say.t.transcribe else say.t.transcribeAgain, { if (n.paragraphs == null) store.transcribe(note.id, lang) else asking = "again" }, main = n.paragraphs == null,
                        fill = if (n.paragraphs == null) c.ink else c.fill, ink = if (n.paragraphs == null) c.paper else c.ink)
                    Choice(say.t.spokenLang, "${say.t.spokenLang}: ${lang?.let { langName(it, say.locale) } ?: say.t.auto}", (listOf<String?>(null) + Contract.model.langs).map { l -> (l?.let { langName(it, say.locale) } ?: say.t.auto) to { lang = l } }, c.fill)
                }
                Key(say.t.deleteNote, { asking = "delete" }, icon = Icon.Trash, fill = c.paper, ink = c.red)
            }
            when (asking) {
                "again" -> Ask(say.t.transcribeAgainAsk, say.t.transcribeAgain, say, { asking = null }) { store.transcribe(note.id, lang) }
                "delete" -> Ask(say.t.deleteNoteAsk, say.t.deleteNote, say, { asking = null }) { store.delete(note.id) }
            }
            if (busy != null) Say(progress(busy, say), column.padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite }, style(bold = true))
            else if (n.paragraphs?.isEmpty() == true) Say(say.t.noSpeech, column.padding(16.dp))
        }
        items(n.paragraphs.orEmpty()) { Written(it, at.takeIf { _ -> playing || at > 0 }, column.padding(16.dp, 8.dp)) { s -> seek(s); play(true) } }
        item { Spacer(Modifier.height(48.dp)) }
    }
}

@Composable private fun Track(n: NoteData, at: Double, say: Say, onSeek: (Double) -> Unit) {
    val c = LocalPalette.current
    var width by remember { mutableStateOf(1) }
    // While it is being dragged it only moves on the screen: each jump of the sound takes its time
    var dragged by remember { mutableStateOf<Double?>(null) }
    val drag = rememberDraggableState { moved -> dragged = ((dragged ?: at) + moved / width.toDouble() * n.duration).coerceIn(0.0, n.duration) }
    val played = if (n.duration > 0) (dragged ?: at) / n.duration else 0.0
    val act = remember { MutableInteractionSource() }
    Box(Modifier.fillMaxWidth().height(56.dp).onSizeChanged { width = it.width }
        .semantics { contentDescription = say.t.position; progressBarRangeInfo = ProgressBarRangeInfo(played.toFloat().coerceIn(0f, 1f), 0f..1f); setProgress { onSeek(it * n.duration); true } }
        .pointerInput(n.duration) { detectTapGestures { onSeek(it.x / width.toDouble() * n.duration) } }
        .draggable(drag, Orientation.Horizontal, onDragStopped = { dragged?.let(onSeek); dragged = null })
        .onKeyEvent { k ->
            val step = when (k.key) { Key.DirectionLeft -> -5; Key.DirectionRight -> 5; else -> 0 }
            if (step != 0 && k.type == KeyEventType.KeyDown) onSeek(at + step)
            step != 0
        }
        .indication(act, LocalIndication.current).focusable(interactionSource = act)) {
        Wave(n.peaks, Modifier.fillMaxSize(), 14, played = played, on = c.px, off = c.pxOff)
        BoxWithConstraints(Modifier.fillMaxSize()) { Box(Modifier.offset(x = (maxWidth - 4.dp) * played.toFloat().coerceIn(0f, 1f)).size(4.dp, 56.dp).background(c.px)) }
    }
}

/** A paragraph. Its time plays it from there, and while it sounds, the word is marked. */
@Composable private fun Written(p: Paragraph, at: Double?, modifier: Modifier, onHear: (Double) -> Unit) {
    val c = LocalPalette.current
    // Only the paragraph that sounds is written again with each word
    val now by remember(p, at) { derivedStateOf { if (at == null || at < p.first().start || at > p.last().end) -1 else p.indexOfLast { it.start <= at } } }
    Column(modifier) {
        Say(clock(p.first().start), Modifier.clickable { onHear(p.first().start) }.heightIn(44.dp).padding(top = 10.dp), style(15.sp, color = c.soft).copy(textDecoration = TextDecoration.Underline))
        val text = remember(p, now) { buildAnnotatedString { p.forEachIndexed { i, w -> if (i > 0) append(' '); if (i == now) withStyle(SpanStyle(background = c.fill)) { append(w.text) } else append(w.text) } } }
        SelectionContainer { BasicText(text, style = style(18.sp)) }
    }
}

// Small things

@Composable private fun FolderKey(copies: Copies, say: Say) {
    val c = LocalPalette.current
    val s = say.copies
    var open by remember { mutableStateOf(false) }
    Box(Modifier.size(48.dp).clickable(role = Role.Button) { open = true }.semantics { contentDescription = s.title }, Alignment.Center) { Picture(Icon.Folder) }
    if (open) Dialog(onDismissRequest = { open = false }) {
        val folder by copies.folder.collectAsState()
        val state by copies.state.collectAsState()
        val choose = copies.chooser()
        CompositionLocalProvider(LocalInk provides c.ink) {
            Column(Modifier.widthIn(max = 480.dp).background(c.paper).border(2.dp, c.ink).padding(16.dp).verticalScroll(rememberScrollState()), Arrangement.spacedBy(12.dp)) {
                Say(s.title, Modifier.semantics { heading() }, pixels())
                folder?.let { path ->
                    SelectionContainer { Say(path, style = style(bold = true)) }
                    Say(when (state) { Copies.State.Busy -> "${s.busy}…"; Copies.State.Failed -> s.failed; Copies.State.Done -> s.done }, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style(color = if (state == Copies.State.Failed) c.red else c.ink))
                }
                Say(s.about)
                Say(s.synced)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Key(if (folder == null) s.choose else s.change, choose, main = true, fill = c.ink, ink = c.paper, icon = Icon.Folder)
                    if (folder != null) Key(s.stop, { copies.use(null) })
                    Key(say.t.close, { open = false })
                }
            }
        }
    }
}

/** A key that opens a list. */
@Composable private fun Choice(label: String, value: String, options: List<Pair<String, () -> Unit>>, fill: Color = Color.Transparent) {
    val c = LocalPalette.current
    var open by remember { mutableStateOf(false) }
    Box(Modifier.semantics { contentDescription = label }) {
        Key("$value ▾", { open = true }, fill = fill)
        if (open) Popup(Alignment.TopEnd, onDismissRequest = { open = false }, properties = PopupProperties(focusable = true)) {
            CompositionLocalProvider(LocalInk provides c.ink) {
                Column(Modifier.background(c.paper).border(2.dp, c.ink).padding(4.dp)) {
                    for ((name, choose) in options) Key(name, { open = false; choose() }, fill = c.paper)
                }
            }
        }
    }
}

@Composable private fun Ask(question: String, yes: String, say: Say, onClose: () -> Unit, onYes: () -> Unit) {
    val c = LocalPalette.current
    Dialog(onDismissRequest = onClose) {
        CompositionLocalProvider(LocalInk provides c.ink) {
            Column(Modifier.widthIn(max = 400.dp).background(c.paper).border(2.dp, c.ink).padding(16.dp), Arrangement.spacedBy(16.dp)) {
                Say(question)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Key(say.t.cancel, onClose)
                    Key(yes, { onClose(); onYes() }, main = true, fill = c.ink, ink = c.paper)
                }
            }
        }
    }
}
