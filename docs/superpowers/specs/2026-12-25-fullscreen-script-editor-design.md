# Full-Screen Teleprompter Script Editor (Native Android)

**Date:** 2026-12-25
**Scope:** Small change (`native-android/`)
**Status:** Pending approval

## Intent & Why

In Addy Studio's native Android app (`v2.3.0`), opening the teleprompter script editor uses a `BottomSheetDialog` (`bottom_sheet_script.xml`). Two issues break writing and editing scripts on a phone:

1. **Cannot scroll while editing:** `BottomSheetBehavior` intercepts vertical drags before the `EditText` (`etScript`) receives them, and `etScript` has no vertical scrollbar or scroll configuration.
2. **Covered by the keyboard:** `etScript` has a fixed `168dp` height stacked above three `SeekBar` controls in a `wrap_content` sheet with no keyboard resize/inset handling, so opening the keypad pushes the text box and action buttons underneath it.

Replacing the bottom sheet with a dedicated full-screen, script-first Activity gives the editor reliable keyboard resizing, native scrolling, and full screen real estate for writing.

## Goals

- Smooth, uninterrupted vertical scrolling while reading, writing, or editing long scripts, with the cursor staying visible above the keyboard.
- Full-screen script editor window that always resizes above the soft keyboard (`IME`) and system bars.
- Script-first layout (**Option A**): top bar with Close, Show/Hide Prompter, Settings toggle, and Save; full-height editor filling all space above the keyboard; collapsible panel for Scroll Speed, Font Size, and Frosted Glass Opacity.
- Preserve existing teleprompter preferences (`addy_studio_prefs`) and Liquid Glass v3 styling (pure vector icons, no emojis, dark OLED background).

## Non-Goals

- Changing the React web app in `src/` (recent releases `v2.0.0`–`v2.3.0` ship `native-android/`).
- Editing scripts while a video recording is actively running.
- Adding multi-script library management, markdown formatting, or undo/redo history beyond Android's default `EditText` behavior.

## Anti-Goals

- Relying on `BottomSheetDialog` touch-intercept workarounds or fixed-height text boxes.
- Leaving sliders permanently visible while typing when they crowd the writing area.
- Breaking active CameraX video recordings by opening a new Activity mid-take.

## Constraints

- Android `minSdk = 26`, `targetSdk = 34`, `compileSdk = 34`.
- Must work cleanly across Android 8–14 keyboard/insets behavior (including gesture navigation bars).
- Uses existing ViewBinding, Material Components, and `SharedPreferences` (`addy_studio_prefs`) conventions matching `PreviewActivity.kt`.
- Zero emojis; use Lucide-style vector drawables matching `res/drawable/ic_*.xml`.

## Approaches

| Approach | Trade-offs | Decision |
| --- | --- | --- |
| **1. Dedicated `ScriptEditorActivity`** | Clean OS-level full-screen window with `adjustResize` + `WindowInsetsCompat.Type.ime()`; zero `BottomSheetBehavior` scroll conflict; matches `PreviewActivity` pattern; pauses camera preview while writing (saves battery/heat). Adds one Activity, layout, and manifest entry; blocks opening while actively recording. | **Picked** |
| **2. Full-screen `Dialog` in `MainActivity`** | Avoids a new Activity and keeps camera lifecycle alive, but soft-keyboard resizing in Android dialogs is flaky across API levels and OEM skins and keeps nested-scroll quirks. | Rejected |
| **3. Force `BottomSheetDialog` to `STATE_EXPANDED`** | Smallest diff, but keeps `BottomSheetBehavior` fighting `EditText` scrolling and keyboard resizing—the exact bugs being fixed. | Rejected |

## Design (Option A via Approach 1)

- **New `ScriptEditorActivity`** registered in `AndroidManifest.xml` with `android:windowSoftInputMode="adjustResize"`, portrait lock (matching `MainActivity`), and `Theme.AddyStudio`.
- **Top bar** (slim, dark frosted/OLED surface):
  - Left: Close (`ic_close`), title `Edit Script`.
  - Right: Show/Hide Prompter toggle (eye icon), Settings toggle (sliders icon), `Save` pill (`bg_liquid_teal`).
- **Collapsible Settings panel** (hidden by default when opening so the script fills the screen):
  - Slides/toggles directly below the top bar when the Settings button is tapped.
  - Contains the existing three controls with live readouts: **Scroll Speed** (`15–160 px/s`), **Font Size** (`14–40 sp`), and **Frosted Glass Opacity** (`25–100%`).
  - *My call:* tapping Settings to open the sliders hides the soft keyboard (`InputMethodManager`) if open so sliders are comfortable to drag without crowding the screen; tapping back into the script keeps them accessible or lets the user collapse Settings.
- **Full-height script editor (`EditText`)**:
  - Uses `layout_height="0dp"` + `layout_weight="1"` inside the vertical root so it automatically takes 100% of the remaining height above the keyboard.
  - `android:gravity="top|start"`, `android:inputType="textMultiLine|textCapSentences"`, `android:scrollbars="vertical"`, `android:overScrollMode="always"`, `android:scrollbarStyle="insideInset"`, and `android:isScrollContainer="true"` for smooth, reliable native scrolling and cursor auto-scroll.
  - Uses `ViewCompat.setOnApplyWindowInsetsListener` combining `WindowInsetsCompat.Type.systemBars()` and `WindowInsetsCompat.Type.ime()` as bottom/top padding on the root container so nothing sits behind the keyboard or nav bar on API 26–34.
- **State flow with `MainActivity`**:
  - `MainActivity` guards `btnScript` when `activeRecording != null` (shows a brief toast, matching `btnMic` / `btnFlipCamera`). *(My call — avoids CameraX stopping a live take in `onStop()`.)*
  - Launches `ScriptEditorActivity` via `ActivityResultContracts.StartActivityForResult` passing current `prompterVisible` state (script text, speed, font size, opacity are read from `addy_studio_prefs` or passed via Intent extras so unsaved edits match what's currently displayed).
  - **Save** writes updated `script_text`, `prompter_speed`, `prompter_font_sp`, and `prompter_alpha` to `addy_studio_prefs`, sets `RESULT_OK` with `prompterVisible = true` (matching existing Save behavior), and finishes. `MainActivity` reloads and applies values immediately to the teleprompter overlay.
  - **Show/Hide Prompter toggle** returns/applies visibility cleanly (`RESULT_OK` or saved flag) — *my call:* tapping the eye button updates the toggle state immediately and shows a quick label/tint state, and closing saves visibility so the toggle works predictably even if the user only came to hide/show the prompter.
  - **Close / Back with unsaved text changes:** *my call:* show a quick `AlertDialog` ("Discard changes?" with Discard / Keep editing) if the script or slider values changed from what was loaded, so long scripts aren't lost accidentally.
- **Cleanup:** Remove unused `showScriptSheet()` in `MainActivity.kt` and `bottom_sheet_script.xml` once replaced (no dead layout left behind).

## Left to the Builder

- Exact padding, dp spacing, and vector SVG path data for the new Lucide-style icons (`ic_sliders.xml`, `ic_eye.xml`, `ic_eye_off.xml` or equivalent).
- Subtle visibility animation (`TransitionManager.beginDelayedTransition` or simple slide/fade) for the collapsible Settings panel.
- Whether `MainActivity` reads updated values directly from `addy_studio_prefs` on `RESULT_OK` or from Intent extras (both stay consistent with existing `loadPrompterPrefs()`).
