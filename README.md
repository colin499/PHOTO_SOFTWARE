# Sol

A Photoshop-style photo editor with a camera RAW developer. A Mac app (Electron); photos never leave your computer. Dark theme: deep green-teal with navy and olive.

## Start

**Mac app:** open **Sol** from the Applications folder. Saving and exporting use the normal macOS save window and write straight to disk.

To rebuild the app after changing the code (needs Node.js):

```
npm install
npm run build        # creates dist/Sol-darwin-arm64/Sol.app
```

Then drag `Sol.app` into Applications. `npm start` runs it without building.

**In a browser instead:** double-click **Start Sol in Browser.command** (needs Python 3 and Google Chrome).

## What it does

- **RAW developing** via LibRaw 0.22 (Fujifilm RAF incl. X-Trans, Canon, Nikon, Sony, DNG and more): exposure, white balance, highlights/shadows, tone curve, HSL mixer, colour grading, sharpening, noise reduction, lens and grain — processed from 16-bit data and re-editable later.
- **Library**: plug in your camera’s SD card and its photos appear on their own; or drag in (or choose) a folder of photos. Scroll the thumbnails, press Space for a big preview, double-click to edit. A RAW and its JPEG twin share one tile. Photos are opened straight from where they are — nothing is copied or changed on the card.
- **Layers** with blend modes, opacity, masks, adjustment layers, text, shapes and layer styles.
- **Tools**: move, marquee, lasso, magic wand, quick selection, crop/straighten, eyedropper, spot healing, healing brush, clone stamp, brush, eraser, gradient, paint bucket, dodge/burn/sponge, blur/sharpen/smudge, text, shapes, free transform.
- **Adjustments and filters** (GPU): levels, curves, hue/saturation, colour balance, black & white, blurs, sharpening, noise, distortions, vignette and more.
- **Files**: opens RAW, JPEG, PNG, WebP, GIF, PSD; exports JPEG/PNG/WebP/PSD; saves `.sol` projects that keep every layer and the original RAW.

See **Help ▸ Quick Start** and **Help ▸ What this editor can and cannot do** inside the app.

## Third-party code

- `vendor/libraw` — LibRaw compiled to WebAssembly (libraw-wasm-nothread), see its LICENSE.
- `vendor/ag-psd` — PSD reading/writing, MIT.
- `vendor/fonts` — IBM Plex Mono, SIL Open Font License.
