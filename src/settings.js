const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA, 'settings.json');

const DEFAULTS = {
  shopName: 'Palugada',
  productName: 'Kalung',
  price: 99000,
  authenticity: 'Semua produk Palugada ori.',
  origin: 'Metro, Lampung',
  expeditions: 'J&T, Ninja, SAP',
  payment: 'COD dan transfer',
  adminNumber: '',
  fallbackAi: true,
  ongkirManual: true, // true = admin cek ongkir sendiri, bot hanya menampung tujuan
  brainMode: 'rule', // 'rule' (gratis) atau 'llm'
  llmProvider: 'qwen', // qwen | gemini | openrouter | groq | deepseek | openai
  llmModel: '', // kosong = model hemat bawaan provider
  greeting: '',
  extraRules: '',
  knowledge: [],
  products: [], // [{nama, harga, keterangan, stok}] diisi dari menu Produk
  weightGram: 300, originProvince: 'Lampung', originCity: 'Metro', originDistrict: 'Metro Pusat',
  courierEast: 'sap', courierWest: 'jnt', promoOngkirRp: 0, promoOngkirPersen: 0, promoMinBelanja: 0,
  followupOn: false, followupHours: 3, followupChatHours: 24,
  followupOrderText: 'Halo Kak, ordernya kemarin belum selesai. {produk} masih ready {harga}, mau dilanjutkan? Tinggal balas saja ya.',
  followupChatText: 'Halo Kak, kemarin sempat tanya {produk}. Stoknya masih ready {harga}, bisa COD juga. Kalau mau order atau tanya-tanya lagi, balas saja ya.',
  aiHoursOn: false, aiStart: '06:00', aiEnd: '23:00', csatOn: false, // [{kata:'bahan,material', jawab:'...'}] untuk Mode Aturan + AI
};

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
  catch (_) { return { ...DEFAULTS }; }
}
function save(patch) {
  const next = { ...load(), ...patch };
  next.price = Number(next.price) || DEFAULTS.price;
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2));
  return next;
}
module.exports = { DEFAULTS, load, save, DATA };
