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
import android.widget.ImageView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.dynamicanimation.animation.DynamicAnimation
import androidx.dynamicanimation.animation.SpringAnimation
import androidx.dynamicanimation.animation.SpringForce
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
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
    private var prompterAlpha = 0.85f
    private var rotationMode: Int = ROTATE_AUTO
    private var detectedAngle: Int = 0

    private val handler = Handler(Looper.getMainLooper())
    private var recStartMs = 0L
    private var orientationListener: OrientationEventListener? = null

    // Smooth sub-pixel scroll accumulator
    private var scrollAccumulator = 0f

    private val scrollRunnable = object : Runnable {
        override fun run() {
            if (prompterPlaying && prompterVisible) {
                scrollAccumulator += prompterSpeedPx / 30f
                val step = scrollAccumulator.toInt()
                if (step >= 1) {
                    binding.prompterScroll.scrollBy(0, step)
                    scrollAccumulator -= step
                }
                handler.postDelayed(this, 33L)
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

        // Check GitHub Releases for newer APKs
        UpdateChecker.checkForUpdates(this)
    }

    private fun loadPrompterPrefs() {
        val defaultScript = """
            Hey everyone, welcome to Addy Studio!

            This version features Liquid Glass v3 navigation, a Frosted Glass teleprompter, real thumbnail previews, and native 1080p audio & video recording directly to your Gallery.

            Rotate your phone anytime and the teleprompter automatically follows your angle.

            Tap the Script icon to edit your script or fine-tune the scroll speed!
        """.trimIndent()

        val savedScript = prefs.getString("script_text", defaultScript) ?: defaultScript
        prompterSpeedPx = prefs.getInt("prompter_speed", 42)
        prompterFontSp = prefs.getFloat("prompter_font_sp", 22f)
        prompterAlpha = prefs.getFloat("prompter_alpha", 0.85f)
        rotationMode = prefs.getInt("rotation_mode", ROTATE_AUTO)

        binding.tvPrompterScript.text = savedScript
        binding.tvPrompterScript.textSize = prompterFontSp
        binding.tvSpeed.text = prompterSpeedPx.toString()
        binding.prompterCard.alpha = prompterAlpha.coerceIn(0.35f, 1.0f)
        updateRotationLabel()
    }

    private fun setupUi() {
        // Record / Stop shutter
        binding.btnRecord.setOnClickListener {
            springTap(it)
            toggleRecording()
        }

        // Flip Camera (bottom dock beside shutter)
        binding.btnFlipCamera.setOnClickListener {
            springTap(it)
            if (activeRecording != null) return@setOnClickListener
            cameraFacing = if (cameraFacing == CameraSelector.LENS_FACING_FRONT) {
                CameraSelector.LENS_FACING_BACK
            } else {
                CameraSelector.LENS_FACING_FRONT
            }
            currentZoom = 1.0f
            startCamera()
        }

        // Mic toggle (pure vector icons)
        binding.btnMic.setOnClickListener {
            springTap(it)
            if (activeRecording != null) return@setOnClickListener
            audioEnabled = !audioEnabled
            binding.btnMic.setImageResource(if (audioEnabled) R.drawable.ic_mic else R.drawable.ic_mic_off)
            Toast.makeText(
                this,
                if (audioEnabled) "Microphone ON" else "Microphone MUTED",
                Toast.LENGTH_SHORT
            ).show()
        }

        // Script bottom sheet
        binding.btnScript.setOnClickListener {
            springTap(it)
            showScriptSheet()
        }

        // Saved Clips visual thumbnail sheet
        binding.btnClips.setOnClickListener {
            springTap(it)
            showClipsSheet()
        }

        // Teleprompter controls
        binding.btnPrompterPlay.setOnClickListener {
            springTap(it)
            setPrompterPlaying(!prompterPlaying)
        }

        binding.btnPrompterReset.setOnClickListener {
            springTap(it)
            scrollAccumulator = 0f
            binding.prompterScroll.smoothScrollTo(0, 0)
        }

        binding.btnSpeedDown.setOnClickListener {
            springTap(it)
            updatePrompterSpeed(prompterSpeedPx - 8)
        }

        binding.btnSpeedUp.setOnClickListener {
            springTap(it)
            updatePrompterSpeed(prompterSpeedPx + 8)
        }

        binding.btnPrompterMirror.setOnClickListener {
            springTap(it)
            prompterMirrored = !prompterMirrored
            binding.tvPrompterScript.scaleX = if (prompterMirrored) -1f else 1f
            binding.btnPrompterMirror.setBackgroundResource(
                if (prompterMirrored) R.drawable.bg_liquid_teal else R.drawable.bg_liquid_button
            )
        }

        binding.btnPrompterHide.setOnClickListener {
            springTap(it)
            prompterVisible = false
            setPrompterPlaying(false)
            binding.prompterCard.visibility = View.GONE
        }

        // Teleprompter rotation pill (Auto / 0° / 90° / -90° / 180°)
        binding.btnRotateMode.setOnClickListener {
            springTap(it)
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
        binding.btnZoom1.setOnClickListener { springTap(it); setZoomRatio(1.0f) }
        binding.btnZoom15.setOnClickListener { springTap(it); setZoomRatio(1.5f) }
        binding.btnZoom2.setOnClickListener { springTap(it); setZoomRatio(2.0f) }
        binding.btnZoom3.setOnClickListener { springTap(it); setZoomRatio(3.0f) }
        binding.btnZoomToggle.setOnClickListener {
            springTap(it)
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

    private fun updatePrompterSpeed(next: Int) {
        prompterSpeedPx = next.coerceIn(15, 160)
        binding.tvSpeed.text = prompterSpeedPx.toString()
        prefs.edit().putInt("prompter_speed", prompterSpeedPx).apply()
    }

    /**
     * Liquid Glass v3 Law 5: Damped spring press (stiffness 340, damping ratio ~0.65).
     */
    private fun springTap(view: View) {
        view.scaleX = 0.88f
        view.scaleY = 0.88f
        SpringAnimation(view, DynamicAnimation.SCALE_X, 1f).apply {
            spring = SpringForce(1f).apply {
                stiffness = 340f
                dampingRatio = 0.62f
            }
            start()
        }
        SpringAnimation(view, DynamicAnimation.SCALE_Y, 1f).apply {
            spring = SpringForce(1f).apply {
                stiffness = 340f
                dampingRatio = 0.62f
            }
            start()
        }
    }

    /**
     * Smoothly morphs the red shutter core between a 46dp circle and a small 24dp rounded square.
     */
    private fun animateShutterState(isRecording: Boolean) {
        val targetScale = if (isRecording) 0.52f else 1.0f
        binding.shutterInner.setBackgroundResource(
            if (isRecording) R.drawable.bg_shutter_inner_rec else R.drawable.bg_shutter_inner_idle
        )
        SpringAnimation(binding.shutterInner, DynamicAnimation.SCALE_X, targetScale).apply {
            spring = SpringForce(targetScale).apply {
                stiffness = 340f
                dampingRatio = 0.68f
            }
            start()
        }
        SpringAnimation(binding.shutterInner, DynamicAnimation.SCALE_Y, targetScale).apply {
            spring = SpringForce(targetScale).apply {
                stiffness = 340f
                dampingRatio = 0.68f
            }
            start()
        }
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
            lp.height = (224 * density).toInt()
            lp.gravity = android.view.Gravity.CENTER
            lp.topMargin = 0
        } else {
            lp.width = (328 * density).toInt()
            lp.height = (226 * density).toInt()
            lp.gravity = android.view.Gravity.TOP or android.view.Gravity.CENTER_HORIZONTAL
            lp.topMargin = (62 * density).toInt()
        }
        binding.prompterCard.layoutParams = lp
        binding.prompterCard.animate().rotation(targetAngle.toFloat()).setDuration(240).start()
        updateRotationLabel()
    }

    private fun updateRotationLabel() {
        val targetAngle = if (rotationMode == ROTATE_AUTO) detectedAngle else rotationMode
        binding.tvRotateMode.text = if (rotationMode == ROTATE_AUTO) {
            "Auto $targetAngle°"
        } else {
            "${rotationMode}°"
        }
        binding.btnRotateMode.setBackgroundResource(
            if (rotationMode == ROTATE_AUTO) R.drawable.bg_liquid_teal else R.drawable.bg_liquid_amber
        )
        binding.tvRotateMode.setTextColor(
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

        binding.btnZoom1.setBackgroundResource(if (kotlin.math.abs(clamped - 1.0f) < 0.12f) R.drawable.bg_liquid_amber else 0)
        binding.btnZoom15.setBackgroundResource(if (kotlin.math.abs(clamped - 1.5f) < 0.12f) R.drawable.bg_liquid_amber else 0)
        binding.btnZoom2.setBackgroundResource(if (kotlin.math.abs(clamped - 2.0f) < 0.12f) R.drawable.bg_liquid_amber else 0)
        binding.btnZoom3.setBackgroundResource(if (kotlin.math.abs(clamped - 3.0f) < 0.12f) R.drawable.bg_liquid_amber else 0)
    }

    private fun setPrompterPlaying(playing: Boolean) {
        prompterPlaying = playing
        binding.tvPrompterPlay.text = if (playing) "Pause" else "Play"
        binding.ivPrompterPlay.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        binding.btnPrompterPlay.setBackgroundResource(
            if (playing) R.drawable.bg_liquid_teal else R.drawable.bg_liquid_pill
        )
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
                    animateShutterState(true)
                    binding.tvRecTimer.visibility = View.VISIBLE
                    handler.post(timerRunnable)
                    if (prompterVisible) {
                        scrollAccumulator = 0f
                        binding.prompterScroll.scrollTo(0, 0)
                        setPrompterPlaying(true)
                    }
                }
                is VideoRecordEvent.Finalize -> {
                    activeRecording = null
                    animateShutterState(false)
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
                        startActivity(Intent(this, PreviewActivity::class.java).apply {
                            putExtra(PreviewActivity.EXTRA_VIDEO_URI, savedUri.toString())
                            putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, name)
                        })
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
        val seekSpeed = view.findViewById<SeekBar>(R.id.seekSpeed)
        val tvSpeedVal = view.findViewById<TextView>(R.id.tvSheetSpeedValue)
        val seekFontSize = view.findViewById<SeekBar>(R.id.seekFontSize)
        val tvFontVal = view.findViewById<TextView>(R.id.tvSheetFontValue)
        val seekOpacity = view.findViewById<SeekBar>(R.id.seekOpacity)
        val tvOpacityVal = view.findViewById<TextView>(R.id.tvSheetOpacityValue)
        val btnSave = view.findViewById<TextView>(R.id.btnSaveScript)
        val btnShowHide = view.findViewById<TextView>(R.id.btnSheetShowPrompter)

        etScript.setText(binding.tvPrompterScript.text)

        seekSpeed.progress = (prompterSpeedPx - 15).coerceIn(0, 145)
        tvSpeedVal.text = "$prompterSpeedPx px/s"
        seekSpeed.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                tvSpeedVal.text = "${15 + p} px/s"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        seekFontSize.progress = (prompterFontSp - 14f).toInt().coerceIn(0, 26)
        tvFontVal.text = "${prompterFontSp.toInt()} sp"
        seekFontSize.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                tvFontVal.text = "${14 + p} sp"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        val initialAlphaPct = ((prompterAlpha - 0.25f) * 100f).toInt().coerceIn(0, 75)
        seekOpacity.progress = initialAlphaPct
        tvOpacityVal.text = "${(prompterAlpha * 100).toInt()}%"
        seekOpacity.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                tvOpacityVal.text = "${25 + p}%"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        btnShowHide.text = if (prompterVisible) "Hide Prompter" else "Show Prompter"
        btnShowHide.setOnClickListener {
            prompterVisible = !prompterVisible
            binding.prompterCard.visibility = if (prompterVisible) View.VISIBLE else View.GONE
            if (!prompterVisible) setPrompterPlaying(false)
            dialog.dismiss()
        }

        btnSave.setOnClickListener {
            val newScript = etScript.text.toString()
            val newSpeed = 15 + seekSpeed.progress
            prompterFontSp = 14f + seekFontSize.progress
            prompterAlpha = 0.25f + (seekOpacity.progress / 100f)

            updatePrompterSpeed(newSpeed)
            binding.tvPrompterScript.text = newScript
            binding.tvPrompterScript.textSize = prompterFontSp
            binding.prompterCard.alpha = prompterAlpha.coerceIn(0.35f, 1.0f)

            prompterVisible = true
            binding.prompterCard.visibility = View.VISIBLE

            prefs.edit()
                .putString("script_text", newScript)
                .putFloat("prompter_font_sp", prompterFontSp)
                .putFloat("prompter_alpha", prompterAlpha)
                .apply()

            Toast.makeText(this, "Script & speed saved", Toast.LENGTH_SHORT).show()
            dialog.dismiss()
        }

        dialog.setContentView(view)
        dialog.show()
    }

    /**
     * Frosted Glass 2-column thumbnail gallery sheet (shows actual video frames & durations!).
     */
    private fun showClipsSheet() {
        val clips = mutableListOf<SavedClip>()
        val projection = arrayOf(
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.DURATION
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
            val durCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
            while (cursor.moveToNext() && clips.size < 40) {
                val id = cursor.getLong(idCol)
                val name = cursor.getString(nameCol) ?: "AddyStudio.mp4"
                val dur = cursor.getLong(durCol)
                val uri = Uri.withAppendedPath(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id.toString())
                clips.add(SavedClip(id, name, uri, dur))
            }
        }

        val dialog = BottomSheetDialog(this)
        val view = layoutInflater.inflate(R.layout.bottom_sheet_clips, null)
        val tvHeading = view.findViewById<TextView>(R.id.tvClipsHeading)
        val btnClose = view.findViewById<ImageView>(R.id.btnCloseClips)
        val rvClips = view.findViewById<RecyclerView>(R.id.rvClips)
        val tvNoClips = view.findViewById<TextView>(R.id.tvNoClips)

        tvHeading.text = "Saved Videos (${clips.size})"
        btnClose.setOnClickListener { dialog.dismiss() }

        if (clips.isEmpty()) {
            rvClips.visibility = View.GONE
            tvNoClips.visibility = View.VISIBLE
            val fallback = lastSavedUri
            if (fallback != null) {
                tvNoClips.text = "Tap to play your latest recording"
                tvNoClips.setOnClickListener {
                    dialog.dismiss()
                    startActivity(Intent(this, PreviewActivity::class.java).apply {
                        putExtra(PreviewActivity.EXTRA_VIDEO_URI, fallback.toString())
                        putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, "Latest Recording")
                    })
                }
            }
        } else {
            rvClips.layoutManager = GridLayoutManager(this, 2)
            rvClips.adapter = ClipAdapter(clips, contentResolver) { clip ->
                dialog.dismiss()
                startActivity(Intent(this, PreviewActivity::class.java).apply {
                    putExtra(PreviewActivity.EXTRA_VIDEO_URI, clip.uri.toString())
                    putExtra(PreviewActivity.EXTRA_VIDEO_TITLE, clip.title)
                })
            }
        }

        dialog.setContentView(view)
        dialog.show()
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
