package com.pushbridge.app.service

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.database.ContentObserver
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import com.pushbridge.app.PushBridgeApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

class SyncService : Service() {
    private lateinit var notifier: PushNotifier
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var accessObserver: ContentObserver? = null
    private var currentWarning: ForegroundWarning? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        notifier = PushNotifier(applicationContext)
        startAsForeground()
        observeNotificationAccess()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startAsForeground()
        val repository = (application as PushBridgeApp).repository
        if (!repository.hasSession()) {
            stopSelf()
            return START_NOT_STICKY
        }
        repository.connect()
        return START_STICKY
    }

    private fun startAsForeground() {
        val notification = notifier.foregroundNotification(currentWarning)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    /**
     * Signale dans la notification permanente quand l'accès aux notifications est
     * désactivé ou interrompu (autorisé mais service non relié, par exemple après
     * une mise à jour de l'application), même si l'application est fermée.
     */
    private fun observeNotificationAccess() {
        val app = applicationContext
        try {
            val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
                override fun onChange(selfChange: Boolean) {
                    serviceScope.launch {
                        if (!NotificationAccess.connected.value && NotificationAccess.isGranted(app)) {
                            delay(GRANT_GRACE_MS)
                        }
                        updateForegroundNotification()
                    }
                }
            }
            app.contentResolver.registerContentObserver(
                Settings.Secure.getUriFor(SETTING_NOTIFICATION_LISTENERS),
                false,
                observer,
            )
            accessObserver = observer
        } catch (_: Exception) {
            // L'état du service reste observé ci-dessous.
        }
        serviceScope.launch {
            NotificationAccess.connected.collectLatest { connected ->
                if (!connected && NotificationAccess.isGranted(app)) {
                    // Laisse au système le temps de relier le service au démarrage.
                    delay(START_GRACE_MS)
                }
                updateForegroundNotification()
            }
        }
    }

    private fun updateForegroundNotification() {
        val warning = when {
            !NotificationAccess.isGranted(applicationContext) -> ForegroundWarning.DISABLED
            NotificationAccess.connected.value -> null
            else -> ForegroundWarning.INTERRUPTED
        }
        if (warning == currentWarning) return
        currentWarning = warning
        notifier.updateForegroundNotification(warning)
    }

    override fun onDestroy() {
        isRunning = false
        accessObserver?.let { observer ->
            try {
                applicationContext.contentResolver.unregisterContentObserver(observer)
            } catch (_: Exception) {
                // Rien à faire.
            }
        }
        accessObserver = null
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val NOTIFICATION_ID = 1001
        private const val SETTING_NOTIFICATION_LISTENERS = "enabled_notification_listeners"
        private const val START_GRACE_MS = 2500L
        private const val GRANT_GRACE_MS = 1500L

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, SyncService::class.java))
            } catch (error: Exception) {
                Log.w("PushBridge", "Impossible de démarrer le service de synchronisation", error)
            }
        }

        fun stop(context: Context) {
            try {
                context.stopService(Intent(context, SyncService::class.java))
            } catch (_: Exception) {
                // Ignorer.
            }
        }
    }
}
