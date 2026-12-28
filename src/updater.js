// Pembaruan otomatis: cek manifest JSON di UPDATE_URL (di .env),
// unduh file yang berubah, timpa, lalu restart (MULAI.bat menghidupkan lagi).
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const VERSION_FILE = path.join(ROOT, 'version.json');
const ALLOWED = /^(src|public)\/[a-zA-Z0-9._-]+$/;

function currentVersion() {
  try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')).version || '0.0.0'; }
  catch { return '0.0.0'; }
}
async function checkAndUpdate() {
  const url = process.env.UPDATE_URL;
  if (!url) return { ok: false, error: 'UPDATE_URL belum diisi di .env' };
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('Manifest HTTP ' + res.status);
  const m = await res.json();
  if (!m.version || m.version === currentVersion())
    return { ok: true, updated: false, version: currentVersion() };
  for (const [rel, fileUrl] of Object.entries(m.files || {})) {
    if (!ALLOWED.test(rel)) throw new Error('File tidak diizinkan: ' + rel);
    const r = await fetch(fileUrl, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('Unduh ' + rel + ' HTTP ' + r.status);
    fs.writeFileSync(path.join(ROOT, rel), Buffer.from(await r.arrayBuffer()));
  }
  fs.writeFileSync(VERSION_FILE, JSON.stringify({ version: m.version }, null, 2));
  setTimeout(() => process.exit(42), 800); // MULAI.bat loop: hidup lagi
  return { ok: true, updated: true, version: m.version };
}
module.exports = { checkAndUpdate, currentVersion };
