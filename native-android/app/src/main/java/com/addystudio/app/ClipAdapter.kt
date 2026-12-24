package com.addystudio.app

import android.content.ContentResolver
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import java.util.Locale
import java.util.concurrent.Executors

data class SavedClip(
    val id: Long,
    val title: String,
    val uri: Uri,
    val durationMs: Long
)

class ClipAdapter(
    private val clips: List<SavedClip>,
    private val contentResolver: ContentResolver,
    private val onClipClick: (SavedClip) -> Unit
) : RecyclerView.Adapter<ClipAdapter.ClipVH>() {

    private val thumbExecutor = Executors.newFixedThreadPool(3)

    class ClipVH(view: View) : RecyclerView.ViewHolder(view) {
        val ivThumb: ImageView = view.findViewById(R.id.ivThumb)
        val tvDuration: TextView = view.findViewById(R.id.tvClipDuration)
        val tvTitle: TextView = view.findViewById(R.id.tvClipTitle)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ClipVH {
        val v = LayoutInflater.from(parent.context)
            .inflate(R.layout.item_clip_thumb, parent, false)
        return ClipVH(v)
    }

    override fun getItemCount(): Int = clips.size

    override fun onBindViewHolder(holder: ClipVH, position: Int) {
        val clip = clips[position]
        holder.tvTitle.text = clip.title
        holder.tvDuration.text = formatDuration(clip.durationMs)
        holder.ivThumb.setImageBitmap(null)
        holder.ivThumb.tag = clip.uri.toString()

        holder.itemView.setOnClickListener {
            onClipClick(clip)
        }

        thumbExecutor.execute {
            val bmp: Bitmap? = try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    contentResolver.loadThumbnail(clip.uri, Size(480, 640), null)
                } else {
                    @Suppress("DEPRECATION")
                    MediaStore.Video.Thumbnails.getThumbnail(
                        contentResolver,
                        clip.id,
                        MediaStore.Video.Thumbnails.MINI_KIND,
                        null
                    )
                }
            } catch (_: Exception) {
                null
            }

            if (bmp != null) {
                holder.ivThumb.post {
                    if (holder.ivThumb.tag == clip.uri.toString()) {
                        holder.ivThumb.setImageBitmap(bmp)
                    }
                }
            }
        }
    }

    private fun formatDuration(durationMs: Long): String {
        val totalSec = (durationMs / 1000L).coerceAtLeast(0L)
        val mins = totalSec / 60L
        val secs = totalSec % 60L
        return String.format(Locale.US, "%02d:%02d", mins, secs)
    }
}
