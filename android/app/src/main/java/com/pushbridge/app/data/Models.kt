package com.pushbridge.app.data

import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONArray
import org.json.JSONObject

data class User(
    val id: String,
    val email: String,
)

data class Device(
    val id: String,
    val name: String,
    val kind: String,
    val model: String? = null,
    val online: Boolean = false,
    val current: Boolean = false,
    val lastSeenAt: String? = null,
    val createdAt: String? = null,
)

data class AuthResult(
    val token: String,
    val user: User,
    val device: Device,
)

data class MeResponse(
    val user: User,
    val device: Device,
    val devices: List<Device>,
)

data class DeviceRef(
    val id: String,
    val name: String,
    val kind: String,
)

data class PushFile(
    val id: String,
    val name: String,
    val mime: String,
    val size: Long,
    val url: String,
)

data class PushItem(
    val id: String,
    val type: String,
    val title: String,
    val body: String,
    val url: String?,
    val file: PushFile?,
    val meta: JSONObject,
    val targetDeviceId: String?,
    val sourceDevice: DeviceRef,
    val createdAt: String,
    val updatedAt: String,
) {
    val smsDirection: String
        get() = if (meta.optString("direction") == "in") "in" else "out"

    val smsStatus: String
        get() = meta.optString("smsStatus").ifBlank { if (smsDirection == "in") "received" else "sent" }

    val smsError: String?
        get() = meta.optString("smsError").ifBlank { null }

    val appName: String
        get() = meta.optString("appName").ifBlank { "" }

    val address: String
        get() = meta.optString("address").ifBlank { "Numéro inconnu" }

    val notificationKey: String
        get() = meta.optString("notificationKey").ifBlank { "" }
}

data class Session(
    val serverUrl: String,
    val token: String,
    val user: User,
    val device: Device,
) {
    val wsUrl: String get() = ServerUrl.wsUrl(serverUrl)
}

enum class ConnectionStatus {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    OFFLINE,
}

class ApiException(
    val status: Int,
    override val message: String,
    val code: String? = null,
) : Exception(message)

object ServerUrl {
    private val schemeRegex = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://")

    fun normalize(input: String): String {
        var raw = input.trim()
        if (raw.isEmpty()) throw ApiException(0, "L’adresse du serveur est requise.")
        if (!schemeRegex.containsMatchIn(raw)) raw = "http://$raw"
        val parsed = raw.toHttpUrlOrNull()
            ?: throw ApiException(0, "L’adresse du serveur est invalide.")
        if (parsed.scheme != "http" && parsed.scheme != "https") {
            throw ApiException(0, "Le serveur doit utiliser http:// ou https://.")
        }
        if (parsed.username.isNotEmpty() || parsed.password.isNotEmpty()) {
            throw ApiException(0, "L’adresse du serveur ne doit pas contenir d’identifiants.")
        }
        if (parsed.scheme == "http" && !isLocalHttpHost(parsed.host)) {
            throw ApiException(0, "Utilisez HTTPS pour un serveur hors de votre réseau local.")
        }
        val cleanPath = parsed.encodedPath.trimEnd('/')
        val rebuilt = parsed.newBuilder()
            .encodedPath(if (cleanPath.isEmpty()) "/" else cleanPath)
            .query(null)
            .fragment(null)
            .build()
        return rebuilt.toString().trimEnd('/')
    }

    /** Le HTTP en clair n'est accepté que pour les hôtes locaux ou privés. */
    private fun isLocalHttpHost(host: String): Boolean {
        val h = host.lowercase().trim('[', ']').trimEnd('.')
        if (h.isEmpty()) return false
        if (h == "localhost" || h.endsWith(".local") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return true
        if (h.contains(':')) {
            if (h == "::1" || h == "0:0:0:0:0:0:0:1") return true
            if (h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true
            if (h.startsWith("::ffff:")) return isLocalHttpHost(h.removePrefix("::ffff:"))
            return false
        }
        if (!h.contains('.')) return true // nom d'hôte simple du réseau local
        val parts = h.split('.')
        if (parts.size != 4) return false
        val nums = parts.map { it.toIntOrNull() ?: return false }
        if (nums.any { it !in 0..255 }) return false
        val (a, b) = nums
        return a == 127 ||
            a == 10 ||
            (a == 192 && b == 168) ||
            (a == 172 && b in 16..31) ||
            (a == 169 && b == 254) ||
            (a == 100 && b in 64..127)
    }

    fun wsUrl(serverUrl: String): String {
        val normalized = normalize(serverUrl)
        val httpUrl = normalized.toHttpUrl()
        val wsPath = httpUrl.encodedPath.trimEnd('/') + "/ws"
        // HttpUrl n'accepte que http/https : on construit l'URL HTTP puis on remplace le schéma.
        val httpBase = httpUrl.newBuilder()
            .encodedPath(wsPath)
            .query(null)
            .fragment(null)
            .build()
            .toString()
        val wsScheme = if (httpUrl.scheme == "https") "wss" else "ws"
        return wsScheme + httpBase.substring(httpBase.indexOf(':'))
    }
}

object JsonParser {
    private fun JSONObject.stringOrNull(key: String): String? =
        if (!has(key) || isNull(key)) null else optString(key)

    fun parseUser(json: JSONObject): User = User(
        id = json.optString("id"),
        email = json.optString("email"),
    )

    fun parseDevice(json: JSONObject): Device = Device(
        id = json.optString("id"),
        name = json.optString("name"),
        kind = json.optString("kind", "android"),
        model = json.stringOrNull("model"),
        online = json.optBoolean("online", false),
        current = json.optBoolean("current", false),
        lastSeenAt = json.stringOrNull("lastSeenAt"),
        createdAt = json.stringOrNull("createdAt"),
    )

    fun parseAuth(json: JSONObject): AuthResult = AuthResult(
        token = json.optString("token"),
        user = parseUser(json.optJSONObject("user") ?: JSONObject()),
        device = parseDevice(json.optJSONObject("device") ?: JSONObject()),
    )

    fun parseMe(json: JSONObject): MeResponse {
        val devices = mutableListOf<Device>()
        val array = json.optJSONArray("devices") ?: JSONArray()
        for (i in 0 until array.length()) {
            array.optJSONObject(i)?.let { devices.add(parseDevice(it)) }
        }
        return MeResponse(
            user = parseUser(json.optJSONObject("user") ?: JSONObject()),
            device = parseDevice(json.optJSONObject("device") ?: JSONObject()),
            devices = devices,
        )
    }

    fun parseDevices(json: JSONObject): List<Device> {
        val devices = mutableListOf<Device>()
        val array = json.optJSONArray("devices") ?: JSONArray()
        for (i in 0 until array.length()) {
            array.optJSONObject(i)?.let { devices.add(parseDevice(it)) }
        }
        return devices
    }

    fun parsePush(json: JSONObject): PushItem {
        val source = json.optJSONObject("sourceDevice")
        val fileJson = json.optJSONObject("file")
        val file = if (fileJson != null) {
            PushFile(
                id = fileJson.optString("id"),
                name = fileJson.optString("name", "fichier"),
                mime = fileJson.optString("mime", "application/octet-stream"),
                size = fileJson.optLong("size", 0L),
                url = fileJson.optString("url"),
            )
        } else {
            null
        }
        return PushItem(
            id = json.optString("id"),
            type = json.optString("type", "note"),
            title = json.optString("title"),
            body = json.optString("body"),
            url = json.stringOrNull("url"),
            file = file,
            meta = json.optJSONObject("meta") ?: JSONObject(),
            targetDeviceId = json.stringOrNull("targetDeviceId"),
            sourceDevice = DeviceRef(
                id = source?.optString("id") ?: "",
                name = source?.optString("name") ?: "Appareil",
                kind = source?.optString("kind") ?: "web",
            ),
            createdAt = json.optString("createdAt"),
            updatedAt = json.optString("updatedAt"),
        )
    }

    fun parsePushList(json: JSONObject): List<PushItem> {
        val result = mutableListOf<PushItem>()
        val array = json.optJSONArray("pushes") ?: JSONArray()
        for (i in 0 until array.length()) {
            array.optJSONObject(i)?.let { result.add(parsePush(it)) }
        }
        return result
    }
}
