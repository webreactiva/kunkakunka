package com.webreactiva.kunkakunka.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** It does nothing by itself: while it is there, the system does not stop the recording, and a notice says that there is one. */
class RecordingService : Service() {
    private lateinit var awake: PowerManager.WakeLock
    override fun onCreate() {
        super.onCreate()
        awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kunkakunka:recording")
        // Nobody records for a whole day: in case something fails, the battery is safe
        awake.acquire(24 * 60 * 60 * 1000L)
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val say = (application as Kunkakunka).store.say.value.t
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("recording", say.recording, NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, packageManager.getLaunchIntentForPackage(packageName), PendingIntent.FLAG_IMMUTABLE)
        val notice = NotificationCompat.Builder(this, "recording").setSmallIcon(R.drawable.notice).setContentTitle(say.recording).setContentIntent(open).setOngoing(true).setUsesChronometer(true).build()
        ServiceCompat.startForeground(this, 1, notice, if (Build.VERSION.SDK_INT >= 30) FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)
        inFront = this
        if (wanted == null) stopSelf()
        return START_NOT_STICKY
    }
    override fun onDestroy() { if (awake.isHeld) awake.release(); if (inFront === this) inFront = null; super.onDestroy() }
    override fun onBind(intent: Intent?): IBinder? = null

    /** All of this, in the main thread. Android closes the app if a service is stopped before it is in front, so one that is not wanted any more stops itself once it is. */
    companion object {
        private var wanted: Any? = null
        private var inFront: RecordingService? = null

        /** What it gives stops it, from any thread. */
        fun start(context: Context): () -> Unit {
            val mine = Any()
            ContextCompat.startForegroundService(context, Intent(context, RecordingService::class.java))
            wanted = mine
            inFront = null
            return { Handler(Looper.getMainLooper()).post { if (wanted === mine) { wanted = null; inFront?.stopSelf() } } }
        }
    }
}
