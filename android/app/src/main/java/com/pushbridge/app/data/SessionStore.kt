package com.pushbridge.app.data

import android.content.Context

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("pushbridge_session", Context.MODE_PRIVATE)

    fun load(): Session? {
        val serverUrl = prefs.getString(KEY_SERVER_URL, null) ?: return null
        val token = prefs.getString(KEY_TOKEN, null) ?: return null
        val userId = prefs.getString(KEY_USER_ID, null) ?: return null
        val email = prefs.getString(KEY_USER_EMAIL, null) ?: return null
        val deviceId = prefs.getString(KEY_DEVICE_ID, null) ?: return null
        val deviceName = prefs.getString(KEY_DEVICE_NAME, null) ?: "Téléphone Android"
        val deviceKind = prefs.getString(KEY_DEVICE_KIND, null) ?: "android"
        val deviceModel = prefs.getString(KEY_DEVICE_MODEL, null)
        return Session(
            serverUrl = serverUrl,
            token = token,
            user = User(userId, email),
            device = Device(
                id = deviceId,
                name = deviceName,
                kind = deviceKind,
                model = deviceModel,
                current = true,
                online = true,
            ),
        )
    }

    fun save(session: Session) {
        prefs.edit()
            .putString(KEY_SERVER_URL, session.serverUrl)
            .putString(KEY_TOKEN, session.token)
            .putString(KEY_USER_ID, session.user.id)
            .putString(KEY_USER_EMAIL, session.user.email)
            .putString(KEY_DEVICE_ID, session.device.id)
            .putString(KEY_DEVICE_NAME, session.device.name)
            .putString(KEY_DEVICE_KIND, session.device.kind)
            .putString(KEY_DEVICE_MODEL, session.device.model)
            .apply()
    }

    fun lastServerUrl(): String = prefs.getString(KEY_SERVER_URL, "") ?: ""

    fun clear() {
        // On conserve l'adresse du serveur pour préremplir la prochaine connexion.
        prefs.edit()
            .remove(KEY_TOKEN)
            .remove(KEY_USER_ID)
            .remove(KEY_USER_EMAIL)
            .remove(KEY_DEVICE_ID)
            .remove(KEY_DEVICE_NAME)
            .remove(KEY_DEVICE_KIND)
            .remove(KEY_DEVICE_MODEL)
            .apply()
    }

    private companion object {
        const val KEY_SERVER_URL = "server_url"
        const val KEY_TOKEN = "token"
        const val KEY_USER_ID = "user_id"
        const val KEY_USER_EMAIL = "user_email"
        const val KEY_DEVICE_ID = "device_id"
        const val KEY_DEVICE_NAME = "device_name"
        const val KEY_DEVICE_KIND = "device_kind"
        const val KEY_DEVICE_MODEL = "device_model"
    }
}
