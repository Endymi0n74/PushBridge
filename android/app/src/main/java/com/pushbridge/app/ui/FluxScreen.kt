package com.pushbridge.app.ui

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pushbridge.app.data.ConnectionStatus
import com.pushbridge.app.data.Device
import com.pushbridge.app.data.PushItem
import com.pushbridge.app.ui.theme.AppBorder
import com.pushbridge.app.ui.theme.AppInk
import com.pushbridge.app.ui.theme.AppInkSoft
import com.pushbridge.app.ui.theme.AppMuted
import com.pushbridge.app.ui.theme.AppMutedLight
import com.pushbridge.app.ui.theme.BrandDanger
import com.pushbridge.app.ui.theme.BrandGradient
import com.pushbridge.app.ui.theme.BrandIndigo
import kotlinx.coroutines.delay

private sealed interface FeedEntry {
    data class Day(val label: String) : FeedEntry
    data class Item(val push: PushItem) : FeedEntry
}

@Composable
private fun TargetSelector(
    devices: List<Device>,
    selectedId: String?,
    enabled: Boolean,
    onSelect: (String?) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val selected = devices.firstOrNull { it.id == selectedId }
    val label = selected?.name ?: "Tous mes appareils"

    Box(modifier = Modifier.widthIn(max = 150.dp)) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFFF3F5FB))
                .clickable(enabled = enabled, role = Role.Button) { expanded = true }
                .padding(horizontal = 8.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                color = AppInkSoft,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Icon(
                imageVector = Icons.Rounded.ArrowDropDown,
                contentDescription = "Choisir le destinataire",
                tint = AppMuted,
                modifier = Modifier.size(16.dp),
            )
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            DropdownMenuItem(
                text = { Text("Tous mes appareils", fontWeight = FontWeight.SemiBold) },
                leadingIcon = { Icon(Icons.Rounded.Devices, contentDescription = null) },
                onClick = {
                    expanded = false
                    onSelect(null)
                },
            )
            devices.forEach { device ->
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(device.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                text = if (device.online) "En ligne" else "Hors ligne",
                                color = if (device.online) Color(0xFF059669) else AppMuted,
                                fontSize = 11.sp,
                            )
                        }
                    },
                    leadingIcon = {
                        Icon(
                            imageVector = when (device.kind) {
                                "android" -> Icons.Rounded.Smartphone
                                "firefox" -> Icons.Rounded.Computer
                                "chrome" -> Icons.Rounded.Computer
                                else -> Icons.Rounded.Public
                            },
                            contentDescription = null,
                        )
                    },
                    onClick = {
                        expanded = false
                        onSelect(device.id)
                    },
                )
            }
        }
    }
}

@Composable
private fun ComposerCard(
    composer: ComposerState,
    otherDevices: List<Device>,
    onTextChange: (String) -> Unit,
    onSelectTarget: (String?) -> Unit,
    onPickFile: () -> Unit,
    onPaste: () -> Unit,
    onClearFile: () -> Unit,
    onSend: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(Color.White)
            .border(1.dp, AppBorder, RoundedCornerShape(22.dp))
            .padding(14.dp),
    ) {
        OutlinedTextField(
            value = composer.text,
            onValueChange = onTextChange,
            modifier = Modifier.fillMaxWidth(),
            placeholder = {
                Text(
                    text = "Écrire une note ou coller un lien…",
                    color = AppMuted.copy(alpha = 0.8f),
                    fontSize = 14.5.sp,
                )
            },
            minLines = 2,
            maxLines = 5,
            enabled = !composer.sending,
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = BrandIndigo.copy(alpha = 0.65f),
                unfocusedBorderColor = AppBorder,
                disabledBorderColor = AppBorder,
                focusedContainerColor = Color(0xFFFAFBFE),
                unfocusedContainerColor = Color(0xFFFAFBFE),
                disabledContainerColor = Color(0xFFF6F7FB),
                cursorColor = BrandIndigo,
                focusedTextColor = AppInk,
                unfocusedTextColor = AppInk,
                disabledTextColor = AppInkSoft,
            ),
        )

        val file = composer.file
        if (file != null) {
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xFFF3F4FF))
                    .border(1.dp, Color(0xFFDDE0FF), RoundedCornerShape(14.dp))
                    .padding(start = 10.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Rounded.InsertDriveFile,
                    contentDescription = null,
                    tint = BrandIndigo,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = file.name,
                        color = Color(0xFF3730A3),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = formatFileSize(file.size),
                        color = AppMuted,
                        fontSize = 11.sp,
                    )
                }
                IconButton(
                    onClick = onClearFile,
                    enabled = !composer.sending,
                    modifier = Modifier.size(32.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Retirer le fichier",
                        tint = BrandIndigo,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SoftIconButton(
                icon = Icons.Rounded.AttachFile,
                contentDescription = "Joindre un fichier",
                onClick = onPickFile,
                enabled = !composer.sending,
                size = 42.dp,
                iconSize = 20.dp,
            )
            Spacer(Modifier.width(7.dp))
            SoftIconButton(
                icon = Icons.Rounded.ContentPaste,
                contentDescription = "Coller le presse-papiers",
                onClick = onPaste,
                enabled = !composer.sending,
                size = 42.dp,
                iconSize = 20.dp,
            )
            Spacer(Modifier.weight(1f))
            TargetSelector(
                devices = otherDevices,
                selectedId = composer.targetDeviceId,
                enabled = !composer.sending,
                onSelect = onSelectTarget,
            )
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(BrandGradient)
                    .clickable(enabled = !composer.sending, role = Role.Button, onClick = onSend),
                contentAlignment = Alignment.Center,
            ) {
                if (composer.sending) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        color = Color.White,
                        strokeWidth = 2.2.dp,
                    )
                } else {
                    Icon(
                        imageVector = if (file != null) Icons.Rounded.AttachFile else Icons.Rounded.Send,
                        contentDescription = "Envoyer",
                        tint = Color.White,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun EmptyFeed(onPickFile: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = 18.dp, bottom = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(modifier = Modifier.size(112.dp), contentAlignment = Alignment.Center) {
            Box(
                modifier = Modifier
                    .size(112.dp)
                    .clip(CircleShape)
                    .background(BrandIndigo.copy(alpha = 0.07f)),
            )
            Box(
                modifier = Modifier
                    .size(78.dp)
                    .clip(CircleShape)
                    .background(Color.White)
                    .border(1.dp, AppBorder, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Send,
                    contentDescription = null,
                    tint = BrandIndigo,
                    modifier = Modifier.size(34.dp),
                )
            }
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 6.dp, end = 4.dp)
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(0xFFE7F6FF)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Link, contentDescription = null, tint = Color(0xFF0284C7), modifier = Modifier.size(17.dp))
            }
            Box(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(bottom = 6.dp, start = 4.dp)
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(0xFFF3ECFF)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Notifications, contentDescription = null, tint = Color(0xFF7C3AED), modifier = Modifier.size(17.dp))
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = "Aucun envoi pour l’instant",
            color = AppInkSoft,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(5.dp))
        Text(
            text = "Envoyez une note, un lien, un fichier ou votre presse-papiers depuis cet appareil ou depuis votre ordinateur.",
            color = AppMuted,
            fontSize = 13.sp,
            lineHeight = 19.sp,
            modifier = Modifier.padding(horizontal = 22.dp),
        )
        Spacer(Modifier.height(14.dp))
        TextButton(onClick = onPickFile) {
            Icon(Icons.Rounded.AttachFile, contentDescription = null, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
            Text("Envoyer un fichier", fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun DayLabel(text: String) {
    Text(
        text = text.uppercase(),
        color = Color(0xFF8A91A6),
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.7.sp,
        modifier = Modifier.padding(start = 4.dp, top = 4.dp, bottom = 2.dp),
    )
}

@Composable
private fun MiniAction(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, AppBorder, RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = AppInkSoft, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(5.dp))
        Text(label, color = AppInkSoft, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun PushCard(
    push: PushItem,
    highlighted: Boolean,
    onDelete: () -> Unit,
    onCopy: (String, String) -> Unit,
    onOpenLink: (String) -> Unit,
    onDownload: (PushItem) -> Unit,
) {
    val style = pushTypeStyle(push.type)
    val cardBackground = if (highlighted) Color(0xFFF6F6FF) else Color.White
    val borderColor = if (highlighted) BrandIndigo else AppBorder
    val borderWidth = if (highlighted) 1.5.dp else 1.dp

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(cardBackground)
            .border(borderWidth, borderColor, RoundedCornerShape(20.dp))
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(style.background),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = pushTypeIcon(push.type),
                    contentDescription = null,
                    tint = style.foreground,
                    modifier = Modifier.size(19.dp),
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = push.sourceDevice.name.ifBlank { "Appareil" },
                    color = AppInkSoft,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(1.dp))
                Text(
                    text = "${pushTypeLabel(push)} · ${formatPushTime(push.createdAt)}",
                    color = AppMuted,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(34.dp)) {
                Icon(
                    imageVector = Icons.Rounded.Delete,
                    contentDescription = "Supprimer cet envoi",
                    tint = AppMutedLight,
                    modifier = Modifier.size(19.dp),
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        when (push.type) {
            "link" -> {
                val url = push.url.orEmpty()
                Text(
                    text = push.title.ifBlank { hostOf(url).ifBlank { "Lien" } },
                    color = AppInk,
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 21.sp,
                )
                if (push.body.isNotBlank()) {
                    Spacer(Modifier.height(5.dp))
                    Text(
                        text = push.body,
                        color = Color(0xFF2F3648),
                        fontSize = 14.sp,
                        lineHeight = 20.sp,
                        maxLines = 6,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.height(9.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(13.dp))
                        .background(Color(0xFFF6F8FF))
                        .border(1.dp, Color(0xFFE2E7FA), RoundedCornerShape(13.dp))
                        .clickable(enabled = isHttpUrl(url), role = Role.Button) { if (isHttpUrl(url)) onOpenLink(url) }
                        .padding(horizontal = 11.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.Link, contentDescription = null, tint = BrandIndigo, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = displayUrl(url),
                        color = Color(0xFF3F46C9),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(6.dp))
                    Icon(Icons.Rounded.OpenInNew, contentDescription = null, tint = BrandIndigo, modifier = Modifier.size(16.dp))
                }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    if (isHttpUrl(url)) {
                        MiniAction(Icons.Rounded.OpenInNew, "Ouvrir") { onOpenLink(url) }
                    }
                    if (url.isNotBlank()) {
                        MiniAction(Icons.Rounded.ContentCopy, "Copier le lien") { onCopy("Lien PushBridge", url) }
                    }
                }
            }

            "clipboard" -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0xFFFAF7FF))
                        .border(1.dp, Color(0xFFD9D2F8), RoundedCornerShape(14.dp))
                        .padding(12.dp),
                ) {
                    Text(
                        text = push.body,
                        color = Color(0xFF2F3648),
                        fontSize = 13.5.sp,
                        lineHeight = 20.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 8,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.height(10.dp))
                MiniAction(Icons.Rounded.ContentCopy, "Copier") { onCopy("Presse-papiers", push.body) }
            }

            "file" -> {
                val file = push.file
                if (file == null) {
                    Text("Fichier indisponible.", color = AppMuted, fontSize = 14.sp)
                } else {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color(0xFFF8FAFC))
                            .border(1.dp, Color(0xFFE6EDF2), RoundedCornerShape(14.dp))
                            .padding(11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(42.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Brush.linearGradient(listOf(Color(0xFFE8FBF5), Color(0xFFD6F5FF)))),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = fileIconFor(file.mime),
                                contentDescription = null,
                                tint = Color(0xFF0E7490),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                        Spacer(Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = file.name,
                                color = AppInk,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = "${formatFileSize(file.size)} · ${file.mime.substringBefore(';')}",
                                color = AppMuted,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(11.dp))
                                .background(AppInk)
                                .clickable(role = Role.Button) { onDownload(push) }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Download, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Télécharger", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            "notification" -> {
                if (push.appName.isNotBlank()) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(Color(0xFFF3ECFF))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Notifications, contentDescription = null, tint = Color(0xFF6D28D9), modifier = Modifier.size(12.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(push.appName, color = Color(0xFF6D28D9), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Spacer(Modifier.height(7.dp))
                }
                if (push.title.isNotBlank()) {
                    Text(
                        text = push.title,
                        color = AppInk,
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        lineHeight = 21.sp,
                    )
                }
                if (push.body.isNotBlank()) {
                    if (push.title.isNotBlank()) Spacer(Modifier.height(4.dp))
                    Text(
                        text = push.body,
                        color = Color(0xFF2F3648),
                        fontSize = 14.sp,
                        lineHeight = 20.sp,
                        maxLines = 8,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                val copyText = listOf(push.title, push.body).filter { it.isNotBlank() }.joinToString("\n")
                if (copyText.isNotBlank()) {
                    Spacer(Modifier.height(10.dp))
                    MiniAction(Icons.Rounded.ContentCopy, "Copier") { onCopy("Notification", copyText) }
                }
            }

            "sms" -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0xFFF2FBFC))
                        .border(1.dp, Color(0xFFCFF1F5), RoundedCornerShape(14.dp))
                        .padding(12.dp),
                ) {
                    if (push.title.isNotBlank()) {
                        Text(
                            text = push.title,
                            color = Color(0xFF0E7490),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(3.dp))
                    }
                    Text(
                        text = push.body,
                        color = Color(0xFF2F3648),
                        fontSize = 14.sp,
                        lineHeight = 20.sp,
                        maxLines = 8,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.height(10.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (push.smsDirection == "out") {
                        val (label, bg, fg) = when (push.smsStatus) {
                            "pending" -> Triple("En attente du téléphone", Color(0xFFFEF3C7), Color(0xFF92400E))
                            "failed" -> Triple("Échec de l’envoi", Color(0xFFFFE4E6), Color(0xFF9F1239))
                            else -> Triple("Envoyé", Color(0xFFD1FAE5), Color(0xFF065F46))
                        }
                        Pill(text = label, background = bg, foreground = fg)
                        val smsError = push.smsError
                        if (push.smsStatus == "failed" && !smsError.isNullOrBlank()) {
                            Text(
                                text = smsError,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    MiniAction(Icons.Rounded.ContentCopy, "Copier") { onCopy("SMS", push.body) }
                }
            }

            else -> {
                if (push.title.isNotBlank()) {
                    Text(
                        text = push.title,
                        color = AppInk,
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        lineHeight = 21.sp,
                    )
                    Spacer(Modifier.height(4.dp))
                }
                Text(
                    text = push.body,
                    color = Color(0xFF2F3648),
                    fontSize = 14.5.sp,
                    lineHeight = 21.sp,
                    maxLines = 12,
                    overflow = TextOverflow.Ellipsis,
                )
                if (push.body.isNotBlank()) {
                    Spacer(Modifier.height(10.dp))
                    MiniAction(Icons.Rounded.ContentCopy, "Copier") { onCopy("Note", push.body) }
                }
            }
        }
    }
}

@Composable
fun FluxScreen(viewModel: MainViewModel) {
    val pushes by viewModel.pushes.collectAsStateWithLifecycle()
    val devices by viewModel.devices.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val connection by viewModel.connection.collectAsStateWithLifecycle()
    val composer by viewModel.composer.collectAsStateWithLifecycle()
    val highlightPushId by viewModel.highlightPushId.collectAsStateWithLifecycle()
    val pendingDelete = remember { mutableStateOf<PushItem?>(null) }

    val context = LocalContext.current
    val listState = rememberLazyListState()
    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        viewModel.onFilePicked(uri)
    }

    val myDeviceId = session?.device?.id
    val otherDevices = remember(devices, myDeviceId) {
        devices.filter { it.id != myDeviceId }
    }

    // Les réponses envoyées depuis le PC servent seulement à répondre à la
    // notification d’origine : elles n’apparaissent pas comme cartes dans le flux.
    val visiblePushes = remember(pushes) { pushes.filter { it.type != "reply" } }
    val entries = remember(visiblePushes) {
        buildList<FeedEntry> {
            var lastDay: String? = null
            for (push in visiblePushes) {
                val key = dayKey(push.createdAt)
                if (key != lastDay) {
                    add(FeedEntry.Day(formatDayLabel(push.createdAt)))
                    lastDay = key
                }
                add(FeedEntry.Item(push))
            }
        }
    }

    val offline = connection == ConnectionStatus.OFFLINE
    val baseListIndex = if (offline) 2 else 1

    LaunchedEffect(highlightPushId, entries) {
        val target = highlightPushId ?: return@LaunchedEffect
        val entryIndex = entries.indexOfFirst { it is FeedEntry.Item && it.push.id == target }
        if (entryIndex >= 0) {
            val targetListIndex = baseListIndex + (entryIndex - 1).coerceAtLeast(0)
            listState.animateScrollToItem(targetListIndex.coerceAtLeast(0))
        }
    }
    LaunchedEffect(highlightPushId) {
        if (highlightPushId != null) {
            delay(3500)
            viewModel.clearHighlight()
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item(key = "composer") {
            ComposerCard(
                composer = composer,
                otherDevices = otherDevices,
                onTextChange = viewModel::updateComposerText,
                onSelectTarget = viewModel::setTargetDevice,
                onPickFile = { filePicker.launch(arrayOf("*/*")) },
                onPaste = viewModel::pasteClipboard,
                onClearFile = viewModel::clearPendingFile,
                onSend = viewModel::sendComposer,
            )
        }

        if (offline) {
            item(key = "offline-banner") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color(0xFFFFFBEB))
                        .border(1.dp, Color(0xFFFDE68A), RoundedCornerShape(16.dp))
                        .padding(horizontal = 12.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Rounded.CloudOff, contentDescription = null, tint = Color(0xFF92400E), modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "Hors ligne — reconnexion automatique en cours…",
                        color = Color(0xFF92400E),
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        if (entries.isEmpty()) {
            item(key = "empty") {
                EmptyFeed(onPickFile = { filePicker.launch(arrayOf("*/*")) })
            }
        } else {
            items(entries) { entry ->
                when (entry) {
                    is FeedEntry.Day -> DayLabel(entry.label)
                    is FeedEntry.Item -> {
                        val push = entry.push
                        PushCard(
                            push = push,
                            highlighted = highlightPushId == push.id,
                            onDelete = { pendingDelete.value = push },
                            onCopy = { label, text -> viewModel.copyToClipboard(label, text) },
                            onOpenLink = { url ->
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                } catch (_: Exception) {
                                    Toast.makeText(context, "Impossible d’ouvrir ce lien.", Toast.LENGTH_SHORT).show()
                                }
                            },
                            onDownload = { viewModel.downloadFile(it) },
                        )
                    }
                }
            }
        }
    }

    val toDelete = pendingDelete.value
    if (toDelete != null) {
        AlertDialog(
            onDismissRequest = { pendingDelete.value = null },
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = { Text("Supprimer cet envoi ?", fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    text = "Il sera retiré de tous vos appareils.",
                    color = AppMuted,
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        pendingDelete.value = null
                        viewModel.deletePush(toDelete.id)
                    },
                ) {
                    Text("Supprimer", color = Color(0xFFBE123C), fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete.value = null }) {
                    Text("Annuler", color = AppInkSoft, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }
}
