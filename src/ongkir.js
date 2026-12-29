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

module.exports = { cekOngkir };
