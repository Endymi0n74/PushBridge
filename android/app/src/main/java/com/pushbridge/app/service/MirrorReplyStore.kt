package com.pushbridge.app.service

import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Actions « Répondre » des notifications actives du téléphone.
 * Alimenté par [MirrorNotificationListener], utilisé quand le PC envoie une réponse
 * à une notification miroir.
 */
object MirrorReplyStore {
    class ReplyHandle(
        val pendingIntent: PendingIntent,
        val remoteInputs: Array<RemoteInput>,
    )

    private class SentReply(val text: String, val at: Long)

    private val handles = ConcurrentHashMap<String, ReplyHandle>()

    // Réponses envoyées récemment, par clé de notification : sert à reconnaître
    // l’écho que l’application d’origine affiche ensuite dans sa notification.
    private val sentReplies = ConcurrentHashMap<String, SentReply>()

    private const val ECHO_WINDOW_MS = 10_000L
    private val whitespace = Regex("\\s+")
    private val ownEchoPrefix = Regex("^(?:vous|you)\\s*:\\s*")
    private val ownEchoTitles = setOf("vous", "you")

    private fun normalize(value: String): String =
        whitespace.replace(value, " ").trim().lowercase(Locale.ROOT)

    private fun pruneSentReplies(now: Long) {
        sentReplies.entries.removeIf { now - it.value.at > ECHO_WINDOW_MS }
    }

    fun put(key: String, handle: ReplyHandle) {
        handles[key] = handle
    }

    fun remove(key: String) {
        handles.remove(key)
    }

    fun clear() {
        handles.clear()
        sentReplies.clear()
    }

    /**
     * Vrai si la notification [key] qui vient d’être mise à jour avec [title] et
     * [body] n’est que l’écho de la réponse envoyée peu avant : l’application
     * d’origine y affiche le message qu’on vient d’écrire (« Vous : … »).
     * Cet écho ne doit pas être renvoyé au PC comme une nouvelle notification.
     * La comparaison reste stricte pour ne pas confondre un vrai message reçu
     * peu après (par exemple « ok merci » après une réponse « ok »).
     */
    fun isOwnReplyEcho(key: String, title: String, body: String): Boolean {
        val sent = sentReplies[key] ?: return false
        val now = SystemClock.elapsedRealtime()
        if (now - sent.at > ECHO_WINDOW_MS) {
            sentReplies.remove(key, sent)
            return false
        }
        val clean = normalize(body)
        if (clean.isEmpty()) return false
        // Écho direct : le corps est exactement le texte envoyé (WhatsApp : titre « Vous »).
        if (clean == sent.text) return true
        // Écho préfixé dans le corps : « Vous : … » ou « You: … ».
        val stripped = ownEchoPrefix.replace(clean, "")
        if (stripped != clean) {
            if (stripped == sent.text || stripped.contains(sent.text)) return true
            if (stripped.length >= 8 && sent.text.startsWith(stripped)) return true
        }
        // Titre « Vous » / « You » : le corps reprend le texte envoyé, ou son début tronqué.
        if (normalize(title) in ownEchoTitles) {
            if (clean.contains(sent.text)) return true
            if (clean.length >= 8 && sent.text.startsWith(clean)) return true
        }
        return false
    }

    /**
     * Envoie [text] à l'application d'origine de la notification [key].
     * Renvoie null si la réponse est partie, sinon la raison de l'échec.
     */
    fun reply(context: Context, key: String, text: String): String? {
        val handle = handles[key] ?: return "Cette notification n’est plus disponible sur le téléphone."
        val intent = Intent()
        val results = Bundle()
        for (input in handle.remoteInputs) {
            results.putCharSequence(input.resultKey, text)
        }
        RemoteInput.addResultsToIntent(handle.remoteInputs, intent, results)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            RemoteInput.setResultsSource(intent, RemoteInput.SOURCE_FREE_FORM_INPUT)
        }
        return try {
            handle.pendingIntent.send(context, 0, intent)
            val now = SystemClock.elapsedRealtime()
            pruneSentReplies(now)
            val clean = normalize(text)
            if (clean.isNotEmpty()) sentReplies[key] = SentReply(clean, now)
            null
        } catch (_: PendingIntent.CanceledException) {
            handles.remove(key, handle)
            "Cette notification n’est plus disponible sur le téléphone."
        } catch (error: Exception) {
            error.message?.take(200) ?: "Réponse impossible."
        }
    }
}
