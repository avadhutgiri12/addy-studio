package com.addystudio.app

import android.app.Activity
import android.app.Dialog
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.view.LayoutInflater
import android.view.ViewGroup
import android.view.Window
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

object UpdateChecker {
    private const val CURRENT_VERSION = "2.3.0"
    private const val RELEASES_API =
        "https://api.github.com/repos/avadhutgiri12/addy-studio/releases/latest"

    fun checkForUpdates(activity: Activity) {
        thread {
            try {
                val url = URL(RELEASES_API)
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "GET"
                conn.setRequestProperty("Accept", "application/vnd.github+json")
                conn.connectTimeout = 6000
                conn.readTimeout = 6000
                if (conn.responseCode != 200) return@thread

                val body = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()

                val json = JSONObject(body)
                val tag = json.optString("tag_name", "")
                if (tag.isEmpty() || !isNewer(tag, CURRENT_VERSION)) return@thread

                val rawNotes = json.optString("body", "Bug fixes and improvements.")
                val cleanNotes = cleanMarkdown(rawNotes)
                var downloadUrl = json.optString(
                    "html_url",
                    "https://github.com/avadhutgiri12/addy-studio/releases/latest"
                )

                val assets = json.optJSONArray("assets")
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.getJSONObject(i)
                        val name = a.optString("name", "")
                        if (name.endsWith(".apk", ignoreCase = true)) {
                            downloadUrl = a.optString("browser_download_url", downloadUrl)
                            break
                        }
                    }
                }

                activity.runOnUiThread {
                    if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                    showUpdateDialog(activity, tag, cleanNotes, downloadUrl)
                }
            } catch (_: Exception) {
                // Silent when offline
            }
        }
    }

    private fun showUpdateDialog(
        activity: Activity,
        latestTag: String,
        notes: String,
        downloadUrl: String
    ) {
        val dialog = Dialog(activity)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val view = LayoutInflater.from(activity).inflate(R.layout.dialog_update, null)

        val tvVersion = view.findViewById<TextView>(R.id.tvUpdateVersion)
        val tvNotes = view.findViewById<TextView>(R.id.tvUpdateNotes)
        val btnLater = view.findViewById<TextView>(R.id.btnUpdateLater)
        val btnDownload = view.findViewById<TextView>(R.id.btnUpdateDownload)

        tvVersion.text = "v$CURRENT_VERSION → $latestTag"
        tvNotes.text = notes

        btnLater.setOnClickListener {
            dialog.dismiss()
        }
        btnDownload.setOnClickListener {
            dialog.dismiss()
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl)))
        }

        dialog.setContentView(view)
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setLayout(
                (activity.resources.displayMetrics.widthPixels * 0.90).toInt(),
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            setDimAmount(0.55f)
        }

        view.alpha = 0f
        view.scaleX = 0.92f
        view.scaleY = 0.92f
        dialog.show()
        view.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(240)
            .start()
    }

    private fun cleanMarkdown(raw: String): String {
        return raw
            .replace(Regex("###\\s*"), "")
            .replace("**", "")
            .replace("`", "")
            .replace(Regex("^- ", RegexOption.MULTILINE), "• ")
            .trim()
    }

    private fun parseVersion(v: String): List<Int> {
        return v.removePrefix("v").removePrefix("V")
            .split(Regex("[^0-9]+"))
            .filter { it.isNotEmpty() }
            .mapNotNull { it.toIntOrNull() }
    }

    private fun isNewer(latest: String, current: String): Boolean {
        val a = parseVersion(latest)
        val b = parseVersion(current)
        val maxLen = maxOf(a.size, b.size)
        for (i in 0 until maxLen) {
            val av = a.getOrElse(i) { 0 }
            val bv = b.getOrElse(i) { 0 }
            if (av > bv) return true
            if (av < bv) return false
        }
        return false
    }
}
