package com.pushbridge.app.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val BrandIndigo = Color(0xFF4F46E5)
val BrandIndigoDark = Color(0xFF4338CA)
val BrandViolet = Color(0xFF8B5CF6)
val BrandCyan = Color(0xFF06B6D4)
val BrandMint = Color(0xFF10B981)
val BrandAmber = Color(0xFFF59E0B)
val BrandRose = Color(0xFFF43F5E)

val AppBackground = Color(0xFFF4F5FB)
val AppSurface = Color(0xFFFFFFFF)
val AppInk = Color(0xFF111827)
val AppInkSoft = Color(0xFF374151)
val AppMuted = Color(0xFF6B7280)
val AppMutedLight = Color(0xFF98A0B2)
val AppBorder = Color(0xFFE6E8F2)
val AppBorderStrong = Color(0xFFD8DBEA)
val AppDanger = Color(0xFFBE123C)
val BrandDanger = AppDanger

val HeaderGradient = Brush.linearGradient(
    colors = listOf(Color(0xFF11142B), Color(0xFF1E1B4B), Color(0xFF312E81)),
)

val BrandGradient = Brush.linearGradient(
    colors = listOf(Color(0xFF6366F1), Color(0xFF4F46E5)),
)

val BrandMarkGradient = Brush.linearGradient(
    colors = listOf(Color(0xFF818CF8), Color(0xFF6366F1), Color(0xFF22D3EE)),
)

private val LightColors = lightColorScheme(
    primary = BrandIndigo,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFEEF0FF),
    onPrimaryContainer = Color(0xFF3730A3),
    secondary = BrandCyan,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE7F8FB),
    onSecondaryContainer = Color(0xFF0E7490),
    tertiary = BrandViolet,
    onTertiary = Color.White,
    background = AppBackground,
    onBackground = AppInk,
    surface = AppSurface,
    onSurface = AppInk,
    surfaceVariant = Color(0xFFF0F2F9),
    onSurfaceVariant = AppMuted,
    outline = AppBorderStrong,
    outlineVariant = AppBorder,
    error = AppDanger,
    onError = Color.White,
    errorContainer = Color(0xFFFFE4E6),
    onErrorContainer = Color(0xFF9F1239),
)

private val AppTypography = Typography(
    headlineMedium = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, lineHeight = 31.sp, letterSpacing = (-0.5).sp),
    headlineSmall = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, lineHeight = 27.sp, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold, lineHeight = 24.sp, letterSpacing = (-0.2).sp),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, lineHeight = 21.sp),
    titleSmall = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold, lineHeight = 19.sp),
    bodyLarge = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Normal, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Normal, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Normal, lineHeight = 17.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.SemiBold, lineHeight = 16.sp),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Medium, lineHeight = 14.sp),
)

private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun PushBridgeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        typography = AppTypography,
        shapes = AppShapes,
        content = content,
    )
}
