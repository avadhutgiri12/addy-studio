package com.addystudio.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.transition.TransitionManager
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.SeekBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.addystudio.app.databinding.ActivityScriptEditorBinding
import kotlin.math.roundToInt

class ScriptEditorActivity : AppCompatActivity() {

    private lateinit var binding: ActivityScriptEditorBinding
    private val prefs by lazy { getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) }

    private var initialScript: String = ""
    private var initialSpeedProgress: Int = 27
    private var initialFontProgress: Int = 8
    private var initialAlphaProgress: Int = 60
    private var initialVisible: Boolean = true
    private var prompterVisible: Boolean = true
    private var settingsExpanded: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        binding = ActivityScriptEditorBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applyInsets()
        loadInitialState()
        setupListeners()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleClose()
            }
        })
    }

    private fun applyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(binding.rootScriptEditor) { view, insets ->
            val barsAndIme = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(
                barsAndIme.left,
                barsAndIme.top,
                barsAndIme.right,
                barsAndIme.bottom
            )
            insets
        }
        ViewCompat.requestApplyInsets(binding.rootScriptEditor)
    }

    private fun loadInitialState() {
        initialScript = intent.getStringExtra(EXTRA_SCRIPT_TEXT)
            ?: prefs.getString(KEY_SCRIPT_TEXT, "")
            ?: ""
        val speedPx = intent.getIntExtra(
            EXTRA_SPEED_PX,
            prefs.getInt(KEY_PROMPTER_SPEED, DEFAULT_SPEED_PX)
        )
        val fontSp = intent.getFloatExtra(
            EXTRA_FONT_SP,
            prefs.getFloat(KEY_PROMPTER_FONT_SP, DEFAULT_FONT_SP)
        )
        val alpha = intent.getFloatExtra(
            EXTRA_ALPHA,
            prefs.getFloat(KEY_PROMPTER_ALPHA, DEFAULT_ALPHA)
        )
        initialVisible = intent.getBooleanExtra(EXTRA_PROMPTER_VISIBLE, true)
        prompterVisible = initialVisible

        initialSpeedProgress = (speedPx - MIN_SPEED_PX).coerceIn(0, MAX_SPEED_PROGRESS)
        initialFontProgress = (fontSp - MIN_FONT_SP).roundToInt().coerceIn(0, MAX_FONT_PROGRESS)
        initialAlphaProgress = ((alpha - MIN_ALPHA) * 100f).roundToInt().coerceIn(0, MAX_ALPHA_PROGRESS)

        binding.etScript.setText(initialScript)
        binding.seekSpeed.progress = initialSpeedProgress
        binding.tvSpeedValue.text = "${MIN_SPEED_PX + initialSpeedProgress} px/s"

        binding.seekFontSize.progress = initialFontProgress
        binding.tvFontValue.text = "${MIN_FONT_SP.toInt() + initialFontProgress} sp"

        binding.seekOpacity.progress = initialAlphaProgress
        binding.tvOpacityValue.text = "${(MIN_ALPHA * 100).toInt() + initialAlphaProgress}%"

        updatePrompterToggleUi()
        updateSettingsToggleUi()
    }

    private fun setupListeners() {
        binding.btnClose.setOnClickListener {
            handleClose()
        }

        binding.btnTogglePrompter.setOnClickListener {
            prompterVisible = !prompterVisible
            updatePrompterToggleUi()
            Toast.makeText(
                this,
                if (prompterVisible) "Prompter visible" else "Prompter hidden",
                Toast.LENGTH_SHORT
            ).show()
        }

        binding.btnToggleSettings.setOnClickListener {
            settingsExpanded = !settingsExpanded
            if (settingsExpanded) {
                hideKeyboard()
            }
            TransitionManager.beginDelayedTransition(binding.rootScriptEditor)
            binding.settingsPanel.visibility = if (settingsExpanded) View.VISIBLE else View.GONE
            updateSettingsToggleUi()
        }

        binding.seekSpeed.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                binding.tvSpeedValue.text = "${MIN_SPEED_PX + progress} px/s"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        binding.seekFontSize.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                binding.tvFontValue.text = "${MIN_FONT_SP.toInt() + progress} sp"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        binding.seekOpacity.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                binding.tvOpacityValue.text = "${(MIN_ALPHA * 100).toInt() + progress}%"
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        binding.btnSaveScript.setOnClickListener {
            saveAndFinish()
        }
    }

    private fun updatePrompterToggleUi() {
        binding.btnTogglePrompter.setImageResource(
            if (prompterVisible) R.drawable.ic_eye else R.drawable.ic_eye_off
        )
        binding.btnTogglePrompter.setBackgroundResource(
            if (prompterVisible) R.drawable.bg_liquid_teal else R.drawable.bg_liquid_button
        )
    }

    private fun updateSettingsToggleUi() {
        binding.btnToggleSettings.setBackgroundResource(
            if (settingsExpanded) R.drawable.bg_liquid_teal else R.drawable.bg_liquid_button
        )
    }

    private fun hideKeyboard() {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        val token = currentFocus?.windowToken ?: binding.etScript.windowToken
        imm?.hideSoftInputFromWindow(token, 0)
        binding.etScript.clearFocus()
    }

    private fun hasUnsavedChanges(): Boolean {
        return binding.etScript.text.toString() != initialScript ||
            binding.seekSpeed.progress != initialSpeedProgress ||
            binding.seekFontSize.progress != initialFontProgress ||
            binding.seekOpacity.progress != initialAlphaProgress
    }

    private fun saveAndFinish() {
        val newScript = binding.etScript.text.toString()
        val newSpeed = MIN_SPEED_PX + binding.seekSpeed.progress
        val newFontSp = MIN_FONT_SP + binding.seekFontSize.progress
        val newAlpha = MIN_ALPHA + (binding.seekOpacity.progress / 100f)

        prefs.edit()
            .putString(KEY_SCRIPT_TEXT, newScript)
            .putInt(KEY_PROMPTER_SPEED, newSpeed)
            .putFloat(KEY_PROMPTER_FONT_SP, newFontSp)
            .putFloat(KEY_PROMPTER_ALPHA, newAlpha)
            .apply()

        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(EXTRA_PROMPTER_VISIBLE, true)
        )
        Toast.makeText(this, "Script & settings saved", Toast.LENGTH_SHORT).show()
        finish()
    }

    private fun finishWithVisibilityResult() {
        if (prompterVisible != initialVisible) {
            setResult(
                Activity.RESULT_OK,
                Intent().putExtra(EXTRA_PROMPTER_VISIBLE, prompterVisible)
            )
        } else {
            setResult(Activity.RESULT_CANCELED)
        }
        finish()
    }

    private fun handleClose() {
        if (hasUnsavedChanges()) {
            AlertDialog.Builder(this)
                .setTitle("Discard changes?")
                .setMessage("Your unsaved script or setting changes will be lost.")
                .setPositiveButton("Discard") { _, _ ->
                    finishWithVisibilityResult()
                }
                .setNegativeButton("Keep editing", null)
                .show()
        } else {
            finishWithVisibilityResult()
        }
    }

    companion object {
        const val EXTRA_SCRIPT_TEXT = "extra_script_text"
        const val EXTRA_SPEED_PX = "extra_speed_px"
        const val EXTRA_FONT_SP = "extra_font_sp"
        const val EXTRA_ALPHA = "extra_alpha"
        const val EXTRA_PROMPTER_VISIBLE = "extra_prompter_visible"

        private const val PREFS_NAME = "addy_studio_prefs"
        private const val KEY_SCRIPT_TEXT = "script_text"
        private const val KEY_PROMPTER_SPEED = "prompter_speed"
        private const val KEY_PROMPTER_FONT_SP = "prompter_font_sp"
        private const val KEY_PROMPTER_ALPHA = "prompter_alpha"

        private const val DEFAULT_SPEED_PX = 42
        private const val DEFAULT_FONT_SP = 22f
        private const val DEFAULT_ALPHA = 0.85f

        private const val MIN_SPEED_PX = 15
        private const val MAX_SPEED_PROGRESS = 145
        private const val MIN_FONT_SP = 14f
        private const val MAX_FONT_PROGRESS = 26
        private const val MIN_ALPHA = 0.25f
        private const val MAX_ALPHA_PROGRESS = 75
    }
}
