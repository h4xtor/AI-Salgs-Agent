package dk.lense.salgsrobot

import android.os.Handler
import android.os.Looper
import android.os.SystemClock

object LensSession {
    @Volatile var connected = false
    private var deadline = 0L
    private val timer = Handler(Looper.getMainLooper())
    var onResult: ((List<String>) -> Unit)? = null
        private set
    fun active() = connected && SystemClock.elapsedRealtime() < deadline
    fun stop() {
        deadline = 0
        onResult = null
        timer.removeCallbacksAndMessages(null)
    }
    fun begin(callback: (List<String>) -> Unit) {
        stop()
        if (!connected) return
        deadline = SystemClock.elapsedRealtime() + 30000
        onResult = callback
        timer.postDelayed({ stop() }, 30000)
    }
}
