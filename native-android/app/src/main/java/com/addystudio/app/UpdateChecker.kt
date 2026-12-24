package com.addystudio.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

object UpdateChecker {
    private const val CURRENT_VERSION = "2.0.0"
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

                val title = json.optString("name", "Addy Studio $tag")
                val notes = json.optString("body", "Bug fixes and improvements.")
                var downloadUrl = json.optString("html_url", "https://github.com/avadhutgiri12/addy-studio/releases/latest")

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
                    androidx.appcompat.app.AlertDialog.Builder(activity)
                        .setTitle("Update Available: $title")
                        .setMessage("Current: v$CURRENT_VERSION → Latest: $tag\n\n$notes")
                        .setPositiveButton("Download APK") { _, _ ->
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl))
                            activity.startActivity(intent)
                        }
                        .setNegativeButton("Later", null)
                        .show()
                }
            } catch (_: Exception) {
                // Silent when offline
            }
        }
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
