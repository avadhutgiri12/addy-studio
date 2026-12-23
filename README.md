# Addy Studio

A browser-based and Android creator camera & teleprompter studio that records **16:9 landscape** (`1920 × 1080`) and **9:16 vertical** (`1080 × 1920`) video at **1080p • 30fps**.

## Features

- **Dual-Aspect 1080p @ 30fps Recording**
  - **16:9 Landscape** (`1920 × 1080 • 30 fps`)
  - **9:16 Vertical** (`1080 × 1920 • 30 fps`)
  - Strict Canvas 2D compositor ensures exported clips always match the selected 1080p 30fps frame dimensions regardless of webcam aspect ratio.
- **Floating Script Teleprompter (Never Burned Into Export)**
  - Multi-script library persisted in `localStorage` with word count & estimated read time.
  - Smooth `requestAnimationFrame` auto-scroll, hover-to-pause, and manual drag scrolling.
  - Speed (`px/s`), font size, opacity, width, vertical alignment (lens-level top / center / bottom), reading guide bar, and X/Y mirror modes for beam-splitter rigs.
  - Optional auto-reset & auto-start synced with the countdown and record button.
- **Live Color Filters & Adjustments**
  - Neutral, Cinema, Warm, Cool, Crisp, Vintage, Noir, Vivid presets plus Brightness, Contrast, Saturation, and Vignette sliders baked directly into the recorded Canvas stream.
- **Studio Camera & Audio Controls**
  - Camera & microphone device selection, mute toggle with real-time Web Audio level meter, countdown (`Off` / `3s` / `5s`), framing grids (`Rule of Thirds`, `Cross`, `Safe Area`), and mirror camera toggle.
  - Built-in **Demo Studio Feed** fallback when no camera is attached or permission is denied.
- **Multi-Take Clip Bin & Preview**
  - Preview, rename, download (`.mp4` or `.webm` based on browser MediaRecorder support), and delete recorded takes.

## Run Locally

```bash
npm install
npm run dev
```

## Download Android APK (GitHub Actions)

Every push to `main` (or manual run under the **Actions** tab) triggers the **Build Android APK** workflow using Capacitor, builds a debug APK with Camera & Microphone permissions enabled, and uploads it as the downloadable `addy-studio-debug-apk` artifact.
