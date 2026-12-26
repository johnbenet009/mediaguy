package com.church.guy.data

import android.util.Log
import android.os.Handler
import android.os.Looper
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class StageMessage(
    val id: String,
    val text: String
)

class ServerConnectionManager {
    private val client = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(30, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private val reconnectHandler = Handler(Looper.getMainLooper())
    private var reconnectRunnable: Runnable? = null
    private var shouldReconnect = false
    private var reconnectScheduled = false
    private var reconnectAttempt = 0
    private var connectionGeneration = 0
    private var activeServerUrl = ""
    private var activeCameraToken = ""
    private val _isConnected = MutableStateFlow(false)
    val isConnected: StateFlow<Boolean> = _isConnected

    private val _isAuthed = MutableStateFlow(false)
    val isAuthed: StateFlow<Boolean> = _isAuthed

    private val _authError = MutableStateFlow("")
    val authError: StateFlow<String> = _authError

    private val _clientId = MutableStateFlow("")
    val clientId: StateFlow<String> = _clientId

    private val _serverUrl = MutableStateFlow("")
    val serverUrl: StateFlow<String> = _serverUrl

    private val _cameraToken = MutableStateFlow("")
    val cameraToken: StateFlow<String> = _cameraToken

    private val _incomingMessage = MutableStateFlow<StageMessage?>(null)
    val incomingMessage: StateFlow<StageMessage?> = _incomingMessage

    var onSignalReceived: ((String, JSONObject) -> Unit)? = null

    fun connect(serverUrl: String, cameraToken: String) {
        disconnect()
        activeServerUrl = serverUrl
        activeCameraToken = cameraToken
        _serverUrl.value = serverUrl
        _cameraToken.value = cameraToken
        shouldReconnect = true
        reconnectAttempt = 0
        openSocket(connectionGeneration)
    }

    private fun openSocket(generation: Int) {
        if (!shouldReconnect || generation != connectionGeneration) return
        // Convert http://host:port to ws://host:port/ws
        val wsUrl = activeServerUrl
            .trimEnd('/')
            .replace("https://", "wss://")
            .replace("http://", "ws://") + "/ws"

        val request = Request.Builder().url(wsUrl).build()
        val socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (!shouldReconnect || generation != connectionGeneration) {
                    webSocket.close(1000, "Connection replaced")
                    return
                }
                reconnectAttempt = 0
                reconnectScheduled = false
                _isConnected.value = true
                Log.d("ServerConn", "WebSocket connected, sending hello")
                // Send hello message
                val hello = JSONObject().apply {
                    put("type", "hello")
                    put("role", "camera")
                    put("cameraToken", activeCameraToken)
                }
                webSocket.send(hello.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    val type = json.optString("type")
                    if (type == "auth") {
                        val authenticated = json.optBoolean("ok", false)
                        val reason = json.optString("reason")
                        _isAuthed.value = authenticated
                        _authError.value = when (reason) {
                            "invalid-camera-token" -> "Refreshing camera connection..."
                            else -> ""
                        }
                        _clientId.value = json.optString("clientId", "")
                        Log.d("ServerConn", "Auth received: authed=${_isAuthed.value}, clientId=${_clientId.value}")
                        if (!authenticated && reason == "invalid-camera-token") refreshCameraToken(generation)
                    } else if (type == "signal") {
                        val from = json.optString("from")
                        val payload = json.optJSONObject("payload")
                        if (from.isNotEmpty() && payload != null) {
                            if (payload.optString("type") == "camera-message") {
                                val msgId = payload.optString("id")
                                val msgText = payload.optString("text")
                                if (msgId.isNotEmpty()) {
                                    _incomingMessage.value = StageMessage(msgId, msgText)
                                }
                            }
                            onSignalReceived?.invoke(from, payload)
                        }
                    }
                } catch (e: Exception) {
                    Log.e("ServerConn", "Error parsing message", e)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                Log.d("ServerConn", "WebSocket closed: $reason")
                handleSocketEnded(webSocket, generation)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                Log.e("ServerConn", "WebSocket failure", t)
                handleSocketEnded(webSocket, generation)
            }
        })
        webSocket = socket
    }

    private fun handleSocketEnded(socket: WebSocket, generation: Int) {
        if (webSocket !== socket || generation != connectionGeneration) return
        webSocket = null
        _isConnected.value = false
        _isAuthed.value = false
        if (shouldReconnect) scheduleReconnect(generation)
    }

    private fun scheduleReconnect(generation: Int, delayOverride: Long? = null) {
        if (!shouldReconnect || generation != connectionGeneration || reconnectScheduled) return
        reconnectScheduled = true
        val delay = delayOverride ?: minOf(30_000L, 1_000L * (1L shl reconnectAttempt.coerceAtMost(5)))
        reconnectAttempt += 1
        reconnectRunnable = Runnable {
            reconnectScheduled = false
            reconnectRunnable = null
            openSocket(generation)
        }.also { reconnectHandler.postDelayed(it, delay) }
    }

    private fun refreshCameraToken(generation: Int) {
        val inviteUrl = "${activeServerUrl.trimEnd('/')}/camera-invite.json"
        val request = Request.Builder().url(inviteUrl).get().build()
        client.newCall(request).enqueue(object : okhttp3.Callback {
            override fun onFailure(call: okhttp3.Call, error: java.io.IOException) {
                if (generation == connectionGeneration && shouldReconnect) {
                    _authError.value = "Waiting for the stage server to return..."
                }
            }

            override fun onResponse(call: okhttp3.Call, response: Response) {
                val refreshedToken = response.use {
                    if (!it.isSuccessful) "" else JSONObject(it.body?.string().orEmpty()).optString("cameraToken")
                }
                if (generation != connectionGeneration || !shouldReconnect || refreshedToken.isBlank() || refreshedToken == activeCameraToken) return
                activeCameraToken = refreshedToken
                _cameraToken.value = refreshedToken
                _authError.value = "Reconnecting to the stage..."
                val oldSocket = webSocket
                webSocket = null
                oldSocket?.close(1000, "Camera invitation refreshed")
                scheduleReconnect(generation, 0L)
            }
        })
    }

    fun sendSignal(to: String, payload: JSONObject) {
        val msg = JSONObject().apply {
            put("type", "signal")
            put("to", to)
            put("payload", payload)
        }
        webSocket?.send(msg.toString())
    }

    fun registerCamera(label: String, cameraKey: String, cameraOptions: List<Pair<String, String>>) {
        val payload = JSONObject().apply {
            put("type", "register")
            put("label", label)
            put("cameraKey", cameraKey)
            put("cameraOptions", org.json.JSONArray().apply {
                cameraOptions.forEach { (id, optionLabel) ->
                    put(JSONObject().apply {
                        put("id", id)
                        put("label", optionLabel)
                    })
                }
            })
        }
        sendSignal("host", payload)
    }

    fun sendOperatorMessage(text: String) {
        sendSignal("host", JSONObject().apply {
            put("type", "camera-operator-message")
            put("id", "phone-${System.currentTimeMillis()}")
            put("text", text)
        })
    }

    fun replyToOperator(id: String, text: String) {
        sendSignal("host", JSONObject().apply {
            put("type", "camera-message-reply")
            put("id", id)
            put("text", text)
        })
    }

    fun acknowledgeMessage(id: String) {
        sendSignal("host", JSONObject().apply {
            put("type", "camera-message-ack")
            put("id", id)
        })
    }

    fun unregisterCamera() {
        val payload = JSONObject().apply {
            put("type", "unregister")
        }
        sendSignal("host", payload)
    }

    fun clearMessage() {
        _incomingMessage.value = null
    }

    fun disconnect() {
        shouldReconnect = false
        connectionGeneration += 1
        reconnectRunnable?.let(reconnectHandler::removeCallbacks)
        reconnectRunnable = null
        reconnectScheduled = false
        try {
            if (_isAuthed.value) unregisterCamera()
            webSocket?.close(1000, "Camera disconnected")
        } catch (_: Exception) {}
        webSocket = null
        _isConnected.value = false
        _isAuthed.value = false
    }
}
