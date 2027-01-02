// The look: contract/look.json as colours and fonts, and the pieces that the web has in src/styles.css.
package com.webreactiva.kunkakunka.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.FocusInteraction
import androidx.compose.foundation.interaction.HoverInteraction
import androidx.compose.foundation.interaction.Interaction
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateSetOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.node.CompositionLocalConsumerModifierNode
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.currentValueOf
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.app.resources.Res
import com.webreactiva.kunkakunka.app.resources.atkinson_hyperlegible_next
import com.webreactiva.kunkakunka.app.resources.departure_mono
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.round
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.ExperimentalResourceApi
import org.jetbrains.compose.resources.Font

@Immutable class Palette(private val night: Boolean) {
    private fun of(c: List<String>) = Color(("ff" + c[if (night) 1 else 0].drop(1)).toLong(16))
    private val c = Contract.look.colours
    val paper = of(c.paper); val ink = of(c.ink); val soft = of(c.soft); val fill = of(c.fill)
    val lcd = of(c.lcd); val px = of(c.px); val pxSoft = of(c.pxSoft); val pxOff = of(c.pxOff); val lcdKey = of(c.lcdKey)
    val rec = of(c.rec); val red = of(c.red); val mark = of(c.mark)
    /** What is written on red, by day and at night. */
    val onRec = Color(0xff17160f)
}
@Immutable class Fonts(val text: FontFamily, val pixel: FontFamily)
val LocalPalette = staticCompositionLocalOf { Palette(false) }
val LocalFonts = staticCompositionLocalOf { Fonts(FontFamily.Default, FontFamily.Monospace) }
/** The colour of the text and the icons of this place. */
val LocalInk = compositionLocalOf { Color.Black }
private val CELL = Contract.look.cell.dp
private val PIXEL = Contract.look.pixelFont

@OptIn(ExperimentalResourceApi::class)
@Composable fun Look(night: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    @Composable fun atkinson(w: FontWeight) = Font(Res.font.atkinson_hyperlegible_next, w, variationSettings = FontVariation.Settings(FontVariation.weight(w.weight)))
    val fonts = Fonts(FontFamily(atkinson(FontWeight.Normal), atkinson(FontWeight.Bold)), FontFamily(Font(Res.font.departure_mono)))
    val p = remember(night) { Palette(night) }
    CompositionLocalProvider(LocalPalette provides p, LocalFonts provides fonts, LocalInk provides p.ink, LocalIndication provides Ring, content = content)
}

@Composable fun style(size: TextUnit = 16.sp, bold: Boolean = false, color: Color = LocalInk.current) =
    TextStyle(color, size, if (bold) FontWeight.Bold else FontWeight.Normal, fontFamily = LocalFonts.current.text, lineHeight = 1.5.em)
/** The pixel font is drawn on 11: `times` is how many times bigger. */
@Composable fun pixels(times: Int = 2, color: Color = LocalInk.current) = TextStyle(color, (PIXEL * times).sp, fontFamily = LocalFonts.current.pixel)

@Composable fun Say(text: String, modifier: Modifier = Modifier, style: TextStyle = style(), maxLines: Int = Int.MAX_VALUE) =
    BasicText(text, modifier, style, overflow = TextOverflow.Ellipsis, maxLines = maxLines)

/** From pixelarticons (MIT), as they are. */
enum class Icon(d: String) {
    Mic("M10 2h4v2h-4zM8 4h2v10H8zm2 10h4v2h-4zm4-10h2v10h-2zM4 10h2v6H4zm2 6h2v2H6zm2 2h8v2H8zm8-2h2v2h-2zm2-6h2v6h-2zm-7 10h2v2h-2z"),
    Play("M15 11h-2V9h2zm0 4h-2v-2h2zm-2 2h-2v-2h2zm0-8h-2V7h2zm-2-2H9V5h2zM9 21H7V3h2zm6-8h2v-2h-2zm-6 4h2v2H9z"),
    Pause("M10 20H4V4h6v16Zm8-16v16h-6V4h6Zm-4 2v12h2V6h-2ZM6 18h2V6H6v12Z"),
    Check("M10 18H8v-2h2v2Zm-2-2H6v-2h2v2Zm4-2v2h-2v-2h2Zm-6 0H4v-2h2v2Zm8 0h-2v-2h2v2Zm2-2h-2v-2h2v2Zm2-2h-2V8h2v2Zm2-2h-2V6h2v2Z"),
    Trash("M18 22H6V20H18V22ZM9 6H15V4H17V6H22V8H20V20H18V8H6V20H4V8H2V6H7V4H9V6ZM15 4H9V2H15V4Z"),
    Open("M4 4h6v2H4zm0 14h10v2H4zM20 8h2v6h-2zM2 6h2v12H2zm8 0h10v2H10zm12 12v2h-6v-2z M18 16h2v6h-2z"),
    Folder("M4 4h6v2H4zm0 14h16v2H4zM20 8h2v10h-2zM2 6h2v12H2zm8 0h10v2H10z"),
    Copy("M8 6h12v2H8zM4 2h12v2H4zm2 6h2v12H6zM2 4h2v12H2zm6 16h12v2H8zM20 8h2v12h-2zm-4-4h2v2h-2zM4 16h2v2H4z"),
    Back("M20 11v2H4v-2zM8 13v2H6v-2zm2 2v2H8v-2zm2 2v2h-2v-2zm-4-6V9H6v2z M10 15V7H8v8zm2 2V5h-2v12z");
    val path: Path = PathParser().parsePathString(d).toPath()
}
@Composable fun Picture(icon: Icon, color: Color = LocalInk.current) = Canvas(Modifier.size(24.dp)) { scale(size.width / 24, Offset.Zero) { drawPath(icon.path, color) } }

/** A key. `tall`: with the name under the drawing, as in a recorder. */
@Composable fun Key(
    text: String, onPress: () -> Unit, modifier: Modifier = Modifier, icon: Icon? = null, tall: Boolean = false, main: Boolean = false, enabled: Boolean = true,
    fill: Color = LocalPalette.current.fill, ink: Color = LocalInk.current, size: TextUnit = if (tall) 14.sp else 16.sp,
) {
    val act = remember { MutableInteractionSource() }
    val pressed by act.collectIsPressedAsState()
    val focused by act.collectIsFocusedAsState()
    val over by act.collectIsHoveredAsState()
    val edge = LocalInk.current
    val keys = LocalInputModeManager.current
    Row(
        modifier.offset(y = if (pressed) 2.dp else 0.dp).defaultMinSize(44.dp, if (tall) 60.dp else 48.dp)
            .drawBehind {
                // The main key of each place has its corners cut one pixel, like the icons
                val cut = if (main) CELL.toPx() else 0f
                drawRect(fill, Offset(cut, 0f), Size(this.size.width - 2 * cut, this.size.height))
                if (main) drawRect(fill, Offset(0f, cut), Size(this.size.width, this.size.height - 2 * cut))
                if (over && enabled) drawRect(ink.copy(alpha = 0.12f))
                if (focused && keys.inputMode == InputMode.Keyboard) drawRect(edge, Offset(-5.dp.toPx(), -5.dp.toPx()), Size(this.size.width + 10.dp.toPx(), this.size.height + 10.dp.toPx()), style = Stroke(3.dp.toPx()))
            }
            .clickable(act, null, enabled, role = Role.Button, onClick = onPress)
            .padding(if (tall) PaddingValues(4.dp, 6.dp) else PaddingValues(12.dp, 8.dp)),
        Arrangement.Center, Alignment.CenterVertically,
    ) {
        CompositionLocalProvider(LocalInk provides if (enabled) ink else ink.copy(alpha = 0.45f)) {
            if (tall) Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                icon?.let { Picture(it) }
                Say(text, style = style(size, main).copy(textAlign = TextAlign.Center, lineHeight = 1.2.em))
            } else {
                icon?.let { Picture(it) }
                if (icon != null) Say("", Modifier.size(8.dp, 1.dp))
                Say(text, style = style(size, main))
            }
        }
    }
}

/** How what can be pressed answers, when it is not a key: with the same ring, but inside, where nothing cuts it. */
private object Ring : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = object : Modifier.Node(), DrawModifierNode, CompositionLocalConsumerModifierNode {
        private val now = mutableStateSetOf<Interaction>()
        override fun onAttach() {
            coroutineScope.launch {
                interactionSource.interactions.collect {
                    when (it) {
                        is PressInteraction.Release -> now -= it.press
                        is PressInteraction.Cancel -> now -= it.press
                        is FocusInteraction.Unfocus -> now -= it.focus
                        is HoverInteraction.Exit -> now -= it.enter
                        is PressInteraction.Press, is FocusInteraction.Focus, is HoverInteraction.Enter -> now += it
                    }
                }
            }
        }
        override fun ContentDrawScope.draw() {
            drawContent()
            val ink = currentValueOf(LocalInk)
            if (now.any { it !is FocusInteraction.Focus }) drawRect(ink.copy(alpha = 0.12f))
            val line = 3.dp.toPx()
            if (now.any { it is FocusInteraction.Focus } && currentValueOf(LocalInputModeManager).inputMode == InputMode.Keyboard) drawRect(ink, Offset(line / 2, line / 2), Size(size.width - line, size.height - line), style = Stroke(line))
        }
    }
    override fun equals(other: Any?) = other === this
    override fun hashCode() = 1
}

// The wave: cells of 4, 3 of them lit

/** Longer notes get longer waves: from 6 columns to 63, for 75 minutes. */
fun waveCols(seconds: Double) = round(6.2 * kotlin.math.log2(1 + seconds / 4)).toInt().coerceIn(6, 63)

private fun DrawScope.column(x: Float, wide: Float, half: Int, rows: Int, cell: Float, color: Color) {
    for (r in rows / 2 - half until rows / 2 + half) drawRect(color, Offset(x, r * cell), Size(wide, cell * 3 / 4))
}
/** The real loudness of the note. `played` (0 to 1) lights it up. Without `cols`, the ones that fit. */
@Composable fun Wave(peaks: List<Int>, modifier: Modifier, rows: Int, cols: Int = 0, played: Double = 1.0, on: Color = LocalInk.current, off: Color = on) = Canvas(modifier) {
    val cell = CELL.toPx()
    val n = if (cols > 0) cols else floor(size.width / cell).toInt()
    for (i in 0 until n) {
        val from = i * peaks.size / n
        val p = if (peaks.isEmpty()) 0 else peaks.subList(from, max(from + 1, (i + 1) * peaks.size / n)).max()
        // An even number of lit cells, so that it grows the same up and down
        column(i * cell, cell * 3 / 4, max(1, round(p / 100.0 * (rows / 2)).toInt()), rows, cell, if ((i + 0.5) / n <= played) on else off)
    }
}
/** What the microphone hears right now. The loudest of the last seconds fills it, so a low voice is seen as well as a loud one. */
@Composable fun Meter(levels: List<Float>, modifier: Modifier, color: Color = LocalInk.current) = Canvas(modifier) {
    val cell = CELL.toPx()
    // The rows that fit, an even number of them
    val rows = (size.height / cell + 0.01f).toInt() / 2 * 2
    if (rows < 2) return@Canvas
    val step = 3 * cell
    val n = floor(size.width / step).toInt() + 1
    val top = max(-RANGE, levels.maxOrNull() ?: -RANGE)
    for (i in 0 until n) {
        val v = levels.getOrNull(levels.size - 1 - i) ?: -200f
        column(size.width - (i + 1) * step + cell, step - cell * 5 / 4, max(1, round(max(0f, v - top + RANGE) / RANGE * (rows / 2)).toInt()), rows, cell, color)
    }
}
private const val RANGE = 30f
/** Below this, in decibels, nothing is reaching the microphone. */
const val SILENCE = -70f

/** The voice and the «k». Same drawing as public/icon.svg. */
@Composable fun Logo(modifier: Modifier = Modifier, color: Color = LocalInk.current) = Canvas(modifier) {
    val k = size.width / 320
    for ((x, y, w, h) in LOGO) drawRect(color, Offset((x - 96) * k, (y - 128) * k), Size(w * k, h * k))
}
internal val LOGO = listOf(listOf(96, 224, 32, 64), listOf(144, 176, 32, 160), listOf(192, 224, 32, 64), listOf(240, 128, 48, 256), listOf(352, 192, 64, 32), listOf(320, 224, 64, 32),
    listOf(288, 256, 64, 32), listOf(288, 288, 64, 32), listOf(320, 320, 64, 32), listOf(352, 352, 64, 32))
