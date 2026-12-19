package dk.lense.salgsrobot

import android.accessibilityservice.AccessibilityService

import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

// Only packaged in previewDebug. No gestures, images, persisted text or network.
class LensReader : AccessibilityService() {
    private var lensWindow = -1
    private var previous = 0
    override fun onServiceConnected() { LensSession.connected = true }
    override fun onDestroy() { LensSession.connected = false; onInterrupt(); super.onDestroy() }
    override fun onInterrupt() { LensSession.stop(); lensWindow = -1; previous = 0 }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        if (!LensSession.active() || event.packageName?.toString() != GOOGLE) return
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            val name = event.className?.toString().orEmpty()
            if (name.startsWith("com.google.android.apps.") && name.contains(".lens.")) {
                lensWindow = event.windowId
                previous = 0
            } else if (name.endsWith("Activity")) { onInterrupt(); return }
        }
        if (lensWindow < 0 || event.windowId != lensWindow) return
        val root = rootInActiveWindow ?: return
        if (root.packageName?.toString() != GOOGLE || root.windowId != lensWindow) return
        val titles = linkedSetOf<String>()
        var budget = 220
        fun collect(node: AccessibilityNodeInfo, depth: Int) {
            if (--budget < 0 || depth > 24 || node.isPassword || node.isEditable || node.packageName?.toString() != GOOGLE) return
            if (node.isVisibleToUser) {
                val value = (node.text ?: node.contentDescription)?.toString()?.trim().orEmpty()
                if (value.length in 8..160 && value.none { it in "@\n/" } && value.count { it.isLetter() } >= 5) titles.add(value)
            }
            for (i in 0 until node.childCount.coerceAtMost(60)) {
                if (budget <= 0) break
                node.getChild(i)?.let { collect(it, depth + 1) }
            }
        }
        collect(root, 0)
        val candidates = titles.take(30)
        if (candidates.isNotEmpty() && candidates.hashCode() != previous && LensSession.active()) {
            previous = candidates.hashCode()
            LensSession.onResult?.invoke(candidates)
        }
    }
    companion object { const val GOOGLE = "com.google.android.googlequicksearchbox" }
}
