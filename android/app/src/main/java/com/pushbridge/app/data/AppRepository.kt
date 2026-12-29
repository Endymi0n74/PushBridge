package com.pushbridge.app.data

import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Log
import com.pushbridge.app.service.MirrorFilter
import com.pushbridge.app.service.MirrorListenerRegistry
import com.pushbridge.app.service.MirrorReplyStore
import com.pushbridge.app.service.MirrorStore
import com.pushbridge.app.service.PushNotifier
import com.pushbridge.app.service.SmsSender
import com.pushbridge.app.service.SyncService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.util.Objects
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

class AppRepository(context: Context) {
    private val appContext = context.applicationContext
    private val sessionStore = SessionStore(appContext)
    private val api = ApiClient(appContext)
    private val notifier = PushNotifier(appContext)

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val wsClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .build()

    private val reconnectLock = Any()

    @Volatile
    private var webSocket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var reconnectAttempts = 0

    private val processedSmsIds = ConcurrentHashMap.newKeySet<String>()
    private val processedReplyIds = ConcurrentHashMap.newKeySet<String>()

    private data class MirrorEntry(val pushId: String, val hash: Int)

    private val mirroredByKey = ConcurrentHashMap<String, MirrorEntry>()
    private val mirrorMutex = Mutex()

    /** Envois retirés par le téléphone : l'écho push_deleted ne doit pas fermer la notification d'origine. */
    private val suppressMirrorCancel = ConcurrentHashMap.newKeySet<String>()

    private val _session = MutableStateFlow(sessionStore.load())
    val session: StateFlow<Session?> = _session.asStateFlow()

    private val _devices = MutableStateFlow<List<Device>>(emptyList())
    val devices: StateFlow<List<Device>> = _devices.asStateFlow()

    private val _pushes = MutableStateFlow<List<PushItem>>(emptyList())
    val pushes: StateFlow<List<PushItem>> = _pushes.asStateFlow()

    private val _connection = MutableStateFlow(
        if (_session.value != null) ConnectionStatus.CONNECTING else ConnectionStatus.DISCONNECTED,
    )
    val connection: StateFlow<ConnectionStatus> = _connection.asStateFlow()

    private val _notice = MutableStateFlow<String?>(null)
    val notice: StateFlow<String?> = _notice.asStateFlow()

    init {
        MirrorStore.init(appContext)
        if (_session.value != null) connect()
    }

    fun hasSession(): Boolean = _session.value != null

    fun lastServerUrl(): String = sessionStore.lastServerUrl()

    fun clearNotice() {
        _notice.value = null
    }

    // -------------------------------------------------------------------------
    // Authentification et session
    // -------------------------------------------------------------------------
    suspend fun authenticate(
        register: Boolean,
        serverUrlInput: String,
        email: String,
        password: String,
        deviceNameInput: String,
    ): Session {
        val serverUrl = ServerUrl.normalize(serverUrlInput)
        val cleanEmail = email.trim().lowercase()
        val deviceName = deviceNameInput.trim().ifBlank { defaultDeviceName() }
        val deviceModel = defaultDeviceModel()

        val result = if (register) {
            api.register(serverUrl, cleanEmail, password, deviceName, deviceModel)
        } else {
            api.login(serverUrl, cleanEmail, password, deviceName, deviceModel)
        }

        disconnectSocket()
        processedSmsIds.clear()
        processedReplyIds.clear()
        mirroredByKey.clear()
        MirrorStore.clear()
        suppressMirrorCancel.clear()

        val newSession = Session(
            serverUrl = serverUrl,
            token = result.token,
            user = result.user,
            device = result.device.copy(current = true, online = true),
        )
        _session.value = newSession
        sessionStore.save(newSession)
        _devices.value = emptyList()
        _pushes.value = emptyList()
        _connection.value = ConnectionStatus.CONNECTING
        _notice.value = null
        reconnectAttempts = 0
        connect()
        return newSession
    }

    suspend fun logout() {
        val current = _session.value
        if (current != null) {
            try {
                api.logout(current.serverUrl, current.token)
            } catch (_: Exception) {
                // La déconnexion locale doit aboutir même hors ligne.
            }
        }
        clearSessionLocally()
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) {
        val current = requireSession()
        try {
            api.changePassword(current.serverUrl, current.token, currentPassword, newPassword)
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    private fun clearSessionLocally() {
        disconnectSocket()
        _session.value = null
        sessionStore.clear()
        _devices.value = emptyList()
        _pushes.value = emptyList()
        _connection.value = ConnectionStatus.DISCONNECTED
        processedSmsIds.clear()
        processedReplyIds.clear()
        mirroredByKey.clear()
        MirrorStore.clear()
        suppressMirrorCancel.clear()
        notifier.clearPushNotifications()
        SyncService.stop(appContext)
    }

    private fun handleSessionExpired() {
        if (_session.value == null) return
        clearSessionLocally()
        _notice.value = "Session expirée. Reconnectez-vous."
    }

    // -------------------------------------------------------------------------
    // WebSocket
    // -------------------------------------------------------------------------
    fun connect() {
        val currentSession = _session.value ?: return
        synchronized(reconnectLock) {
            if (webSocket != null) return
            reconnectJob?.cancel()
            reconnectJob = null
            _connection.value = ConnectionStatus.CONNECTING

            val request = try {
                Request.Builder().url(currentSession.wsUrl).build()
            } catch (error: Exception) {
                Log.w(TAG, "Adresse WebSocket invalide", error)
                _connection.value = ConnectionStatus.OFFLINE
                return
            }

            val ws = wsClient.newWebSocket(
                request,
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        if (this@AppRepository.webSocket !== webSocket) return
                        try {
                            webSocket.send(
                                JSONObject()
                                    .put("type", "auth")
                                    .put("token", currentSession.token)
                                    .toString(),
                            )
                        } catch (_: Exception) {
                            // onFailure / onClosed gèrent la reconnexion.
                        }
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        if (this@AppRepository.webSocket !== webSocket) return
                        handleSocketMessage(text)
                    }

                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                        webSocket.close(1000, null)
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                        handleSocketClosed(webSocket, currentSession)
                    }

                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                        handleSocketClosed(webSocket, currentSession)
                    }
                },
            )
            webSocket = ws
        }
    }

    private fun handleSocketClosed(ws: WebSocket, closedSession: Session) {
        synchronized(reconnectLock) {
            if (webSocket !== ws) return
            webSocket = null
        }
        if (_session.value?.token != closedSession.token) return
        _connection.value = ConnectionStatus.OFFLINE
        scheduleReconnect()
    }

    private fun scheduleReconnect() {
        val current = _session.value ?: return
        synchronized(reconnectLock) {
            if (reconnectJob?.isActive == true) return
            val delayMs = (1000L * (1L shl reconnectAttempts.coerceAtMost(5))).coerceAtMost(30000L)
            reconnectAttempts = (reconnectAttempts + 1).coerceAtMost(6)
            reconnectJob = scope.launch {
                delay(delayMs)
                synchronized(reconnectLock) { reconnectJob = null }
                if (_session.value?.token == current.token) connect()
            }
        }
    }

    private fun disconnectSocket() {
        synchronized(reconnectLock) {
            reconnectJob?.cancel()
            reconnectJob = null
            val current = webSocket
            webSocket = null
            try {
                current?.cancel()
            } catch (_: Exception) {
                // Ignorer.
            }
        }
    }

    private fun handleSocketMessage(text: String) {
        val message = try {
            JSONObject(text)
        } catch (_: Exception) {
            return
        }
        when (message.optString("type")) {
            "ready" -> {
                reconnectAttempts = 0
                _connection.value = ConnectionStatus.CONNECTED
                scope.launch {
                    try {
                        refresh()
                    } catch (_: Exception) {
                        // Le WebSocket reste connecté ; une actualisation manuelle reste possible.
                    }
                }
            }
            "push" -> {
                message.optJSONObject("push")?.let { handleIncomingPush(JsonParser.parsePush(it)) }
            }
            "push_updated" -> {
                message.optJSONObject("push")?.let { upsertPush(JsonParser.parsePush(it)) }
            }
            "push_deleted" -> {
                val id = message.optString("id")
                if (id.isNotBlank()) handlePushDeleted(id)
            }
            "devices_changed" -> {
                scope.launch {
                    try {
                        refreshDevicesOnly()
                    } catch (_: Exception) {
                        // Sera repris à la prochaine actualisation.
                    }
                }
            }
            "presence" -> {
                val deviceId = message.optString("deviceId")
                val online = message.optBoolean("online", false)
                if (deviceId.isNotBlank()) {
                    _devices.update { list ->
                        list.map { if (it.id == deviceId) it.copy(online = online) else it }
                    }
                }
            }
            "error" -> {
                val code = message.optString("code")
                if (code == "unauthorized" || code == "auth_timeout") {
                    scope.launch { handleSessionExpired() }
                }
            }
        }
    }

    private fun handleIncomingPush(push: PushItem) {
        val currentSession = _session.value ?: return
        val myDeviceId = currentSession.device.id
        if (push.targetDeviceId != null &&
            push.targetDeviceId != myDeviceId &&
            push.sourceDevice.id != myDeviceId
        ) {
            return
        }

        upsertPush(push)
        if (push.sourceDevice.id == myDeviceId) return

        if (push.type == "sms") {
            if (push.smsDirection == "out" && push.targetDeviceId == myDeviceId) {
                maybeSendOutgoingSms(push)
            }
            return
        }

        if (push.type == "reply") {
            if (push.targetDeviceId == myDeviceId) maybeExecuteReply(push, fromRefresh = false)
            return
        }

        if (push.targetDeviceId == null || push.targetDeviceId == myDeviceId) {
            notifier.showIncomingPush(push)
        }
    }

    /**
     * Envoie au téléphone la réponse à une notification miroir : le texte est transmis
     * à l'application d'origine par l'action « Répondre » de la notification.
     */
    private fun maybeExecuteReply(push: PushItem, fromRefresh: Boolean) {
        val myDeviceId = _session.value?.device?.id ?: return
        if (push.type != "reply" || push.targetDeviceId != myDeviceId) return
        if (push.meta.optString("replyStatus") != "pending") return
        if (!processedReplyIds.add(push.id)) return

        if (fromRefresh) {
            val ageSeconds = try {
                Duration.between(Instant.parse(push.createdAt), Instant.now()).seconds
            } catch (_: Exception) {
                0L
            }
            if (ageSeconds > REPLY_MAX_AGE_SECONDS) {
                updateReplyStatusAsync(push.id, "failed", "La notification n’est plus disponible sur le téléphone.")
                return
            }
        }

        val storedKey = MirrorStore.keyForPush(push.meta.optString("replyTo")).orEmpty()
        val key = push.meta.optString("notificationKey").ifBlank { storedKey }
        val error = if (key.isBlank()) {
            "Notification introuvable sur le téléphone."
        } else {
            MirrorReplyStore.reply(appContext, key, push.body)
        }
        updateReplyStatusAsync(push.id, if (error == null) "sent" else "failed", error)
    }

    private fun processPendingReplies(pushes: List<PushItem>) {
        val myDeviceId = _session.value?.device?.id ?: return
        for (push in pushes) {
            if (push.type == "reply" &&
                push.targetDeviceId == myDeviceId &&
                push.meta.optString("replyStatus") == "pending"
            ) {
                maybeExecuteReply(push, fromRefresh = true)
            }
        }
    }

    private fun maybeSendOutgoingSms(push: PushItem) {
        if (push.type != "sms" || push.smsDirection != "out" || push.smsStatus != "pending") return
        if (!processedSmsIds.add(push.id)) return
        SmsSender.send(appContext, push, this)
    }

    private fun processPendingOutgoingSms(pushes: List<PushItem>) {
        val myDeviceId = _session.value?.device?.id ?: return
        for (push in pushes) {
            if (push.type == "sms" &&
                push.smsDirection == "out" &&
                push.targetDeviceId == myDeviceId &&
                push.smsStatus == "pending"
            ) {
                maybeSendOutgoingSms(push)
            }
        }
    }

    private fun handlePushDeleted(pushId: String) {
        val localPush = _pushes.value.firstOrNull { it.id == pushId }
        val metaKey = localPush?.notificationKey?.takeIf { it.isNotBlank() }
        removePushLocal(pushId)
        notifier.cancelPushNotification(pushId)
        processedSmsIds.remove(pushId)
        processedReplyIds.remove(pushId)
        scope.launch {
            mirrorMutex.withLock {
                val suppressed = suppressMirrorCancel.remove(pushId)
                val storedKey = MirrorStore.detachByPush(pushId)
                val key = metaKey ?: storedKey
                if (storedKey != null && storedKey != key) MirrorStore.detachByKey(storedKey)
                if (key != null && key != storedKey) MirrorStore.detachByKey(key)
                val staleKeys = mirroredByKey.entries.filter { it.value.pushId == pushId }.map { it.key }
                staleKeys.forEach { mirroredByKey.remove(it) }
                if (key != null && !suppressed) MirrorListenerRegistry.cancel(key)
            }
        }
    }

    private fun upsertPush(push: PushItem) {
        _pushes.update { list ->
            (list.filterNot { it.id == push.id } + push)
                .sortedWith(compareByDescending<PushItem> { it.createdAt }.thenByDescending { it.id })
                .take(100)
        }
    }

    private fun removePushLocal(pushId: String) {
        _pushes.update { list -> list.filterNot { it.id == pushId } }
    }

    // -------------------------------------------------------------------------
    // Actualisation REST
    // -------------------------------------------------------------------------
    suspend fun refresh() {
        val current = _session.value ?: throw ApiException(401, "Connectez-vous pour continuer.")
        try {
            val me = api.me(current.serverUrl, current.token)
            val history = api.listPushes(current.serverUrl, current.token, 100)
            if (_session.value?.token != current.token) return

            val pendingSms = try {
                api.listPendingSms(current.serverUrl, current.token)
            } catch (error: ApiException) {
                if (error.status == 401) {
                    handleSessionExpired()
                    return
                }
                emptyList()
            } catch (_: Exception) {
                emptyList()
            }
            if (_session.value?.token != current.token) return

            val updatedSession = current.copy(
                user = me.user,
                device = me.device.copy(current = true, online = true),
            )
            _session.value = updatedSession
            sessionStore.save(updatedSession)
            _devices.value = me.devices.map { device ->
                if (device.id == me.device.id) device.copy(current = true, online = true) else device
            }
            _pushes.value = history
                .sortedWith(compareByDescending<PushItem> { it.createdAt }.thenByDescending { it.id })
                .take(100)
            rebuildMirrorMappings(history)
            processPendingOutgoingSms(history)
            processPendingOutgoingSms(pendingSms)
            processPendingReplies(history)
            pruneDisabledMirrorNotificationsAsync()
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    /** Reconstruit les associations notification -> envoi après un rechargement de l'historique. */
    private fun rebuildMirrorMappings(pushes: List<PushItem>) {
        val myDeviceId = _session.value?.device?.id ?: return
        for (push in pushes) {
            if (push.type != "notification" || push.sourceDevice.id != myDeviceId) continue
            val key = push.notificationKey
            if (key.isBlank()) continue
            val packageName = push.meta.optString("packageName")
            if (packageName.isNotBlank() && !MirrorFilter.isAllowed(packageName)) continue
            if (MirrorStore.pushFor(key) == null) {
                MirrorStore.attach(key, push.id)
                mirroredByKey.putIfAbsent(key, MirrorEntry(push.id, Objects.hash(push.title, push.body)))
            }
        }
    }

    private suspend fun refreshDevicesOnly() {
        val current = _session.value ?: return
        val devices = api.listDevices(current.serverUrl, current.token)
        if (_session.value?.token != current.token) return
        _devices.value = devices.map { device ->
            if (device.id == current.device.id) device.copy(current = true) else device
        }
    }

    // -------------------------------------------------------------------------
    // Envois, fichiers, SMS et notifications
    // -------------------------------------------------------------------------
    private fun requireSession(): Session =
        _session.value ?: throw ApiException(401, "Connectez-vous pour envoyer un élément.")

    private fun isHttpLink(value: String): Boolean {
        if (value.any { it.isWhitespace() }) return false
        val parsed = value.toHttpUrlOrNull() ?: return false
        return parsed.scheme == "http" || parsed.scheme == "https"
    }

    suspend fun sendText(text: String, targetDeviceId: String?): PushItem {
        val current = requireSession()
        val trimmed = text.trim()
        if (trimmed.isEmpty()) throw ApiException(400, "Écrivez un message.")
        val isLink = isHttpLink(trimmed)
        val payload = JSONObject().apply {
            put("type", if (isLink) "link" else "note")
            if (isLink) {
                put("url", trimmed)
            } else {
                put("type", "note")
                put("body", trimmed)
            }
            if (!targetDeviceId.isNullOrBlank()) put("targetDeviceId", targetDeviceId)
        }
        try {
            val push = api.createPush(current.serverUrl, current.token, payload)
            upsertPush(push)
            return push
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    suspend fun uploadFile(
        uri: Uri,
        name: String,
        mime: String,
        size: Long,
        targetDeviceId: String?,
    ): PushItem {
        val current = requireSession()
        if (size > MAX_FILE_BYTES) {
            throw ApiException(413, "Fichier trop volumineux (50 Mo maximum).")
        }
        try {
            val push = api.uploadFile(
                serverUrl = current.serverUrl,
                token = current.token,
                uri = uri,
                name = name,
                mime = mime,
                size = size,
                targetDeviceId = targetDeviceId,
            )
            upsertPush(push)
            return push
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    suspend fun deletePush(pushId: String) {
        val current = requireSession()
        try {
            api.deletePush(current.serverUrl, current.token, pushId)
            removePushLocal(pushId)
            notifier.cancelPushNotification(pushId)
            processedSmsIds.remove(pushId)
            processedReplyIds.remove(pushId)
        } catch (error: ApiException) {
            if (error.status == 404) {
                removePushLocal(pushId)
                notifier.cancelPushNotification(pushId)
                return
            }
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    suspend fun renameDevice(deviceId: String, name: String) {
        val current = requireSession()
        try {
            val updated = api.renameDevice(current.serverUrl, current.token, deviceId, name)
            _devices.update { list ->
                list.map { device ->
                    if (device.id == deviceId) updated.copy(current = device.current) else device
                }
            }
            if (current.device.id == deviceId) {
                val updatedSession = current.copy(device = current.device.copy(name = updated.name))
                _session.value = updatedSession
                sessionStore.save(updatedSession)
            }
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    suspend fun deleteDevice(deviceId: String) {
        val current = requireSession()
        try {
            api.deleteDevice(current.serverUrl, current.token, deviceId)
            if (current.device.id == deviceId) {
                clearSessionLocally()
            } else {
                _devices.update { list -> list.filterNot { it.id == deviceId } }
            }
        } catch (error: ApiException) {
            if (error.status == 401) handleSessionExpired()
            throw error
        }
    }

    fun sendIncomingSmsAsync(address: String, body: String) {
        scope.launch {
            val current = _session.value ?: return@launch
            val payload = JSONObject().apply {
                put("type", "sms")
                put("title", address)
                put("body", body)
                put("meta", JSONObject().put("address", address).put("direction", "in"))
            }
            try {
                val push = api.createPush(current.serverUrl, current.token, payload)
                if (_session.value?.token == current.token) upsertPush(push)
            } catch (error: ApiException) {
                if (error.status == 401) handleSessionExpired()
                else Log.w(TAG, "SMS entrant non transmis : ${error.message}")
            } catch (error: Exception) {
                Log.w(TAG, "SMS entrant non transmis", error)
            }
        }
    }

    fun updateSmsStatusAsync(pushId: String, status: String, error: String? = null) {
        applyLocalSmsStatus(pushId, status, error)
        scope.launch {
            val current = _session.value ?: return@launch
            var lastError: Exception? = null
            for (attempt in 0 until 3) {
                try {
                    api.updateSmsStatus(current.serverUrl, current.token, pushId, status, error)
                    return@launch
                } catch (apiError: ApiException) {
                    if (apiError.status == 401) {
                        handleSessionExpired()
                        return@launch
                    }
                    if (apiError.status == 404 || apiError.status == 400) return@launch
                    lastError = apiError
                } catch (other: Exception) {
                    lastError = other
                }
                delay(1500L * (attempt + 1))
            }
            Log.w(TAG, "Statut SMS non transmis pour $pushId", lastError)
        }
    }

    private fun applyLocalSmsStatus(pushId: String, status: String, error: String?) {
        _pushes.update { list ->
            list.map { push ->
                if (push.id != pushId || push.type != "sms") {
                    push
                } else {
                    val meta = JSONObject(push.meta.toString()).apply {
                        put("smsStatus", status)
                        if (status == "failed" && !error.isNullOrBlank()) put("smsError", error.take(300))
                        else remove("smsError")
                    }
                    push.copy(meta = meta, updatedAt = Instant.now().toString())
                }
            }
        }
    }

    fun updateReplyStatusAsync(pushId: String, status: String, error: String? = null) {
        applyLocalReplyStatus(pushId, status, error)
        scope.launch {
            val current = _session.value ?: return@launch
            for (attempt in 0 until 3) {
                try {
                    api.updateReplyStatus(current.serverUrl, current.token, pushId, status, error)
                    return@launch
                } catch (apiError: ApiException) {
                    if (apiError.status == 401) {
                        handleSessionExpired()
                        return@launch
                    }
                    if (apiError.status == 404 || apiError.status == 400) return@launch
                } catch (_: Exception) {
                    // Nouvel essai ci-dessous.
                }
                delay(1500L * (attempt + 1))
            }
        }
    }

    private fun applyLocalReplyStatus(pushId: String, status: String, error: String?) {
        _pushes.update { list ->
            list.map { push ->
                if (push.id != pushId || push.type != "reply") {
                    push
                } else {
                    val meta = JSONObject(push.meta.toString()).apply {
                        put("replyStatus", status)
                        if (status == "failed" && !error.isNullOrBlank()) put("replyError", error.take(300))
                        else remove("replyError")
                    }
                    push.copy(meta = meta, updatedAt = Instant.now().toString())
                }
            }
        }
    }

    fun mirrorNotificationAsync(
        key: String,
        packageName: String,
        appName: String,
        title: String,
        body: String,
        canReply: Boolean = false,
    ) {
        scope.launch {
            // Sérialise les mises à jour pour éviter deux envois simultanés pour la même notification.
            mirrorMutex.withLock {
                // L'application a pu être décochée pendant la mise en file.
                if (!MirrorFilter.isAllowed(packageName)) return@withLock
                val current = _session.value ?: return@withLock
                val hash = Objects.hash(title, body, canReply)
                val existing = mirroredByKey[key]
                if (existing != null && existing.hash == hash) return@withLock

                if (existing != null) {
                    mirroredByKey.remove(key, existing)
                    MirrorStore.detachByKey(key)
                    removePushLocal(existing.pushId)
                    try {
                        api.deletePush(current.serverUrl, current.token, existing.pushId)
                    } catch (error: ApiException) {
                        if (error.status == 401) {
                            handleSessionExpired()
                            return@withLock
                        }
                    } catch (_: Exception) {
                        // L'ancienne version sera simplement remplacée localement.
                    }
                }

                val payload = JSONObject().apply {
                    put("type", "notification")
                    put("title", title)
                    put("body", body)
                    put(
                        "meta",
                        JSONObject()
                            .put("packageName", packageName)
                            .put("appName", appName)
                            .put("notificationKey", key)
                            .put("canReply", canReply)
                            .put("postedAt", System.currentTimeMillis()),
                    )
                }
                try {
                    val push = api.createPush(current.serverUrl, current.token, payload)
                    if (_session.value?.token != current.token) return@withLock
                    mirroredByKey[key] = MirrorEntry(push.id, hash)
                    MirrorStore.attach(key, push.id)
                    upsertPush(push)
                } catch (error: ApiException) {
                    if (error.status == 401) handleSessionExpired()
                    else Log.w(TAG, "Notification non relayée : ${error.message}")
                } catch (error: Exception) {
                    Log.w(TAG, "Notification non relayée", error)
                }
            }
        }
    }

    fun unmirrorNotificationAsync(key: String) {
        scope.launch {
            mirrorMutex.withLock {
                val entry = mirroredByKey.remove(key)
                val pushId = entry?.pushId ?: MirrorStore.detachByKey(key) ?: return@withLock
                MirrorStore.detachByKey(key)
                removePushLocal(pushId)
                val current = _session.value ?: return@withLock
                try {
                    api.deletePush(current.serverUrl, current.token, pushId)
                } catch (error: ApiException) {
                    if (error.status == 401) handleSessionExpired()
                    else if (error.status != 404) Log.w(TAG, "Retrait de notification non transmis : ${error.message}")
                } catch (error: Exception) {
                    Log.w(TAG, "Retrait de notification non transmis", error)
                }
            }
        }
    }

    /**
     * Retire du serveur, donc du PC, les notifications déjà relayées dont l'application
     * n'est plus autorisée par le filtre « Applications relayées ».
     * Les notifications d'origine restent affichées sur le téléphone.
     */
    fun pruneDisabledMirrorNotificationsAsync() {
        scope.launch {
            val removed = mutableListOf<String>()
            mirrorMutex.withLock {
                val myDeviceId = _session.value?.device?.id
                val candidates = LinkedHashSet<String>()
                if (myDeviceId != null) {
                    for (push in _pushes.value) {
                        if (push.type != "notification" || push.sourceDevice.id != myDeviceId) continue
                        val packageName = push.meta.optString("packageName")
                        if (packageName.isBlank() || MirrorFilter.isAllowed(packageName)) continue
                        candidates.add(push.id)
                    }
                }
                if (candidates.isEmpty()) return@withLock

                for (pushId in candidates) {
                    val key = MirrorStore.detachByPush(pushId)
                    val staleKeys = mirroredByKey.entries
                        .filter { it.value.pushId == pushId }
                        .map { it.key }
                    staleKeys.forEach { mirroredByKey.remove(it) }
                    if (key != null) mirroredByKey.remove(key)
                    removePushLocal(pushId)
                    notifier.cancelPushNotification(pushId)
                    removed.add(pushId)
                }
            }
            if (removed.isEmpty()) return@launch
            val current = _session.value ?: return@launch
            suppressMirrorCancel.addAll(removed)
            for (pushId in removed) {
                if (_session.value?.token != current.token) break
                try {
                    api.deletePush(current.serverUrl, current.token, pushId)
                } catch (error: ApiException) {
                    if (error.status == 401) {
                        handleSessionExpired()
                        break
                    }
                    if (error.status != 404) {
                        Log.w(TAG, "Retrait de notification relayée non transmis : ${error.message}")
                    }
                } catch (error: Exception) {
                    Log.w(TAG, "Retrait de notification relayée non transmis", error)
                }
            }
            scope.launch {
                delay(SUPPRESS_MIRROR_CANCEL_MS)
                for (pushId in removed) suppressMirrorCancel.remove(pushId)
            }
        }
    }

    private fun defaultDeviceName(): String {
        val manufacturer = Build.MANUFACTURER.orEmpty().trim().replaceFirstChar { it.uppercase() }
        val model = Build.MODEL.orEmpty().trim()
        return "$manufacturer $model".trim().ifBlank { "Téléphone Android" }.take(80)
    }

    private fun defaultDeviceModel(): String =
        "${Build.MANUFACTURER} ${Build.MODEL} (Android ${Build.VERSION.RELEASE})".trim().take(80)

    companion object {
        private const val TAG = "PushBridge"
        private const val SUPPRESS_MIRROR_CANCEL_MS = 30_000L
        private const val REPLY_MAX_AGE_SECONDS = 90L
        const val MAX_FILE_BYTES = 50L * 1024L * 1024L
    }
}
