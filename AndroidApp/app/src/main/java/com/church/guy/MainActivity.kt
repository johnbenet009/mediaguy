package com.church.guy

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PictureInPictureParams
import android.app.PendingIntent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.church.guy.ui.CameraStreamScreen
import com.church.guy.ui.ConnectScreen
import com.church.guy.ui.theme.ChurchGuyTheme
import java.net.URLDecoder
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

class MainActivity : ComponentActivity() {
    private var cameraStreaming by mutableStateOf(false)
    private var pictureInPictureActive by mutableStateOf(false)

    companion object {
        private const val CAMERA_MESSAGE_CHANNEL = "camera_messages"
        private const val CAMERA_MESSAGE_NOTIFICATION_ID = 9175
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        createCameraMessageNotificationChannel()
        setContent {
            ChurchGuyTheme {
                val navController = rememberNavController()
                NavHost(navController = navController, startDestination = "connect") {
                    composable("connect") {
                        ConnectScreen(
                            onConnect = { serverUrl, cameraToken ->
                                val encodedUrl = URLEncoder.encode(serverUrl, StandardCharsets.UTF_8.toString())
                                navController.navigate("stream/$encodedUrl/$cameraToken")
                            }
                        )
                    }
                    composable("stream/{serverUrl}/{cameraToken}") { backStackEntry ->
                        val encodedUrl = backStackEntry.arguments?.getString("serverUrl") ?: ""
                        val cameraToken = backStackEntry.arguments?.getString("cameraToken") ?: ""
                        val serverUrl = URLDecoder.decode(encodedUrl, StandardCharsets.UTF_8.toString())
                        CameraStreamScreen(
                            serverUrl = serverUrl,
                            cameraToken = cameraToken,
                            isInPictureInPictureMode = pictureInPictureActive,
                            onStreamingChanged = { cameraStreaming = it },
                            onNotifyIncomingMessage = ::showCameraMessageNotification,
                            onClearIncomingNotification = ::clearCameraMessageNotification,
                            onDisconnect = {
                                navController.popBackStack("connect", inclusive = false)
                            }
                        )
                    }
                }
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (cameraStreaming && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !isInPictureInPictureMode) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        pictureInPictureActive = isInPictureInPictureMode
    }

    private fun createCameraMessageNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CAMERA_MESSAGE_CHANNEL,
            "Camera messages",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Messages from the stage operator while the camera is streaming"
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun showCameraMessageNotification(message: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return

        val builder = NotificationCompat.Builder(this, CAMERA_MESSAGE_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Message from stage")
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)

        packageManager.getLaunchIntentForPackage(packageName)?.let { launchIntent ->
            val pendingIntent = PendingIntent.getActivity(
                this,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.setContentIntent(pendingIntent)
        }

        NotificationManagerCompat.from(this).notify(CAMERA_MESSAGE_NOTIFICATION_ID, builder.build())
    }

    private fun clearCameraMessageNotification() {
        NotificationManagerCompat.from(this).cancel(CAMERA_MESSAGE_NOTIFICATION_ID)
    }
}
