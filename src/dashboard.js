// Dashboard CS Palugada: atur AI, kelola nomor, pantau performa.
// Jalankan lewat `npm start` (dashboard + bot) di port PORT (default 3000).
// Kalau dashboard dibuka ke internet, WAJIB isi DASHBOARD_TOKEN di .env.
const http = require('http');
const fs = require('fs');
const path = require('path');
const manager = require('./manager');
const updater = require('./updater');
const settings = require('./settings');

const TOKEN = process.env.DASHBOARD_TOKEN || '';
const INDEX = path.join(__dirname, '..', 'public', 'index.html');

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
function bodyJson(req) {
  return new Promise((resolve) => {
    let d = ''; req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (_) { resolve({}); } });
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (TOKEN && p.startsWith('/api/') &&
        req.headers['x-dashboard-token'] !== TOKEN && url.searchParams.get('token') !== TOKEN)
      return send(res, 401, { error: 'Token dashboard salah' });
    try {
      if (p === '/' || p === '/index.html')
        return send(res, 200, fs.readFileSync(INDEX, 'utf8'), 'text/html; charset=utf-8');
      if (p === '/api/status') return send(res, 200, {
        numbers: manager.listNumbers(), settings: settings.load(),
        llmReady: manager.llmReady(settings.load().llmProvider) });
      if (p === '/api/update' && req.method === 'POST') {
        try { return send(res, 200, await updater.checkAndUpdate()); }
        catch (e) { return send(res, 500, { ok: false, error: e.message }); }
      }
      if (p === '/api/metrics') return send(res, 200, manager.metrics());
      if (p === '/api/chats') return send(res, 200, manager.readLog('chats.jsonl', 50));
      if (p === '/api/orders') return send(res, 200, manager.readLog('orders.jsonl', 50));
      if (p === '/api/closing') return send(res, 200, manager.loadClosing());
      if (p === '/api/closing.csv') {
        const rows = [['waktu','pelanggan','order','status']].concat(manager.loadClosing()
          .map((o) => [o.at, o.pelanggan, o.order, o.status]));
        const csv = rows.map((r) => r.map((c) => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="closing-palugada.csv"' });
        return res.end(csv);
      }
      const cm = p.match(/^\/api\/closing\/([a-z0-9]+)\/status$/);
      if (cm && req.method === 'POST') {
        const b = await bodyJson(req);
        return send(res, 200, manager.setClosingStatus(cm[1], String(b.status || 'baru')));
      }
      if (p === '/api/inbox') return send(res, 200, manager.inbox());
      if (p === '/api/inbox/reply' && req.method === 'POST') {
        const b = await bodyJson(req);
        try { return send(res, 200, await manager.adminReply(b.phone, b.jid, String(b.text || ''))); }
        catch (e) { return send(res, 400, { error: e.message }); }
      }
      if (p === '/api/inbox/pause' && req.method === 'POST') {
        const b = await bodyJson(req);
        return send(res, 200, { paused: manager.setPaused(b.jid, Boolean(b.on)) });
      }
      if (p === '/api/tickets') return send(res, 200, manager.loadTickets());
      const tm = p.match(/^\/api\/tickets\/([a-z0-9]+)\/status$/);
      if (tm && req.method === 'POST') {
        const b = await bodyJson(req);
        return send(res, 200, manager.setTicketStatus(tm[1], String(b.status || 'baru')));
      }
      if (p === '/api/crm') return send(res, 200, manager.crm());
      if (p === '/api/analytics') return send(res, 200, manager.analytics());
      if (p === '/api/escalations') return send(res, 200, manager.readLog('escalations.jsonl', 50));
      if (p === '/api/test' && req.method === 'POST') {
        const b = await bodyJson(req);
        return send(res, 200, await manager.testReply(String(b.text || ''), b.mode));
      }
      if (p === '/api/product-photo' && req.method === 'POST') {
        const b = await bodyJson(req);
        const m2 = String(b.dataUrl || '').match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
        if (!m2) throw new Error('Foto harus JPG/PNG/WebP');
        const slug = String(b.nama || 'produk').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
        const file = slug + '-' + Date.now() + '.' + (m2[1] === 'jpeg' ? 'jpg' : m2[1]);
        const dir = path.join(settings.DATA, 'photos');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, file), Buffer.from(m2[2], 'base64'));
        const S = settings.load();
        S.products = (S.products || []).map((x) => x.nama === b.nama ? { ...x, foto: file, fotos: [...(x.fotos || (x.foto ? [x.foto] : [])), file].slice(-6) } : x);
        settings.save({ products: S.products });
        return send(res, 200, { ok: true, foto: file });
      }
      if (p === '/api/settings' && req.method === 'POST')
        return send(res, 200, settings.save(await bodyJson(req)));
      if (p === '/api/numbers' && req.method === 'POST') {
        const b = await bodyJson(req);
        const added = manager.addNumber(b.phone, b.label);
        await manager.startNumber(added.phone);
        return send(res, 200, manager.listNumbers());
      }
      const mp = p.match(/^\/api\/numbers\/(\d+)\/product$/);
      if (mp && req.method === 'POST') {
        const b = await bodyJson(req);
        manager.setNumberProduct(mp[1], b.produk || '');
        return send(res, 200, manager.listNumbers());
      }
      const m = p.match(/^\/api\/numbers\/(\d+)\/(start|stop|remove)$/);
      if (m && req.method === 'POST') {
        if (m[2] === 'start') await manager.startNumber(m[1]);
        if (m[2] === 'stop') manager.stopNumber(m[1]);
        if (m[2] === 'remove') manager.removeNumber(m[1]);
        return send(res, 200, manager.listNumbers());
      }
      return send(res, 404, { error: 'Tidak ditemukan' });
    } catch (e) { return send(res, 400, { error: e.message }); }
  });
}
module.exports = { createServer };
