package com.pushbridge.app.ui

import android.Manifest
import android.graphics.Bitmap
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.graphics.drawable.toBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pushbridge.app.BuildConfig
import com.pushbridge.app.service.MirrorAppInfo
import com.pushbridge.app.service.MirrorFilter
import com.pushbridge.app.service.loadMirrorApps
import com.pushbridge.app.ui.theme.AppBorder
import com.pushbridge.app.ui.theme.AppBorderStrong
import com.pushbridge.app.ui.theme.AppDanger
import com.pushbridge.app.ui.theme.AppInk
import com.pushbridge.app.ui.theme.AppInkSoft
import com.pushbridge.app.ui.theme.AppMuted
import com.pushbridge.app.ui.theme.BrandIndigo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
private fun PermissionRow(
    icon: ImageVector,
    iconTint: Color,
    iconBackground: Color,
    title: String,
    description: String,
    granted: Boolean,
    grantedLabel: String,
    deniedLabel: String,
    actionLabel: String,
    onAction: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth().padding(14.dp)) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(iconBackground),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(11.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    color = AppInk,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = description,
                    color = AppMuted,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (granted) Color(0xFFE7FAF3) else Color(0xFFFFFBEB))
                    .padding(horizontal = 9.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = if (granted) Icons.Rounded.CheckCircle else Icons.Rounded.ErrorOutline,
                    contentDescription = null,
                    tint = if (granted) Color(0xFF047857) else Color(0xFFB45309),
                    modifier = Modifier.size(14.dp),
                )
                Spacer(Modifier.width(5.dp))
                Text(
                    text = if (granted) grantedLabel else deniedLabel,
                    color = if (granted) Color(0xFF047857) else Color(0xFFB45309),
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Spacer(Modifier.weight(1f))
            if (!granted) {
                TextButton(onClick = onAction) {
                    Text(actionLabel, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
private fun NotificationAccessRow(
    issue: NotificationAccessIssue,
    reactivating: Boolean,
    onReactivate: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val active = issue == NotificationAccessIssue.NONE
    val interrupted = issue == NotificationAccessIssue.INTERRUPTED
    Column(modifier = Modifier.fillMaxWidth().padding(14.dp)) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(if (active) Color(0xFFF3ECFF) else Color(0xFFFFF4E0)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (active) Icons.Rounded.Notifications else Icons.Rounded.NotificationsOff,
                    contentDescription = null,
                    tint = if (active) Color(0xFF7C3AED) else Color(0xFFB45309),
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(Modifier.width(11.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Accès aux notifications",
                    color = AppInk,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = notificationAccessMessage(issue),
                    color = AppMuted,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(999.dp))
                .background(if (active) Color(0xFFE7FAF3) else Color(0xFFFFFBEB))
                .padding(horizontal = 9.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = if (active) Icons.Rounded.CheckCircle else Icons.Rounded.ErrorOutline,
                contentDescription = null,
                tint = if (active) Color(0xFF047857) else Color(0xFFB45309),
                modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = notificationAccessStatusLabel(issue),
                color = if (active) Color(0xFF047857) else Color(0xFFB45309),
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        if (!active) {
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextButton(onClick = onOpenSettings, enabled = !reactivating) {
                    Text(
                        text = "Ouvrir les réglages",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                    )
                }
                if (interrupted) {
                    Spacer(Modifier.width(4.dp))
                    ReactivateAccessButton(
                        reactivating = reactivating,
                        onClick = onReactivate,
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsSectionLabel(text: String) {
    Text(
        text = text,
        color = AppMuted,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.8.sp,
        modifier = Modifier.padding(start = 4.dp, top = 4.dp, bottom = 1.dp),
    )
}

@Composable
private fun AccountInfoRow(
    icon: ImageVector,
    title: String,
    value: String,
    monospace: Boolean = false,
    onCopy: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(Color(0xFFF1F3FA)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = AppInkSoft, modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = AppMuted, fontSize = 11.5.sp)
            Spacer(Modifier.height(1.dp))
            Text(
                text = value,
                color = AppInk,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = if (monospace) FontFamily.Monospace else FontFamily.Default,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (onCopy != null) {
            Spacer(Modifier.width(6.dp))
            SoftIconButton(
                icon = Icons.Rounded.ContentCopy,
                contentDescription = "Copier",
                onClick = onCopy,
                size = 36.dp,
                iconSize = 16.dp,
            )
        }
    }
}

private fun mirrorSummaryLabel(all: Boolean, count: Int): String = when {
    all -> "Toutes"
    count == 0 -> "Aucune"
    count == 1 -> "1 application"
    else -> "$count applications"
}

@Composable
private fun rememberAppIcon(packageName: String): ImageBitmap? {
    val context = LocalContext.current
    val icon by produceState<ImageBitmap?>(initialValue = null, packageName) {
        value = withContext(Dispatchers.IO) {
            try {
                context.packageManager.getApplicationIcon(packageName)
                    .toBitmap(width = 96, height = 96, config = Bitmap.Config.ARGB_8888)
                    .asImageBitmap()
            } catch (_: Exception) {
                null
            }
        }
    }
    return icon
}

@Composable
private fun MirrorAppRow(
    app: MirrorAppInfo,
    checked: Boolean,
    onToggle: () -> Unit,
) {
    val icon = rememberAppIcon(app.packageName)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White)
            .border(1.dp, if (checked) Color(0xFFC7D2FE) else AppBorder, RoundedCornerShape(16.dp))
            .clickable(role = Role.Checkbox, onClick = onToggle)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(Color(0xFFF1F3FA)),
            contentAlignment = Alignment.Center,
        ) {
            if (icon != null) {
                Image(
                    bitmap = icon!!,
                    contentDescription = null,
                    modifier = Modifier.size(38.dp),
                    contentScale = ContentScale.Crop,
                )
            } else {
                Text(
                    text = app.label.take(1).uppercase(),
                    color = AppInkSoft,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = app.label,
                color = AppInk,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = app.packageName,
                color = AppMuted,
                fontSize = 10.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Checkbox(
            checked = checked,
            onCheckedChange = { onToggle() },
            colors = CheckboxDefaults.colors(
                checkedColor = BrandIndigo,
                uncheckedColor = AppBorderStrong,
                checkmarkColor = Color.White,
            ),
        )
    }
}

@Composable
private fun MirrorAppsDialog(
    onDismiss: () -> Unit,
    onChanged: (all: Boolean, count: Int) -> Unit,
    onFilterChanged: () -> Unit,
) {
    val context = LocalContext.current
    var apps by remember { mutableStateOf<List<MirrorAppInfo>?>(null) }
    var pendingSelectAll by remember { mutableStateOf(false) }
    var allMode by remember { mutableStateOf(MirrorFilter.getMode() == MirrorFilter.MODE_ALL) }
    var selected by remember { mutableStateOf(MirrorFilter.selectedPackages()) }
    var query by remember { mutableStateOf("") }

    fun applySelection(next: Set<String>) {
        selected = next
        allMode = false
        MirrorFilter.setSelected(next)
        onChanged(false, next.size)
        onFilterChanged()
    }

    fun applyAll() {
        allMode = true
        MirrorFilter.setModeAll()
        onChanged(true, selected.size)
    }

    fun toggleAll() {
        if (!allMode) {
            applyAll()
            return
        }
        // En quittant « Toutes les applications », on coche tout par défaut :
        // l’utilisateur décoche ensuite uniquement les applications à retirer du PC.
        if (apps == null) {
            pendingSelectAll = true
            return
        }
        applySelection(apps.orEmpty().map { it.packageName }.toSet())
    }

    LaunchedEffect(Unit) {
        val loaded = withContext(Dispatchers.IO) { loadMirrorApps(context) }
        apps = loaded
        if (pendingSelectAll) {
            pendingSelectAll = false
            applySelection(loaded.map { it.packageName }.toSet())
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFFF7F8FC)) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .imePadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 6.dp, end = 8.dp, top = 4.dp, bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Retour", tint = AppInk)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Applications relayées",
                            color = AppInk,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = mirrorSummaryLabel(allMode, selected.size),
                            color = AppMuted,
                            fontSize = 12.sp,
                        )
                    }
                    TextButton(onClick = onDismiss) {
                        Text("Terminé", color = BrandIndigo, fontWeight = FontWeight.SemiBold)
                    }
                }

                Spacer(Modifier.height(8.dp))

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(Color.White)
                        .border(1.dp, AppBorder, RoundedCornerShape(18.dp))
                        .clickable(role = Role.Switch) { toggleAll() }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Toutes les applications",
                            color = AppInk,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = if (allMode) {
                                "Chaque notification est relayée vers votre ordinateur."
                            } else {
                                "Seules les applications cochées sont relayées."
                            },
                            color = AppMuted,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Switch(
                        checked = allMode,
                        onCheckedChange = { toggleAll() },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = Color.White,
                            checkedTrackColor = BrandIndigo,
                            checkedBorderColor = BrandIndigo,
                            uncheckedThumbColor = Color.White,
                            uncheckedTrackColor = Color(0xFFD5D9E6),
                            uncheckedBorderColor = Color(0xFFD5D9E6),
                        ),
                    )
                }

                Spacer(Modifier.height(8.dp))

                if (allMode) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .padding(horizontal = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Spacer(Modifier.height(36.dp))
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFFEEF0FF)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.NotificationsActive,
                                contentDescription = null,
                                tint = Color(0xFF4F46E5),
                                modifier = Modifier.size(28.dp),
                            )
                        }
                        Spacer(Modifier.height(12.dp))
                        Text(
                            text = "Toutes les applications sont relayées",
                            color = AppInk,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Désactivez « Toutes les applications » pour choisir vous-même lesquelles envoient leurs notifications vers votre ordinateur.",
                            color = AppMuted,
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp,
                            textAlign = TextAlign.Center,
                        )
                    }
                } else {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it.take(60) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        singleLine = true,
                        placeholder = { Text("Rechercher une application", color = AppMuted.copy(alpha = 0.7f)) },
                        leadingIcon = {
                            Icon(Icons.Rounded.Search, contentDescription = null, tint = AppMuted, modifier = Modifier.size(19.dp))
                        },
                        trailingIcon = if (query.isNotEmpty()) {
                            {
                                IconButton(onClick = { query = "" }) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Effacer", tint = AppMuted, modifier = Modifier.size(18.dp))
                                }
                            }
                        } else {
                            null
                        },
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = BrandIndigo,
                            unfocusedBorderColor = AppBorderStrong,
                            focusedContainerColor = Color.White,
                            unfocusedContainerColor = Color.White,
                            cursorColor = BrandIndigo,
                            focusedTextColor = AppInk,
                            unfocusedTextColor = AppInk,
                        ),
                    )

                    Spacer(Modifier.height(8.dp))

                    val loaded = apps
                    if (loaded == null) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = BrandIndigo, strokeWidth = 2.5.dp)
                        }
                    } else {
                        val needle = query.trim()
                        val filtered = if (needle.isEmpty()) {
                            loaded
                        } else {
                            loaded.filter {
                                it.label.contains(needle, ignoreCase = true) ||
                                    it.packageName.contains(needle, ignoreCase = true)
                            }
                        }
                        val loadedPackages = loaded.map { it.packageName }.toSet()
                        val allSelected = loaded.isNotEmpty() && loaded.all { it.packageName in selected }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 20.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (selected.isEmpty()) {
                                Text(
                                    text = "Aucune application cochée : rien n’est relayé.",
                                    color = Color(0xFFB45309),
                                    fontSize = 11.5.sp,
                                    lineHeight = 16.sp,
                                    modifier = Modifier.weight(1f),
                                )
                            } else {
                                Spacer(Modifier.weight(1f))
                            }
                            TextButton(
                                onClick = {
                                    if (allSelected) {
                                        applySelection(selected - loadedPackages)
                                    } else {
                                        applySelection(selected + loadedPackages)
                                    }
                                },
                            ) {
                                Text(
                                    text = if (allSelected) "Tout désélectionner" else "Tout sélectionner",
                                    color = BrandIndigo,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                        if (filtered.isEmpty()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f)
                                    .padding(24.dp),
                                contentAlignment = Alignment.TopCenter,
                            ) {
                                Text(
                                    text = "Aucune application trouvée.",
                                    color = AppMuted,
                                    fontSize = 13.sp,
                                )
                            }
                        } else {
                            LazyColumn(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 24.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                items(filtered, key = { it.packageName }) { app ->
                                    MirrorAppRow(
                                        app = app,
                                        checked = app.packageName in selected,
                                        onToggle = {
                                            val next = if (app.packageName in selected) {
                                                selected - app.packageName
                                            } else {
                                                selected + app.packageName
                                            }
                                            applySelection(next)
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PasswordField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    visibilityLabel: String,
    enabled: Boolean,
    imeAction: ImeAction,
) {
    var visible by rememberSaveable { mutableStateOf(false) }
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(label) },
        singleLine = true,
        enabled = enabled,
        shape = RoundedCornerShape(14.dp),
        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon = {
            IconButton(onClick = { visible = !visible }, enabled = enabled) {
                Icon(
                    imageVector = if (visible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                    contentDescription = if (visible) "Masquer $visibilityLabel" else "Afficher $visibilityLabel",
                    tint = AppMuted,
                )
            }
        },
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = BrandIndigo,
            unfocusedBorderColor = AppBorderStrong,
            disabledBorderColor = AppBorder,
            focusedContainerColor = Color(0xFFFBFBFE),
            unfocusedContainerColor = Color(0xFFFBFBFE),
            disabledContainerColor = Color(0xFFF4F5FA),
            cursorColor = BrandIndigo,
            focusedLabelColor = BrandIndigo,
            unfocusedLabelColor = AppMuted,
            focusedTextColor = AppInk,
            unfocusedTextColor = AppInk,
        ),
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Password,
            imeAction = imeAction,
        ),
    )
}

@Composable
fun SettingsScreen(viewModel: MainViewModel) {
    val permissions by viewModel.permissions.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val accessIssue by viewModel.notificationAccessIssue.collectAsStateWithLifecycle()
    val reactivatingAccess by viewModel.reactivatingAccess.collectAsStateWithLifecycle()
    val passwordChange by viewModel.passwordChange.collectAsStateWithLifecycle()

    var deviceName by rememberSaveable(session?.device?.id, session?.device?.name) {
        mutableStateOf(session?.device?.name.orEmpty())
    }
    var showLogoutDialog by remember { mutableStateOf(false) }
    var showPasswordDialog by remember { mutableStateOf(false) }
    var currentPassword by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }

    LaunchedEffect(passwordChange.success) {
        if (passwordChange.success) {
            showPasswordDialog = false
            currentPassword = ""
            newPassword = ""
            confirmPassword = ""
            viewModel.resetPasswordChange()
        }
    }
    var showMirrorDialog by remember { mutableStateOf(false) }
    var mirrorAll by remember { mutableStateOf(MirrorFilter.getMode() == MirrorFilter.MODE_ALL) }
    var mirrorCount by remember { mutableIntStateOf(MirrorFilter.selectedPackages().size) }

    val notificationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { viewModel.refreshPermissions() }
    val smsLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { viewModel.refreshPermissions() }
    val storageLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { viewModel.refreshPermissions() }

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item(key = "perm-label") {
            SettingsSectionLabel("AUTORISATIONS")
        }
        item(key = "perm-card") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color.White)
                    .border(1.dp, AppBorder, RoundedCornerShape(22.dp)),
            ) {
                PermissionRow(
                    icon = Icons.Rounded.NotificationsActive,
                    iconTint = Color(0xFF4F46E5),
                    iconBackground = Color(0xFFEEF0FF),
                    title = "Notifications",
                    description = "Afficher les envois reçus et la notification du service de synchronisation.",
                    granted = permissions.notifications,
                    grantedLabel = "Activées",
                    deniedLabel = "À autoriser",
                    actionLabel = "Autoriser",
                    onAction = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            viewModel.refreshPermissions()
                        }
                    },
                )
                HorizontalDivider(color = AppBorder, modifier = Modifier.padding(horizontal = 14.dp))
                NotificationAccessRow(
                    issue = accessIssue,
                    reactivating = reactivatingAccess,
                    onReactivate = viewModel::reactivateNotificationAccess,
                    onOpenSettings = viewModel::openNotificationAccessSettings,
                )
                HorizontalDivider(color = AppBorder, modifier = Modifier.padding(horizontal = 14.dp))
                PermissionRow(
                    icon = Icons.Rounded.Sms,
                    iconTint = Color(0xFF0891B2),
                    iconBackground = Color(0xFFE6FAFB),
                    title = "SMS",
                    description = "Recevoir et envoyer des SMS depuis votre ordinateur avec la carte SIM du téléphone.",
                    granted = permissions.sms,
                    grantedLabel = "Autorisés",
                    deniedLabel = "À autoriser",
                    actionLabel = "Autoriser",
                    onAction = {
                        smsLauncher.launch(
                            arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.SEND_SMS),
                        )
                    },
                )
                if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P && !permissions.storage) {
                    HorizontalDivider(color = AppBorder, modifier = Modifier.padding(horizontal = 14.dp))
                    PermissionRow(
                        icon = Icons.Rounded.Folder,
                        iconTint = Color(0xFFD97706),
                        iconBackground = Color(0xFFFFF4E0),
                        title = "Stockage",
                        description = "Enregistrer les fichiers reçus dans le dossier Téléchargements.",
                        granted = permissions.storage,
                        grantedLabel = "Autorisé",
                        deniedLabel = "À autoriser",
                        actionLabel = "Autoriser",
                        onAction = {
                            storageLauncher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        },
                    )
                }
            }
        }

        item(key = "mirror-label") {
            SettingsSectionLabel("NOTIFICATIONS RELAYÉES")
        }
        item(key = "mirror-card") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color.White)
                    .border(1.dp, AppBorder, RoundedCornerShape(22.dp)),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Button) { showMirrorDialog = true }
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(Color(0xFFEEF0FF)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Apps,
                            contentDescription = null,
                            tint = Color(0xFF4F46E5),
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Applications relayées",
                            color = AppInk,
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "Choisissez quelles applications envoient leurs notifications vers votre ordinateur.",
                            color = AppMuted,
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = mirrorSummaryLabel(mirrorAll, mirrorCount),
                            color = BrandIndigo,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.End,
                        )
                        Spacer(Modifier.height(2.dp))
                        Icon(
                            imageVector = Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = AppMuted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }

        item(key = "device-label") {
            SettingsSectionLabel("CET APPAREIL")
        }
        item(key = "device-card") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color.White)
                    .border(1.dp, AppBorder, RoundedCornerShape(22.dp))
                    .padding(14.dp),
            ) {
                Text(
                    text = "Nom de l’appareil",
                    color = AppInkSoft,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(7.dp))
                OutlinedTextField(
                    value = deviceName,
                    onValueChange = { deviceName = it.take(80) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("Ex. : Pixel 9", color = AppMuted.copy(alpha = 0.7f)) },
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = BrandIndigo,
                        unfocusedBorderColor = AppBorderStrong,
                        focusedContainerColor = Color(0xFFFBFBFE),
                        unfocusedContainerColor = Color(0xFFFBFBFE),
                        cursorColor = BrandIndigo,
                        focusedTextColor = AppInk,
                        unfocusedTextColor = AppInk,
                    ),
                )
                Spacer(Modifier.height(10.dp))
                val canRename = deviceName.isNotBlank() && deviceName.trim() != session?.device?.name
                GradientButton(
                    text = "Renommer l’appareil",
                    onClick = { viewModel.renameCurrentDevice(deviceName) },
                    enabled = canRename,
                )
                Spacer(Modifier.height(10.dp))
                HorizontalDivider(color = AppBorder)
                AccountInfoRow(
                    icon = Icons.Rounded.Storage,
                    title = "Serveur",
                    value = session?.serverUrl.orEmpty(),
                    monospace = true,
                    onCopy = {
                        viewModel.copyToClipboard("Serveur PushBridge", session?.serverUrl.orEmpty())
                    },
                )
                HorizontalDivider(color = AppBorder)
                AccountInfoRow(
                    icon = Icons.Rounded.Person,
                    title = "Compte",
                    value = session?.user?.email.orEmpty(),
                )
            }
        }

        item(key = "password") {
            Spacer(Modifier.height(2.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color.White)
                    .border(1.dp, AppBorder, RoundedCornerShape(16.dp))
                    .clickable(role = Role.Button) {
                        currentPassword = ""
                        newPassword = ""
                        confirmPassword = ""
                        viewModel.resetPasswordChange()
                        showPasswordDialog = true
                    }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0xFFEEF0FF)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = Color(0xFF4F46E5),
                        modifier = Modifier.size(19.dp),
                    )
                }
                Spacer(Modifier.width(11.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Changer le mot de passe",
                        color = AppInk,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "Votre mot de passe actuel est demandé.",
                        color = AppMuted,
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                    )
                }
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = null,
                    tint = AppMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
        }

        item(key = "logout") {
            Spacer(Modifier.height(4.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xFFFFF1F2))
                    .border(1.dp, Color(0xFFFECDD3), RoundedCornerShape(16.dp))
                    .clickable(role = Role.Button) { showLogoutDialog = true },
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Logout, contentDescription = null, tint = AppDanger, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Se déconnecter", color = AppDanger, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        item(key = "footer") {
            Spacer(Modifier.height(6.dp))
            Text(
                text = "PushBridge ${BuildConfig.VERSION_NAME} · Vos données restent sur votre serveur.",
                color = AppMuted,
                fontSize = 11.5.sp,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    if (showMirrorDialog) {
        MirrorAppsDialog(
            onDismiss = {
                showMirrorDialog = false
                mirrorAll = MirrorFilter.getMode() == MirrorFilter.MODE_ALL
                mirrorCount = MirrorFilter.selectedPackages().size
            },
            onChanged = { all, count ->
                mirrorAll = all
                mirrorCount = count
            },
            onFilterChanged = { viewModel.onMirrorFilterChanged() },
        )
    }

    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = { Text("Se déconnecter ?", fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    text = "Cet appareil sera déconnecté de PushBridge. Vos envois restent sur le serveur et vous pourrez vous reconnecter à tout moment.",
                    color = AppMuted,
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLogoutDialog = false
                        viewModel.logout()
                    },
                ) {
                    Text("Se déconnecter", color = AppDanger, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }) {
                    Text("Annuler", color = AppInkSoft, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }

    if (showPasswordDialog) {
        AlertDialog(
            onDismissRequest = {
                if (!passwordChange.busy) {
                    showPasswordDialog = false
                    viewModel.resetPasswordChange()
                }
            },
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = { Text("Changer le mot de passe", fontWeight = FontWeight.Bold, fontSize = 18.sp) },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                ) {
                    Text(
                        text = "Saisissez votre mot de passe actuel, puis le nouveau (8 caractères minimum).",
                        color = AppMuted,
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                    )
                    Spacer(Modifier.height(12.dp))
                    PasswordField(
                        value = currentPassword,
                        onValueChange = {
                            currentPassword = it.take(200)
                            viewModel.clearPasswordChangeError()
                        },
                        label = "Mot de passe actuel",
                        visibilityLabel = "le mot de passe actuel",
                        enabled = !passwordChange.busy,
                        imeAction = ImeAction.Next,
                    )
                    Spacer(Modifier.height(8.dp))
                    PasswordField(
                        value = newPassword,
                        onValueChange = {
                            newPassword = it.take(200)
                            viewModel.clearPasswordChangeError()
                        },
                        label = "Nouveau mot de passe",
                        visibilityLabel = "le nouveau mot de passe",
                        enabled = !passwordChange.busy,
                        imeAction = ImeAction.Next,
                    )
                    Spacer(Modifier.height(8.dp))
                    PasswordField(
                        value = confirmPassword,
                        onValueChange = {
                            confirmPassword = it.take(200)
                            viewModel.clearPasswordChangeError()
                        },
                        label = "Confirmer le nouveau mot de passe",
                        visibilityLabel = "la confirmation du mot de passe",
                        enabled = !passwordChange.busy,
                        imeAction = ImeAction.Done,
                    )
                    val error = passwordChange.error
                    if (!error.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        ErrorBanner(message = error)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !passwordChange.busy,
                    onClick = { viewModel.changePassword(currentPassword, newPassword, confirmPassword) },
                ) {
                    if (passwordChange.busy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            color = BrandIndigo,
                            strokeWidth = 2.dp,
                        )
                        Spacer(Modifier.width(8.dp))
                    }
                    Text(
                        text = if (passwordChange.busy) "Modification…" else "Changer",
                        color = if (passwordChange.busy) AppMuted else BrandIndigo,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !passwordChange.busy,
                    onClick = {
                        showPasswordDialog = false
                        viewModel.resetPasswordChange()
                    },
                ) {
                    Text("Annuler", color = AppInkSoft, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }
}
