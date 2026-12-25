# Full-Screen Teleprompter Script Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Addy Studio's native Android `BottomSheetDialog` script editor with a dedicated full-screen `ScriptEditorActivity` that scrolls smoothly while editing and stays above the soft keyboard.

**Architecture:** Add a new `ScriptEditorActivity` with `windowSoftInputMode="adjustResize"` and `WindowInsetsCompat` (`systemBars()` + `ime()`) inset padding so the script `EditText` always fills 100% of the available height above the keyboard. Use a slim top bar (Close, title, Show/Hide Prompter, Settings toggle, Save) and a collapsible Settings panel for Scroll Speed, Font Size, and Frosted Glass Opacity. Launch it from `MainActivity` via `ActivityResultContracts.StartActivityForResult` (guarded when recording is active) and remove the old bottom sheet layout and dialog method.

**Tech Stack:** Kotlin, Android ViewBinding, Material Components 1.12.0, AndroidX Core KTX 1.13.1 (`WindowInsetsCompat`), AppCompat 1.7.0, `SharedPreferences` (`addy_studio_prefs`).

**Spec:** [docs/superpowers/specs/2026-12-25-fullscreen-script-editor-design.md](../specs/2026-12-25-fullscreen-script-editor-design.md)

## Global Constraints

- Target `native-android/` only; do not modify `src/` web app files.
- `minSdk = 26`, `targetSdk = 34`, `compileSdk = 34`.
- Use existing ViewBinding, `Theme.AddyStudio`, color resources (`colors.xml`), and Liquid Glass v3 drawables (`bg_liquid_button`, `bg_liquid_teal`, `bg_frosted_card`).
- Zero emojis; use Lucide-style vector drawables matching `res/drawable/ic_*.xml`.
- Portrait orientation lock matching `MainActivity`.
- Preserve `SharedPreferences` name `"addy_studio_prefs"` and keys `"script_text"`, `"prompter_speed"`, `"prompter_font_sp"`, `"prompter_alpha"`.
- No new Gradle dependencies.

## Review Focus

1. **Empty or whitespace-only script saved:** Saving an empty script persists `""` cleanly without crashing and returns `RESULT_OK` with `EXTRA_PROMPTER_VISIBLE = true`.
2. **Long multi-page script (50+ paragraphs):** `EditText` scrolls smoothly with a visible vertical scrollbar (`insideInset`) and keeps the cursor above the soft keyboard without parent touch interception.
3. **Visibility-only toggle + Close/Back:** Tapping Show/Hide Prompter (eye icon) without editing text or sliders persists the new visibility back to `MainActivity` via `RESULT_OK` and does **not** trigger the "Discard changes?" dialog.
4. **Unsaved text or slider edits + Close/Back:** Changing text or any slider and pressing Close or system Back shows an `AlertDialog` ("Discard changes?" / `Discard` / `Keep editing`); `Keep editing` stays on screen with edits intact.
5. **Tapping Script while recording:** `btnScript` checks `if (activeRecording != null)` and shows a short toast instead of opening `ScriptEditorActivity`, preventing CameraX from stopping the active take in `MainActivity.onStop()`.
6. **Settings toggle with keyboard open:** Tapping Settings expands the panel and hides the soft keyboard (`InputMethodManager`) so sliders are comfortable to drag without crowding.
7. **System bar + IME insets:** Root layout applies `WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()` padding (top/left/right/bottom) so nothing hides behind the status bar, gesture nav bar, or keyboard on API 26–34.

---

### Task 1: Add Vector Icons and Full-Screen Editor Layout

**Files:**
- Create: `native-android/app/src/main/res/drawable/ic_sliders.xml`
- Create: `native-android/app/src/main/res/drawable/ic_eye.xml`
- Create: `native-android/app/src/main/res/drawable/ic_eye_off.xml`
- Create: `native-android/app/src/main/res/layout/activity_script_editor.xml`

**Interfaces:**
- Produces view IDs (via `ActivityScriptEditorBinding`):
  - `rootScriptEditor` (`LinearLayout`, vertical, `match_parent` × `match_parent`, `@color/bg_oled`)
  - `btnClose` (`ImageView`, `ic_close`)
  - `btnTogglePrompter` (`ImageView`, `ic_eye` / `ic_eye_off`)
  - `btnToggleSettings` (`ImageView`, `ic_sliders`)
  - `btnSaveScript` (`TextView`, `"Save"`, `bg_liquid_teal`)
  - `settingsPanel` (`LinearLayout`, vertical, `visibility="gone"`, `bg_frosted_card`)
  - `tvSpeedValue` (`TextView`), `seekSpeed` (`SeekBar`, `max="145"`)
  - `tvFontValue` (`TextView`), `seekFontSize` (`SeekBar`, `max="26"`)
  - `tvOpacityValue` (`TextView`), `seekOpacity` (`SeekBar`, `max="75"`)
  - `etScript` (`EditText`, `layout_height="0dp"`, `layout_weight="1"`)

- [ ] **Step 1: Create Lucide-style vector drawables**
  - Create `ic_sliders.xml`, `ic_eye.xml`, and `ic_eye_off.xml` (24dp × 24dp, `strokeWidth="2"`, `#F4F4F5` stroke, `round` caps/joins, matching `ic_scroll_text.xml`).
- [ ] **Step 2: Create `activity_script_editor.xml`**
  - Top slim bar (`56dp` height, `@color/surface_dark`): `btnClose`, `"Edit Script"` title (`@color/text_primary`, `16sp`, bold), `btnTogglePrompter` (`38dp`, `bg_liquid_button`), `btnToggleSettings` (`38dp`, `bg_liquid_button`), `btnSaveScript` (`38dp`, `bg_liquid_teal`, `"Save"`).
  - Thin `1dp` hairline divider (`#22FFFFFF`).
  - `settingsPanel` (collapsible, `visibility="gone"`, `bg_frosted_card`, margin `12dp`): three rows matching the existing bottom sheet ranges (`seekSpeed` `max="145"` → `15–160 px/s`, `seekFontSize` `max="26"` → `14–40 sp`, `seekOpacity` `max="75"` → `25–100%`) with live value readouts (`tvSpeedValue`, `tvFontValue`, `tvOpacityValue`).
  - `etScript`: `match_parent` × `0dp`, `layout_weight="1"`, `gravity="top|start"`, `inputType="textMultiLine|textCapSentences"`, `scrollbars="vertical"`, `overScrollMode="always"`, `scrollbarStyle="insideInset"`, `isScrollContainer="true"`, `fadeScrollbars="false"`, `background="@android:color/transparent"`, `paddingStart="18dp"`, `paddingEnd="18dp"`, `paddingTop="14dp"`, `paddingBottom="24dp"`, `lineSpacingMultiplier="1.35"`, `textSize="16sp"`, `textColor="@color/text_primary"`, `textColorHint="@color/text_secondary"`, `hint="Paste or type your script here..."`.
- [ ] **Step 3: Validate XML syntax for all four new files**
  - Parse all created XML files with PowerShell `[xml](Get-Content ...)`.
  - Expected: Exit code `0`, no XML parse errors.
- [ ] **Step 4: Commit Task 1**
  - `git add native-android/app/src/main/res/drawable/ic_sliders.xml native-android/app/src/main/res/drawable/ic_eye.xml native-android/app/src/main/res/drawable/ic_eye_off.xml native-android/app/src/main/res/layout/activity_script_editor.xml`
  - `git commit -m "feat(android): add fullscreen script editor layout and icons"`

---

### Task 2: Implement `ScriptEditorActivity` and Register in Manifest

**Files:**
- Create: `native-android/app/src/main/java/com/addystudio/app/ScriptEditorActivity.kt`
- Modify: `native-android/app/src/main/AndroidManifest.xml`

**Interfaces:**
- Consumes: `ActivityScriptEditorBinding`, `addy_studio_prefs` keys (`"script_text"`, `"prompter_speed"`, `"prompter_font_sp"`, `"prompter_alpha"`).
- Produces:
  - `ScriptEditorActivity.EXTRA_SCRIPT_TEXT = "extra_script_text"` (`String`)
  - `ScriptEditorActivity.EXTRA_SPEED_PX = "extra_speed_px"` (`Int`)
  - `ScriptEditorActivity.EXTRA_FONT_SP = "extra_font_sp"` (`Float`)
  - `ScriptEditorActivity.EXTRA_ALPHA = "extra_alpha"` (`Float`)
  - `ScriptEditorActivity.EXTRA_PROMPTER_VISIBLE = "extra_prompter_visible"` (`Boolean`)
  - Result contract: `RESULT_OK` with `Intent().putExtra(EXTRA_PROMPTER_VISIBLE, prompterVisible)` whenever Save is tapped **or** when closing after changing `prompterVisible` (without unsaved text/slider edits).

- [ ] **Step 1: Write `ScriptEditorActivity.kt`**
  - Inflate `ActivityScriptEditorBinding` and call `setContentView(binding.root)`.
  - Apply `ViewCompat.setOnApplyWindowInsetsListener(binding.rootScriptEditor)` combining `WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()` to set padding (`left`, `top`, `right`, `bottom`) and return `insets`.
  - Load initial values from Intent extras (falling back to `addy_studio_prefs` / defaults: speed `42`, font `22f`, alpha `0.85f`, visible `true`). Record `initialScript`, `initialSpeed`, `initialFontSp`, `initialAlpha`, `initialVisible`.
  - Bind sliders with live readouts (`"${15 + p} px/s"`, `"${14 + p} sp"`, `"${25 + p}%"`).
  - Wire `btnTogglePrompter`: flips `prompterVisible`, swaps `ic_eye` / `ic_eye_off` and background (`bg_liquid_button` vs `bg_liquid_teal`), shows short toast (`"Prompter visible"` / `"Prompter hidden"`).
  - Wire `btnToggleSettings`: toggles `settingsPanel` visibility with `TransitionManager.beginDelayedTransition(binding.rootScriptEditor)`, updates `btnToggleSettings` background (`bg_liquid_teal` when open, `bg_liquid_button` when closed), and hides soft keyboard via `InputMethodManager` when opening.
  - Wire `btnSaveScript`: writes `script_text`, `prompter_speed`, `prompter_font_sp`, `prompter_alpha` to `addy_studio_prefs`, sets `RESULT_OK` with `EXTRA_PROMPTER_VISIBLE = true` (matching prior Save behavior), shows toast `"Script & settings saved"`, and calls `finish()`.
  - Implement `hasUnsavedChanges(): Boolean` checking script text, speed progress, font progress, and alpha progress against initial values (intentionally **excluding** `prompterVisible`, which is applied on close).
  - Implement `handleClose()`: if `hasUnsavedChanges()`, show `AlertDialog` (`"Discard changes?"`, `"Discard"` finishes with `RESULT_OK` only if `prompterVisible != initialVisible`, `"Keep editing"` dismisses). Otherwise finish with `RESULT_OK` + `EXTRA_PROMPTER_VISIBLE` if `prompterVisible != initialVisible`, else `RESULT_CANCELED`.
  - Wire `btnClose` and `onBackPressedDispatcher.addCallback` to `handleClose()`.
- [ ] **Step 2: Register `ScriptEditorActivity` in `AndroidManifest.xml`**
  - Add `<activity android:name=".ScriptEditorActivity" android:configChanges="orientation|screenSize|keyboardHidden" android:exported="false" android:screenOrientation="portrait" android:theme="@style/Theme.AddyStudio" android:windowSoftInputMode="adjustResize" />` inside `<application>`.
- [ ] **Step 3: Validate `AndroidManifest.xml` syntax**
  - Parse `AndroidManifest.xml` with PowerShell `[xml](Get-Content ...)`.
  - Expected: Exit code `0`, `ScriptEditorActivity` present with `adjustResize`.
- [ ] **Step 4: Commit Task 2**
  - `git add native-android/app/src/main/java/com/addystudio/app/ScriptEditorActivity.kt native-android/app/src/main/AndroidManifest.xml`
  - `git commit -m "feat(android): implement fullscreen ScriptEditorActivity with IME insets"`

---

### Task 3: Wire `MainActivity` and Remove Old Bottom Sheet

**Files:**
- Modify: `native-android/app/src/main/java/com/addystudio/app/MainActivity.kt`
- Delete: `native-android/app/src/main/res/layout/bottom_sheet_script.xml`

**Interfaces:**
- Consumes: `ScriptEditorActivity.EXTRA_*` constants and `RESULT_OK` contract from Task 2.
- Updates: `MainActivity.scriptEditorLauncher`, `MainActivity.btnScript` click handler, removes `showScriptSheet()`.

- [ ] **Step 1: Add `scriptEditorLauncher` in `MainActivity.kt`**
  - Register `ActivityResultContracts.StartActivityForResult()`.
  - On `RESULT_OK`: reload `script_text`, `prompter_speed`, `prompter_font_sp`, `prompter_alpha` from `addy_studio_prefs` and apply to `binding.tvPrompterScript`, `binding.tvSpeed`, `binding.prompterCard.alpha`; read `EXTRA_PROMPTER_VISIBLE` (defaulting to current `prompterVisible`), update `binding.prompterCard.visibility`, and call `setPrompterPlaying(false)` if hidden.
- [ ] **Step 2: Update `btnScript` click listener in `MainActivity.kt`**
  - Guard with `if (activeRecording != null) { Toast.makeText(this, "Stop recording before editing script", Toast.LENGTH_SHORT).show(); return@setOnClickListener }`.
  - Launch `Intent(this, ScriptEditorActivity::class.java)` with `EXTRA_SCRIPT_TEXT`, `EXTRA_SPEED_PX`, `EXTRA_FONT_SP`, `EXTRA_ALPHA`, `EXTRA_PROMPTER_VISIBLE` extras.
- [ ] **Step 3: Remove `showScriptSheet()` from `MainActivity.kt` and clean up unused `EditText` import**
  - Note: keep `BottomSheetDialog` and `SeekBar` imports (still used by `showClipsSheet()` and `seekZoom`).
- [ ] **Step 4: Delete `native-android/app/src/main/res/layout/bottom_sheet_script.xml`**
- [ ] **Step 5: Verify no dangling references to `bottom_sheet_script` or `showScriptSheet`**
  - Search `native-android/` for `bottom_sheet_script`, `showScriptSheet`, `tvSheetSpeedValue`, `etScript`.
  - Expected: zero matches outside `activity_script_editor.xml` / `ScriptEditorActivity.kt` for `etScript`.
- [ ] **Step 6: Commit Task 3**
  - `git add -A native-android/app/src/main/java/com/addystudio/app/MainActivity.kt native-android/app/src/main/res/layout/bottom_sheet_script.xml`
  - `git commit -m "refactor(android): launch ScriptEditorActivity and remove script bottom sheet"`

---

### Task 4: Verification & Build Check

**Files:**
- None (read-only verification unless a build/lint issue is found)

- [ ] **Step 1: Verify all modified/created XML files parse cleanly**
  - Parse `activity_script_editor.xml`, `AndroidManifest.xml`, `ic_sliders.xml`, `ic_eye.xml`, `ic_eye_off.xml`.
- [ ] **Step 2: Run Android Gradle build (`assembleDebug`) if Gradle is available locally**
  - Otherwise note clearly that Gradle is not installed locally and CI (`.github/workflows/build-android-apk.yml`) runs `gradle assembleDebug --no-daemon` on push.
- [ ] **Step 3: Review `git diff ee39ce3..HEAD --stat` and `git status`**
  - Confirm only spec, plan, and intended `native-android/` files changed; no `src/` web files or stray files touched.
