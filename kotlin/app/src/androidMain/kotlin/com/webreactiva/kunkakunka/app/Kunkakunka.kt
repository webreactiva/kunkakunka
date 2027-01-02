package com.webreactiva.kunkakunka.app

import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.collectAsState
import androidx.core.content.IntentCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/** The notes live here, and not in the screen, which the system closes and opens as it likes. */
class Kunkakunka : Application() {
    val device by lazy { Android(this) }
    val store by lazy { Store(device, CoroutineScope(SupervisorJob() + Dispatchers.Main)) }
}

class MainActivity : ComponentActivity() {
    private val app get() = application as Kunkakunka
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            // What another app shares can only be read while this screen exists, so until it is open, going back does not close it
            BackHandler(app.store.opening.collectAsState().value > 0) { moveTaskToBack(true) }
            App(app.store, app.device, { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("kunkakunka", it)) })
        }
        // From the list of recent apps, the system gives again what was shared the first time
        if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) receive(intent)
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); receive(intent) }

    /** Audio that another app shares, or that is opened with this one. */
    private fun receive(i: Intent) {
        val all = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            Intent.ACTION_VIEW -> listOfNotNull(i.data)
            else -> return
        }
        // Only what another app gives: a path could be one of our own files
        app.store.open(all.filter { it.scheme == "content" && it.authority?.startsWith(packageName) != true }.map { source(this, it) })
    }
}
