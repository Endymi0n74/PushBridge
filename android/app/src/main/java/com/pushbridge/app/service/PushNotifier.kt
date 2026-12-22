package com.pushbridge.app.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.pushbridge.app.MainActivity
import com.pushbridge.app.R
import com.pushbridge.app.data.PushItem
import java.util.concurrent.ConcurrentHashMap

class PushNotifier(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val activePushNotifications = ConcurrentHashMap.newKeySet<Int>()

    init {
        createChannels()
    }

    private fun createChannels() {
        val sync = NotificationChannel(
            CHANNEL_SYNC,
            context.getString(R.string.sync_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = context.getString(R.string.sync_channel_description)
            setShowBadge(false)
        }
        val pushes = NotificationChannel(
            CHANNEL_PUSHES,
            context.getString(R.string.push_channel_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = context.getString(R.string.push_channel_description)
            enableVibration(true)
        }
        manager.createNotificationChannel(sync)
        manager.createNotificationChannel(pushes)
    }

    private fun openAppIntent(tab: String = "flux", pushId: String? = null): Intent =
        Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_TAB, tab)
            if (pushId != null) putExtra(MainActivity.EXTRA_PUSH_ID, pushId)
        }

    fun foregroundNotification(warning: ForegroundWarning? = null): Notification {
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            openAppIntent(),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val (title, text) = when (warning) {
            ForegroundWarning.INTERRUPTED ->
                "Accès aux notifications interrompu" to "Touchez pour réactiver le relais des notifications"
            ForegroundWarning.DISABLED ->
                "Accès aux notifications désactivé" to "Touchez pour autoriser PushBridge"
            null ->
                "PushBridge est actif" to "Liaison avec vos appareils en cours"
        }
        return NotificationCompat.Builder(context, CHANNEL_SYNC)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setColor(0xFF4F46E5.toInt())
            .build()
    }

    /** Met à jour la notification permanente quand l'accès aux notifications pose problème. */
    fun updateForegroundNotification(warning: ForegroundWarning?) {
        try {
            NotificationManagerCompat.from(context).notify(
                SyncService.NOTIFICATION_ID,
                foregroundNotification(warning),
            )
        } catch (_: SecurityException) {
            // La permission POST_NOTIFICATIONS n'est pas accordée.
        }
    }

    fun showIncomingPush(push: PushItem) {
        // Les SMS ont leur propre notification et les réponses ne s’affichent pas.
        if (push.type == "sms" || push.type == "reply") return
        val (title, text) = notificationContent(push)
        val pendingIntent = buildTapIntent(push)

        val builder = NotificationCompat.Builder(context, CHANNEL_PUSHES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setColor(0xFF4F46E5.toInt())
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)

        val notificationId = push.id.hashCode()
        activePushNotifications.add(notificationId)
        try {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build())
        } catch (_: SecurityException) {
            // La permission POST_NOTIFICATIONS n'est pas accordée.
        }
    }

    private fun notificationContent(push: PushItem): Pair<String, String> {
        val source = push.sourceDevice.name.ifBlank { "Appareil" }
        return when (push.type) {
            "link" -> (push.title.ifBlank { "Lien · $source" }) to (push.url ?: push.body.ifBlank { "Nouveau lien" })
            "clipboard" -> ("Presse-papiers · $source") to push.body.ifBlank { "Texte copié" }
            "file" -> ("Fichier · $source") to (push.file?.name ?: "Nouveau fichier")
            "notification" -> {
                val title = push.title.ifBlank { push.appName.ifBlank { "Notification · $source" } }
                val body = push.body.ifBlank { if (push.appName.isNotBlank()) "Depuis ${push.appName}" else "Nouvelle notification" }
                title to body
            }
            else -> (push.title.ifBlank { "Note · $source" }) to (push.body.ifBlank { "Nouvelle note" })
        }
    }

    private fun buildTapIntent(push: PushItem): PendingIntent {
        val requestCode = push.id.hashCode()
        val url = push.url
        if (push.type == "link" && !url.isNullOrBlank() && isHttpUrl(url)) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            openAppIntent(tab = "flux", pushId = push.id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    fun cancelPushNotification(pushId: String) {
        val notificationId = pushId.hashCode()
        activePushNotifications.remove(notificationId)
        try {
            manager.cancel(notificationId)
        } catch (_: Exception) {
            // Rien à annuler.
        }
    }

    fun clearPushNotifications() {
        for (id in activePushNotifications) {
            try {
                manager.cancel(id)
            } catch (_: Exception) {
                // Ignorer.
            }
        }
        activePushNotifications.clear()
    }

    private fun isHttpUrl(value: String): Boolean {
        return try {
            val uri = Uri.parse(value)
            uri.scheme == "http" || uri.scheme == "https"
        } catch (_: Exception) {
            false
        }
    }

    companion object {
        const val CHANNEL_SYNC = "pushbridge_sync"
        const val CHANNEL_PUSHES = "pushbridge_pushes"
    }
}

enum class ForegroundWarning {
    INTERRUPTED,
    DISABLED,
}
