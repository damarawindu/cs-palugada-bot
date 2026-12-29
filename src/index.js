// Entry point: dashboard + bot multi-nomor.
// Nomor cadangan khusus CS saja, hanya membalas chat masuk, tanpa broadcast.
const path = require('path');
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch (_) {}
const { createServer } = require('./dashboard');
const manager = require('./manager');

const PORT = Number(process.env.PORT || 3000);
createServer().listen(PORT, process.env.HOST || '127.0.0.1', () => {
  console.log(`Dashboard CS Palugada: http://localhost:${PORT}`);
  if (!process.env.DASHBOARD_TOKEN)
    console.log('Peringatan: DASHBOARD_TOKEN kosong. Jangan buka dashboard ini ke internet sebelum mengisinya di .env.');
});

manager.startFollowupLoop();
for (const n of manager.loadNumbers()) {
  if (n.enabled !== false) manager.startNumber(n.phone).catch((e) =>
    console.error('Gagal start', n.phone, e.message));
}
