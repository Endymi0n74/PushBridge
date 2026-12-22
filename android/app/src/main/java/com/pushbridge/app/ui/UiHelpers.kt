package com.pushbridge.app.ui

import android.net.Uri
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import com.pushbridge.app.data.ConnectionStatus
import com.pushbridge.app.data.PushItem
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

data class TypeStyle(val background: Color, val foreground: Color)

fun connectionLabel(status: ConnectionStatus): String = when (status) {
    ConnectionStatus.CONNECTED -> "Connecté"
    ConnectionStatus.CONNECTING -> "Connexion…"
    ConnectionStatus.OFFLINE -> "Hors ligne — reconnexion en cours"
    ConnectionStatus.DISCONNECTED -> "Déconnecté"
}

fun connectionColor(status: ConnectionStatus): Color = when (status) {
    ConnectionStatus.CONNECTED -> Color(0xFF34D399)
    ConnectionStatus.CONNECTING -> Color(0xFFFBBF24)
    ConnectionStatus.OFFLINE -> Color(0xFFFB7185)
    ConnectionStatus.DISCONNECTED -> Color(0xFF94A3B8)
}

fun kindLabel(kind: String): String = when (kind) {
    "android" -> "Android"
    "firefox" -> "Firefox"
    "chrome" -> "Chrome / Edge"
    else -> "Web"
}

fun pushTypeLabel(push: PushItem): String = when (push.type) {
    "note" -> "Note"
    "link" -> "Lien"
    "clipboard" -> "Presse-papiers"
    "file" -> "Fichier"
    "notification" -> if (push.appName.isNotBlank()) "Notification · ${push.appName}" else "Notification"
    "sms" -> if (push.smsDirection == "in") "SMS reçu" else "SMS envoyé"
    else -> "Envoi"
}

fun pushTypeIcon(type: String): ImageVector = when (type) {
    "note" -> Icons.Rounded.Edit
    "link" -> Icons.Rounded.Link
    "clipboard" -> Icons.Rounded.ContentPaste
    "file" -> Icons.Rounded.InsertDriveFile
    "notification" -> Icons.Rounded.Notifications
    "sms" -> Icons.Rounded.Sms
    else -> Icons.Rounded.Edit
}

fun pushTypeStyle(type: String): TypeStyle = when (type) {
    "note" -> TypeStyle(Color(0xFFEEF0FF), Color(0xFF4F46E5))
    "link" -> TypeStyle(Color(0xFFE7F6FF), Color(0xFF0284C7))
    "clipboard" -> TypeStyle(Color(0xFFFFF4E0), Color(0xFFD97706))
    "file" -> TypeStyle(Color(0xFFE7FAF3), Color(0xFF059669))
    "notification" -> TypeStyle(Color(0xFFF3ECFF), Color(0xFF7C3AED))
    "sms" -> TypeStyle(Color(0xFFE6FAFB), Color(0xFF0891B2))
    else -> TypeStyle(Color(0xFFEEF0FF), Color(0xFF4F46E5))
}

fun fileIconFor(mime: String): ImageVector {
    val type = mime.lowercase(Locale.ROOT)
    return when {
        type.startsWith("image/") -> Icons.Rounded.Image
        type.contains("pdf") -> Icons.Rounded.PictureAsPdf
        else -> Icons.Rounded.InsertDriveFile
    }
}

fun isHttpUrl(value: String?): Boolean {
    if (value.isNullOrBlank()) return false
    return try {
        val uri = Uri.parse(value)
        (uri.scheme == "http" || uri.scheme == "https") && !uri.host.isNullOrBlank()
    } catch (_: Exception) {
        false
    }
}

fun displayUrl(url: String?): String {
    if (url.isNullOrBlank()) return ""
    return url.replace(Regex("^https?://", RegexOption.IGNORE_CASE), "").trimEnd('/')
}

fun hostOf(url: String?): String {
    if (url.isNullOrBlank()) return ""
    return try {
        Uri.parse(url).host?.removePrefix("www.") ?: url
    } catch (_: Exception) {
        url
    }
}

fun formatFileSize(bytes: Long): String {
    if (bytes <= 0) return "Taille inconnue"
    if (bytes < 1024) return "$bytes o"
    val kb = bytes / 1024.0
    if (kb < 1024) return String.format(Locale.FRENCH, "%.1f Ko", kb)
    val mb = kb / 1024.0
    if (mb < 1024) return String.format(Locale.FRENCH, "%.1f Mo", mb)
    return String.format(Locale.FRENCH, "%.1f Go", mb / 1024.0)
}

private fun parseInstantSafe(iso: String?): Instant {
    return try {
        if (iso.isNullOrBlank()) Instant.now() else Instant.parse(iso)
    } catch (_: Exception) {
        Instant.now()
    }
}

fun formatPushTime(iso: String?): String {
    return try {
        val zone = ZoneId.systemDefault()
        val dateTime = parseInstantSafe(iso).atZone(zone)
        val today = LocalDate.now(zone)
        val time = dateTime.format(DateTimeFormatter.ofPattern("HH:mm", Locale.FRENCH))
        when (dateTime.toLocalDate()) {
            today -> time
            today.minusDays(1) -> "Hier $time"
            else -> {
                val pattern = if (dateTime.year == today.year) "d MMM HH:mm" else "d MMM yyyy HH:mm"
                dateTime.format(DateTimeFormatter.ofPattern(pattern, Locale.FRENCH))
            }
        }
    } catch (_: Exception) {
        ""
    }
}

fun dayKey(iso: String?): String {
    return try {
        parseInstantSafe(iso).atZone(ZoneId.systemDefault()).toLocalDate().toString()
    } catch (_: Exception) {
        LocalDate.now().toString()
    }
}

fun formatDayLabel(iso: String?): String {
    return try {
        val zone = ZoneId.systemDefault()
        val date = parseInstantSafe(iso).atZone(zone).toLocalDate()
        val today = LocalDate.now(zone)
        when (date) {
            today -> "Aujourd’hui"
            today.minusDays(1) -> "Hier"
            else -> {
                val pattern = if (date.year == today.year) "d MMMM" else "d MMMM yyyy"
                date.format(DateTimeFormatter.ofPattern(pattern, Locale.FRENCH))
                    .replaceFirstChar { it.uppercase() }
            }
        }
    } catch (_: Exception) {
        ""
    }
}

fun avatarColorFor(address: String): Color {
    val palette = listOf(
        Color(0xFF6366F1),
        Color(0xFF0891B2),
        Color(0xFF059669),
        Color(0xFFD97706),
        Color(0xFFE11D48),
    )
    var hash = 0
    for (char in address) hash = (hash * 31 + char.code) % 9973
    return palette[hash % palette.size]
}

fun initialsFor(address: String): String {
    val value = address.trim()
    if (value.isEmpty()) return "?"
    if (value.matches(Regex("^\\+?[\\d\\s().-]+$"))) {
        val digits = value.filter { it.isDigit() }
        return digits.takeLast(2).ifEmpty { "#" }
    }
    val words = value.split(Regex("\\s+")).filter { it.isNotBlank() }
    return if (words.size == 1) {
        words[0].take(2).uppercase(Locale.FRENCH)
    } else {
        (words.first().take(1) + words.last().take(1)).uppercase(Locale.FRENCH)
    }
}
