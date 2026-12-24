package com.addystudio.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.OrientationEventListener
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.EditText
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.MediaStoreOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.core.content.ContextCompat
import com.addystudio.app.databinding.ActivityMainBinding
import com.google.android.material.bottomsheet.BottomSheetDialog
import java.text.SimpleDateFormat
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding

    private var camera: Camera? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var activeRecording: Recording? = null
    private var cameraFacing: Int = CameraSelector.LENS_FACING_FRONT

    private var audioEnabled: Boolean = true
    private var currentZoom: Float = 1.0f
    private var minZoom: Float = 1.0f
    private var maxZoom: Float = 4.0f
    private var lastSavedUri: Uri? = null

    // Teleprompter state
    private val prefs by lazy { getSharedPreferences("addy_studio_prefs", Context.MODE_PRIVATE) }
    private var prompterVisible = true
    private var prompterPlaying = false
    private var prompterMirrored = false
    private var prompterSpeedPx = 42
    private var prompterFontSp = 22f
    private var prompterAlpha = 0.65f
    private var rotationMode: Int = ROTATE_AUTO
    private var detectedAngle: Int = 0

    private val handler = Handler(Looper.getMainLooper())
    private var recStartMs = 0L
    private var orientationListener: OrientationEventListener? = null

    private val scrollRunnable = object : Runnable {
        override fun run() {
            if (prompterPlaying && prompterVisible) {
                val dy = maxOf(1, (prompterSpeedPx / 25))
                binding.prompterScroll.smoothScrollBy(0, dy)
                handler.postDelayed(this, 32L)
            }
        }
    }

    private val timerRunnable = object : Runnable {
        override fun run() {
            if (activeRecording != null) {
                val elapsedSec = ((System.currentTimeMillis() - recStartMs) / 1000L).coerceAtLeast(0L)
                val mins = elapsedSec / 60L
                val secs = elapsedSec % 60L
                binding.tvRecTimer.text = String.format(Locale.US, "REC %02d:%02d", mins, secs)
                handler.postDelayed(this, 250L)
            }
        }
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        if (hasCameraPermission()) {
            startCamera()
        } else {
            Toast.makeText(this, "Camera permission is required to record", Toast.LENGTH_LONG).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        loadPrompterPrefs()
        setupUi()
        setupOrientationListener()
        setupPinchZoom()
        requestRequiredPermissions()

        // Automatic GitHub Release update checker
        UpdateChecker.checkForUpdates(this)
    }

    private fun loadPrompterPrefs() {
        val defaultScript = """
            Hey everyone, welcome to Addy Studio!

            This version records full native 1080p video with crystal-clear audio directly into your Gallery under Movies/AddyStudio.

            Rotate your phone anytime and the teleprompter automatically rotates with you.

            Tap the Script button to edit or paste your own script!
        """.trimIndent()

        val savedScript = prefs.getString("script_text", defaultScript) ?: defaultScript
        prompterSpeedPx = prefs.getInt("prompter_speed", 42)
        prompterFontSp = prefs.getFloat("prompter_font_sp", 22f)
        prompterAlpha = prefs.getFloat("prompter_alpha", 0.65f)
        rotationMode = prefs.getInt("rotation_mode", ROTATE_AUTO)

        binding.tvPrompterScript.text = savedScript
        binding.tvPrompterScript.textSize = prompterFontSp
        binding.tvSpeed.text = prompterSpeedPx.toString()
        binding.prompterCard.alpha = prompterAlpha.coerceIn(0.25f, 1.0f)
        updateRotationLabel()
    }

    private fun setupUi() {
        // Record / Stop shutter
        binding.btnRecord.setOnClickListener {
            animateTap(it)
            toggleRecording()
        }

        // Flip Camera (bottom dock beside shutter)
        binding.btnFlipCamera.setOnClickListener {
            animateTap(it)
            if (activeRecording != null) return@setOnClickListener
            cameraFacing = if (cameraFacing == CameraSelector.LENS_FACING_FRONT) {
                CameraSelector.LENS_FACING_BACK
            } else {
                CameraSelector.LENS_FACING_FRONT
            }
            currentZoom = 1.0f
            startCamera()
        }

        // Mic toggle
        binding.btnMic.setOnClickListener {
            animateTap(it)
            if (activeRecording != null) return@setOnClickListener
            audioEnabled = !audioEnabled
            binding.btnMic.text = if (audioEnabled) "🎤" else "🔇"
            Toast.makeText(
                this,
                if (audioEnabled) "Microphone ON" else "Microphone MUTED",
                Toast.LENGTH_SHORT
            ).show()
        }

        // Script bottom sheet
        binding.btnScript.setOnClickListener {
            animateTap(it)
            showScriptSheet()
        }

        // Open latest clip / Gallery list
        binding.btnClips.setOnClickListener {
            animateTap(it)
            showClipsDialog()
        }

        // Teleprompter controls
        binding.btnPrompterPlay.setOnClickListener {
            animateTap(it)
            setPrompterPlaying(!prompterPlaying)
        }

        binding.btnPrompterReset.setOnClickListener {
            animateTap(it)
            binding.prompterScroll.smoothScrollTo(0, 0)
        }

        binding.btnSpeedDown.setOnClickListener {
            animateTap(it)
            prompterSpeedPx = (prompterSpeedPx - 8).coerceAtLeast(15)
            binding.tvSpeed.text = prompterSpeedPx.toString()
            prefs.edit().putInt("prompter_speed", prompterSpeedPx).apply()
        }

        binding.btnSpeedUp.setOnClickListener {
            animateTap(it)
            prompterSpeedPx = (prompterSpeedPx + 8).coerceAtMost(160)
            binding.tvSpeed.text = prompterSpeedPx.toString()
            prefs.edit().putInt("prompter_speed", prompterSpeedPx).apply()
        }

        binding.btnPrompterMirror.setOnClickListener {
            animateTap(it)
            prompterMirrored = !prompterMirrored
            binding.tvPrompterScript.scaleX = if (prompterMirrored) -1f else 1f
            binding.btnPrompterMirror.setBackgroundResource(
                if (prompterMirrored) R.drawable.bg_teal_pill else R.drawable.bg_glass_pill
            )
        }

        binding.btnPrompterHide.setOnClickListener {
            animateTap(it)
            prompterVisible = false
            setPrompterPlaying(false)
            binding.prompterCard.visibility = View.GONE
        }

        // Teleprompter rotation pill (Auto / 0° / 90° / -90° / 180°)
        binding.btnRotateMode.setOnClickListener {
            animateTap(it)
            rotationMode = when (rotationMode) {
                ROTATE_AUTO -> 0
                0 -> 90
                90 -> -90
                -90 -> 180
                else -> ROTATE_AUTO
            }
            prefs.edit().putInt("rotation_mode", rotationMode).apply()
            applyPrompterRotation()
        }

        // Zoom preset pills
        binding.btnZoom1.setOnClickListener { animateTap(it); setZoomRatio(1.0f) }
        binding.btnZoom15.setOnClickListener { animateTap(it); setZoomRatio(1.5f) }
        binding.btnZoom2.setOnClickListener { animateTap(it); setZoomRatio(2.0f) }
        binding.btnZoom3.setOnClickListener { animateTap(it); setZoomRatio(3.0f) }
        binding.btnZoomToggle.setOnClickListener {
            animateTap(it)
            binding.zoomSliderContainer.visibility =
                if (binding.zoomSliderContainer.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        }

        binding.seekZoom.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                if (!fromUser) return
                val ratio = minZoom + (maxZoom - minZoom) * (progress / 100f)
                setZoomRatio(ratio)
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })
    }

    private fun animateTap(view: View) {
        view.animate().scaleX(0.92f).scaleY(0.92f).setDuration(75).withEndAction {
            view.animate().scaleX(1f).scaleY(1f).setDuration(110).start()
        }.start()
    }

    private fun setupOrientationListener() {
        orientationListener = object : OrientationEventListener(this, SensorManager.SENSOR_DELAY_NORMAL) {
            override fun onOrientationChanged(orientation: Int) {
                if (orientation == ORIENTATION_UNKNOWN) return
                val nextAngle = when {
                    orientation in 60..120 -> -90
                    orientation in 240..300 -> 90
                    orientation in 150..210 -> 180
                    orientation <= 35 || orientation >= 325 -> 0
                    else -> detectedAngle
                }
                if (nextAngle != detectedAngle) {
                    detectedAngle = nextAngle
                    if (rotationMode == ROTATE_AUTO) {
                        applyPrompterRotation()
                    }
                }
            }
        }
        orientationListener?.enable()
    }

    private fun applyPrompterRotation() {
        val targetAngle = if (rotationMode == ROTATE_AUTO) detectedAngle else rotationMode
        val isSideways = (targetAngle == 90 || targetAngle == -90)

        val density = resources.displayMetrics.density
        val lp = binding.prompterCard.layoutParams as android.widget.FrameLayout.LayoutParams
        if (isSideways) {
            lp.width = (360 * density).toInt()
            lp.height = (220 * density).toInt()
            lp.gravity = android.view.Gravity.CENTER
            lp.topMargin = 0
        } else {
            lp.width = (325 * density).toInt()
            lp.height = (220 * density).toInt()
            lp.gravity = android.view.Gravity.TOP or android.view.Gravity.CENTER_HORIZONTAL
            lp.topMargin = (62 * density).toInt()
        }
        binding.prompterCard.layoutParams = lp
        binding.prompterCard.animate().rotation(targetAngle.toFloat()).setDuration(240).start()
        updateRotationLabel()
    }

    private fun updateRotationLabel() {
        val targetAngle = if (rotationMode == ROTATE_AUTO) detectedAngle else rotationMode
        binding.btnRotateMode.text = if (rotationMode == ROTATE_AUTO) {
            "Auto $targetAngle°"
        } else {
            "${rotationMode}°"
        }
        binding.btnRotateMode.setBackgroundResource(
            if (rotationMode == ROTATE_AUTO) R.drawable.bg_teal_pill else R.drawable.bg_amber_pill
        )
        binding.btnRotateMode.setTextColor(
            ContextCompat.getColor(
                this,
                if (rotationMode == ROTATE_AUTO) R.color.studio_teal else R.color.studio_amber
            )
        )
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupPinchZoom() {
        val scaleDetector = ScaleGestureDetector(
            this,
            object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                override fun onScale(detector: ScaleGestureDetector): Boolean {
                    val next = (currentZoom * detector.scaleFactor).coerceIn(minZoom, maxZoom)
                    setZoomRatio(next)
                    return true
                }
            }
        )
        binding.previewView.setOnTouchListener { _, event ->
            scaleDetector.onTouchEvent(event)
            true
        }
    }

    private fun setZoomRatio(ratio: Float) {
        val clamped = ratio.coerceIn(minZoom, maxZoom)
        currentZoom = clamped
        camera?.cameraControl?.setZoomRatio(clamped)
        binding.btnZoomToggle.text = String.format(Locale.US, "%.1f×", clamped)

        val progress = if (maxZoom > minZoom) {
            (((clamped - minZoom) / (maxZoom - minZoom)) * 100f).toInt().coerceIn(0, 100)
        } else 0
        binding.seekZoom.progress = progress

        binding.btnZoom1.setBackgroundResource(if (kotlin.math.abs(clamped - 1.0f) < 0.12f) R.drawable.bg_amber_pill else 0)
        binding.btnZoom15.setBackgroundResource(if (kotlin.math.abs(clamped - 1.5f) < 0.12f) R.drawable.bg_amber_pill else 0)
        binding.btnZoom2.setBackgroundResource(if (kotlin.math.abs(clamped - 2.0f) < 0.12f) R.drawable.bg_amber_pill else 0)
        binding.btnZoom3.setBackgroundResource(if (kotlin.math.abs(clamped - 3.0f) < 0.12f) R.drawable.bg_amber_pill else 0)
    }

    private fun setPrompterPlaying(playing: Boolean) {
        prompterPlaying = playing
        binding.btnPrompterPlay.text = if (playing) "Pause" else "Play"
        handler.removeCallbacks(scrollRunnable)
        if (playing) {
            handler.post(scrollRunnable)
        }
    }

    private fun hasCameraPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun hasAudioPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun requestRequiredPermissions() {
        val needed = mutableListOf<String>()
        if (!hasCameraPermission()) needed.add(Manifest.permission.CAMERA)
        if (!hasAudioPermission()) needed.add(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VIDEO) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.READ_MEDIA_VIDEO)
            }
        } else if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }

        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        } else {
            startCamera()
        }
    }

    private fun startCamera() {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            val cameraProvider = providerFuture.get()
            val preview = Preview.Builder().build().also {
                it.setSurfaceProvider(binding.previewView.surfaceProvider)
            }

            val recorder = Recorder.Builder()
                .setQualitySelector(
                    QualitySelector.from(
                        Quality.FHD,
                        FallbackStrategy.higherQualityOrLowerThan(Quality.FHD)
                    )
                )
                .build()

            videoCapture = VideoCapture.withOutput(recorder)

            val selector = CameraSelector.Builder()
                .requireLensFacing(cameraFacing)
                .build()

            try {
                cameraProvider.unbindAll()
                camera = cameraProvider.bindToLifecycle(this, selector, preview, videoCapture)
                camera?.cameraInfo?.zoomState?.observe(this) { state ->
                    minZoom = state.minZoomRatio
                    maxZoom = state.maxZoomRatio.coerceAtMost(6.0f)
                }
                setZoomRatio(1.0f)
            } catch (e: Exception) {
                Toast.makeText(this, "Camera failed: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }, ContextCompat.getMainExecutor(this))
    }

    @SuppressLint("MissingPermission")
    private fun toggleRecording() {
        val existing = activeRecording
        if (existing != null) {
            existing.stop()
            activeRecording = null
            setPrompterPlaying(false)
            handler.removeCallbacks(timerRunnable)
            return
        }

        val vc = videoCapture ?: return

        val name = "AddyStudio_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US)
            .format(System.currentTimeMillis())

        val contentValues = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/AddyStudio")
            }
        }

        val outputOptions = MediaStoreOutputOptions.Builder(
            contentResolver,
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        ).setContentValues(contentValues).build()

        var pending = vc.output.prepareRecording(this, outputOptions)
        if (audioEnabled && hasAudioPermission()) {
            pending = pending.withAudioEnabled()
        }

        activeRecording = pending.start(ContextCompat.getMainExecutor(this)) { event ->
            when (event) {
                is VideoRecordEvent.Start -> {
                    recStartMs = System.currentTimeMillis()
                    binding.shutterInner.setBackgroundResource(R.drawable.bg_shutter_inner_rec)
                    binding.tvRecTimer.visibility = View.VISIBLE
                    handler.post(timerRunnable)
                    if (prompterVisible) {
                        binding.prompterScroll.scrollTo(0, 0)
                        setPrompterPlaying(true)
                    }
                }
                is VideoRecordEvent.Finalize -> {
                    activeRecording = null
                    binding.shutterInner.setBackgroundResource(R.drawable.bg_shutter_inner_idle)
                    binding.tvRecTimer.visibility = View.GONE
                    handler.removeCallbacks(timerRunnable)
                    setPrompterPlaying(false)

                    if (!event.hasError()) {
                        val savedUri = event.outputResults.outputUri
                        lastSavedUri = savedUri
                        Toast.makeText(
                            this,
                            "Saved to Gallery: Movies/AddyStudio",
                            Toast.LENGTH_LONG
                        ).show()
                        // Open native PreviewActivity immediately with crystal-clear audio playback
                        val intent = Intent(this, PreviewActivity::class.java).apply {
                            putExtra(PreviewActivity.EXTRA_VIDEO_URI, savedUri.toString())
                            putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, name)
                        }
                        startActivity(intent)
                    } else {
                        Toast.makeText(
                            this,
                            "Recording error: ${event.error}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
        }
    }

    private fun showScriptSheet() {
        val dialog = BottomSheetDialog(this)
        val view = layoutInflater.inflate(R.layout.bottom_sheet_script, null)
        val etScript = view.findViewById<EditText>(R.id.etScript)
        val seekFontSize = view.findViewById<SeekBar>(R.id.seekFontSize)
        val seekOpacity = view.findViewById<SeekBar>(R.id.seekOpacity)
        val btnSave = view.findViewById<TextView>(R.id.btnSaveScript)
        val btnShowHide = view.findViewById<TextView>(R.id.btnSheetShowPrompter)

        etScript.setText(binding.tvPrompterScript.text)
        seekFontSize.progress = (prompterFontSp - 14f).toInt().coerceIn(0, 26)
        seekOpacity.progress = ((prompterAlpha - 0.2f) * 100f).toInt().coerceIn(0, 80)

        btnShowHide.text = if (prompterVisible) "Hide Prompter" else "Show Prompter"
        btnShowHide.setOnClickListener {
            prompterVisible = !prompterVisible
            binding.prompterCard.visibility = if (prompterVisible) View.VISIBLE else View.GONE
            if (!prompterVisible) setPrompterPlaying(false)
            dialog.dismiss()
        }

        btnSave.setOnClickListener {
            val newScript = etScript.text.toString()
            prompterFontSp = 14f + seekFontSize.progress
            prompterAlpha = 0.2f + (seekOpacity.progress / 100f)

            binding.tvPrompterScript.text = newScript
            binding.tvPrompterScript.textSize = prompterFontSp
            binding.prompterCard.alpha = prompterAlpha.coerceIn(0.25f, 1.0f)

            prompterVisible = true
            binding.prompterCard.visibility = View.VISIBLE

            prefs.edit()
                .putString("script_text", newScript)
                .putFloat("prompter_font_sp", prompterFontSp)
                .putFloat("prompter_alpha", prompterAlpha)
                .apply()

            Toast.makeText(this, "Script saved", Toast.LENGTH_SHORT).show()
            dialog.dismiss()
        }

        dialog.setContentView(view)
        dialog.show()
    }

    private fun showClipsDialog() {
        val uris = mutableListOf<Pair<String, Uri>>()
        val projection = arrayOf(
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME
        )
        val selection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            "${MediaStore.Video.Media.RELATIVE_PATH} LIKE ?"
        } else null
        val args = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            arrayOf("%AddyStudio%")
        } else null

        contentResolver.query(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            args,
            "${MediaStore.Video.Media.DATE_ADDED} DESC"
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
            while (cursor.moveToNext() && uris.size < 25) {
                val id = cursor.getLong(idCol)
                val name = cursor.getString(nameCol)
                val uri = Uri.withAppendedPath(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id.toString())
                uris.add(name to uri)
            }
        }

        if (uris.isEmpty()) {
            val fallback = lastSavedUri
            if (fallback != null) {
                startActivity(Intent(this, PreviewActivity::class.java).apply {
                    putExtra(PreviewActivity.EXTRA_VIDEO_URI, fallback.toString())
                    putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, "Latest Recording")
                })
            } else {
                Toast.makeText(this, "No videos saved yet in Movies/AddyStudio", Toast.LENGTH_SHORT).show()
            }
            return
        }

        val names = uris.map { it.first }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Saved Videos (${uris.size})")
            .setItems(names) { _, idx ->
                val (name, uri) = uris[idx]
                startActivity(Intent(this, PreviewActivity::class.java).apply {
                    putExtra(PreviewActivity.EXTRA_VIDEO_URI, uri.toString())
                    putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, name)
                })
            }
            .setNegativeButton("Close", null)
            .show()
    }

    override fun onDestroy() {
        super.onDestroy()
        handler.removeCallbacksAndMessages(null)
        orientationListener?.disable()
        activeRecording?.stop()
    }

    companion object {
        private const val ROTATE_AUTO = -999
    }
}
