package com.pushbridge.app.service

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences

/**
 * Choix des applications dont les notifications sont relayées vers l'ordinateur.
 * Par défaut, toutes les applications sont relayées.
 */
object MirrorFilter {
    const val MODE_ALL = "all"
    const val MODE_SELECTED = "selected"

    private const val PREFS_NAME = "pushbridge_mirror_filter"
    private const val KEY_MODE = "mode"
    private const val KEY_APPS = "apps"

    @Volatile
    private var prefs: SharedPreferences? = null

    private var mode: String = MODE_ALL
    private var selected: Set<String> = emptySet()

    @Synchronized
    fun init(context: Context) {
        if (prefs != null) return
        val stored = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs = stored
        mode = if (stored.getString(KEY_MODE, MODE_ALL) == MODE_SELECTED) MODE_SELECTED else MODE_ALL
        selected = stored.getStringSet(KEY_APPS, emptySet())?.toSet() ?: emptySet()
    }

    @Synchronized
    fun getMode(): String = mode

    @Synchronized
    fun selectedPackages(): Set<String> = selected.toSet()

    @Synchronized
    fun isAllowed(packageName: String): Boolean =
        mode == MODE_ALL || selected.contains(packageName)

    @Synchronized
    fun setModeAll() {
        mode = MODE_ALL
        prefs?.edit()?.putString(KEY_MODE, MODE_ALL)?.apply()
    }

    @Synchronized
    fun setSelected(packages: Set<String>) {
        val copy = packages.toSet()
        mode = MODE_SELECTED
        selected = copy
        prefs?.edit()
            ?.putString(KEY_MODE, MODE_SELECTED)
            ?.putStringSet(KEY_APPS, HashSet(copy))
            ?.apply()
    }
}

data class MirrorAppInfo(
    val packageName: String,
    val label: String,
)

/**
 * Liste les applications que l'utilisateur peut choisir : applications avec lanceur,
 * applications ayant une notification active et applications déjà sélectionnées.
 */
fun loadMirrorApps(context: Context): List<MirrorAppInfo> {
    val pm = context.packageManager
    val excluded = setOf(context.packageName, "android", "com.android.systemui")
    val selected = MirrorFilter.selectedPackages()
    val activePackages = try {
        MirrorListenerRegistry.listener?.activeNotifications
            ?.mapNotNull { it?.packageName }
            ?.toSet()
            .orEmpty()
    } catch (_: Exception) {
        emptySet()
    }

    val result = LinkedHashMap<String, MirrorAppInfo>()
    val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    val activities = try {
        pm.queryIntentActivities(launcherIntent, 0)
    } catch (_: Exception) {
        emptyList()
    }
    for (resolve in activities) {
        val pkg = resolve.activityInfo?.packageName ?: continue
        if (pkg in excluded || result.containsKey(pkg)) continue
        val label = try {
            resolve.loadLabel(pm)?.toString()?.trim().orEmpty()
        } catch (_: Exception) {
            ""
        }
        result[pkg] = MirrorAppInfo(pkg, label.ifBlank { pkg })
    }

    for (pkg in selected + activePackages) {
        if (pkg in excluded || result.containsKey(pkg)) continue
        val label = try {
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString().trim()
        } catch (_: Exception) {
            ""
        }
        result[pkg] = MirrorAppInfo(pkg, label.ifBlank { pkg })
    }

    val collator = java.text.Collator.getInstance(java.util.Locale.FRENCH).apply {
        strength = java.text.Collator.PRIMARY
    }
    return result.values.sortedWith { a, b -> collator.compare(a.label, b.label) }
}
