# Unwaked Dream

**Real-time Manga Ink, Halftone Screentone & Toon WebGL Cathedral** — built with Three.js & custom GLSL shaders, inspired by *Cowboy Bebop: Ballad of Fallen Angels*.

### Live Demo
**[https://unwaked-dream.vercel.app](https://unwaked-dream.vercel.app)**

---

### Features
- **Click-to-Enter Manga Panel:** Framed manga entry that opens directly into the live interactive 3D cathedral.
- **3 Real-Time Render Modes (`M` key or HUD):**
  - `MANGA INK` — Stark black-and-white ink pools, 45° halftone screentone dot matrix, cross-hatching, and white Fresnel rim silhouettes.
  - `HYBRID` — Monochrome manga halftone cathedral lit by vivid glowing color stained glass.
  - `ANIME COLOR` — Stepped cel shading with pink-lavender & cool-blue rim lighting and selective bloom halation.
- **View-Dependent Real-Time Ink Outlines:** Dual-pass Normal + Depth Roberts Cross / Sobel edge detection that redraws ink lines from every angle.
- **Interactive Camera Exploration:** Smooth damped orbit & zoom clamped inside the cathedral nave, mouse parallax, and 3 camera presets (`1`, `2`, `3`).

### Local Run
Open with any static HTTP server (or double-click `start.bat` on Windows).
