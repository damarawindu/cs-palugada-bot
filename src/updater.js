// Pembaruan otomatis: cek manifest JSON di UPDATE_URL (di .env),
// unduh file yang berubah, timpa, lalu restart (MULAI.bat menghidupkan lagi).
// Pengaman (v1.7.1): file hanya boleh dari repo resmi lewat HTTPS, versi
// harus lebih baru (tidak bisa turun), semua file diunduh & diverifikasi
// dulu sebelum ada yang ditimpa, dan sha256 di manifest dicek bila ada.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const VERSION_FILE = path.join(ROOT, 'version.json');
const ALLOWED = /^(src|public)\/[a-zA-Z0-9._-]+$/;
const ALLOWED_PREFIX = 'https://raw.githubusercontent.com/damarawindu/cs-palugada-bot/';

function currentVersion() {
  try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')).version || '0.0.0'; }
  catch { return '0.0.0'; }
}
function isNewer(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}
async function checkAndUpdate() {
  const url = process.env.UPDATE_URL || ALLOWED_PREFIX + 'main/update.json';
  if (!url) return { ok: false, error: 'UPDATE_URL belum diisi di .env' };
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('Manifest HTTP ' + res.status);
  const m = await res.json();
  if (!m.version || !isNewer(m.version, currentVersion()))
    return { ok: true, updated: false, version: currentVersion() };
  // 1) Unduh & verifikasi SEMUA file dulu; belum ada yang ditimpa.
  const downloads = [];
  for (const [rel, entry] of Object.entries(m.files || {})) {
    if (!ALLOWED.test(rel)) throw new Error('File tidak diizinkan: ' + rel);
    const fileUrl = typeof entry === 'string' ? entry : entry && entry.url;
    const sha256 = entry && typeof entry === 'object' ? entry.sha256 : null;
    if (!fileUrl || !fileUrl.startsWith(ALLOWED_PREFIX))
      throw new Error('Sumber file tidak diizinkan: ' + rel);
    const r = await fetch(fileUrl, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('Unduh ' + rel + ' HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (sha256) {
      const actual = crypto.createHash('sha256').update(buf).digest('hex');
      if (actual !== String(sha256).toLowerCase())
        throw new Error('Hash tidak cocok: ' + rel + ' (pembaruan dibatalkan)');
    }
    downloads.push({ rel, buf });
  }
  if (!downloads.length) throw new Error('Manifest tidak berisi file');
  // 2) Semua lolos: baru timpa, lewat file sementara lalu rename.
  for (const { rel, buf } of downloads) {
    const dest = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest + '.tmp', buf);
    fs.renameSync(dest + '.tmp', dest);
  }
  fs.writeFileSync(VERSION_FILE, JSON.stringify({ version: m.version }, null, 2));
  setTimeout(() => process.exit(42), 800); // MULAI.bat loop: hidup lagi
  return { ok: true, updated: true, version: m.version };
}
module.exports = { checkAndUpdate, currentVersion, isNewer };
