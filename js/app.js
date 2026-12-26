'use strict';
/* Sol — application wiring: actions, menus, keyboard shortcuts, start-up */
(() => {
const L = window.L, el = L.el, FX = L.FX;
const need = () => { if (!L.doc) { L.toast('Open a photo first (File ▸ Open, or drop one into the window).'); return false; } return true; };
const R = (k, label, min, max, def, step = 1, unit = '') => ({ k, label, min, max, def, step, unit });
const A = L.act = {};

A.newDoc = () => L.form('New Document', [{ k: 'name', type: 'text', label: 'Name' }, { k: 'preset', type: 'select', label: 'Preset', opts: [['', 'Custom'], ['1920x1080', 'HD screen 1920 × 1080'], ['3840x2160', '4K screen 3840 × 2160'], ['1080x1080', 'Instagram square 1080 × 1080'], ['1080x1350', 'Instagram portrait 1080 × 1350'], ['1080x1920', 'Story / Reel 1080 × 1920'], ['3000x2000', 'Photo 3:2 — 3000 × 2000'], ['2480x3508', 'A4 at 300 dpi'], ['2550x3300', 'US Letter at 300 dpi'], ['1800x1200', '6 × 4 in print at 300 dpi']] },
  R('w', 'Width', 1, 12000, 1920, 1, 'px'), R('h', 'Height', 1, 12000, 1080, 1, 'px'), { k: 'bgc', type: 'select', label: 'Background', opts: [['white', 'White'], ['black', 'Black'], ['bg', 'Background colour'], ['none', 'Transparent']] }],
  { name: 'Untitled', preset: '', w: 1920, h: 1080, bgc: 'white' }, p => { if (p.preset) { const [w, h] = p.preset.split('x').map(Number); p.w = w; p.h = h; } const cv = L.mk(p.w, p.h); if (p.bgc !== 'none') { const c = L.cx(cv); c.fillStyle = p.bgc === 'white' ? '#fff' : p.bgc === 'black' ? '#000' : L.bg; c.fillRect(0, 0, p.w, p.h); } L.newDocFromCanvas(cv, p.name || 'Untitled'); }, { okLabel: 'Create', note: 'Pick a preset or type a size. A preset overrides the width and height.' });
A.open = () => L.pickFiles(false);
A.library = () => L.toggleLibrary();
A.openFolder = () => L.libraryPick();
A.place = () => { if (need()) L.pickFiles(true); };
A.save = () => { if (need()) L.saveProject(); };
A.saveAs = () => { if (need()) L.saveProject(true); };
A.exportAs = () => { if (!need()) return; const d = L.doc; L.form('Export Image', [{ k: 'format', type: 'select', label: 'Format', opts: [['jpeg', 'JPEG — photos, small files (best for sharing)'], ['png', 'PNG — lossless, keeps transparency'], ['webp', 'WebP — modern, very small']] }, R('quality', 'Quality (JPEG / WebP)', 10, 100, 92, 1, '%'), R('long', 'Longest side', 100, Math.max(d.w, d.h), Math.max(d.w, d.h), 1, 'px')],
  { format: 'jpeg', quality: 92, long: Math.max(d.w, d.h) }, p => L.exportImage({ format: p.format, quality: p.quality, scale: p.long / Math.max(d.w, d.h) }), { okLabel: 'Export…', note: `Full size is ${d.w} × ${d.h} px. Lower “Longest side” to make a smaller copy (e.g. 2048 for social media).` }); };
A.quickJpeg = () => { if (need()) L.exportImage({ format: 'jpeg', quality: 92, scale: 1 }); };
A.close = d => { d = d && d.id ? d : L.doc; if (!d) return; if (d.saved) return L.closeDoc(d); L.dialog({ title: 'Close without saving?', body: el('p', { class: 'msg' }, `“${d.name}” has changes that are not saved as a project or exported. Close it anyway?`), okLabel: 'Close without saving', ok: () => L.closeDoc(d), center: true }); };

A.fill = () => { if (!need()) return; L.form('Fill', [{ k: 'what', type: 'select', label: 'Fill with', opts: [['fg', 'Foreground colour'], ['bg', 'Background colour'], ['#000000', 'Black'], ['#ffffff', 'White'], ['#808080', '50% grey'], ['content', 'Content-Aware (remove selected object)']] }, R('opacity', 'Opacity', 1, 100, 100, 1, '%'), { k: 'blend', type: 'select', label: 'Blending', opts: L.BLENDS.filter(Boolean) }],
  { what: 'fg', opacity: 100, blend: 'source-over' }, p => { if (p.what === 'content') return L.contentFill(); L.fill(p.what === 'fg' ? L.fg : p.what === 'bg' ? L.bg : p.what, p.opacity / 100, p.blend); }, { note: L.doc.sel ? 'Fills the selected area.' : 'Fills the whole layer (make a selection first to fill just one area).' }); };
A.stroke = () => { if (!need()) return; if (!L.doc.sel) return L.toast('Make a selection first — Stroke draws an outline around it.'); L.form('Stroke (outline selection)', [R('w', 'Width', 1, 250, 6, 1, 'px'), { k: 'col', type: 'color', label: 'Colour' }, { k: 'pos', type: 'select', label: 'Position', opts: [['center', 'Centre'], ['inside', 'Inside'], ['outside', 'Outside']] }], { w: 6, col: L.fg, pos: 'center' }, p => L.strokeSel(p.w, p.col, p.pos)); };
A.imageSize = () => { if (!need()) return; const d = L.doc, ar = d.w / d.h; L.form('Image Size', [R('w', 'Width', 1, 20000, d.w, 1, 'px'), R('h', 'Height', 1, 20000, d.h, 1, 'px'), { k: 'lock', type: 'check', label: 'Keep proportions' }], { w: d.w, h: d.h, lock: true }, p => L.busy('Resizing…', async () => L.resizeDoc(p.w, p.lock ? p.w / ar : p.h)), { note: `Currently ${d.w} × ${d.h} px. With “Keep proportions” on, only Width is used.` }); };
A.canvasSize = () => { if (!need()) return; const d = L.doc; L.form('Canvas Size', [R('w', 'Width', 1, 20000, d.w, 1, 'px'), R('h', 'Height', 1, 20000, d.h, 1, 'px'), { k: 'anchor', type: 'select', label: 'Keep image at', opts: [['0.5,0.5', 'Centre'], ['0,0', 'Top left'], ['0.5,0', 'Top'], ['1,0', 'Top right'], ['0,0.5', 'Left'], ['1,0.5', 'Right'], ['0,1', 'Bottom left'], ['0.5,1', 'Bottom'], ['1,1', 'Bottom right']] }], { w: d.w, h: d.h, anchor: '0.5,0.5' }, p => { const [ax, ay] = p.anchor.split(',').map(Number); L.canvasSize(p.w, p.h, ax, ay); }, { note: 'Adds or removes space around the picture without stretching it.' }); };
const selNum = (kind, title, label, def) => () => { if (!need()) return; if (!L.doc.sel) return L.toast('Make a selection first.'); L.form(title, [R('r', label, 1, 500, def, 1, 'px')], { r: def }, p => L.selModify(kind, p.r)); };
A.feather = selNum('feather', 'Feather Selection', 'Soften edge by', 10); A.expand = selNum('grow', 'Expand Selection', 'Expand by', 10); A.contract = selNum('shrink', 'Contract Selection', 'Contract by', 10); A.border = selNum('border', 'Border Selection', 'Border width', 10);
A.colorRange = () => { if (!need()) return; L.form('Select Colour Range', [R('f', 'Fuzziness', 1, 200, 40)], { f: 40 }, p => L.busy('Selecting…', async () => L.colorRange(p.f)), { note: 'Selects every pixel similar to the foreground colour. First pick that colour from the photo with the Eyedropper (I).' }); };
A.layerStyle = () => { if (!need()) return; const l = L.active(); if (!l || l.type === 'adjust') return L.toast('Select a normal, text or shape layer.');
  const fx = JSON.parse(JSON.stringify(l.fx || {})), d = Object.assign({ on: false, color: '#000000', opacity: 0.6, angle: 135, distance: 12, blur: 16 }, fx.shadow), g = Object.assign({ on: false, color: '#ffffaa', opacity: 0.8, blur: 24 }, fx.glow), s = Object.assign({ on: false, color: '#ffffff', size: 4 }, fx.stroke);
  const p = { sOn: d.on, sCol: d.color, sOp: d.opacity * 100, sAn: d.angle, sDi: d.distance, sBl: d.blur, gOn: g.on, gCol: g.color, gOp: g.opacity * 100, gBl: g.blur, kOn: s.on, kCol: s.color, kSz: s.size };
  const put = () => { l.fx = { shadow: { on: p.sOn, color: p.sCol, opacity: p.sOp / 100, angle: p.sAn, distance: p.sDi, blur: p.sBl }, glow: { on: p.gOn, color: p.gCol, opacity: p.gOp / 100, blur: p.gBl }, stroke: { on: p.kOn, color: p.kCol, size: p.kSz } }; if (!p.sOn && !p.gOn && !p.kOn) l.fx = null; L.redraw(); };
  L.hist.begin('Layer Style');
  L.dialog({ title: 'Layer Style — ' + l.name, body: L.paramUI([{ type: 'head', label: 'Drop shadow' }, { k: 'sOn', type: 'check', label: 'Enable drop shadow' }, { k: 'sCol', type: 'color', label: 'Colour' }, R('sOp', 'Opacity', 0, 100, 60, 1, '%'), R('sAn', 'Angle', -180, 180, 135, 1, '°'), R('sDi', 'Distance', 0, 300, 12, 1, 'px'), R('sBl', 'Blur', 0, 300, 16, 1, 'px'),
    { type: 'head', label: 'Outer glow' }, { k: 'gOn', type: 'check', label: 'Enable glow' }, { k: 'gCol', type: 'color', label: 'Colour' }, R('gOp', 'Opacity', 0, 100, 80, 1, '%'), R('gBl', 'Size', 0, 300, 24, 1, 'px'),
    { type: 'head', label: 'Stroke (outline)' }, { k: 'kOn', type: 'check', label: 'Enable stroke' }, { k: 'kCol', type: 'color', label: 'Colour' }, R('kSz', 'Size', 1, 100, 4, 1, 'px')], p, put), ok: () => { put(); L.hist.commit(); }, cancel: () => L.hist.cancel() }); };
A.develop = () => { if (need()) L.openDevelop(); };
A.lastFilter = () => { if (!L.lastFilter) return L.toast('No filter has been used yet.'); L.busy('Applying…', async () => L.applyFx(L.lastFilter.id, L.lastFilter.params)); };
A.fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
A.fonts = async () => { if (!window.queryLocalFonts) return L.toast('Installed fonts cannot be listed here.'); try { const fs = await window.queryLocalFonts(), fam = [...new Set(fs.map(f => f.family))].sort(); if (fam.length) { L.FONTS = fam; L.tools.text.opts[0].opts = fam.map(f => [f, f]); L.emit('opt'); L.toast(`Loaded ${fam.length} fonts from your Mac — choose them in the Text tool.`); } } catch (e) { L.toast('Font access was not allowed.'); } };
A.help = () => L.message('Quick Start', `
<h3>The 60-second tour</h3>
<ol>
<li><b>Open a photo</b> — File ▸ Open, or drag it into the window. To pick from many, plug in your camera’s SD card or drag a folder in: the <b>Library</b> (File ▸ Library) shows them all, and a double-click opens one. RAW files from your camera (RAF, CR3, NEF, ARW, DNG…) open in the <b>Develop</b> screen first: fix exposure, white balance and colour there, then press <b>Open photo</b>.</li>
<li><b>Tools are on the left.</b> Hover over any tool to see what it does. The bar across the top changes its settings (size, opacity…).</li>
<li><b>Layers are on the right.</b> Think of them as stacked sheets of glass. Edits on one layer never damage the others. The 👁 icon hides a layer.</li>
<li><b>Made a mistake?</b> ⌘Z undoes it. The History panel lets you jump back many steps.</li>
<li><b>Finished?</b> File ▸ Export As… saves a JPEG/PNG to share. File ▸ Save Project keeps all layers so you can keep editing later.</li>
</ol>
<h3>Things you will use most</h3>
<ul>
<li><b>Crop &amp; straighten</b> — Crop tool (C), drag corners, Enter.</li>
<li><b>Brighten / fix colour</b> — Layer ▸ New Adjustment Layer ▸ Curves, Levels or Hue/Saturation. These never alter your original pixels; double-check them in the Properties panel.</li>
<li><b>Remove a spot or small object</b> — Spot Healing Brush (J), paint over it.</li>
<li><b>Edit only part of a photo</b> — select the area first (Marquee M, Lasso L, Magic Wand W, Quick Selection), then apply an adjustment or filter. ⌘D removes the selection.</li>
<li><b>Hide part of a layer without erasing</b> — add a layer mask (Layer ▸ Layer Mask), then paint black to hide and white to show.</li>
<li><b>Resize / rotate a layer</b> — Edit ▸ Free Transform (⌘T, or Ctrl+T).</li>
</ul>
<h3>Navigation</h3>
<p>Pinch or ⌘-scroll to zoom, two-finger scroll or hold <kbd>Space</kbd> and drag to pan. ⌘0 fits the photo to the window, ⌘1 shows actual pixels (100%).</p>`, 'Got it');
A.keys = () => L.message('Keyboard Shortcuts', `<div class="keys">${[['Tools', [['V', 'Move'], ['M', 'Marquee select'], ['L', 'Lasso'], ['W', 'Magic Wand'], ['C', 'Crop'], ['I', 'Eyedropper'], ['J', 'Spot Healing'], ['S', 'Clone Stamp'], ['B', 'Brush'], ['E', 'Eraser'], ['G', 'Gradient'], ['O', 'Dodge'], ['T', 'Text'], ['U', 'Shape'], ['H', 'Hand'], ['Z', 'Zoom']]],
  ['Painting', [['[ / ]', 'Smaller / larger brush'], ['⇧[ / ⇧]', 'Softer / harder brush'], ['1 … 0', 'Opacity 10% … 100%'], ['D', 'Black & white colours'], ['X', 'Swap colours'], ['⌥ click', 'Pick colour (Brush) / set source (Clone)'], ['⇧ click', 'Straight line from last point']]],
  ['Editing', [['⌘Z / ⇧⌘Z', 'Undo / Redo'], ['⌘C ⌘X ⌘V', 'Copy, cut, paste'], ['⌘T or ⌃T', 'Free Transform'], ['⌘A / ⌘D', 'Select all / Deselect'], ['⇧⌘I', 'Invert selection'], ['Delete', 'Erase selection'], ['⇧F5', 'Fill…'], ['⌘J', 'Duplicate layer'], ['⌘E', 'Merge down'], ['Enter / Esc', 'Apply / cancel crop, transform, text']]],
  ['Image', [['⌘L', 'Levels'], ['⌘M', 'Curves'], ['⌘U', 'Hue/Saturation'], ['⌘B', 'Colour Balance'], ['⌘I', 'Invert'], ['⇧⌘R', 'Develop (Camera Raw)'], ['⌥⌘F', 'Repeat last filter']]],
  ['View & files', [['⌘+ / ⌘−', 'Zoom in / out'], ['⌘0 / ⌘1', 'Fit / 100%'], ['Space + drag', 'Pan'], ['⌘O', 'Open'], ['⇧⌘O', 'Library (SD card / folder)'], ['⌘S', 'Save project'], ['⇧⌘E', 'Export As…'], ['F', 'Full screen']]]].map(([h, rows]) => `<div><h3>${h}</h3>${rows.map(([k, t]) => `<p><kbd>${k}</kbd> ${t}</p>`).join('')}</div>`).join('')}</div><p class="note">⌘ shortcuts also work with Ctrl. If the browser grabs a shortcut (⌘T, ⌘N, ⌘W), use Ctrl instead or the menu.</p>`, 'Close');
A.limits = () => L.message('What this editor can and cannot do', `<p>Sol covers the everyday core of Photoshop and Camera Raw. A few honest limits:</p><ul>
<li><b>8-bit editing after Develop.</b> RAW files are processed with full 16-bit precision in the Develop screen; layers afterwards are 8-bit sRGB. Do big exposure and colour moves in Develop.</li>
<li><b>No AI features</b> — no Generative Fill, Select Subject, Sky Replacement or Neural Filters. Content-Aware Fill here is a simpler version that works best on small objects against plain backgrounds.</li>
<li><b>No pen/vector paths, layer groups, clipping masks, smart objects, Liquify, perspective warp, CMYK or colour-managed printing.</b></li>
<li><b>Lens corrections are manual.</b> Your camera’s automatic distortion/vignetting profile is not applied to RAW files; use Develop ▸ Lens if you see curved lines or dark corners.</li>
<li><b>Fujifilm film simulations</b> (Classic Chrome, Velvia…) live in the camera’s JPEG engine and are not reproduced; use the Looks and Presets in Develop instead.</li>
<li><b>PSD support is basic</b> — pixel layers, opacity and blend modes go both ways; other Photoshop features are flattened.</li>
<li>HEIC and TIFF files cannot be opened.</li></ul>`);

const fxMenu = cat => Object.entries(FX).filter(([, f]) => f.cat === cat).map(([id, f]) => ({ label: f.name + (f.ui.length ? '…' : ''), act: () => L.fxDialog(id) }));
const ADJ = ['brightness', 'levels', 'curves', 'exposure', '-', 'vibrance', 'huesat', 'colorbalance', 'temp', 'bw', 'photofilter', 'mixer', '-', 'invert', 'posterize', 'threshold', 'gradmap'];
const KEYS = { levels: 'mod+l', curves: 'mod+m', huesat: 'mod+u', colorbalance: 'mod+b', invert: 'mod+i', desaturate: 'mod+shift+u' };
const MENUS = [
  { label: 'File', items: [{ label: 'New…', key: 'mod+alt+n', act: A.newDoc }, { label: 'Open…', key: 'mod+o', act: A.open }, { label: 'Library (SD card or folder)', key: 'mod+shift+o', act: A.library }, { label: 'Open Folder in Library…', act: A.openFolder }, { label: 'Place Image as Layer…', act: A.place }, '-', { label: 'Save Project (keeps layers)', key: 'mod+s', act: A.save }, { label: 'Save Project As…', key: 'mod+shift+s', act: A.saveAs }, { label: 'Export As… (JPEG, PNG, WebP)', key: 'mod+shift+e', act: A.exportAs }, { label: 'Quick Export as JPEG', act: A.quickJpeg }, { label: 'Export as Photoshop PSD…', act: () => { if (need()) L.exportPsd(); } }, '-', { label: 'Close', key: 'mod+alt+w', act: A.close }] },
  { label: 'Edit', items: [{ label: 'Undo', key: 'mod+z', act: () => L.doc && L.hist.undo() }, { label: 'Redo', key: 'mod+shift+z', act: () => L.doc && L.hist.redo() }, '-', { label: 'Cut', act: () => L.copy(false, true) }, { label: 'Copy', act: () => L.copy(false) }, { label: 'Copy Merged', key: 'mod+shift+c', act: () => L.copy(true) }, { label: 'Paste', act: () => L.paste() }, { label: 'Clear', act: () => L.clear() }, '-',
    { label: 'Fill…', key: 'shift+f5', act: A.fill }, { label: 'Stroke…', act: A.stroke }, { label: 'Content-Aware Fill', act: () => L.contentFill() }, '-', { label: 'Free Transform', key: 'mod+t', act: () => L.startTransform() },
    { label: 'Transform', sub: [{ label: 'Flip Layer Horizontal', act: () => L.layerFlip(true) }, { label: 'Flip Layer Vertical', act: () => L.layerFlip(false) }] }, '-', { label: 'Load Fonts from this Mac', act: A.fonts }] },
  { label: 'Image', items: [{ label: 'Adjustments', sub: [...ADJ.map(id => id === '-' ? '-' : { label: FX[id].name + (FX[id].ui.length ? '…' : ''), key: KEYS[id], act: () => L.fxDialog(id) }), { label: 'Desaturate', key: KEYS.desaturate, act: () => L.fxDialog('desaturate') }, '-', { label: 'Shadows/Highlights…', act: () => L.fxDialog('shadhigh') }] },
    '-', { label: 'Auto Tone', key: 'mod+shift+l', act: () => L.auto('tone') }, { label: 'Auto Contrast', act: () => L.auto('contrast') }, { label: 'Auto Color', key: 'mod+shift+b', act: () => L.auto('color') }, '-',
    { label: 'Image Size…', key: 'mod+alt+i', act: A.imageSize }, { label: 'Canvas Size…', key: 'mod+alt+c', act: A.canvasSize }, { label: 'Crop to Selection', act: () => L.cropToSel() },
    { label: 'Rotate & Flip', sub: [{ label: 'Rotate 90° Clockwise', act: () => L.rotateDoc(90) }, { label: 'Rotate 90° Counter-clockwise', act: () => L.rotateDoc(-90) }, { label: 'Rotate 180°', act: () => L.rotateDoc(180) }, '-', { label: 'Flip Horizontal', act: () => L.flipDoc(true) }, { label: 'Flip Vertical', act: () => L.flipDoc(false) }] }] },
  { label: 'Layer', items: [{ label: 'New Layer', key: 'mod+shift+n', act: () => L.layerNew() }, { label: 'Duplicate Layer / Copy Selection to Layer', key: 'mod+j', act: () => L.layerDup() }, { label: 'Delete Layer', act: () => L.layerDel() }, '-',
    { label: 'New Adjustment Layer', sub: ADJ.map(id => id === '-' ? '-' : { label: FX[id].name, act: () => L.addAdjust(id) }) },
    { label: 'Layer Mask', sub: [{ label: 'Reveal All (white mask)', act: () => L.maskAdd('show') }, { label: 'Hide All (black mask)', act: () => L.maskAdd('hide') }, { label: 'From Selection', act: () => L.maskAdd('sel') }, '-', { label: 'Invert', act: () => L.maskInvert() }, { label: 'Apply', act: () => L.maskApply() }, { label: 'Delete', act: () => L.maskDel() }] },
    { label: 'Layer Style (shadow, glow, stroke)…', act: A.layerStyle }, { label: 'Rasterize Text', act: () => L.rasterize() }, '-',
    { label: 'Arrange', sub: [{ label: 'Bring to Front', key: 'mod+shift+]', act: () => L.layerArrange('top') }, { label: 'Bring Forward', key: 'mod+]', act: () => L.layerArrange(1) }, { label: 'Send Backward', key: 'mod+[', act: () => L.layerArrange(-1) }, { label: 'Send to Back', key: 'mod+shift+[', act: () => L.layerArrange('bottom') }] }, '-',
    { label: 'Merge Down', key: 'mod+e', act: () => L.mergeDown() }, { label: 'Merge Visible', act: () => L.mergeVisible() }, { label: 'Stamp Visible to New Layer', key: 'mod+shift+alt+e', act: () => L.stampVisible() }, { label: 'Flatten Image', act: () => L.flattenImage() }] },
  { label: 'Select', items: [{ label: 'All', key: 'mod+a', act: () => L.doc && L.selectAll() }, { label: 'Deselect', key: 'mod+d', act: () => L.deselect() }, { label: 'Inverse', key: 'mod+shift+i', act: () => L.doc && L.selInverse() }, '-', { label: 'Colour Range…', act: A.colorRange }, { label: 'From Layer Transparency', act: () => L.doc && L.selFromLayer() }, '-', { label: 'Feather…', key: 'shift+f6', act: A.feather }, { label: 'Expand…', act: A.expand }, { label: 'Contract…', act: A.contract }, { label: 'Border…', act: A.border }] },
  { label: 'Filter', items: [{ label: 'Repeat Last Filter', key: 'mod+alt+f', act: A.lastFilter }, '-', { label: 'Develop (Camera Raw)…', key: 'mod+shift+r', act: A.develop }, '-', ...L.FXCATS.map(([c, n]) => ({ label: n, sub: fxMenu(c) }))] },
  { label: 'View', items: [{ label: 'Zoom In', key: 'mod+=', act: () => L.doc && L.zoomTo(L.doc.zoom * 1.4) }, { label: 'Zoom Out', key: 'mod+-', act: () => L.doc && L.zoomTo(L.doc.zoom / 1.4) }, { label: 'Fit on Screen', key: 'mod+0', act: () => L.fit() }, { label: 'Actual Pixels (100%)', key: 'mod+1', act: () => L.doc && L.zoomTo(1) }, '-', { label: 'Full Screen', act: A.fullscreen }] },
  { label: 'Help', items: [{ label: 'Quick Start', act: A.help }, { label: 'Keyboard Shortcuts', act: A.keys }, { label: 'What this editor can and cannot do', act: A.limits }] },
];

function onKey(e) {
  const tgt = e.target, typing = tgt.matches && tgt.matches('input[type=text],textarea,input:not([type]),select');
  if (L.textEdit && tgt.matches && tgt.matches('#textbox textarea')) { if (e.key === 'Escape') { e.preventDefault(); L.cancelText(); } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); L.commitText(); } return; }
  const dlg = L.topDialog();
  if (dlg) { if (e.key === 'Escape') { e.preventDefault(); dlg.close(false); } else if (e.key === 'Enter' && !(tgt.matches && tgt.matches('textarea,button'))) { e.preventDefault(); if (typing) tgt.blur(); dlg.close(true); } return; }
  if (typing || L.modal || L.textEdit) return;
  if (e.code === 'Space') { e.preventDefault(); if (!L.space) { L.space = true; L.setCursor(); L.drawOverlay(); } return; }
  const mod = e.metaKey || e.ctrlKey, d = L.doc;
  if (L.xf && !L.xf.move) { if (e.key === 'Enter') { e.preventDefault(); return L.commitTransform(); } if (e.key === 'Escape') { e.preventDefault(); return L.cancelTransform(); } }
  const t = L.tools[L.toolId]; if (d && t.keydown && !mod && t.keydown(e)) { e.preventDefault(); return; }
  if (mod && (e.key === 'c' || e.key === 'x' || e.key === 'v') && !e.shiftKey && !e.altKey) return; /* handled by clipboard events */
  const act = L.keyAct(e); if (act && (mod || e.key.startsWith('F') && e.key.length > 1)) { e.preventDefault(); return act(); }
  if (mod && e.shiftKey && e.code === 'KeyE') { e.preventDefault(); return A.exportAs(); }
  if (mod || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f') { e.preventDefault(); return A.fullscreen(); }
  if (!d) return;
  if (k === 'escape') { if (d.sel) L.deselect(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); return L.clear(); }
  if (k === 'd') return L.resetColors(); if (k === 'x') return L.swapColors();
  const o = L.O[L.toolId];
  if ((k === '[' || k === ']' || k === '{' || k === '}') && o.size != null) { if (e.shiftKey && o.hard != null) o.hard = L.clamp(o.hard + (k === '}' || k === ']' ? 25 : -25), 0, 100); else { const up = k === ']'; const s = o.size; o.size = L.clamp(Math.round(up ? Math.max(s + 1, s * 1.2) : Math.min(s - 1, s / 1.2)), 1, 2000); } L.emit('opt'); L.drawOverlay(); return; }
  if (/^[0-9]$/.test(k) && o.opacity != null) { o.opacity = k === '0' ? 100 : +k * 10; L.emit('opt'); return; }
  if (k.startsWith('arrow') && L.toolId === 'move') { e.preventDefault(); const n = e.shiftKey ? 10 : 1; return L.nudge(k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0); }
  if (!e.shiftKey) for (const id in L.tools) if (L.tools[id].key === k) { e.preventDefault(); return L.setTool(id); }
}

window.addEventListener('DOMContentLoaded', () => {
  const glok = L.GL.init();
  L.initView(); L.buildMenus(MENUS); L.buildToolbar(); L.buildOptbar(); L.buildPanels(); L.initTools(); L.initIO(); L.initLibrary();
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', e => { if (e.code === 'Space') { L.space = false; L.setCursor(); L.drawOverlay(); } });
  const ta = L.$('#textbox textarea'); ta.addEventListener('input', () => L.textInput()); L.$('#tb-ok').addEventListener('click', () => L.commitText()); L.$('#tb-cancel').addEventListener('click', () => L.cancelText());
  L.$('#w-open').addEventListener('click', A.open); L.$('#w-lib').addEventListener('click', A.library); L.$('#w-new').addEventListener('click', A.newDoc); L.$('#w-help').addEventListener('click', A.help);
  for (const [id, fn] of [['lb-new', () => L.layerNew()], ['lb-adj', e => L.contextMenu(e, ADJ.map(id2 => id2 === '-' ? '-' : { label: FX[id2].name, act: () => L.addAdjust(id2) }))], ['lb-mask', () => L.maskAdd(L.doc && L.doc.sel ? 'sel' : 'show')], ['lb-fx', A.layerStyle], ['lb-dup', () => L.layerDup()], ['lb-del', () => L.layerDel()]]) L.$('#' + id).addEventListener('click', fn);
  L.setTool('move'); L.emit('docs'); L.emit('color');
  if (!glok) L.toast('WebGL2 is not available — filters, adjustments and RAW developing will not work.', 10000);
  window.addEventListener('error', e => console.error('Unhandled', e.message));
});
})();
