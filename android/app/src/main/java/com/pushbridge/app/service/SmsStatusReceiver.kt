package com.pushbridge.app.service

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.telephony.SmsManager
import com.pushbridge.app.PushBridgeApp
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

class SmsStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != SmsSender.ACTION_SMS_SENT) return
        val pushId = intent.getStringExtra(SmsSender.EXTRA_PUSH_ID) ?: return
        val totalParts = intent.getIntExtra(SmsSender.EXTRA_TOTAL_PARTS, 1).coerceAtLeast(1)
        val repository = (context.applicationContext as PushBridgeApp).repository

        if (resultCode == Activity.RESULT_OK) {
            if (totalParts <= 1) {
                repository.updateSmsStatusAsync(pushId, "sent")
            } else {
                val remaining = remainingParts.computeIfAbsent(pushId) { AtomicInteger(totalParts) }
                if (remaining.decrementAndGet() <= 0) {
                    remainingParts.remove(pushId)
                    repository.updateSmsStatusAsync(pushId, "sent")
                }
            }
        } else {
            remainingParts.remove(pushId)
            repository.updateSmsStatusAsync(pushId, "failed", smsErrorMessage(resultCode))
        }
    }

    private fun smsErrorMessage(code: Int): String = when (code) {
        SmsManager.RESULT_ERROR_GENERIC_FAILURE -> "Échec de l’envoi (crédit ou réseau)"
        SmsManager.RESULT_ERROR_NO_SERVICE -> "Aucun service mobile disponible"
        SmsManager.RESULT_ERROR_NULL_PDU -> "Message SMS invalide"
        SmsManager.RESULT_ERROR_RADIO_OFF -> "Radio mobile éteinte"
        else -> "Échec de l’envoi du SMS ($code)"
    }

    companion object {
        private val remainingParts = ConcurrentHashMap<String, AtomicInteger>()
    }
}
