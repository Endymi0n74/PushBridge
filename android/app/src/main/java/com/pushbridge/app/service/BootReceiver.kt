package com.pushbridge.app.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.pushbridge.app.PushBridgeApp

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val repository = (context.applicationContext as PushBridgeApp).repository
        if (repository.hasSession()) {
            SyncService.start(context.applicationContext)
        }
    }
}
