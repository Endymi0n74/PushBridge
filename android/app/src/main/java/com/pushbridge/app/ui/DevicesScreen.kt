package com.pushbridge.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pushbridge.app.data.Device
import com.pushbridge.app.ui.theme.AppBorder
import com.pushbridge.app.ui.theme.AppInk
import com.pushbridge.app.ui.theme.AppInkSoft
import com.pushbridge.app.ui.theme.AppMuted
import com.pushbridge.app.ui.theme.BrandDanger
import com.pushbridge.app.ui.theme.BrandIndigo
import com.pushbridge.app.ui.theme.HeaderGradient

@Composable
private fun InfoHint(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    text: String,
    background: Color = Color(0xFFF1F7FF),
    border: Color = Color(0xFFD7E8FF),
    tint: Color = Color(0xFF315A89),
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(background)
            .border(1.dp, border, RoundedCornerShape(18.dp))
            .padding(13.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp).padding(top = 1.dp))
        Spacer(Modifier.width(9.dp))
        Text(text = text, color = tint, fontSize = 12.5.sp, lineHeight = 18.sp)
    }
}

@Composable
private fun DeviceRow(
    device: Device,
    isCurrent: Boolean,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    val avatarBackground = when (device.kind) {
        "android" -> Color(0xFFE7FAF3)
        "firefox" -> Color(0xFFFFF0E8)
        "chrome" -> Color(0xFFE8F0FE)
        else -> Color(0xFFE7F6FF)
    }
    val avatarTint = when (device.kind) {
        "android" -> Color(0xFF059669)
        "firefox" -> Color(0xFFEA580C)
        "chrome" -> Color(0xFF1A73E8)
        else -> Color(0xFF0284C7)
    }
    val avatarIcon = when (device.kind) {
        "android" -> Icons.Rounded.Smartphone
        "firefox" -> Icons.Rounded.Computer
        "chrome" -> Icons.Rounded.Computer
        else -> Icons.Rounded.Public
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(if (isCurrent) Color(0xFFF8F8FF) else Color.White)
            .border(
                width = 1.dp,
                color = if (isCurrent) Color(0xFFD6D8FF) else AppBorder,
                shape = RoundedCornerShape(20.dp),
            )
            .padding(start = 13.dp, end = 8.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(avatarBackground),
            contentAlignment = Alignment.Center,
        ) {
            Icon(avatarIcon, contentDescription = null, tint = avatarTint, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.width(11.dp))
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = device.name,
                    color = AppInk,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (isCurrent) {
                    Spacer(Modifier.width(6.dp))
                    Pill(
                        text = "CET APPAREIL",
                        background = Color(0xFFEEF0FF),
                        foreground = BrandIndigo,
                    )
                }
            }
            Spacer(Modifier.height(3.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (device.online) Color(0xFF10B981) else Color(0xFFC3C9D8)),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = buildString {
                        append(if (device.online) "En ligne" else "Hors ligne")
                        append(" · ")
                        append(kindLabel(device.kind))
                        if (device.kind == "android" &&
                            !device.model.isNullOrBlank() &&
                            device.model != device.name &&
                            !device.model.startsWith(device.name + " ")
                        ) {
                            append(" · ")
                            append(device.model)
                        }
                    },
                    color = AppMuted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.width(4.dp))
        SoftIconButton(
            icon = Icons.Rounded.Edit,
            contentDescription = "Renommer ${device.name}",
            onClick = onRename,
            size = 36.dp,
            iconSize = 17.dp,
        )
        if (!isCurrent) {
            Spacer(Modifier.width(2.dp))
            SoftIconButton(
                icon = Icons.Rounded.Delete,
                contentDescription = "Retirer ${device.name}",
                onClick = onDelete,
                tint = BrandDanger,
                background = Color(0xFFFFF1F2),
                size = 36.dp,
                iconSize = 17.dp,
            )
        }
    }
}

@Composable
fun DevicesScreen(viewModel: MainViewModel) {
    val devices by viewModel.devices.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val myDeviceId = session?.device?.id

    var renameTarget by remember { mutableStateOf<Device?>(null) }
    var renameText by remember { mutableStateOf("") }
    var deleteTarget by remember { mutableStateOf<Device?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item(key = "server") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(HeaderGradient)
                    .padding(start = 16.dp, end = 10.dp, top = 15.dp, bottom = 15.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "VOTRE SERVEUR PUSHBRIDGE",
                        color = Color(0xFFC7D2FE),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.8.sp,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = session?.serverUrl ?: "",
                        color = Color.White,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.width(8.dp))
                SoftIconButton(
                    icon = Icons.Rounded.ContentCopy,
                    contentDescription = "Copier l’adresse du serveur",
                    onClick = {
                        viewModel.copyToClipboard("Serveur PushBridge", session?.serverUrl.orEmpty())
                    },
                    tint = Color(0xFFE0E7FF),
                    background = Color.White.copy(alpha = 0.12f),
                    size = 40.dp,
                    iconSize = 18.dp,
                )
            }
        }

        item(key = "devices-title") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 6.dp, start = 2.dp, end = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Mes appareils",
                        color = AppInk,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.2).sp,
                    )
                    Text(
                        text = "${devices.size} appareil${if (devices.size > 1) "s" else ""} sur ce compte",
                        color = AppMuted,
                        fontSize = 12.5.sp,
                    )
                }
                Pill(
                    text = "${devices.count { it.online }} en ligne",
                    background = Color(0xFFE7FAF3),
                    foreground = Color(0xFF047857),
                )
            }
        }

        items(devices, key = { it.id }) { device ->
            val isCurrent = device.current || device.id == myDeviceId
            DeviceRow(
                device = device,
                isCurrent = isCurrent,
                onRename = {
                    renameTarget = device
                    renameText = device.name
                },
                onDelete = { deleteTarget = device },
            )
        }

        item(key = "hint-add") {
            Spacer(Modifier.height(2.dp))
            InfoHint(
                icon = Icons.Rounded.Smartphone,
                text = "Pour ajouter un téléphone, ouvrez l’application PushBridge sur Android puis connectez-vous avec le même serveur et le même compte.",
            )
        }
        item(key = "hint-security") {
            InfoHint(
                icon = Icons.Rounded.Shield,
                text = "Vos données passent uniquement par votre serveur. Utilisez HTTPS pour y accéder hors de votre réseau local.",
            )
        }
    }

    val target = renameTarget
    if (target != null) {
        AlertDialog(
            onDismissRequest = { renameTarget = null },
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = { Text("Renommer l’appareil", fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = renameText,
                    onValueChange = { renameText = it.take(80) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Nom de l’appareil") },
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = BrandIndigo,
                        unfocusedBorderColor = AppBorder,
                        cursorColor = BrandIndigo,
                    ),
                )
            },
            confirmButton = {
                TextButton(
                    enabled = renameText.isNotBlank(),
                    onClick = {
                        val clean = renameText.trim()
                        renameTarget = null
                        if (target.id == myDeviceId) {
                            viewModel.renameCurrentDevice(clean)
                        } else {
                            viewModel.renameDevice(target.id, clean)
                        }
                    },
                ) {
                    Text("Renommer", fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { renameTarget = null }) {
                    Text("Annuler", color = AppInkSoft, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }

    val toDelete = deleteTarget
    if (toDelete != null) {
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = { Text("Retirer cet appareil ?", fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    text = "« ${toDelete.name} » sera déconnecté et ne recevra plus aucun envoi. Vous pourrez le reconnecter avec le même compte.",
                    color = AppMuted,
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val id = toDelete.id
                        deleteTarget = null
                        viewModel.deleteDevice(id)
                    },
                ) {
                    Text("Retirer", color = BrandDanger, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { deleteTarget = null }) {
                    Text("Annuler", color = AppInkSoft, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }
}
