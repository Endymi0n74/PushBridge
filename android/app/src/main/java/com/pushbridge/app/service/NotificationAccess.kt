package com.pushbridge.app.service

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Accès aux notifications côté Android : autorisation dans les réglages, état réel
 * du service et actions pour le relier à nouveau.
 */
object NotificationAccess {
    private val _connected = MutableStateFlow(false)

    /** Vrai quand Android a réellement relié le service d'accès aux notifications. */
    val connected: StateFlow<Boolean> = _connected.asStateFlow()

    fun isGranted(context: Context): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

    fun markConnected() {
        _connected.value = true
    }

    fun markDisconnected() {
        _connected.value = false
    }

    /**
     * Tente de relier à nouveau le service sans quitter l'application.
     * 1. Demande officielle de reconnexion.
     * 2. Si le constructeur l'ignore (observé sur HyperOS après une mise à jour),
     *    redémarre le composant du service pour forcer Android à le relier.
     */
    suspend fun requestRebind(context: Context): Boolean {
        val app = context.applicationContext
        val component = ComponentName(app, MirrorNotificationListener::class.java)
        try {
            NotificationListenerService.requestRebind(component)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            // Essayer le redémarrage du composant.
        }
        if (awaitConnection(REBIND_FAST_MS)) return true
        try {
            app.packageManager.setComponentEnabledSetting(
                component,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP,
            )
            delay(COMPONENT_TOGGLE_DELAY_MS)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            // L'écran des réglages reste disponible en secours.
        } finally {
            // Toujours réactiver le composant, même si la coroutine est annulée.
            try {
                app.packageManager.setComponentEnabledSetting(
                    component,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP,
                )
            } catch (_: Exception) {
                // Le prochain démarrage de l'application le réactivera.
            }
        }
        return awaitConnection(REBIND_AFTER_TOGGLE_MS)
    }

    /** Restaure le composant s'il était resté désactivé (par exemple après un arrêt brutal). */
    fun ensureComponentEnabled(context: Context) {
        try {
            val app = context.applicationContext
            val component = ComponentName(app, MirrorNotificationListener::class.java)
            val state = app.packageManager.getComponentEnabledSetting(component)
            if (state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED ||
                state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER
            ) {
                app.packageManager.setComponentEnabledSetting(
                    component,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP,
                )
            }
        } catch (_: Exception) {
            // Rien à faire.
        }
    }

    /** Ouvre l'écran Android « Accès aux notifications », avec des écrans de secours. */
    fun openSettings(context: Context): Boolean {
        val app = context.applicationContext
        val component = ComponentName(app, MirrorNotificationListener::class.java)
        val candidates = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                add(
                    Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(
                            Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                            component.flattenToString(),
                        ),
                )
            }
            add(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            add(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", app.packageName, null),
                ),
            )
        }
        for (intent in candidates) {
            try {
                app.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (_: Exception) {
                // Essayer l'écran suivant.
            }
        }
        return false
    }

    private suspend fun awaitConnection(timeoutMs: Long): Boolean =
        withTimeoutOrNull(timeoutMs) {
            connected.first { it }
        } != null

    private const val REBIND_FAST_MS = 700L
    private const val COMPONENT_TOGGLE_DELAY_MS = 350L
    private const val REBIND_AFTER_TOGGLE_MS = 2200L
}
