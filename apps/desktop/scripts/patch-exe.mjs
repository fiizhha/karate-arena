import { rcedit } from 'rcedit';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// electron-builder skips resource editing on machines where the winCodeSign
// cache cannot be unpacked (e.g. Windows without symlink privileges). We patch
// the packaged executable ourselves so the icon and metadata are always right.

if (process.platform !== 'win32') {
  console.log('Skipping exe resource patch on non-Windows host.');
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(root, 'release', 'win-unpacked', 'Tatami Arena.exe');
const icon = path.join(root, 'build', 'icon.ico');

if (!existsSync(exe)) {
  console.error(`Packaged executable not found: ${exe}`);
  process.exit(1);
}

await rcedit(exe, {
  icon,
  'file-version': '0.1.0.0',
  'product-version': '0.1.0.0',
  'version-string': {
    ProductName: 'Tatami Arena',
    FileDescription: 'Tatami Arena — Operator Tatami',
    CompanyName: 'Tatami Arena',
    LegalCopyright: 'Tatami Arena',
    OriginalFilename: 'Tatami Arena.exe',
    InternalFilename: 'Tatami Arena',
  },
});

console.log(`Patched ${exe}`);
