// Cek ongkir otomatis via AgenWebsite Rate API (gratis 150/hari).
// Butuh AGENWEBSITE_API_KEY di .env. Hasil di-cache per tujuan 7 hari.
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'data');
const CACHE_FILE = path.join(DATA, 'ongkir-cache.json');
const BASE = 'https://api.agenwebsite.com/v1';

function loadCache() { try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (_) { return {}; } }
function saveCache(c) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(CACHE_FILE, JSON.stringify(c)); }

async function api(pathname, opts = {}) {
  const key = process.env.AGENWEBSITE_API_KEY || '';
  if (!key) throw new Error('AGENWEBSITE_API_KEY belum diisi');
  const res = await fetch(BASE + pathname, {
    ...opts,
    headers: { 'x-api-key': key, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error('Ongkir API ' + res.status);
  return json;
}

// tujuan: nama kecamatan/kota dari pelanggan. Balik teks siap kirim atau null.
const TIMUR = ['papua','maluku','nusa tenggara','sulawesi','gorontalo'];
function wilayahTimur(provinsi) {
  const p = String(provinsi || '').toLowerCase();
  return TIMUR.some((x) => p.includes(x));
}
async function cekOngkir(S, tujuan) {
  const q = String(tujuan || '').trim().toLowerCase();
  if (q.length < 3) return null;
  const cache = loadCache();
  // Kunci cache wajib mencakup semua yang mengubah angka/teks jawaban:
  // berat & harga produk (beda nomor = beda produk), asal kirim, ekspedisi, promo.
  // Awalan v2 membuang entri lama yang kuncinya belum mencakup berat/harga.
  const ck = ['v2', q, Number(S.weightGram) || 300, S.productName || '', Number(S.price) || 0,
    S.originProvince || '', S.originCity || '', S.originDistrict || '',
    S.courierEast || '', S.courierWest || '',
    S.promoOngkirRp || 0, S.promoOngkirPersen || 0, S.promoMinBelanja || 0].join('|');
  const hit = cache[ck];
  if (hit && Date.now() - hit.at < 7 * 24 * 3600 * 1000) return hit.text;
  if (process.env.RAJAONGKIR_API_KEY) {
    const hasil = await cekOngkirRaja(S, q);
    if (!hasil) return null;
    let potongan = 0;
    if (!S.promoMinBelanja || Number(S.price) >= Number(S.promoMinBelanja)) {
      potongan = Math.min(hasil.ongkir, Math.max(Number(S.promoOngkirRp) || 0,
        Math.round(hasil.ongkir * (Number(S.promoOngkirPersen) || 0) / 100)));
    }
    const total = Number(S.price) + hasil.ongkir - potongan;
    const kotaTujuan = String(hasil.label).split(',').slice(-2, -1)[0]?.trim() || hasil.label;
    const ongkirBersih = hasil.ongkir - potongan;
    const text = /kemiri/i.test(S.productName || '')
      ? `Ongkir SPX ke ${kotaTujuan}: Rp${hasil.ongkir.toLocaleString('id-ID')}.\n` +
        `Total dengan ${S.productName} jika beli 1 gratis 1 Rp${(69000 + ongkirBersih).toLocaleString('id-ID')}. ` +
        `Jika beli 4 Rp${(99000 + ongkirBersih).toLocaleString('id-ID')}, lebih hemat, Kak.\n` +
        `Kakak mau ambil yang beli 1 gratis 1 atau yang 4 botol sekalian biar lebih hemat?`
      : `Ongkir SPX ke ${hasil.label}: Rp${hasil.ongkir.toLocaleString('id-ID')}` +
        (hasil.etd ? ` (estimasi ${hasil.etd})` : '') + '.' +
        (potongan ? ` Ada promo potongan ongkir Rp${potongan.toLocaleString('id-ID')}.` : '') +
        ` Total dengan ${S.productName} Rp${total.toLocaleString('id-ID')}, Kak. Mau aku catatkan ordernya?`;
    cache[ck] = { at: Date.now(), text };
    saveCache(cache);
    return text;
  }
  const loc = await api('/locations/search?q=' + encodeURIComponent(q) + '&limit=1');
  const dest = (loc.data || [])[0];
  if (!dest) return null;
  const body = {
    shipper: { province: S.originProvince || 'Lampung', city: S.originCity || 'Metro', district: S.originDistrict || 'Metro Pusat' },
    destination: { province: dest.province, city: dest.city, district: dest.district },
    weight: Number(S.weightGram) || 300,
    couriers: [wilayahTimur(dest.province) ? (S.courierEast || 'sap') : (S.courierWest || 'jnt')],
    sort: 'cheapest',
  };
  const r = await api('/rates', { method: 'POST', body: JSON.stringify(body) });
  const rates = (r.data?.rates || []).filter((x) => x.service_type !== 'instant');
  if (!rates.length) return null;
  const perKurir = {};
  for (const rate of rates) if (!perKurir[rate.courier_code]) perKurir[rate.courier_code] = rate;
  const lines = Object.values(perKurir).map((x) => {
    const etd = x.etd_min_days === x.etd_max_days ? `${x.etd_max_days} hari` : `${x.etd_min_days}-${x.etd_max_days} hari`;
    return `${x.courier_name} ${x.cost_formatted} (estimasi ${etd})`;
  });
  const ongkir = Math.min(...Object.values(perKurir).map((x) => x.cost));
  let potongan = 0;
  if (!S.promoMinBelanja || Number(S.price) >= Number(S.promoMinBelanja)) {
    potongan = Math.max(Number(S.promoOngkirRp) || 0,
      Math.round(ongkir * (Number(S.promoOngkirPersen) || 0) / 100));
    potongan = Math.min(potongan, ongkir);
  }
  const total = Number(S.price) + ongkir - potongan;
  const text = `Ongkir ke ${dest.district}, ${dest.city}: ${lines.join('; ')}.` +
    (potongan ? ` Ada promo potongan ongkir Rp${potongan.toLocaleString('id-ID')}.` : '') +
    ` Total dengan ${S.productName} Rp${total.toLocaleString('id-ID')}, Kak.`;
  cache[ck] = { at: Date.now(), text };
  saveCache(cache);
  return text;
}


// RajaOngkir (Komerce) — hanya SPX yang dicek ke pelanggan.
const RO = 'https://rajaongkir.komerce.id/api/v1';
async function roApi(pathname, opts = {}) {
  const key = process.env.RAJAONGKIR_API_KEY || '';
  if (!key) throw new Error('RAJAONGKIR_API_KEY belum diisi');
  const res = await fetch(RO + pathname, { ...opts, headers: { key, ...(opts.headers || {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('RajaOngkir ' + res.status);
  return json;
}
async function roCariId(q) {
  const bersih = String(q).toLowerCase()
    .replace(/\b(kec|kecamatan|kab|kabupaten|kota|desa|kel|kelurahan)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const kandidat = [bersih, bersih.split(' ').slice(-2).join(' '), bersih.split(' ').pop()];
  for (const kata of [...new Set(kandidat)]) {
    if (!kata || kata.length < 3) continue;
    const r = await roApi('/destination/domestic-destination?search=' + encodeURIComponent(kata) + '&limit=5&offset=0');
    const list = r.data || [];
    const d = list.find((x) => String(x.label || x.text || '').toLowerCase().includes(bersih)) || list[0];
    if (d) return { id: d.id, label: d.label || d.text || q };
  }
  return null;
}
async function roDaftarTujuan(q) {
  const bersih = String(q).toLowerCase()
    .replace(/\b(kec|kecamatan|kab|kabupaten|kota|desa|kel|kelurahan)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const hasil = [];
  for (const kata of [...new Set([bersih, bersih.split(' ').slice(-2).join(' '), bersih.split(' ').pop()])]) {
    if (!kata || kata.length < 3) continue;
    const r = await roApi('/destination/domestic-destination?search=' + encodeURIComponent(kata) + '&limit=10&offset=0');
    for (const d of r.data || [])
      if (!hasil.find((x) => x.id === d.id)) hasil.push({ id: d.id, label: d.label || d.text || q });
    if (hasil.length >= 5) break;
  }
  return hasil;
}
async function cekOngkirRaja(S, tujuan) {
  const asal = await roCariId((S.originDistrict || 'Metro Pusat') + ' ' + (S.originCity || 'Metro'));
  if (!asal) return null;
  // Coba beberapa kandidat tujuan: SPX kadang tidak melayani id pertama
  // (mis. kabupaten) tapi melayani kecamatan di dalamnya.
  for (const dest of (await roDaftarTujuan(tujuan)).slice(0, 5)) {
    try {
      const body = new URLSearchParams({
        origin: String(asal.id), destination: String(dest.id),
        weight: String(Number(S.weightGram) || 1000), courier: 'spx', price: 'lowest',
      });
      const r = await roApi('/calculate/domestic-cost', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
      });
      const rows = (r.data || []).filter((x) => String(x.code || x.courier_code || 'spx').toLowerCase().includes('spx'));
      const row = (rows.length ? rows : r.data || []).sort((a, b) => (a.cost || 0) - (b.cost || 0))[0];
      if (row && row.cost) return { ongkir: Number(row.cost), etd: row.etd || '', label: dest.label };
    } catch (e) { /* coba kandidat berikutnya */ }
  }
  return null;
}

module.exports = { cekOngkir, cekOngkirRaja };
