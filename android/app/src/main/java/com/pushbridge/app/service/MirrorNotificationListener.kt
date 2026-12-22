package com.pushbridge.app.service

import android.app.Notification
import android.content.Context
import android.content.SharedPreferences
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.pushbridge.app.PushBridgeApp
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Association entre une notification Android d'origine et l'envoi miroir créé sur le serveur.
 * Persistée dans les préférences privées pour survivre à la mort du processus et au redémarrage.
 */
object MirrorStore {
    private const val PREFS_NAME = "pushbridge_mirror"
    private const val KEY_MAP = "map"
    private val keyToPush = ConcurrentHashMap<String, String>()
    private val pushToKey = ConcurrentHashMap<String, String>()

    @Volatile
    private var prefs: SharedPreferences? = null

    @Synchronized
    fun init(context: Context) {
        if (prefs != null) return
        val stored = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs = stored
        val raw = stored.getString(KEY_MAP, null)
        if (!raw.isNullOrBlank()) {
            try {
                val json = JSONObject(raw)
                val keys = json.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val pushId = json.optString(key)
                    if (key.isNotBlank() && pushId.isNotBlank()) {
                        keyToPush[key] = pushId
                        pushToKey[pushId] = key
                    }
                }
            } catch (_: Exception) {
                // Table corrompue : on repart d'une association vide.
            }
        }
    }

    @Synchronized
    private fun persist() {
        val stored = prefs ?: return
        val json = JSONObject()
        for ((key, pushId) in keyToPush) json.put(key, pushId)
        stored.edit().putString(KEY_MAP, json.toString()).apply()
    }

    @Synchronized
    fun attach(key: String, pushId: String) {
        val previous = keyToPush.put(key, pushId)
        if (previous != null) pushToKey.remove(previous, key)
        pushToKey[pushId] = key
        persist()
    }

    fun pushFor(key: String): String? = keyToPush[key]

    fun keyForPush(pushId: String): String? = pushToKey[pushId]

    @Synchronized
    fun detachByKey(key: String): String? {
        val pushId = keyToPush.remove(key) ?: return null
        pushToKey.remove(pushId, key)
        persist()
        return pushId
    }

    @Synchronized
    fun detachByPush(pushId: String): String? {
        val key = pushToKey.remove(pushId) ?: return null
        keyToPush.remove(key, pushId)
        persist()
        return key
    }

    @Synchronized
    fun clear() {
        keyToPush.clear()
        pushToKey.clear()
        persist()
    }
}

object MirrorListenerRegistry {
    @Volatile
    var listener: MirrorNotificationListener? = null
        private set

    fun attach(service: MirrorNotificationListener) {
        listener = service
    }

    /** Détache le service ; renvoie vrai s'il était bien le service courant. */
    fun detach(service: MirrorNotificationListener): Boolean {
        if (listener !== service) return false
        listener = null
        return true
    }

    fun cancel(key: String) {
        val current = listener ?: return
        try {
            current.cancelNotification(key)
        } catch (_: Exception) {
            // Le listener n'est plus connecté.
        }
    }
}

class MirrorNotificationListener : NotificationListenerService() {
    override fun onCreate() {
        super.onCreate()
        MirrorFilter.init(applicationContext)
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        MirrorListenerRegistry.attach(this)
        NotificationAccess.markConnected()
        indexActiveReplies()
    }

    /** Action « Répondre » (réponse directe Android) d'une notification, si elle en a une. */
    private fun replyHandleFor(notification: Notification): MirrorReplyStore.ReplyHandle? {
        val actions = notification.actions ?: return null
        for (action in actions) {
            val inputs = action.remoteInputs ?: continue
            val replyInputs = inputs
                .filter { it.allowFreeFormInput && it.resultKey.isNotBlank() }
                .toTypedArray()
            if (replyInputs.isEmpty()) continue
            val intent = action.actionIntent ?: continue
            return MirrorReplyStore.ReplyHandle(intent, replyInputs)
        }
        return null
    }

    /** Indexe les notifications déjà affichées (après une reconnexion du service, par exemple). */
    private fun indexActiveReplies() {
        try {
            val active = activeNotifications ?: return
            for (sbn in active) {
                val notification = sbn.notification ?: continue
                val handle = replyHandleFor(notification)
                if (handle != null) MirrorReplyStore.put(sbn.key, handle) else MirrorReplyStore.remove(sbn.key)
            }
        } catch (_: Exception) {
            // Service pas encore prêt : les prochaines notifications seront indexées.
        }
    }

    override fun onListenerDisconnected() {
        if (MirrorListenerRegistry.detach(this)) NotificationAccess.markDisconnected()
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        if (MirrorListenerRegistry.detach(this)) NotificationAccess.markDisconnected()
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val packageName = sbn.packageName ?: return
        if (packageName == this.packageName) return
        if (packageName == "android" || packageName == "com.android.systemui") return
        if (!MirrorFilter.isAllowed(packageName)) return

        val flags = notification.flags
        if (flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        if (flags and Notification.FLAG_ONGOING_EVENT != 0) return
        if (flags and Notification.FLAG_FOREGROUND_SERVICE != 0) return
        if (notification.category == Notification.CATEGORY_PROGRESS ||
            notification.category == Notification.CATEGORY_SERVICE
        ) {
            return
        }

        val extras = notification.extras ?: return
        val title = (
            extras.getCharSequence(Notification.EXTRA_TITLE)
                ?: extras.getCharSequence(Notification.EXTRA_TITLE_BIG)
            )?.toString()?.trim().orEmpty()
        val mainText = (
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
                ?: extras.getCharSequence(Notification.EXTRA_TEXT)
                ?: extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)
            )?.toString()?.trim().orEmpty()
        if (title.isEmpty() && mainText.isEmpty()) return

        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim().orEmpty()
        val body = buildString {
            append(mainText)
            if (subText.isNotBlank() && subText != mainText) {
                if (isNotEmpty()) append(" · ")
                append(subText)
            }
        }.take(2000)

        val repository = (applicationContext as PushBridgeApp).repository
        if (!repository.hasSession()) return
        val replyHandle = replyHandleFor(notification)
        if (replyHandle != null) MirrorReplyStore.put(sbn.key, replyHandle) else MirrorReplyStore.remove(sbn.key)

        // Après une réponse envoyée depuis le PC, l’application d’origine met à jour
        // sa notification pour montrer le message envoyé : cet écho reste sur le
        // téléphone et n’est pas renvoyé au PC.
        if (MirrorReplyStore.isOwnReplyEcho(sbn.key, title, body)) return

        val appName = try {
            val info = packageManager.getApplicationInfo(packageName, 0)
            packageManager.getApplicationLabel(info).toString()
        } catch (_: Exception) {
            packageName
        }

        repository.mirrorNotificationAsync(
            key = sbn.key,
            packageName = packageName,
            appName = appName,
            title = title.take(300),
            body = body,
            canReply = replyHandle != null,
        )
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        val key = sbn?.key ?: return
        MirrorReplyStore.remove(key)
        val repository = (applicationContext as PushBridgeApp).repository
        repository.unmirrorNotificationAsync(key)
    }

}
