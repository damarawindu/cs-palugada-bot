// Tes otak tanpa koneksi WhatsApp: node src/test-brain.js
const { ruleReply } = require('./brain');

const cases = [
  'hrg brp kk', 'redi?', 'kalongnya ori ga', 'bsa cod gk, ongkr ke sby brp',
  'mhal kk kurangin dong', 'realpict dong', 'bahannya apa, karatan ga',
  'ada parfum ga', 'barangku rusak mau rifund',
];
for (const c of cases) {
  const s = { step: 'chat' };
  const r = ruleReply(c, s);
  console.log(`\nPelanggan: ${c}\nCS: ${r.text}${r.escalate ? '  [ESKALASI]' : ''}`);
}
// Alur order penuh
const s = { step: 'chat' };
for (const c of ['mw ordr 1 tf aja', 'Budi', 'Jl. Merdeka 1, Metro', 'transfer', 'sudah benar']) {
  const r = ruleReply(c, s);
  console.log(`\nPelanggan: ${c}\nCS: ${r.text}${r.order ? `\n[ORDER TERCATAT] ${r.order}` : ''}`);
}
