package com.pushbridge.app

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.pushbridge.app.ui.MainViewModel
import com.pushbridge.app.ui.PushBridgeRoot
import com.pushbridge.app.ui.theme.PushBridgeTheme

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.WHITE, Color.WHITE),
        )
        viewModel.handleIntent(intent)
        setContent {
            PushBridgeTheme {
                PushBridgeRoot(viewModel)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        viewModel.handleIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        viewModel.onAppResumed()
    }

    companion object {
        const val EXTRA_TAB = "com.pushbridge.app.extra.TAB"
        const val EXTRA_PUSH_ID = "com.pushbridge.app.extra.PUSH_ID"
    }
}
