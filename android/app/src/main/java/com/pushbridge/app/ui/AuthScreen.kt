package com.pushbridge.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pushbridge.app.ui.theme.AppBackground
import com.pushbridge.app.ui.theme.AppBorder
import com.pushbridge.app.ui.theme.AppBorderStrong
import com.pushbridge.app.ui.theme.AppInk
import com.pushbridge.app.ui.theme.AppInkSoft
import com.pushbridge.app.ui.theme.AppMuted
import com.pushbridge.app.ui.theme.BrandIndigo
import com.pushbridge.app.ui.theme.HeaderGradient

@Composable
private fun authFieldColors(): TextFieldColors = OutlinedTextFieldDefaults.colors(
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
    focusedSupportingTextColor = AppMuted,
    unfocusedSupportingTextColor = AppMuted,
)

@Composable
private fun HeroChip(icon: ImageVector, label: String) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(Color.White.copy(alpha = 0.09f))
            .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = Color(0xFF67E8F9), modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(5.dp))
        Text(label, color = Color(0xFFE0E7FF), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun AuthModeToggle(
    register: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xFFEFF1F9))
            .padding(4.dp),
    ) {
        listOf(false to "Connexion", true to "Créer un compte").forEach { (isRegister, label) ->
            val selected = register == isRegister
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(38.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (selected) Color.White else Color.Transparent)
                    .clickable(role = Role.Tab) { onChange(isRegister) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    color = if (selected) BrandIndigo else AppMuted,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
fun AuthScreen(viewModel: MainViewModel) {
    val authBusy by viewModel.authBusy.collectAsStateWithLifecycle()
    val authError by viewModel.authError.collectAsStateWithLifecycle()
    val notice by viewModel.notice.collectAsStateWithLifecycle()

    var register by rememberSaveable { mutableStateOf(false) }
    var serverUrl by rememberSaveable { mutableStateOf(viewModel.lastServerUrl()) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }

    val focusManager = LocalFocusManager.current
    val message = authError ?: notice

    fun clearMessages() {
        viewModel.clearAuthError()
        viewModel.clearNotice()
    }

    fun submit() {
        focusManager.clearFocus()
        clearMessages()
        viewModel.authenticate(register, serverUrl, email, password)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AppBackground)
            .verticalScroll(rememberScrollState())
            .imePadding()
            .navigationBarsPadding()
            .padding(bottom = 24.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(bottomStart = 32.dp, bottomEnd = 32.dp))
                .background(HeaderGradient),
        ) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 12.dp, end = 18.dp)
                    .size(150.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF22D3EE).copy(alpha = 0.12f)),
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 22.dp)
                    .padding(top = 16.dp, bottom = 24.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BrandMark(size = 44.dp)
                    Spacer(Modifier.weight(1f))
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.1f))
                            .border(1.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = "AUTO-HÉBERGÉ",
                            color = Color(0xFFC7D2FE),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.8.sp,
                        )
                    }
                }
                Spacer(Modifier.height(20.dp))
                Text(
                    text = "Votre téléphone et votre PC, enfin reliés.",
                    color = Color.White,
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold,
                    lineHeight = 31.sp,
                    letterSpacing = (-0.5).sp,
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Notifications, SMS, liens, notes et fichiers en temps réel. Vos données restent sur votre propre serveur.",
                    color = Color(0xFFC7CBE3),
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
                Spacer(Modifier.height(16.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    HeroChip(Icons.Rounded.Notifications, "Notifications")
                    HeroChip(Icons.Rounded.Sms, "SMS")
                    HeroChip(Icons.Rounded.AttachFile, "Fichiers")
                }
            }
        }

        Spacer(Modifier.height(18.dp))

        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp),
            shape = RoundedCornerShape(24.dp),
            color = Color.White,
            border = BorderStroke(1.dp, AppBorder),
            shadowElevation = 5.dp,
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                AuthModeToggle(register = register) { newValue ->
                    register = newValue
                    clearMessages()
                }
                Spacer(Modifier.height(16.dp))

                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = {
                        serverUrl = it
                        clearMessages()
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Adresse du serveur") },
                    placeholder = { Text("http://192.168.1.20:8787", color = AppMuted.copy(alpha = 0.65f)) },
                    supportingText = {
                        Text(
                            text = "Le relais PushBridge que vous hébergez, ou sa version HTTPS.",
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp,
                        )
                    },
                    singleLine = true,
                    enabled = !authBusy,
                    shape = RoundedCornerShape(14.dp),
                    colors = authFieldColors(),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Next,
                    ),
                )
                Spacer(Modifier.height(6.dp))

                OutlinedTextField(
                    value = email,
                    onValueChange = {
                        email = it
                        clearMessages()
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Adresse e-mail") },
                    placeholder = { Text("vous@exemple.fr", color = AppMuted.copy(alpha = 0.65f)) },
                    singleLine = true,
                    enabled = !authBusy,
                    shape = RoundedCornerShape(14.dp),
                    colors = authFieldColors(),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Email,
                        imeAction = ImeAction.Next,
                    ),
                )
                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = password,
                    onValueChange = {
                        password = it
                        clearMessages()
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Mot de passe") },
                    placeholder = {
                        Text(
                            text = if (register) "8 caractères minimum" else "Votre mot de passe",
                            color = AppMuted.copy(alpha = 0.65f),
                        )
                    },
                    singleLine = true,
                    enabled = !authBusy,
                    shape = RoundedCornerShape(14.dp),
                    colors = authFieldColors(),
                    visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconButton(onClick = { showPassword = !showPassword }) {
                            Icon(
                                imageVector = if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                contentDescription = if (showPassword) "Masquer le mot de passe" else "Afficher le mot de passe",
                                tint = AppMuted,
                            )
                        }
                    },
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                )

                if (!message.isNullOrBlank()) {
                    Spacer(Modifier.height(12.dp))
                    ErrorBanner(message = message)
                }

                Spacer(Modifier.height(18.dp))
                GradientButton(
                    text = if (register) "Créer mon compte" else "Se connecter",
                    onClick = { submit() },
                    enabled = !authBusy,
                    loading = authBusy,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = if (register) {
                        "Un seul compte pour tous vos appareils."
                    } else {
                        "Première utilisation ? Créez un compte, puis connectez l’application Android avec les mêmes identifiants."
                    },
                    color = AppMuted,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
            }
        }
    }
}
