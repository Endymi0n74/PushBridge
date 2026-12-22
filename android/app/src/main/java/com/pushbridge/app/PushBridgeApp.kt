package com.pushbridge.app

import android.app.Application
import com.pushbridge.app.data.AppRepository
import com.pushbridge.app.service.MirrorFilter
import com.pushbridge.app.service.MirrorStore
import com.pushbridge.app.service.NotificationAccess

class PushBridgeApp : Application() {
    lateinit var repository: AppRepository
        private set

    override fun onCreate() {
        super.onCreate()
        MirrorStore.init(this)
        MirrorFilter.init(this)
        NotificationAccess.ensureComponentEnabled(this)
        repository = AppRepository(this)
    }
}
