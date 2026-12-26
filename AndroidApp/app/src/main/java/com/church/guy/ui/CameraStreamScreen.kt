package com.church.guy.ui

import android.Manifest
import android.content.pm.PackageManager
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.Build
import android.view.WindowManager
import android.util.Base64
import android.util.Log
import android.util.Size as AndroidSize
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn as AndroidOptIn
import androidx.camera.core.CameraSelector
import androidx.camera.core.Camera
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.church.guy.data.ServerConnectionManager
import com.church.guy.data.NetworkScanner
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.Executors
import java.util.UUID
import kotlinx.coroutines.delay

private val CameraMint = Color(0xFF63E6C5)
private val CameraInk = Color(0xFF07111D)
private data class CameraOption(val id: String, val label: String)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CameraStreamScreen(
    serverUrl: String,
    cameraToken: String,
    isInPictureInPictureMode: Boolean,
    onStreamingChanged: (Boolean) -> Unit,
    onNotifyIncomingMessage: (String) -> Unit,
    onClearIncomingNotification: () -> Unit,
    onDisconnect: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val activity = remember(context) { context as? android.app.Activity }

    DisposableEffect(activity) {
        val previousOrientation = activity?.requestedOrientation
        activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        onDispose {
            if (previousOrientation != null) activity?.requestedOrientation = previousOrientation
        }

    }

    var hasPermissions by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        hasPermissions = granted
    }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (!hasPermissions) permissionLauncher.launch(Manifest.permission.CAMERA)
    }

    val connectionManager = remember { ServerConnectionManager() }
    val isConnected by connectionManager.isConnected.collectAsState()
    val isAuthed by connectionManager.isAuthed.collectAsState()
    val authError by connectionManager.authError.collectAsState()
    val clientId by connectionManager.clientId.collectAsState()
    val incomingMessage by connectionManager.incomingMessage.collectAsState()
    val activeServerUrl by connectionManager.serverUrl.collectAsState()
    val activeCameraToken by connectionManager.cameraToken.collectAsState()
    val frameRequested = remember { AtomicBoolean(false) }
    val cameraKey = remember(context) {
        val preferences = context.getSharedPreferences("camera_identity", android.content.Context.MODE_PRIVATE)
        preferences.getString("camera_key", null) ?: UUID.randomUUID().toString().also { key ->
            preferences.edit().putString("camera_key", key).apply()
        }
    }

    var cameraOptions by remember { mutableStateOf<List<CameraOption>>(emptyList()) }
    var selectedCameraId by remember { mutableStateOf<String?>(null) }
    val cameraProviderState = remember { mutableStateOf<ProcessCameraProvider?>(null) }
    val previewViewState = remember { mutableStateOf<PreviewView?>(null) }
    val cameraState = remember { mutableStateOf<Camera?>(null) }
    var cameraZoom by remember { mutableStateOf(0f) }
    var showCameraPicker by remember { mutableStateOf(false) }
    var registered by remember { mutableStateOf(false) }
    var showChat by remember { mutableStateOf(false) }
    var showStopConfirmation by remember { mutableStateOf(false) }
    var chatText by remember { mutableStateOf("") }
    val isStreaming = isAuthed && registered

    LaunchedEffect(cameraZoom, cameraState.value) {
        val camera = cameraState.value ?: return@LaunchedEffect
        val zoomState = camera.cameraInfo.zoomState.value ?: return@LaunchedEffect
        val ratio = zoomState.minZoomRatio + (zoomState.maxZoomRatio - zoomState.minZoomRatio) * cameraZoom
        camera.cameraControl.setZoomRatio(ratio)
    }

    DisposableEffect(activity, isStreaming) {
        if (isStreaming) activity?.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { activity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    LaunchedEffect(isStreaming) {
        onStreamingChanged(isStreaming)
        if (isStreaming && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    LaunchedEffect(incomingMessage?.id, isInPictureInPictureMode) {
        if (isInPictureInPictureMode) incomingMessage?.let { onNotifyIncomingMessage(it.text) }
    }

    DisposableEffect(Unit) {
        onDispose { onStreamingChanged(false) }
    }

    BackHandler(enabled = isStreaming) {
        showStopConfirmation = true
    }

    LaunchedEffect(serverUrl, cameraToken) {
        if (serverUrl.isNotBlank()) connectionManager.connect(serverUrl, cameraToken)
    }
    LaunchedEffect(isConnected, activeServerUrl, activeCameraToken) {
        if (isConnected || activeCameraToken.isBlank()) return@LaunchedEffect
        delay(4_000)
        while (!isConnected) {
            val matchingServer = NetworkScanner.discoverServers(context)
                .firstOrNull { it.cameraToken == activeCameraToken }
            if (matchingServer != null && matchingServer.url != activeServerUrl) {
                connectionManager.connect(matchingServer.url, matchingServer.cameraToken)
                return@LaunchedEffect
            }
            delay(15_000)
        }
    }
    DisposableEffect(connectionManager, frameRequested) {
        connectionManager.onSignalReceived = { _, payload ->
            when (payload.optString("type")) {
                "connect" -> frameRequested.set(true)
                "disconnect" -> frameRequested.set(false)
                "camera-select" -> payload.optString("cameraId").takeIf { it.isNotBlank() }?.let {
                    selectedCameraId = it
                }
                "camera-zoom" -> cameraZoom = payload.optDouble("zoom", 0.0).toFloat().coerceIn(0f, 1f)
            }
        }
        onDispose {
            frameRequested.set(false)
            connectionManager.onSignalReceived = null
        }
    }
    LaunchedEffect(isAuthed, clientId, cameraOptions) {
        if (!isAuthed) {
            registered = false
            return@LaunchedEffect
        }
        if (clientId.isBlank()) return@LaunchedEffect

        while (isAuthed && clientId.isNotBlank()) {
            connectionManager.registerCamera(
                "MediaGuy Android Cam ${cameraKey.takeLast(4)}",
                cameraKey,
                cameraOptions.map { it.id to it.label }
            )
            registered = true
            delay(4_000)
        }
    }
    DisposableEffect(Unit) {
        onDispose { connectionManager.disconnect() }
    }

    val cameraExecutor = remember { Executors.newSingleThreadExecutor() }
    DisposableEffect(cameraExecutor) {
        onDispose { cameraExecutor.shutdown() }
    }

    LaunchedEffect(hasPermissions) {
        if (!hasPermissions) return@LaunchedEffect
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        cameraProviderFuture.addListener({
            val cameraProvider = cameraProviderFuture.get()
            cameraProviderState.value = cameraProvider
            val availableCameras = cameraProvider.availableCameraInfos
            val frontCount = availableCameras.count { it.lensFacing == CameraSelector.LENS_FACING_FRONT }
            var frontIndex = 0
            var backIndex = 0
            val discoveredOptions = availableCameras.map { cameraInfo ->
                val id = Camera2CameraInfo.from(cameraInfo).cameraId
                val label = if (cameraInfo.lensFacing == CameraSelector.LENS_FACING_FRONT) {
                    frontIndex += 1
                    if (frontCount == 1) "Front · Selfie" else "Front · Selfie ${frontIndex}"
                } else {
                    backIndex += 1
                    if (backIndex == 1) "Rear · Main" else "Rear · Lens ${backIndex}"
                }
                CameraOption(id, label)
            }
            cameraOptions = discoveredOptions
            val activeCameraId = selectedCameraId?.takeIf { id -> discoveredOptions.any { it.id == id } }
                ?: discoveredOptions.firstOrNull { it.label.startsWith("Rear") }?.id
                ?: discoveredOptions.firstOrNull()?.id
            if (activeCameraId != selectedCameraId) selectedCameraId = activeCameraId
        }, ContextCompat.getMainExecutor(context))
    }

    LaunchedEffect(cameraProviderState.value, previewViewState.value, selectedCameraId, isAuthed) {
        val cameraProvider = cameraProviderState.value ?: return@LaunchedEffect
        val previewView = previewViewState.value ?: return@LaunchedEffect
        val activeCameraId = selectedCameraId ?: return@LaunchedEffect
        val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
        val selector = CameraSelector.Builder()
            .addCameraFilter { cameraInfos -> cameraInfos.filter { Camera2CameraInfo.from(it).cameraId == activeCameraId } }
            .build()
        val analysis = ImageAnalysis.Builder()
            .setTargetResolution(AndroidSize(1280, 720))
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
        analysis.setAnalyzer(cameraExecutor) { imageProxy ->
            processAndSendFrame(imageProxy, isAuthed && frameRequested.get()) { frame -> connectionManager.sendSignal("host", frame) }
        }
        try {
            cameraProvider.unbindAll()
            cameraState.value = cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, analysis)
        } catch (error: Exception) {
            Log.e("CameraStream", "Camera binding failed", error)
        }
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .then(if (isInPictureInPictureMode) Modifier else Modifier.windowInsetsPadding(WindowInsets.safeDrawing))
            .background(CameraInk)
    ) {
        if (hasPermissions) {
            Row(Modifier.fillMaxSize()) {
                Box(
                    modifier = Modifier
                        .then(if (isInPictureInPictureMode) Modifier.fillMaxSize() else Modifier.weight(1f).fillMaxHeight())
                        .background(Color.Black)
                ) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx ->
                            PreviewView(ctx).apply {
                                scaleType = PreviewView.ScaleType.FILL_CENTER
                                implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                                previewViewState.value = this
                            }
                        },
                        update = { previewView ->
                            previewViewState.value = previewView
                        }
                    )

                    if (!isInPictureInPictureMode) CompositionGuide(Modifier.fillMaxSize())

                    if (!isInPictureInPictureMode) Row(
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(Modifier.size(8.dp).background(if (isAuthed) CameraMint else Color(0xFFFFC46B), CircleShape))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = when {
                                authError.isNotEmpty() -> authError
                                isAuthed -> "LIVE · LANDSCAPE"
                                isConnected -> "AUTHENTICATING"
                                else -> "CONNECTING"
                            },
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.sp,
                            modifier = Modifier
                                .background(Color(0xB807111D), RoundedCornerShape(20.dp))
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }

                    if (!isAuthed && authError.isNotEmpty()) {
                        Text(
                            authError,
                            color = Color.White,
                            fontSize = 14.sp,
                            modifier = Modifier.align(Alignment.Center).background(Color(0xDD172537), RoundedCornerShape(12.dp)).padding(18.dp)
                        )
                    }
                    if (!isInPictureInPictureMode) Text(
                        "Turn on Auto-rotate and hold your phone sideways. Keep the subject inside the guide.",
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 11.sp,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 12.dp)
                            .background(Color(0xB807111D), RoundedCornerShape(18.dp))
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    )
                }

                if (!isInPictureInPictureMode) Column(
                    modifier = Modifier
                        .width(104.dp)
                        .fillMaxHeight()
                        .background(Color(0xFF0B1725))
                        .border(width = 1.dp, color = Color(0xFF1D3144)),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Text("MEDIAGUY", color = Color(0xFF91A9BE), fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.1.sp)
                    Spacer(Modifier.height(20.dp))
                    CameraAction("End", "■", Color(0xFFFF6678), {
                        if (isStreaming) showStopConfirmation = true else onDisconnect()
                    })
                    Spacer(Modifier.height(12.dp))
                    CameraAction("Audio N/A", "×", Color(0xFF8193A7), null, enabled = false)
                    Spacer(Modifier.height(12.dp))
                    CameraAction("Switch", "↻", CameraMint, onClick = { showCameraPicker = true })
                    Spacer(Modifier.height(12.dp))
                    CameraAction("Chat", "···", CameraMint, onClick = { showChat = true })
                    Spacer(Modifier.height(20.dp))
                    Text(
                        text = if (isAuthed) "VIDEO LIVE" else "NOT LIVE",
                        color = if (isAuthed) CameraMint else Color(0xFFFFC46B),
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.8.sp
                    )
                }
            }
        } else {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                    Text("Grant camera permission")
                }
            }
        }
    }

    if (showCameraPicker && !isInPictureInPictureMode) {
        AlertDialog(
            onDismissRequest = { showCameraPicker = false },
            containerColor = Color(0xFF102034),
            titleContentColor = Color.White,
            title = { Text("Switch camera") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    cameraOptions.forEach { option ->
                        TextButton(
                            onClick = {
                                selectedCameraId = option.id
                                showCameraPicker = false
                            },
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.textButtonColors(contentColor = if (option.id == selectedCameraId) CameraMint else Color.White)
                        ) { Text(if (option.id == selectedCameraId) "✓  ${option.label}" else option.label) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showCameraPicker = false }) { Text("Close", color = Color.LightGray) } }
        )
    }

    if (showStopConfirmation) {
        AlertDialog(
            onDismissRequest = { showStopConfirmation = false },
            containerColor = Color(0xFF102034),
            titleContentColor = Color.White,
            textContentColor = Color(0xFFD8E3EE),
            title = { Text("Stop camera stream?") },
            text = { Text("Your phone is currently sending live video. Ending now will disconnect it from the stage.") },
            confirmButton = {
                TextButton(onClick = {
                    showStopConfirmation = false
                    onDisconnect()
                }) { Text("Stop stream", color = Color(0xFFFF6678)) }
            },
            dismissButton = {
                TextButton(onClick = { showStopConfirmation = false }) { Text("Keep streaming", color = CameraMint) }
            }
        )
    }

    if (showChat) {
        AlertDialog(
            onDismissRequest = { showChat = false },
            containerColor = Color(0xFF102034),
            titleContentColor = Color.White,
            textContentColor = Color(0xFFD8E3EE),
            title = { Text("Message the stage operator") },
            text = {
                OutlinedTextField(
                    value = chatText,
                    onValueChange = { chatText = it },
                    label = { Text("Message") },
                    maxLines = 4
                )
            },
            confirmButton = {
                TextButton(
                    enabled = chatText.isNotBlank() && isAuthed,
                    onClick = {
                        connectionManager.sendOperatorMessage(chatText.trim())
                        chatText = ""
                        showChat = false
                    }
                ) { Text("Send", color = CameraMint) }
            },
            dismissButton = { TextButton(onClick = { showChat = false }) { Text("Cancel", color = Color.LightGray) } }
        )
    }

    if (!isInPictureInPictureMode) incomingMessage?.let { message ->
        AlertDialog(
            onDismissRequest = {},
            containerColor = Color(0xFF102034),
            titleContentColor = Color.White,
            textContentColor = Color(0xFFD8E3EE),
            title = { Text("Message from stage") },
            text = {
                Column {
                    Text(message.text)
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = chatText,
                        onValueChange = { chatText = it },
                        label = { Text("Reply (optional)") },
                        textStyle = TextStyle(color = Color.White),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            cursorColor = CameraMint,
                            focusedBorderColor = CameraMint,
                            unfocusedBorderColor = Color(0xFF53677D),
                            focusedLabelColor = CameraMint,
                            unfocusedLabelColor = Color(0xFFB7C7D9)
                        )
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (chatText.isNotBlank()) connectionManager.replyToOperator(message.id, chatText.trim())
                    connectionManager.acknowledgeMessage(message.id)
                    chatText = ""
                    connectionManager.clearMessage()
                    onClearIncomingNotification()
                }) { Text("Send & acknowledge", color = CameraMint) }
            },
            dismissButton = {
                TextButton(onClick = {
                    connectionManager.acknowledgeMessage(message.id)
                    connectionManager.clearMessage()
                    onClearIncomingNotification()
                }) { Text("Okay", color = Color.LightGray) }
            }
        )
    }
}

@Composable
private fun CameraAction(label: String, glyph: String, tint: Color, onClick: (() -> Unit)?, enabled: Boolean = true) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(
            onClick = { onClick?.invoke() },
            enabled = enabled,
            shape = CircleShape,
            color = if (enabled) tint.copy(alpha = 0.13f) else Color(0xFF182432),
            border = androidx.compose.foundation.BorderStroke(1.dp, tint.copy(alpha = if (enabled) 0.6f else 0.22f)),
            modifier = Modifier.size(58.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(glyph, color = tint.copy(alpha = if (enabled) 1f else 0.55f), fontSize = 25.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.height(5.dp))
        Text(label, color = if (enabled) Color(0xFFD5E1EC) else Color(0xFF758599), fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun CompositionGuide(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val frameWidth = size.width * 0.72f
        val frameHeight = size.height * 0.72f
        val left = (size.width - frameWidth) / 2f
        val top = (size.height - frameHeight) / 2f
        val guideColor = Color.White.copy(alpha = 0.58f)
        val thin = 1.dp.toPx()
        val corner = 24.dp.toPx()

        drawRoundRect(
            color = Color.White.copy(alpha = 0.08f),
            topLeft = Offset(left, top),
            size = Size(frameWidth, frameHeight),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(18.dp.toPx()),
            style = Stroke(width = thin)
        )
        for (index in 1..2) {
            val x = left + frameWidth * index / 3f
            val y = top + frameHeight * index / 3f
            drawLine(guideColor.copy(alpha = 0.38f), Offset(x, top), Offset(x, top + frameHeight), thin)
            drawLine(guideColor.copy(alpha = 0.38f), Offset(left, y), Offset(left + frameWidth, y), thin)
        }
        val path = Path().apply {
            moveTo(left, top + corner); lineTo(left, top); lineTo(left + corner, top)
            moveTo(left + frameWidth - corner, top); lineTo(left + frameWidth, top); lineTo(left + frameWidth, top + corner)
            moveTo(left, top + frameHeight - corner); lineTo(left, top + frameHeight); lineTo(left + corner, top + frameHeight)
            moveTo(left + frameWidth - corner, top + frameHeight); lineTo(left + frameWidth, top + frameHeight); lineTo(left + frameWidth, top + frameHeight - corner)
        }
        drawPath(path, guideColor, style = Stroke(width = 3.dp.toPx()))
    }
}

private var lastFrameTime = 0L

@AndroidOptIn(ExperimentalGetImage::class)
private fun processAndSendFrame(
    imageProxy: androidx.camera.core.ImageProxy,
    isAuthed: Boolean,
    onSend: (JSONObject) -> Unit
) {
    val now = System.currentTimeMillis()
    if (now - lastFrameTime > 80 && isAuthed) {
        lastFrameTime = now
        try {
            val bitmap = imageProxy.toBitmap()
            if (bitmap != null) {
                val rotation = imageProxy.imageInfo.rotationDegrees
                val rotatedBitmap = if (rotation == 0) bitmap else Bitmap.createBitmap(
                    bitmap,
                    0,
                    0,
                    bitmap.width,
                    bitmap.height,
                    Matrix().apply { postRotate(rotation.toFloat()) },
                    true
                )
                val landscapeBitmap = if (rotatedBitmap.height > rotatedBitmap.width) {
                    Bitmap.createBitmap(
                        rotatedBitmap,
                        0,
                        0,
                        rotatedBitmap.width,
                        rotatedBitmap.height,
                        Matrix().apply { postRotate(90f) },
                        true
                    )
                } else rotatedBitmap
                val outputStream = ByteArrayOutputStream()
                landscapeBitmap.compress(Bitmap.CompressFormat.JPEG, 62, outputStream)
                val encoded = Base64.encodeToString(outputStream.toByteArray(), Base64.NO_WRAP)
                onSend(JSONObject().put("type", "video-frame").put("frame", encoded))
            }
        } catch (error: Exception) {
            Log.e("CameraStream", "Frame conversion error", error)
        }
    }
    imageProxy.close()
}
