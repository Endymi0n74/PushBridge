package com.pushbridge.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarDefaults
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pushbridge.app.ui.theme.AppBackground
import com.pushbridge.app.ui.theme.AppBorder
import com.pushbridge.app.ui.theme.BrandIndigo

private data class TabSpec(val id: String, val label: String, val icon: ImageVector)

private val TABS = listOf(
    TabSpec("flux", "Flux", Icons.Rounded.Home),
    TabSpec("devices", "Appareils", Icons.Rounded.Devices),
    TabSpec("settings", "Réglages", Icons.Rounded.Settings),
)

@Composable
private fun NotificationAccessBanner(
    issue: NotificationAccessIssue,
    reactivating: Boolean,
    onReactivate: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val interrupted = issue == NotificationAccessIssue.INTERRUPTED
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 12.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Color(0xFFFFF1F2))
            .border(1.dp, Color(0xFFFECDD3), RoundedCornerShape(18.dp))
            .padding(13.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(Color(0xFFFFE4E6)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.NotificationsOff,
                    contentDescription = null,
                    tint = Color(0xFFBE123C),
                    modifier = Modifier.size(19.dp),
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = notificationAccessTitle(issue),
                    color = Color(0xFF9F1239),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.height(3.dp))
                Text(
                    text = notificationAccessMessage(issue),
                    color = Color(0xFF881337),
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                )
            }
        }
        Spacer(Modifier.height(11.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (interrupted) {
                TextButton(onClick = onOpenSettings, enabled = !reactivating) {
                    Text(
                        text = "Ouvrir les réglages",
                        color = Color(0xFF9F1239),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Spacer(Modifier.width(6.dp))
                ReactivateAccessButton(
                    reactivating = reactivating,
                    onClick = onReactivate,
                    background = Color(0xFFBE123C),
                )
            } else {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0xFFBE123C))
                        .clickable(role = Role.Button, onClick = onOpenSettings)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = "Ouvrir les réglages",
                        color = Color.White,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
fun MainScreen(viewModel: MainViewModel) {
    val connection by viewModel.connection.collectAsStateWithLifecycle()
    val refreshing by viewModel.refreshing.collectAsStateWithLifecycle()
    val navigation by viewModel.navigation.collectAsStateWithLifecycle()
    val accessIssue by viewModel.notificationAccessIssue.collectAsStateWithLifecycle()
    val reactivatingAccess by viewModel.reactivatingAccess.collectAsStateWithLifecycle()
    val showAccessHelp by viewModel.showAccessHelp.collectAsStateWithLifecycle()

    var selectedTab by rememberSaveable { mutableStateOf("flux") }

    LaunchedEffect(navigation) {
        val nav = navigation ?: return@LaunchedEffect
        if (nav.pushId != null) {
            selectedTab = "flux"
            viewModel.onPushFocused(nav.pushId)
        } else if (nav.tab == "flux" || nav.tab == "devices" || nav.tab == "settings") {
            selectedTab = nav.tab
        }
        viewModel.consumeNavigation()
    }

    val title = when (selectedTab) {
        "devices" -> "Appareils"
        "settings" -> "Réglages"
        else -> "PushBridge"
    }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = AppBackground,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = {
            Column {
                HorizontalDivider(color = AppBorder)
                NavigationBar(
                    containerColor = Color.White,
                    tonalElevation = 0.dp,
                    windowInsets = NavigationBarDefaults.windowInsets,
                ) {
                    TABS.forEach { tab ->
                        val selected = selectedTab == tab.id
                        NavigationBarItem(
                            selected = selected,
                            onClick = { selectedTab = tab.id },
                            icon = {
                                Icon(
                                    imageVector = tab.icon,
                                    contentDescription = tab.label,
                                    modifier = Modifier.padding(0.dp),
                                )
                            },
                            label = {
                                Text(
                                    text = tab.label,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = BrandIndigo,
                                selectedTextColor = BrandIndigo,
                                indicatorColor = Color(0xFFEEF0FF),
                                unselectedIconColor = Color(0xFF8A91A6),
                                unselectedTextColor = Color(0xFF8A91A6),
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .background(AppBackground),
        ) {
            BrandTopBar(
                title = title,
                status = connection,
                onRefresh = if (selectedTab == "settings") null else ({ viewModel.refresh() }),
                refreshing = refreshing,
            )
            if (accessIssue != NotificationAccessIssue.NONE && selectedTab != "settings") {
                NotificationAccessBanner(
                    issue = accessIssue,
                    reactivating = reactivatingAccess,
                    onReactivate = viewModel::reactivateNotificationAccess,
                    onOpenSettings = viewModel::openNotificationAccessSettings,
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.TopCenter,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .widthIn(max = 720.dp),
                ) {
                    when (selectedTab) {
                        "devices" -> DevicesScreen(viewModel)
                        "settings" -> SettingsScreen(viewModel)
                        else -> FluxScreen(viewModel)
                    }
                }
            }
        }
    }

    if (showAccessHelp) {
        AlertDialog(
            onDismissRequest = viewModel::dismissAccessHelp,
            shape = RoundedCornerShape(24.dp),
            containerColor = Color.White,
            title = {
                Text(
                    text = "Réactiver l’accès aux notifications",
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Text(
                    text = "L’accès est déjà autorisé, mais Android ne l’a pas rétabli automatiquement. Dans l’écran qui s’ouvre, désactivez puis réactivez « Autoriser l’accès aux notifications » pour PushBridge.",
                    color = Color(0xFF6B7280),
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
            },
            confirmButton = {
                TextButton(onClick = viewModel::confirmOpenAccessSettings) {
                    Text(
                        text = "Ouvrir les réglages",
                        color = BrandIndigo,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissAccessHelp) {
                    Text(
                        text = "Annuler",
                        color = Color(0xFF6B7280),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
        )
    }
}
