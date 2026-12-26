// Builds dist/Sol-darwin-<arch>/Sol.app   (npm run build)
const { packager } = require('@electron/packager'); const { execFileSync } = require('child_process'); const path = require('path');
const root = path.join(__dirname, '..');
(async () => {
  const out = await packager({
    dir: root, name: 'Sol', platform: 'darwin', arch: process.arch, out: path.join(root, 'dist'), overwrite: true, prune: true,
    icon: path.join(__dirname, 'icon.icns'), appBundleId: 'com.colinlysik.sol', appCategoryType: 'public.app-category.photography',
    ignore: [/^\/dist($|\/)/, /^\/build($|\/)/, /^\/\.git($|\/)/, /^\/_samples($|\/)/, /^\/serve\.py$/, /\.command$/, /^\/README\.md$/, /^\/\.gitignore$/],
    extendInfo: { NSRemovableVolumesUsageDescription: 'Sol shows the photos on your camera card so you can pick some to edit.', NSDesktopFolderUsageDescription: 'Sol shows the photos in folders you choose.', NSDocumentsFolderUsageDescription: 'Sol shows the photos in folders you choose.', NSDownloadsFolderUsageDescription: 'Sol shows the photos in folders you choose.', CFBundleDocumentTypes: [
      { CFBundleTypeName: 'Sol Project', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Owner', CFBundleTypeExtensions: ['sol'] },
      { CFBundleTypeName: 'Image', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', CFBundleTypeExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'psd', 'raf', 'dng', 'cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'orf', 'rw2', 'pef', 'raw', 'rwl', '3fr', 'erf', 'kdc', 'dcr', 'mrw', 'x3f', 'iiq', 'srw', 'lumen'] }] },
  });
  const appPath = path.join(out[0], 'Sol.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });   // ad-hoc signature so it runs on Apple Silicon
  console.log('Built', appPath);
})().catch(e => { console.error(e); process.exit(1); });
