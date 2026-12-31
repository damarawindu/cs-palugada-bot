// Manajer multi-nomor: satu instance bot per nomor cadangan.
// Aturan main tetap: hanya membalas chat masuk, tidak broadcast.
const fs = require('fs');
const path = require('path');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } =
  require('@whiskeysockets/baileys');
const QRCode = require('qrcode');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { ruleReply, llmReply, openAiReply } = require('./brain');
const settings = require('./settings');
const { cekOngkir } = require('./ongkir');

const DATA = settings.DATA;
const NUMBERS_FILE = path.join(DATA, 'numbers.json');
const PROVIDERS = {
  qwen: { key: process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || '',
    base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: 'qwen3.7-flash' },
  openrouter: { key: process.env.OPENROUTER_API_KEY || '',
    base: 'https://openrouter.ai/api/v1', model: 'qwen/qwen3.7-flash' },
  groq: { key: process.env.GROQ_API_KEY || '',
    base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  deepseek: { key: process.env.DEEPSEEK_API_KEY || '',
    base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openai: { key: process.env.OPENAI_API_KEY || '',
    base: 'https://api.openai.com/v1', model: 'gpt-6-luna' },
  gemini: { key: process.env.GEMINI_API_KEY || '', model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' },
};
function llmReady(provider) {
  if (provider) return Boolean((PROVIDERS[provider] || {}).key);
  return Object.values(PROVIDERS).some((p) => p.key);
}
async function llm(S, history) {
  const p = PROVIDERS[S.llmProvider] || PROVIDERS.qwen;
  if (!p.key) throw new Error('API key provider belum diisi');
  const model = S.llmModel || p.model;
  return S.llmProvider === 'gemini'
    ? llmReply(history, p.key, model, S)
    : openAiReply(history, p.key, model, S, p.base);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadNumbers() {
  try { return JSON.parse(fs.readFileSync(NUMBERS_FILE, 'utf8')); } catch (_) { return []; }
}
function saveNumbers(list) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(NUMBERS_FILE, JSON.stringify(list, null, 2));
}
const CLOSING_FILE = path.join(DATA, 'closing.json');
function loadClosing() { try { return JSON.parse(fs.readFileSync(CLOSING_FILE, 'utf8')); } catch (_) { return []; } }
function saveClosing(list) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(CLOSING_FILE, JSON.stringify(list, null, 2)); }
function addClosing(phone, jid, order) {
  const list = loadClosing();
  list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(), phone, pelanggan: jid.split('@')[0], order, status: 'baru' });
  saveClosing(list);
}
function setClosingStatus(id, status) {
  const list = loadClosing();
  const it = list.find((x) => x.id === id);
  if (it) { it.status = status; saveClosing(list); }
  return list;
}
const TICKETS_FILE = path.join(DATA, 'tickets.json');
const PAUSED_FILE = path.join(DATA, 'paused.json');
function loadTickets() { try { return JSON.parse(fs.readFileSync(TICKETS_FILE, 'utf8')); } catch (_) { return []; } }
function saveTickets(l) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(TICKETS_FILE, JSON.stringify(l, null, 2)); }
function addTicket(phone, jid, text) {
  const l = loadTickets();
  l.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(), phone, pelanggan: jid.split('@')[0], jid, pesan: text, status: 'baru' });
  saveTickets(l);
}
function setTicketStatus(id, status) {
  const l = loadTickets(); const it = l.find((x) => x.id === id);
  if (it) { it.status = status; saveTickets(l); }
  return l;
}
function loadPaused() { try { return JSON.parse(fs.readFileSync(PAUSED_FILE, 'utf8')); } catch (_) { return []; } }
function setPaused(jid, on) {
  let l = loadPaused();
  l = on ? [...new Set([...l, jid])] : l.filter((x) => x !== jid);
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PAUSED_FILE, JSON.stringify(l));
  return l;
}
function inbox() {
  const chats = readLog('chats.jsonl', 100000);
  const byJid = new Map();
  for (const c of chats) {
    if (!byJid.has(c.jid)) byJid.set(c.jid, { jid: c.jid, phone: c.phone, pelanggan: c.jid.split('@')[0], messages: [] });
    const t = byJid.get(c.jid);
    t.messages.push({ at: c.at, from: 'pelanggan', text: c.in });
    if (c.out) t.messages.push({ at: c.at, from: c.admin ? 'admin' : 'ai', text: c.out });
  }
  const paused = loadPaused();
  return [...byJid.values()].map((t) => ({ ...t, paused: paused.includes(t.jid),
    last: t.messages[t.messages.length - 1] }))
    .sort((a, b) => String(b.last?.at).localeCompare(String(a.last?.at)));
}
async function adminReply(phone, jid, text) {
  const inst = instances.get(phone);
  if (!inst || !inst.sock) throw new Error('Nomor bot tidak online');
  await inst.sock.sendMessage(jid, { text });
  setPaused(jid, true);
  log('chats.jsonl', { phone, jid, in: '', out: text, admin: true });
  return { ok: true };
}
function crm() {
  const chats = readLog('chats.jsonl', 100000);
  const closing = loadClosing(); const tickets = loadTickets();
  const map = new Map();
  for (const c of chats) {
    const id = c.jid.split('@')[0];
    if (!map.has(id)) map.set(id, { pelanggan: id, chats: 0, orders: 0, tickets: 0, last: c.at });
    const p = map.get(id); p.chats++; if (c.at > p.last) p.last = c.at;
  }
  for (const o of closing) { const p = map.get(o.pelanggan); if (p) p.orders++; }
  for (const t of tickets) { const p = map.get(t.pelanggan); if (p) p.tickets++; }
  return [...map.values()].map((p) => ({ ...p,
    label: p.tickets > 0 ? 'komplain' : p.orders >= 2 ? 'repeat buyer' : p.orders === 1 ? 'pernah order' : 'baru' }))
    .sort((a, b) => String(b.last).localeCompare(String(a.last)));
}
function analytics() {
  const chats = readLog('chats.jsonl', 100000);
  const esc = readLog('escalations.jsonl', 100000);
  const topics = [['Harga & promo', ['harga','hrg','promo','diskon','murah']],
    ['Ongkir & pengiriman', ['ongkir','ongkr','kirim','ekspedisi','sampai']],
    ['Bahan & kualitas', ['bahan','ori','asli','karat','kualitas']],
    ['Garansi & retur', ['garansi','retur','rusak','refund','komplain']],
    ['Order & pembayaran', ['order','cod','transfer','bayar','pesan']]];
  const topicCounts = topics.map(([name, keys]) => ({ name,
    count: chats.filter((c) => keys.some((k) => String(c.in).toLowerCase().includes(k))).length }))
    .sort((a, b) => b.count - a.count);
  const buckets = { 'Pagi 06-12': 0, 'Siang 12-18': 0, 'Malam 18-24': 0, 'Dini hari 00-06': 0 };
  for (const c of chats) {
    const h = new Date(c.at).getHours();
    buckets[h >= 6 && h < 12 ? 'Pagi 06-12' : h >= 12 && h < 18 ? 'Siang 12-18' : h >= 18 ? 'Malam 18-24' : 'Dini hari 00-06']++;
  }
  return { totalChats: chats.length, escalations: esc.length,
    aiResolvedPct: chats.length ? Math.round((1 - esc.length / chats.length) * 100) : 100,
    topics: topicCounts, buckets };
}
function log(file, obj) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.appendFileSync(path.join(DATA, file),
    JSON.stringify({ at: new Date().toISOString(), ...obj }) + '\n');
}
function readLog(file, limit = 200) {
  try {
    return fs.readFileSync(path.join(DATA, file), 'utf8').trim().split('\n')
      .filter(Boolean).slice(-limit).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
      .filter(Boolean).reverse();
  } catch (_) { return []; }
}

const instances = new Map(); // phone -> {sock, status, qrDataUrl, pairingCode, sessions, startedAt}
// Sesi pelanggan disimpan ke data/sessions-<nomor>.json (lokal di laptop,
// tidak pernah ikut paket update/GitHub) supaya restart/update bot tidak
// lagi menghapus follow-up yang menunggu, status menunggu alamat ongkir,
// dan konteks chat. Sesi lebih dari 30 hari dibuang saat dimuat.
function sessionsFile(phone) { return path.join(DATA, `sessions-${phone}.json`); }
function loadSessions(phone) {
  const map = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(sessionsFile(phone), 'utf8'));
    const batas = Date.now() - 30 * 24 * 3600 * 1000;
    for (const [jid, s] of Object.entries(raw || {})) {
      if (!s || typeof s !== 'object') continue;
      if (s.lastAt && s.lastAt < batas) continue;
      map.set(jid, { state: s.state || { step: 'chat' }, history: Array.isArray(s.history) ? s.history.slice(-30) : [],
        jid, lastAt: s.lastAt || null, followedUp: Boolean(s.followedUp),
        askedPrice: Boolean(s.askedPrice), awaitTujuan: s.awaitTujuan || null,
        sudahInfo: Boolean(s.sudahInfo) });
    }
  } catch (_) { /* belum ada file sesi: mulai kosong */ }
  return map;
}
function saveSessions(phone) {
  const inst = instances.get(phone);
  if (!inst) return;
  try {
    fs.mkdirSync(DATA, { recursive: true });
    const obj = {};
    for (const [jid, s] of inst.sessions) obj[jid] = s;
    const file = sessionsFile(phone);
    fs.writeFileSync(file + '.tmp', JSON.stringify(obj));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('Simpan sesi gagal:', e.message); }
}

async function startNumber(phone) {
  phone = String(phone).replace(/\D/g, '');
  if (instances.has(phone) && instances.get(phone).status !== 'stopped')
    return statusOf(phone);
  const inst = { status: 'connecting', qrDataUrl: null, pairingCode: null,
    sessions: loadSessions(phone), startedAt: new Date().toISOString(), sock: null };
  instances.set(phone, inst);

  const { state, saveCreds } = await useMultiFileAuthState(path.join(DATA, `auth-${phone}`));
  const proxy = process.env.https_proxy || process.env.HTTPS_PROXY;
  const sock = makeWASocket({ auth: state, printQRInTerminal: false,
    options: { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' } },
    ...(proxy ? { agent: new HttpsProxyAgent(proxy,
      process.env.NODE_EXTRA_CA_CERTS && fs.existsSync(process.env.NODE_EXTRA_CA_CERTS)
        ? { ca: fs.readFileSync(process.env.NODE_EXTRA_CA_CERTS) } : {}) } : {}) });
  inst.sock = sock;
  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;
  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      inst.status = 'waiting_scan';
      inst.qrDataUrl = await QRCode.toDataURL(qr).catch(() => null);
      if (!pairingRequested && !sock.authState.creds.registered) {
        pairingRequested = true;
        inst.pairingCode = await sock.requestPairingCode(phone).catch(() => null);
      }
    }
    if (connection === 'open') { inst.status = 'online'; inst.qrDataUrl = null; inst.pairingCode = null; }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) { inst.status = 'logged_out'; }
      else if (inst.status !== 'stopped') {
        inst.status = 'reconnecting';
        instances.delete(phone);
        setTimeout(() => { if (!instances.has(phone)) startNumber(phone).catch(() => {}); }, 20000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const S = effectiveSettings(phone);
    for (const msg of messages) {
      const jid = msg.key.remoteJid || '';
      if (msg.key.fromMe) continue;
      // chat pribadi saja; WhatsApp sekarang juga memakai alamat @lid
      if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@lid')) continue;
      const inner = msg.message?.ephemeralMessage?.message || msg.message?.viewOnceMessage?.message || msg.message;
      const text = inner?.conversation || inner?.extendedTextMessage?.text || '';
      if (!text.trim()) continue;
      if (!inst.sessions.has(jid)) inst.sessions.set(jid, { state: { step: 'chat' }, history: [] });
      const s = inst.sessions.get(jid);
      s.lastAt = Date.now(); s.jid = jid; s.followedUp = false;
      if (/harga|hrg|berapa|brp|ongkir|ongkr|cod|ready|redi/i.test(text)) s.askedPrice = true;
      s.history.push({ from: 'user', text });
      if (s.history.length > 30) s.history = s.history.slice(-30);
      saveSessions(phone);
      if (S.aiHoursOn) {
        const now = new Date(); const cur = now.getHours() * 60 + now.getMinutes();
        const [sh, sm] = String(S.aiStart || '06:00').split(':').map(Number);
        const [eh, em] = String(S.aiEnd || '23:00').split(':').map(Number);
        if (cur < sh * 60 + sm || cur >= eh * 60 + em) {
          await sock.sendMessage(jid, { text: `Halo Kak, terima kasih sudah chat ${S.shopName}. Saat ini di luar jam layanan (${S.aiStart}-${S.aiEnd}), pesan Kakak kami balas saat jam layanan ya.` }).catch(() => {});
          log('chats.jsonl', { phone, jid, in: text, out: '(di luar jam layanan)' });
          continue;
        }
      }
      if (loadPaused().includes(jid)) {
        log('chats.jsonl', { phone, jid, in: text, out: '' });
        continue;
      }
      let reply = null;
      const low = text.toLowerCase();
      // ALUR ONGKIR (sistem, bukan Gemini):
      // 1) Pelanggan tanya ongkir -> kalau tujuan jelas langsung cek SPX.
      // 2) Tujuan belum jelas -> bot tanya kecamatan+kabupaten, status menunggu.
      // 3) Pelanggan menjawab tujuan -> langsung cek, jawab total + pilihan paket.
      // 4) Tarif tidak ada -> admin konfirmasi, tidak mengarang angka.
      // Pertanyaan lain saat menunggu membatalkan status menunggu.
      const tanyaOngkir = /ongk(ir|r)|ongkos kirim|biaya kirim/.test(low);
      const alamatLengkap = /\b(kec|kecamatan|kab|kabupaten|desa|kelurahan)\b/.test(low) && low.length > 12;
      const tanyaEstimasi = /berapa hari|brp hari|estimasi|sampai.*hari|hari.*sampai/.test(low);
      const tujuanLangsung = (low.match(/ongk(?:ir|r)[^a-z]*ke\s+([a-z ,]{3,50})/) ||
        low.match(/kirim ke\s+([a-z ,]{3,50})/) || [])[1];
      const pertanyaanLain = /harga|berapa|manfaat|cara|pakai|foto|cod|ready|stok|garansi|asli|ori/.test(low) && !tanyaOngkir;
      let tujuanOngkir = null;
      if (tujuanLangsung) tujuanOngkir = tujuanLangsung;
      else if (s.awaitTujuan && !pertanyaanLain) tujuanOngkir = ((s.awaitTujuan.kab || '') + ' ' + low).trim();
      else if (alamatLengkap) tujuanOngkir = low;
      else if (tanyaEstimasi) tujuanOngkir = low.replace(/.*?(ke|di)\s+/, '');
      else if (tanyaOngkir) tujuanOngkir = '';
      if (pertanyaanLain) s.awaitTujuan = null;
      if (tujuanOngkir !== null && S.ongkirManual) {
        // Mode manual: bot menampung tujuan, admin yang mengecek ongkir.
        const tujuan = tujuanOngkir.replace(/\b(kak|berapa|brp|ya|dong|ongkir|ongkirnya)\b/g, '').replace(/\s+/g, ' ').trim();
        if (!tujuan && !s.awaitTujuan) {
          s.awaitTujuan = { kab: '' };
          reply = { text: 'Siap, aku cekkan ongkirnya ya, Kak 😊 Kakak tinggal di kecamatan dan kabupaten mana?' };
        } else {
          s.awaitTujuan = null;
          reply = { text: 'Baik Kak, sebentar ya aku cekkan ongkirnya dulu 😊', escalate: true, ongkirManual: tujuan || text };
        }
      } else if (tujuanOngkir !== null && (process.env.RAJAONGKIR_API_KEY || process.env.AGENWEBSITE_API_KEY)) {
        const tujuan = tujuanOngkir.replace(/\b(kak|berapa|brp|ya|dong|ongkir|ongkirnya)\b/g, '').replace(/\s+/g, ' ').trim();
        if (tujuan) {
          try {
            const t = await cekOngkir({ ...S, weightGram: (S.products||[])[0]?.berat || S.weightGram }, tujuan);
            if (t && t.ambigu) {
              s.awaitTujuan = { kab: '' };
              reply = { text: 'Desanya ada di kecamatan dan kabupaten mana, Kak? Nama desa yang sama ada di beberapa daerah, biar ongkir SPX-nya aku cekkan yang pas 😊' };
            } else if (t) { reply = { text: t }; s.awaitTujuan = null; }
          } catch (e) { console.error('Cek ongkir gagal:', e.message); }
        }
        if (!reply) {
          const kab = tujuan.replace(/\b(kec|kecamatan|kab|kabupaten|kota)\b/g, '').trim();
          if (!s.awaitTujuan) {
            s.awaitTujuan = { kab };
            reply = { text: kab
              ? `Kecamatannya apa, Kak? Biar ongkir SPX ke ${kab} aku cekkan yang pas 😊`
              : 'Siap, aku cekkan ongkirnya ya, Kak 😊 Kakak tinggal di kecamatan dan kabupaten mana?' };
          } else {
            s.awaitTujuan = null;
            reply = { text: 'Sebentar ya Kak, ongkir ke daerah itu aku cekkan ke admin dulu biar tidak salah 😊 Totalnya dikonfirmasi sebelum kirim. Sambil menunggu, Kakak mau ambil promo beli 1 gratis 1 atau yang 4 botol lebih hemat?' };
          }
        }
      }
      // Chat pertama / minta info: kirim foto produk + manfaat, seperti
      // template admin, baru ditutup pertanyaan pilihan paket.
      const chatPertama = (s.history || []).length <= 2;
      const mintaInfo = /info lebih lanjut|info produk|minta info|halo|hai|selamat|assalamu|permisi/.test(low) &&
        !/harga|berapa|ongkir|cod|order|pesan|beli/.test(low);
      if (!reply && chatPertama && mintaInfo && !s.sudahInfo) {
        s.sudahInfo = true;
        const p = (S.products || [])[0];
        const fotos = p?.fotos?.length ? p.fotos : (p?.foto ? [p.foto] : []);
        const manfaat = (S.knowledge || []).find((k) => /manfaat/.test(k.kata || ''))?.jawab || '';
        reply = {
          text: `Halo Kak, perkenalkan aku Siska, admin Distributor Resmi ${S.productName} 😊\n` +
            (manfaat ? manfaat + '\n' : '') +
            `Lagi promo beli 1 gratis 1 Rp69.000, atau 4 botol Rp99.000 lebih hemat, Kak. Kakak mau ambil yang mana?`,
          images: fotos,
        };
      }
      if (!reply) try {
        reply = S.brainMode === 'llm'
          ? await llm(S, s.history)
          : ruleReply(text, s.state, S);
      } catch (e) { reply = ruleReply(text, s.state, S); }
      // Mode Aturan mentok -> AI inisiatif menjawab sebaik-baiknya,
      // tetap mengarah ke produk, tidak mengarang harga/promo/garansi.
      if (reply.escalate && !reply.ongkirManual && S.brainMode !== 'llm' && S.fallbackAi !== false && llmReady(S.provider)) {
        try {
          const ai = await llm({ ...S, extraRules: (S.extraRules || '') +
            '\nPertanyaan pelanggan di luar aturan. Jawab sebaik-baiknya dari data produk dan pengetahuan toko, tetap mengarah ke produk. Jangan mengarang harga, promo, garansi, stok, atau janji hasil. Kalau benar-benar tidak tahu, akhiri dengan [ESKALASI].' }, s.history);
          if (ai && ai.text) reply = ai;
        } catch (e) { /* tetap eskalasi */ }
      }
      if (!reply.text) continue;
      s.history.push({ from: 'bot', text: reply.text });
      await sock.sendPresenceUpdate('composing', jid).catch(() => {});
      await sleep(1200 + Math.random() * 1800);
      const fotos = reply.images || (reply.image ? [reply.image] : []);
      if (fotos.length) {
        let terkirim = 0;
        for (const f of fotos.slice(0, 4)) {
          const fp = path.join(DATA, 'photos', path.basename(f));
          if (!fs.existsSync(fp)) continue;
          await sock.sendMessage(jid, { image: fs.readFileSync(fp),
            caption: terkirim === 0 ? reply.text : '' }).catch(() => {});
          terkirim++;
          await sleep(600);
        }
        if (!terkirim) await sock.sendMessage(jid, { text: reply.text }).catch(() => {});
      } else await sock.sendMessage(jid, { text: reply.text }).catch(() => {});
      log('chats.jsonl', { phone, jid, in: text, out: reply.text });
      const admin = String(S.adminNumber || '').replace(/\D/g, '');
      if (reply.order) {
        log('orders.jsonl', { phone, jid, order: reply.order });
        addClosing(phone, jid, reply.order);
        if (S.csatOn) await sock.sendMessage(jid,
          { text: 'Terima kasih sudah order, Kak. Boleh minta rating pelayanannya 1-5? Balas angkanya saja ya.' }).catch(() => {});
        if (admin) await sock.sendMessage(`${admin}@s.whatsapp.net`,
          { text: `ORDER BARU ${S.shopName}\n${reply.order}\nDari: ${jid.split('@')[0]}` }).catch(() => {});
      }
      if (reply.escalate) {
        log('escalations.jsonl', { phone, jid, in: text });
        addTicket(phone, jid, text);
        if (admin) await sock.sendMessage(`${admin}@s.whatsapp.net`,
          { text: `ESKALASI ${S.shopName}\nPelanggan: ${jid.split('@')[0]}\nPesan: ${text}` }).catch(() => {});
      }
      saveSessions(phone);
    }
  });
  return statusOf(phone);
}

function stopNumber(phone) {
  const inst = instances.get(phone);
  if (inst) { inst.status = 'stopped'; try { inst.sock?.end(); } catch (_) {} instances.delete(phone); }
  return statusOf(phone);
}
// Satu nomor = satu produk: nomor bisa dikunci ke satu produk,
// knowledge umum tetap berlaku, knowledge berlabel produk lain disembunyikan.
function effectiveSettings(phone) {
  const S = settings.load();
  const saved = loadNumbers().find((n) => n.phone === phone);
  const produk = saved?.produk || '';
  if (!produk) return S;
  const p = (S.products || []).find((x) => x.nama === produk);
  return { ...S,
    products: p ? [p] : [],
    productName: p ? p.nama : S.productName,
    price: p ? Number(p.harga) : S.price,
    knowledge: (S.knowledge || []).filter((k) => !k.produk || k.produk === produk),
  };
}
function setNumberProduct(phone, produk) {
  const list = loadNumbers();
  const n = list.find((x) => x.phone === phone);
  if (n) { n.produk = produk || ''; saveNumbers(list); }
  return statusOf(phone);
}
function statusOf(phone) {
  const inst = instances.get(phone);
  const saved = loadNumbers().find((n) => n.phone === phone);
  return { phone, label: saved?.label || '', produk: saved?.produk || '', enabled: saved?.enabled !== false,
    status: inst ? inst.status : 'stopped',
    qrDataUrl: inst?.qrDataUrl || null, pairingCode: inst?.pairingCode || null,
    startedAt: inst?.startedAt || null };
}
function listNumbers() {
  const saved = loadNumbers();
  const phones = new Set([...saved.map((n) => n.phone), ...instances.keys()]);
  return [...phones].map(statusOf);
}
function addNumber(phone, label) {
  phone = String(phone).replace(/\D/g, '');
  if (!/^62\d{8,13}$/.test(phone)) throw new Error('Nomor harus format 628xxxxxxxxxx');
  const list = loadNumbers();
  if (!list.find((n) => n.phone === phone)) { list.push({ phone, label: label || '', enabled: true }); saveNumbers(list); }
  return statusOf(phone);
}
function removeNumber(phone) {
  stopNumber(phone);
  saveNumbers(loadNumbers().filter((n) => n.phone !== phone));
}
function metrics() {
  const chats = readLog('chats.jsonl', 100000);
  const orders = readLog('orders.jsonl', 100000);
  const esc = readLog('escalations.jsonl', 100000);
  const today = new Date().toISOString().slice(0, 10);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
    days.push({ date: d,
      chats: chats.filter((c) => c.at.startsWith(d)).length,
      orders: orders.filter((o) => o.at.startsWith(d)).length });
  }
  const customers = new Set(chats.map((c) => c.jid)).size;
  return {
    totalChats: chats.length, chatsToday: chats.filter((c) => c.at.startsWith(today)).length,
    totalOrders: orders.length, ordersToday: orders.filter((o) => o.at.startsWith(today)).length,
    escalations: esc.length, customers,
    conversion: customers ? Math.round((orders.length / customers) * 1000) / 10 : 0,
    days,
  };
}

async function testReply(text, mode) {
  const S = settings.load();
  if (mode) S.brainMode = mode;
  const history = [{ from: 'user', text }];
  if (S.brainMode === 'llm') {
    try { return { ...(await llm(S, history)), mode: 'llm', provider: S.llmProvider }; }
    catch (e) { return { ...ruleReply(text, { step: 'chat' }, S), mode: 'rule-fallback', error: e.message }; }
  }
  return { ...ruleReply(text, { step: 'chat' }, S), mode: 'rule' };
}
function isiTemplate(tpl, ES) {
  return String(tpl || '')
    .replaceAll('{produk}', ES.productName || '')
    .replaceAll('{harga}', 'Rp' + Number(ES.price || 0).toLocaleString('id-ID'))
    .replaceAll('{toko}', ES.shopName || '');
}
function startFollowupLoop() {
  setInterval(async () => {
    const S = settings.load();
    if (!S.followupOn) return;
    const batas = (Number(S.followupHours) || 3) * 3600 * 1000;
    for (const [phone, inst] of instances) {
      if (!inst.sock || inst.status !== 'online') continue;
      for (const s of inst.sessions.values()) {
        if (s.followedUp || !s.lastAt) continue;
        if (s.state.step === 'done') continue;
        if (loadPaused().includes(s.jid)) continue;
        const diam = Date.now() - s.lastAt;
        const ES = effectiveSettings(phone);
        let pesan = null, label = '';
        if (s.state.step !== 'chat' && diam >= batas) {
          pesan = isiTemplate(S.followupOrderText, ES);
          label = '(follow-up order belum selesai)';
        } else if (s.state.step === 'chat' && s.askedPrice && diam >= (Number(S.followupChatHours) || 24) * 3600 * 1000) {
          pesan = isiTemplate(S.followupChatText, ES);
          label = '(follow-up tanya harga)';
        }
        if (!pesan) continue;
        s.followedUp = true;
        await inst.sock.sendMessage(s.jid, { text: pesan }).catch(() => {});
        log('chats.jsonl', { phone, jid: s.jid, in: '', out: label, admin: true });
        saveSessions(phone);
      }
    }
  }, 10 * 60 * 1000);
}
module.exports = { startFollowupLoop, setNumberProduct, effectiveSettings, startNumber, stopNumber, listNumbers, addNumber, removeNumber, metrics, readLog, loadNumbers, llmReady, testReply, loadClosing, setClosingStatus, loadTickets, setTicketStatus, inbox, adminReply, setPaused, crm, analytics, loadSessions, saveSessions };
