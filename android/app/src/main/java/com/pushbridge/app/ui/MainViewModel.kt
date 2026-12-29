package com.pushbridge.app.ui

import android.Manifest
import android.app.Application
import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.pushbridge.app.MainActivity
import com.pushbridge.app.PushBridgeApp
import com.pushbridge.app.data.ApiException
import com.pushbridge.app.data.AppRepository
import com.pushbridge.app.data.ConnectionStatus
import com.pushbridge.app.data.Device
import com.pushbridge.app.data.PushItem
import com.pushbridge.app.data.Session
import com.pushbridge.app.service.NotificationAccess
import com.pushbridge.app.service.SyncService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class PendingFile(
    val uri: Uri,
    val name: String,
    val mime: String,
    val size: Long,
)

data class ComposerState(
    val text: String = "",
    val targetDeviceId: String? = null,
    val file: PendingFile? = null,
    val sending: Boolean = false,
)

data class PermissionState(
    val notifications: Boolean = false,
    val sms: Boolean = false,
    val storage: Boolean = false,
)

/** État réel de l'accès aux notifications, au-delà de la simple autorisation Android. */
enum class NotificationAccessIssue {
    /** Autorisation accordée et service connecté : tout fonctionne. */
    NONE,
    /** Autorisation refusée dans les réglages Android. */
    DISABLED,
    /** Autorisation accordée, mais service non connecté : rien n'est relayé. */
    INTERRUPTED,
}

data class UiNavigation(
    val id: Long = System.nanoTime(),
    val tab: String? = null,
    val pushId: String? = null,
)

data class PasswordChangeState(
    val busy: Boolean = false,
    val error: String? = null,
    val success: Boolean = false,
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app: PushBridgeApp = application as PushBridgeApp
    private val repository: AppRepository = app.repository

    val session: StateFlow<Session?> = repository.session
    val devices: StateFlow<List<Device>> = repository.devices
    val pushes: StateFlow<List<PushItem>> = repository.pushes
    val connection: StateFlow<ConnectionStatus> = repository.connection
    val notice: StateFlow<String?> = repository.notice

    private val _authBusy = MutableStateFlow(false)
    val authBusy: StateFlow<Boolean> = _authBusy.asStateFlow()

    private val _authError = MutableStateFlow<String?>(null)
    val authError: StateFlow<String?> = _authError.asStateFlow()

    private val _passwordChange = MutableStateFlow(PasswordChangeState())
    val passwordChange: StateFlow<PasswordChangeState> = _passwordChange.asStateFlow()

    private val _refreshing = MutableStateFlow(false)
    val refreshing: StateFlow<Boolean> = _refreshing.asStateFlow()

    private val _composer = MutableStateFlow(ComposerState())
    val composer: StateFlow<ComposerState> = _composer.asStateFlow()

    private val _permissions = MutableStateFlow(readPermissions())
    val permissions: StateFlow<PermissionState> = _permissions.asStateFlow()

    private val _navigation = MutableStateFlow<UiNavigation?>(null)
    val navigation: StateFlow<UiNavigation?> = _navigation.asStateFlow()

    private val _highlightPushId = MutableStateFlow<String?>(null)
    val highlightPushId: StateFlow<String?> = _highlightPushId.asStateFlow()

    private val _events = MutableSharedFlow<String>(extraBufferCapacity = 12)
    val events: SharedFlow<String> = _events.asSharedFlow()

    private val _notificationAccessIssue = MutableStateFlow(NotificationAccessIssue.NONE)
    val notificationAccessIssue: StateFlow<NotificationAccessIssue> = _notificationAccessIssue.asStateFlow()

    private val _reactivatingAccess = MutableStateFlow(false)
    val reactivatingAccess: StateFlow<Boolean> = _reactivatingAccess.asStateFlow()

    private val _showAccessHelp = MutableStateFlow(false)
    val showAccessHelp: StateFlow<Boolean> = _showAccessHelp.asStateFlow()

    private var accessGraceJob: Job? = null

    /**
     * Quand l'autorisation d'accès change (réglages Android, commande système), on
     * réévalue l'état. Le cache interne des réglages peut se rafraîchir juste après
     * la notification : un court délai évite de lire une valeur périmée.
     */
    private val accessSettingObserver = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
            viewModelScope.launch {
                delay(ACCESS_SETTING_DEBOUNCE_MS)
                evaluateNotificationAccess()
            }
        }
    }

    init {
        viewModelScope.launch {
            NotificationAccess.connected.collect { evaluateNotificationAccess() }
        }
        try {
            app.contentResolver.registerContentObserver(
                Settings.Secure.getUriFor(SETTING_NOTIFICATION_LISTENERS),
                false,
                accessSettingObserver,
            )
        } catch (_: Exception) {
            // L'état reste réévalué au retour dans l'application.
        }
    }

    override fun onCleared() {
        try {
            app.contentResolver.unregisterContentObserver(accessSettingObserver)
        } catch (_: Exception) {
            // Rien à faire.
        }
        super.onCleared()
    }

    private fun emit(message: String) {
        _events.tryEmit(message)
    }

    // -------------------------------------------------------------------------
    // Authentification
    // -------------------------------------------------------------------------
    fun authenticate(register: Boolean, serverUrl: String, email: String, password: String) {
        if (_authBusy.value) return
        _authError.value = null
        repository.clearNotice()
        if (serverUrl.isBlank()) {
            _authError.value = "Indiquez l’adresse de votre serveur PushBridge."
            return
        }
        if (email.isBlank() || !email.contains("@")) {
            _authError.value = "Indiquez une adresse e-mail valide."
            return
        }
        if (password.length < 8) {
            _authError.value = "Le mot de passe doit contenir au moins 8 caractères."
            return
        }
        viewModelScope.launch {
            _authBusy.value = true
            _authError.value = null
            try {
                repository.authenticate(
                    register = register,
                    serverUrlInput = serverUrl,
                    email = email,
                    password = password,
                    deviceNameInput = "",
                )
                SyncService.start(app)
                repository.connect()
                _composer.value = ComposerState()
                refreshPermissions()
            } catch (error: Exception) {
                _authError.value = error.message ?: "Connexion impossible."
            } finally {
                _authBusy.value = false
            }
        }
    }

    fun clearAuthError() {
        _authError.value = null
    }

    fun clearNotice() {
        repository.clearNotice()
    }

    fun lastServerUrl(): String = repository.lastServerUrl()

    // -------------------------------------------------------------------------
    // Cycle de vie
    // -------------------------------------------------------------------------
    fun onAppResumed() {
        refreshPermissions()
        if (repository.hasSession()) {
            SyncService.start(app)
            repository.connect()
        }
    }

    fun refreshPermissions() {
        evaluateNotificationAccess()
    }

    private fun readPermissions(): PermissionState = PermissionState(
        notifications = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            granted(Manifest.permission.POST_NOTIFICATIONS),
        sms = granted(Manifest.permission.RECEIVE_SMS) && granted(Manifest.permission.SEND_SMS),
        storage = Build.VERSION.SDK_INT > Build.VERSION_CODES.P ||
            granted(Manifest.permission.WRITE_EXTERNAL_STORAGE),
    )

    /**
     * Met à jour les permissions et détecte le cas « autorisation accordée mais service
     * non connecté » (observé après une mise à jour de l'application). Un court délai
     * évite une fausse alerte pendant que le système relie le service au démarrage.
     */
    private fun evaluateNotificationAccess() {
        _permissions.value = readPermissions()
        accessGraceJob?.cancel()
        accessGraceJob = null
        val granted = NotificationAccess.isGranted(app)
        val connected = NotificationAccess.connected.value
        when {
            !granted ->
                _notificationAccessIssue.value = NotificationAccessIssue.DISABLED
            connected ->
                _notificationAccessIssue.value = NotificationAccessIssue.NONE
            _notificationAccessIssue.value == NotificationAccessIssue.INTERRUPTED -> Unit
            else -> {
                accessGraceJob = viewModelScope.launch {
                    delay(NOTIFICATION_ACCESS_GRACE_MS)
                    if (!NotificationAccess.isGranted(app)) {
                        _notificationAccessIssue.value = NotificationAccessIssue.DISABLED
                    } else if (!NotificationAccess.connected.value) {
                        _notificationAccessIssue.value = NotificationAccessIssue.INTERRUPTED
                    }
                }
            }
        }
    }

    /** Demande à Android de relier à nouveau le service, puis explique quoi faire si besoin. */
    fun reactivateNotificationAccess() {
        if (_reactivatingAccess.value) return
        viewModelScope.launch {
            _reactivatingAccess.value = true
            val reconnected = NotificationAccess.requestRebind(app)
            _reactivatingAccess.value = false
            evaluateNotificationAccess()
            when {
                reconnected -> emit("Accès aux notifications réactivé.")
                NotificationAccess.isGranted(app) -> _showAccessHelp.value = true
                !NotificationAccess.openSettings(app) ->
                    emit("Impossible d’ouvrir les réglages Android.")
            }
        }
    }

    fun openNotificationAccessSettings() {
        if (_notificationAccessIssue.value == NotificationAccessIssue.INTERRUPTED) {
            _showAccessHelp.value = true
        } else if (!NotificationAccess.openSettings(app)) {
            emit("Impossible d’ouvrir les réglages Android.")
        }
    }

    fun dismissAccessHelp() {
        _showAccessHelp.value = false
    }

    fun confirmOpenAccessSettings() {
        _showAccessHelp.value = false
        if (!NotificationAccess.openSettings(app)) {
            emit("Impossible d’ouvrir les réglages Android.")
        }
    }

    private fun granted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(app, permission) == PackageManager.PERMISSION_GRANTED

    fun handleIntent(intent: Intent?) {
        if (intent == null) return
        val tab = intent.getStringExtra(MainActivity.EXTRA_TAB)
        val pushId = intent.getStringExtra(MainActivity.EXTRA_PUSH_ID)
        if (tab != null || pushId != null) {
            if (repository.hasSession()) {
                _navigation.value = UiNavigation(tab = tab, pushId = pushId)
            }
            intent.removeExtra(MainActivity.EXTRA_TAB)
            intent.removeExtra(MainActivity.EXTRA_PUSH_ID)
        }
    }

    fun consumeNavigation() {
        _navigation.value = null
    }

    fun clearHighlight() {
        _highlightPushId.value = null
    }

    fun onPushFocused(pushId: String) {
        _highlightPushId.value = pushId
    }

    // -------------------------------------------------------------------------
    // Actualisation et composer
    // -------------------------------------------------------------------------
    fun refresh() {
        if (_refreshing.value) return
        viewModelScope.launch {
            _refreshing.value = true
            try {
                repository.refresh()
                emit("Actualisé.")
            } catch (error: ApiException) {
                if (error.status != 401) emit(error.message)
            } catch (_: Exception) {
                emit("Actualisation impossible.")
            } finally {
                _refreshing.value = false
            }
        }
    }

    fun updateComposerText(text: String) {
        _composer.update { it.copy(text = text) }
    }

    fun setTargetDevice(deviceId: String?) {
        _composer.update { it.copy(targetDeviceId = deviceId) }
    }

    fun clearPendingFile() {
        _composer.update { it.copy(file = null) }
    }

    fun onFilePicked(uri: Uri?) {
        if (uri == null || _composer.value.sending) return
        viewModelScope.launch {
            val pending = withContext(Dispatchers.IO) { readFileMetadata(uri) }
            if (pending == null) {
                emit("Impossible de lire ce fichier.")
                return@launch
            }
            if (pending.size > AppRepository.MAX_FILE_BYTES) {
                emit("Fichier trop volumineux (50 Mo maximum).")
                return@launch
            }
            _composer.update { it.copy(file = pending) }
        }
    }

    private fun readFileMetadata(uri: Uri): PendingFile? {
        var name = "fichier"
        var size = -1L
        try {
            app.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                        name = cursor.getString(nameIndex) ?: name
                    }
                    val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                        size = cursor.getLong(sizeIndex)
                    }
                }
            }
        } catch (_: Exception) {
            // Certains fournisseurs ne partagent pas les métadonnées.
        }
        val mime = app.contentResolver.getType(uri) ?: "application/octet-stream"
        val cleanName = name.replace('/', '_').replace('\\', '_').trim().ifBlank { "fichier" }.take(180)
        return PendingFile(uri = uri, name = cleanName, mime = mime, size = size)
    }

    fun pasteClipboard() {
        var text: String? = null
        try {
            val clipboard = app.getSystemService(ClipboardManager::class.java)
            val clip = clipboard?.primaryClip
            if (clip != null && clip.itemCount > 0) {
                text = clip.getItemAt(0).coerceToText(app)?.toString()
            }
        } catch (_: Exception) {
            text = null
        }
        if (text.isNullOrBlank()) {
            emit("Le presse-papiers est vide ou inaccessible.")
            return
        }
        _composer.update { it.copy(text = text!!, file = null) }
        emit("Texte collé. Vérifiez puis envoyez.")
    }

    fun copyToClipboard(label: String, text: String) {
        try {
            val clipboard = app.getSystemService(ClipboardManager::class.java)
            clipboard?.setPrimaryClip(ClipData.newPlainText(label, text))
            emit("Copié dans le presse-papiers.")
        } catch (_: Exception) {
            emit("Copie impossible.")
        }
    }

    fun sendComposer() {
        val current = _composer.value
        if (current.sending) return
        val target = current.targetDeviceId?.takeIf { id ->
            repository.devices.value.any { it.id == id && it.id != repository.session.value?.device?.id }
        }
        val file = current.file
        val text = current.text

        if (file == null && text.isBlank()) {
            emit("Écrivez un message ou choisissez un fichier.")
            return
        }

        viewModelScope.launch {
            _composer.update { it.copy(sending = true) }
            try {
                if (file != null) {
                    repository.uploadFile(
                        uri = file.uri,
                        name = file.name,
                        mime = file.mime,
                        size = file.size,
                        targetDeviceId = target,
                    )
                    _composer.update { it.copy(file = null) }
                    emit("Fichier envoyé.")
                } else {
                    val trimmed = text.trim()
                    val isLink = isHttpLink(trimmed)
                    repository.sendText(trimmed, target)
                    _composer.update { it.copy(text = "") }
                    emit(if (isLink) "Lien envoyé." else "Note envoyée.")
                }
            } catch (error: Exception) {
                if ((error as? ApiException)?.status != 401) {
                    emit(error.message ?: "Envoi impossible.")
                }
            } finally {
                _composer.update { it.copy(sending = false) }
            }
        }
    }

    private fun isHttpLink(value: String): Boolean {
        if (value.any { it.isWhitespace() }) return false
        return try {
            val uri = Uri.parse(value)
            (uri.scheme == "http" || uri.scheme == "https") && !uri.host.isNullOrBlank()
        } catch (_: Exception) {
            false
        }
    }

    // -------------------------------------------------------------------------
    // Envois, fichiers, appareils
    // -------------------------------------------------------------------------
    fun deletePush(pushId: String) {
        viewModelScope.launch {
            try {
                repository.deletePush(pushId)
                emit("Envoi supprimé.")
            } catch (error: Exception) {
                if ((error as? ApiException)?.status != 401) {
                    emit(error.message ?: "Suppression impossible.")
                }
            }
        }
    }

    fun onMirrorFilterChanged() {
        repository.pruneDisabledMirrorNotificationsAsync()
    }

    fun downloadFile(push: PushItem) {
        val file = push.file ?: return
        val current = repository.session.value ?: return
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
            !granted(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        ) {
            emit("Autorisez le stockage dans Réglages pour télécharger ce fichier.")
            return
        }
        try {
            val url = current.serverUrl + file.url
            val request = DownloadManager.Request(Uri.parse(url))
                .addRequestHeader("Authorization", "Bearer ${current.token}")
                .setTitle(file.name)
                .setDescription("PushBridge")
                .setMimeType(file.mime)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    sanitizeFileName(file.name),
                )
            val manager = app.getSystemService(DownloadManager::class.java)
            manager.enqueue(request)
            emit("Téléchargement lancé.")
        } catch (error: Exception) {
            emit(error.message ?: "Téléchargement impossible.")
        }
    }

    private fun sanitizeFileName(name: String): String {
        val cleaned = name.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "_")
            .replace(Regex("^\\.+"), "")
            .trim()
        return cleaned.take(180).ifBlank { "fichier" }
    }

    fun renameCurrentDevice(name: String) {
        val deviceId = repository.session.value?.device?.id ?: return
        renameDevice(deviceId, name, "Appareil renommé.")
    }

    fun renameDevice(deviceId: String, name: String, successMessage: String = "Appareil renommé.") {
        val clean = name.trim()
        if (clean.isEmpty()) {
            emit("Le nom de l’appareil est requis.")
            return
        }
        viewModelScope.launch {
            try {
                repository.renameDevice(deviceId, clean)
                emit(successMessage)
            } catch (error: Exception) {
                if ((error as? ApiException)?.status != 401) {
                    emit(error.message ?: "Renommage impossible.")
                }
            }
        }
    }

    fun deleteDevice(deviceId: String) {
        val wasCurrent = repository.session.value?.device?.id == deviceId
        viewModelScope.launch {
            try {
                repository.deleteDevice(deviceId)
                if (wasCurrent) _composer.value = ComposerState()
                emit(if (wasCurrent) "Appareil déconnecté." else "Appareil retiré.")
            } catch (error: Exception) {
                if ((error as? ApiException)?.status != 401) {
                    emit(error.message ?: "Suppression impossible.")
                }
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            repository.logout()
            _composer.value = ComposerState()
            _authError.value = null
            emit("Déconnecté.")
        }
    }

    fun changePassword(currentPassword: String, newPassword: String, confirmation: String) {
        if (_passwordChange.value.busy) return
        val current = currentPassword
        val next = newPassword
        val problem = when {
            current.isEmpty() -> "Indiquez votre mot de passe actuel."
            next.length < 8 || next.length > 200 ->
                "Le nouveau mot de passe doit contenir entre 8 et 200 caractères."
            next == current -> "Le nouveau mot de passe doit être différent de l’actuel."
            next != confirmation -> "Les deux nouveaux mots de passe ne correspondent pas."
            else -> null
        }
        if (problem != null) {
            _passwordChange.value = PasswordChangeState(error = problem)
            return
        }
        viewModelScope.launch {
            _passwordChange.value = PasswordChangeState(busy = true)
            try {
                repository.changePassword(current, next)
                _passwordChange.value = PasswordChangeState(success = true)
                emit("Mot de passe modifié.")
            } catch (error: Exception) {
                _passwordChange.value = PasswordChangeState(
                    error = error.message ?: "Modification du mot de passe impossible.",
                )
            }
        }
    }

    fun clearPasswordChangeError() {
        val state = _passwordChange.value
        if (!state.busy && state.error != null) _passwordChange.value = PasswordChangeState()
    }

    fun resetPasswordChange() {
        _passwordChange.value = PasswordChangeState()
    }

    companion object {
        private const val NOTIFICATION_ACCESS_GRACE_MS = 2500L
        private const val ACCESS_SETTING_DEBOUNCE_MS = 350L
        private const val SETTING_NOTIFICATION_LISTENERS = "enabled_notification_listeners"
    }
}
