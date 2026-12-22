package com.pushbridge.app.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.pushbridge.app.PushBridgeApp

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        if (messages.isEmpty()) return

        val grouped = LinkedHashMap<String, StringBuilder>()
        for (message in messages) {
            val address = message.originatingAddress?.trim().orEmpty()
            if (address.isEmpty()) continue
            grouped.getOrPut(address) { StringBuilder() }.append(message.messageBody.orEmpty())
        }

        val repository = (context.applicationContext as PushBridgeApp).repository
        for ((address, bodyBuilder) in grouped) {
            val body = bodyBuilder.toString()
            if (body.isNotBlank()) {
                repository.sendIncomingSmsAsync(address, body)
            }
        }
    }
}
