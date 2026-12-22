package com.pushbridge.app.service

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.SmsManager
import androidx.core.content.ContextCompat
import com.pushbridge.app.data.AppRepository
import com.pushbridge.app.data.PushItem
import kotlin.math.abs

object SmsSender {
    const val ACTION_SMS_SENT = "com.pushbridge.app.action.SMS_SENT"
    const val EXTRA_PUSH_ID = "push_id"
    const val EXTRA_TOTAL_PARTS = "total_parts"

    fun send(context: Context, push: PushItem, repository: AppRepository) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            repository.updateSmsStatusAsync(push.id, "failed", "Permission SMS manquante")
            return
        }

        val smsManager: SmsManager? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(SmsManager::class.java)
        } else {
            @Suppress("DEPRECATION")
            SmsManager.getDefault()
        }
        if (smsManager == null) {
            repository.updateSmsStatusAsync(push.id, "failed", "Service SMS indisponible")
            return
        }

        val address = push.address
        val body = push.body
        if (address.isBlank() || body.isBlank()) {
            repository.updateSmsStatusAsync(push.id, "failed", "Numéro ou message manquant")
            return
        }

        try {
            val parts = smsManager.divideMessage(body)
            val total = parts.size.coerceAtLeast(1)
            val baseRequest = 2000 + (abs(push.id.hashCode()) % 100000)
            if (total <= 1) {
                val sentIntent = buildSentIntent(context, push.id, 1, baseRequest)
                smsManager.sendTextMessage(address, null, body, sentIntent, null)
            } else {
                val sentIntents = ArrayList<PendingIntent>(total)
                for (index in 0 until total) {
                    sentIntents.add(buildSentIntent(context, push.id, total, baseRequest + index))
                }
                smsManager.sendMultipartTextMessage(address, null, parts, sentIntents, null)
            }
        } catch (error: Exception) {
            repository.updateSmsStatusAsync(
                push.id,
                "failed",
                error.message?.take(200) ?: "Envoi du SMS impossible",
            )
        }
    }

    private fun buildSentIntent(
        context: Context,
        pushId: String,
        totalParts: Int,
        requestCode: Int,
    ): PendingIntent {
        val intent = Intent(context, SmsStatusReceiver::class.java).apply {
            action = ACTION_SMS_SENT
            putExtra(EXTRA_PUSH_ID, pushId)
            putExtra(EXTRA_TOTAL_PARTS, totalParts)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
