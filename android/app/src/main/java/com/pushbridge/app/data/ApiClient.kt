package com.pushbridge.app.data

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okio.BufferedSink
import okio.source
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiClient(private val context: Context) {
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(180, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaTypeOrNull()

    private fun errorFrom(response: Response, text: String): ApiException {
        var message: String? = null
        var code: String? = null
        if (text.isNotBlank()) {
            try {
                val json = JSONObject(text)
                message = json.optString("error").ifBlank { null }
                code = json.optString("code").ifBlank { null }
            } catch (_: Exception) {
                // Réponse non JSON : message générique.
            }
        }
        if (message == null) {
            message = when (response.code) {
                401 -> "Session expirée. Reconnectez-vous."
                413 -> "Fichier trop volumineux."
                429 -> "Trop de tentatives. Réessayez dans quelques minutes."
                else -> "Erreur du serveur (${response.code})."
            }
        }
        return ApiException(response.code, message!!, code)
    }

    private fun execute(request: Request): JSONObject? {
        try {
            client.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) throw errorFrom(response, text)
                if (text.isBlank()) return null
                return try {
                    JSONObject(text)
                } catch (_: Exception) {
                    null
                }
            }
        } catch (error: ApiException) {
            throw error
        } catch (_: IOException) {
            throw ApiException(0, "Serveur injoignable. Vérifiez l’adresse et votre connexion.", "network")
        }
    }

    private fun jsonRequest(
        url: String,
        method: String,
        token: String? = null,
        body: JSONObject? = null,
    ): JSONObject? {
        val builder = Request.Builder().url(url)
        if (!token.isNullOrBlank()) builder.header("Authorization", "Bearer $token")
        when (method) {
            "GET" -> builder.get()
            "DELETE" -> builder.delete()
            else -> builder.method(
                method,
                (body?.toString() ?: "").toRequestBody(jsonMedia),
            )
        }
        return execute(builder.build())
    }

    private fun baseUrl(serverUrl: String): String = ServerUrl.normalize(serverUrl)

    suspend fun register(
        serverUrl: String,
        email: String,
        password: String,
        deviceName: String,
        deviceModel: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("email", email)
            .put("password", password)
            .put("deviceName", deviceName)
            .put("deviceKind", "android")
            .put("deviceModel", deviceModel)
        val json = jsonRequest("${baseUrl(serverUrl)}/api/auth/register", "POST", body = body)
            ?: throw ApiException(500, "Réponse du serveur invalide.")
        JsonParser.parseAuth(json)
    }

    suspend fun login(
        serverUrl: String,
        email: String,
        password: String,
        deviceName: String,
        deviceModel: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("email", email)
            .put("password", password)
            .put("deviceName", deviceName)
            .put("deviceKind", "android")
            .put("deviceModel", deviceModel)
        val json = jsonRequest("${baseUrl(serverUrl)}/api/auth/login", "POST", body = body)
            ?: throw ApiException(500, "Réponse du serveur invalide.")
        JsonParser.parseAuth(json)
    }

    suspend fun logout(serverUrl: String, token: String) = withContext(Dispatchers.IO) {
        jsonRequest("${baseUrl(serverUrl)}/api/auth/logout", "POST", token = token, body = JSONObject())
        Unit
    }

    suspend fun changePassword(
        serverUrl: String,
        token: String,
        currentPassword: String,
        newPassword: String,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("currentPassword", currentPassword)
            .put("newPassword", newPassword)
        jsonRequest("${baseUrl(serverUrl)}/api/auth/change-password", "POST", token = token, body = body)
        Unit
    }

    suspend fun me(serverUrl: String, token: String): MeResponse = withContext(Dispatchers.IO) {
        val json = jsonRequest("${baseUrl(serverUrl)}/api/me", "GET", token = token)
            ?: throw ApiException(500, "Réponse du serveur invalide.")
        JsonParser.parseMe(json)
    }

    suspend fun listDevices(serverUrl: String, token: String): List<Device> = withContext(Dispatchers.IO) {
        val json = jsonRequest("${baseUrl(serverUrl)}/api/devices", "GET", token = token)
            ?: return@withContext emptyList()
        JsonParser.parseDevices(json)
    }

    suspend fun listPushes(serverUrl: String, token: String, limit: Int = 100): List<PushItem> =
        withContext(Dispatchers.IO) {
            val json = jsonRequest("${baseUrl(serverUrl)}/api/pushes?limit=$limit", "GET", token = token)
                ?: return@withContext emptyList()
            JsonParser.parsePushList(json)
        }

    suspend fun listPendingSms(serverUrl: String, token: String): List<PushItem> =
        withContext(Dispatchers.IO) {
            val json = jsonRequest("${baseUrl(serverUrl)}/api/sms/pending", "GET", token = token)
                ?: return@withContext emptyList()
            JsonParser.parsePushList(json)
        }

    suspend fun createPush(serverUrl: String, token: String, payload: JSONObject): PushItem =
        withContext(Dispatchers.IO) {
            val json = jsonRequest("${baseUrl(serverUrl)}/api/pushes", "POST", token = token, body = payload)
                ?: throw ApiException(500, "Réponse du serveur invalide.")
            val pushJson = json.optJSONObject("push")
                ?: throw ApiException(500, "Réponse du serveur invalide.")
            JsonParser.parsePush(pushJson)
        }

    suspend fun deletePush(serverUrl: String, token: String, pushId: String) = withContext(Dispatchers.IO) {
        jsonRequest("${baseUrl(serverUrl)}/api/pushes/$pushId", "DELETE", token = token)
        Unit
    }

    suspend fun updateSmsStatus(
        serverUrl: String,
        token: String,
        pushId: String,
        status: String,
        error: String? = null,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("status", status)
        if (!error.isNullOrBlank()) body.put("error", error)
        jsonRequest("${baseUrl(serverUrl)}/api/pushes/$pushId/sms-status", "POST", token = token, body = body)
        Unit
    }

    suspend fun updateReplyStatus(
        serverUrl: String,
        token: String,
        pushId: String,
        status: String,
        error: String? = null,
    ) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("status", status)
        if (!error.isNullOrBlank()) body.put("error", error)
        jsonRequest("${baseUrl(serverUrl)}/api/pushes/$pushId/reply-status", "POST", token = token, body = body)
        Unit
    }

    suspend fun renameDevice(serverUrl: String, token: String, deviceId: String, name: String): Device =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("name", name)
            val json = jsonRequest("${baseUrl(serverUrl)}/api/devices/$deviceId", "PATCH", token = token, body = body)
                ?: throw ApiException(500, "Réponse du serveur invalide.")
            val deviceJson = json.optJSONObject("device")
                ?: throw ApiException(500, "Réponse du serveur invalide.")
            JsonParser.parseDevice(deviceJson)
        }

    suspend fun deleteDevice(serverUrl: String, token: String, deviceId: String) = withContext(Dispatchers.IO) {
        jsonRequest("${baseUrl(serverUrl)}/api/devices/$deviceId", "DELETE", token = token)
        Unit
    }

    suspend fun uploadFile(
        serverUrl: String,
        token: String,
        uri: Uri,
        name: String,
        mime: String,
        size: Long,
        targetDeviceId: String?,
    ): PushItem = withContext(Dispatchers.IO) {
        val base = baseUrl(serverUrl).toHttpUrl()
        val urlBuilder = base.newBuilder()
            .addPathSegments("api/files")
            .addQueryParameter("name", name)
            .addQueryParameter("mime", mime)
        if (!targetDeviceId.isNullOrBlank()) urlBuilder.addQueryParameter("target", targetDeviceId)

        val mediaType = mime.toMediaTypeOrNull() ?: "application/octet-stream".toMediaTypeOrNull()
        val body = object : RequestBody() {
            override fun contentType(): MediaType? = mediaType
            override fun contentLength(): Long = if (size > 0) size else -1L
            override fun writeTo(sink: BufferedSink) {
                val input = context.contentResolver.openInputStream(uri)
                    ?: throw IOException("Fichier illisible.")
                input.use { stream ->
                    sink.writeAll(stream.source())
                }
            }
        }
        val request = Request.Builder()
            .url(urlBuilder.build())
            .header("Authorization", "Bearer $token")
            .post(body)
            .build()

        val json = execute(request) ?: throw ApiException(500, "Réponse du serveur invalide.")
        val pushJson = json.optJSONObject("push")
            ?: throw ApiException(500, "Réponse du serveur invalide.")
        JsonParser.parsePush(pushJson)
    }
}

