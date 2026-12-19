# Lumen Photo Editor

A Photoshop-style photo editor with a camera RAW developer. It runs locally in your browser; photos never leave your computer.

## Start

Double-click **Start Photo Editor.command** (macOS). It starts a small local server and opens the editor in Chrome. Keep the Terminal window open while you edit.

Or from a terminal: `python3 serve.py`

Requires Python 3 and Google Chrome (other browsers may work but are untested).

## What it does

- **RAW developing** via LibRaw 0.22 (Fujifilm RAF incl. X-Trans, Canon, Nikon, Sony, DNG and more): exposure, white balance, highlights/shadows, tone curve, HSL mixer, colour grading, sharpening, noise reduction, lens and grain — processed from 16-bit data and re-editable later.
- **Layers** with blend modes, opacity, masks, adjustment layers, text, shapes and layer styles.
- **Tools**: move, marquee, lasso, magic wand, quick selection, crop/straighten, eyedropper, spot healing, healing brush, clone stamp, brush, eraser, gradient, paint bucket, dodge/burn/sponge, blur/sharpen/smudge, text, shapes, free transform.
- **Adjustments and filters** (GPU): levels, curves, hue/saturation, colour balance, black & white, blurs, sharpening, noise, distortions, vignette and more.
- **Files**: opens RAW, JPEG, PNG, WebP, GIF, PSD; exports JPEG/PNG/WebP/PSD; saves `.lumen` projects that keep every layer and the original RAW.

See **Help ▸ Quick Start** and **Help ▸ What this editor can and cannot do** inside the app.

## Third-party code

- `vendor/libraw` — LibRaw compiled to WebAssembly (libraw-wasm-nothread), see its LICENSE.
- `vendor/ag-psd` — PSD reading/writing, MIT.
