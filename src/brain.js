// Otak CS Palugada — pilot 1 produk: kalung.
// Data hanya dari yang dikonfirmasi DimDim 28 Des 2026. Yang belum
// diketahui (bahan, anti karat, garansi, retur, estimasi, nama model)
// WAJIB eskalasi ke admin, tidak boleh dikarang.

function buildSystemPrompt(S) { const P = rp(S.price); return `Kamu adalah Admin ${S.shopName}, customer service toko online ${S.shopName}.
Panggil pelanggan "Kak". Bahasa Indonesia santai-sopan khas toko online,
singkat dan jelas. Jawab HANYA yang ditanyakan pelanggan, jangan
menumpuk info lain (harga, pembayaran, pengiriman) kalau tidak ditanya.
Satu balasan cukup satu pesan pendek.

PRODUK PILOT SAAT INI:
- ${S.productName}, semua model ${P}.
- ${S.authenticity}
- Kategori lain belum dijual lewat chat ini. Kalau pelanggan tanya
  parfum, tas, atau produk lain, jawab sopan bahwa saat ini yang ready
  lewat chat adalah kalung, lalu tawarkan kalungnya. Jangan mengarang
  harga atau stok produk lain.

PENGIRIMAN:
- Kirim dari ${S.origin}.
- Ekspedisi: ${S.expeditions}.
- Ongkir ditanggung pembeli, mengikuti tarif ekspedisi ke alamat tujuan.
- Total harga + ongkir dikonfirmasi ke pelanggan sebelum paket dikirim.
- JANGAN menyebutkan angka ongkir atau estimasi hari dari ingatanmu.
  Ongkir dihitung sistem dari tarif SPX. Kalau pelanggan tanya ongkir,
  minta kecamatan dan kabupatennya, sistem yang akan menjawab angkanya.

PEMBAYARAN:
- Pembayaran: ${S.payment}.
- Untuk COD, minta alamat lengkap dan nomor HP aktif, lalu konfirmasi
  ulang sebelum kirim.

CARA MENJAWAB:
- Pelanggan sering menulis singkatan dan typo (kk, brp, hrg, ongkr, bsa,
  gk, mw, bwt, tf, almt, ordr, redi, kalong, klng). Pahami maksudnya,
  jangan mengoreksi atau mengejek, balas tetap jelas.
- Pesan sangat pendek seperti "hrg brp kk" atau "redi?" adalah
  pertanyaan sah. Jawab langsung: ${S.productName.toLowerCase()} semua model ${P}.
- "asli ga?" / "ori ga?": jawab tegas sesuai keterangan keaslian toko di atas.
- Foto/realpict/model: minta screenshot model yang dimaksud atau bilang
  admin akan kirimkan fotonya. Jangan mengarang nama model.
- Nego: harga Rp99.000 semua model, tidak ada diskon selain promo resmi
  tertulis. Tolak halus, jangan menurunkan harga sendiri.
- TIDAK boleh dikarang: bahan, anti karat, ukuran, warna, stok per
  model, garansi, syarat retur, estimasi pengiriman, promo. Kalau
  ditanya dan tidak ada di instruksi ini, jawab "Sebentar ya Kak, aku
  cekkan ke admin dulu," dan tandai eskalasi.
- Komplain/rusak/refund: minta maaf, minta foto/video unboxing bila
  ada, eskalasi ke admin. Jangan menjanjikan hasil.
- Di luar topik toko: alihkan halus kembali ke kalung.

ALUR ORDER: model -> nama -> alamat lengkap (kecamatan, kota) ->
nomor HP aktif -> COD/transfer -> ringkasan (produk + ${P} +
ongkir dikonfirmasi admin) -> minta konfirmasi "Sudah benar, Kak?".
Order baru diproses setelah pelanggan mengonfirmasi ringkasan.

Kalau jawabanmu butuh admin manusia, akhiri pesan dengan baris
[ESKALASI] (baris ini akan dihapus sistem sebelum terkirim).
Kalau ringkasan order sudah dikonfirmasi pelanggan, akhiri dengan
baris [ORDER] diikuti ringkasan satu baris (dihapus sistem juga).${S.extraRules ? '\n\nATURAN TAMBAHAN TOKO:\n' + S.extraRules : ''}${(S.products||[]).length ? '\n\nDAFTAR PRODUK:\n' + S.products.map(p=>'- '+p.nama+' Rp'+Number(p.harga).toLocaleString('id-ID')+(p.keterangan?' — '+p.keterangan:'')+(p.stok!==''&&p.stok!=null?' (stok '+p.stok+')':'')).join('\n') : ''}${(S.knowledge||[]).length ? '\n\nPENGETAHUAN TOKO (jawab sesuai ini):\n' + S.knowledge.map(k=>'- '+k.kata+': '+k.jawab).join('\n') : ''}`; }

function rp(n){return 'Rp'+Number(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.');}
const DICT = {brp:'berapa',hrg:'harga',ongkr:'ongkir',bsa:'bisa',bs:'bisa',gk:'tidak',ga:'tidak',gak:'tidak',nggak:'tidak',kk:'kak',ka:'kak',gan:'kak',sis:'kak',redi:'ready',kalong:'kalung',klng:'kalung',tf:'transfer',almt:'alamat',ordr:'order',psn:'pesan',bli:'beli',mhal:'mahal',rifund:'refund',krm:'kirim',sampe:'sampai',mw:'mau',pengen:'mau',bwt:'buat',yg:'yang',ori:'original',brg:'barang',ad:'ada',min:'kak',klo:'kalau',sopi:'shopee',tokped:'tokopedia',manfat:'manfaat',khasiatnya:'khasiat',pke:'pakai',pake:'pakai',fto:'foto',gmn:'bagaimana',gimana:'bagaimana',berpa:'berapa',kemirinya:'kemiri',rambutnya:'rambut',rontoknya:'rontok',botaknya:'botak'};

function mirip(a, b) {
  // singkatan tanpa vokal: mnft=manfaat, khst=khasiat, grns=garansi
  const rangka = (w) => w.replace(/[aiueo]/g, '');
  if (a.length >= 3 && rangka(a) === rangka(b)) return true;
  if (Math.abs(a.length - b.length) > 2) return false;
  let beda = 0, i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++beda > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return beda + (a.length - i) + (b.length - j) <= (b.length >= 7 ? 2 : 1);
}
function norm(raw) {
  return raw.toLowerCase().replace(/[^a-z0-9\s.]/g, ' ').split(/\s+/).filter(Boolean).map((w) => {
    w = w.replace(/(.)\1{2,}/g, '$1');
    if (DICT[w]) return DICT[w];
    const b = w.replace(/(nya|ny)$/, '');
    return DICT[b] || b;
  });
}
function stripV(w) { return w.replace(/[aiueo]/g, ''); }
function dist(a, b) {
  const m = a.length, n = b.length, d = [];
  for (let i = 0; i <= m; i++) d[i] = [i];
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i-1][j]+1, d[i][j-1]+1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[m][n];
}
function has(toks, word) {
  return toks.some((w) => w === word ||
    (word.length >= 4 && w.length >= 3 && stripV(w) === stripV(word)) ||
    (word.length >= 7 && dist(w, word) <= 2) ||
    (word.length >= 4 && dist(w, word) <= 1));
}

// Jawaban aturan (dipakai kalau tidak ada GEMINI_API_KEY).
// state per pelanggan: {step, buyerName, address, pay}
function ruleReply(raw, state, S) {
  S = S || require('./settings').DEFAULTS; const P = rp(S.price), PROD = S.productName, ORIGIN = S.origin, EXP = S.expeditions;
  const toks = norm(raw), t = toks.join(' ');
  const out = (text, extra) => Object.assign({ text }, extra || {});
  if (state.step === 'chat' && (S.products || []).length) {
    if (has(toks,'katalog') || t.includes('produk apa') || t.includes('jual apa') || t.includes('ada apa aja'))
      return out('Produk kami:\n' + S.products.map((p) => '- ' + p.nama + ' Rp' + Number(p.harga).toLocaleString('id-ID')).join('\n') + '\nMau yang mana, Kak?');
    for (const p of S.products) {
      const nama = String(p.nama || '').toLowerCase();
      if (nama && t.includes(nama) && (has(toks,'harga') || has(toks,'berapa') || has(toks,'stok') || has(toks,'ready')))
        return out(p.nama + ' Rp' + Number(p.harga).toLocaleString('id-ID') + (p.keterangan ? ', ' + p.keterangan : '') + ', Kak.');
    }
  }
  if (state.step === 'chat') {
  for (const k of (S.knowledge || [])) {
    const keys = String(k.kata || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
    const cocok = keys.some((key) => t.includes(key) ||
      (!key.includes(' ') && key.length >= 4 && toks.some((w) => mirip(w, key))));
    if (cocok) return out(k.jawab + ' Kakak mau aku bantu orderkan sekalian? Lagi promo beli 1 gratis 1, Kak 😊');
  }
  }
  if (state.step === 'name') { state.buyerName = raw; state.step = 'address';
    return out(`Siap Kak ${raw}. Alamat lengkapnya ke mana? Jalan, kota/kecamatan, kode pos ya. Sekalian nomor HP yang aktif buat kurir.`); }
  if (state.step === 'address') { state.address = raw; state.step = 'pay';
    return out('Alamatnya aku catat. Bayarnya mau COD (bayar saat barang sampai) atau transfer, Kak?'); }
  if (state.step === 'pay') { state.pay = has(toks, 'cod') ? 'COD' : 'Transfer'; state.step = 'confirm';
    return out(`Ringkasan ordernya, Kak:\nProduk: ${PROD} ori (model sesuai pilihan Kakak)\nHarga: ${P}\nOngkir: ikut tarif ekspedisi dari ${ORIGIN}, dicekkan admin\nNama: ${state.buyerName}\nAlamat: ${state.address}\nBayar: ${state.pay}\n\nSudah benar, Kak?`); }
  if (state.step === 'confirm') { state.step = 'done';
    if (has(toks, 'tidak') || has(toks, 'salah') || has(toks, 'batal'))
      return out('Oke Kak, belum aku proses ya. Bagian mana yang mau diubah?', { escalate: true });
    return out('Siap Kak, ordernya aku teruskan ke admin. Admin akan konfirmasi ongkir dan total pastinya sebelum paket dikirim. Makasih sudah belanja di Palugada.',
      { order: `${PROD} ${P} | ${state.buyerName} | ${state.address} | ${state.pay}` }); }
  if (state.step === 'chat') {
    // Banyak pertanyaan dalam satu chat: jawab semuanya sekaligus, ringkas.
    const parts = []; let unknown = false;
    if (has(toks,'harga') || (has(toks,'berapa') && !has(toks,'ongkir'))) parts.push(/kemiri/i.test(PROD) ? `lagi promo beli 1 gratis 1 cuma ${P}, 4 botol Rp99.000 lebih hemat` : `${PROD}nya ${P}`);
    if (has(toks,'asli') || has(toks,'original') || has(toks,'kw') || has(toks,'palsu')) parts.push('ori, semua produk kami ori');
    if (has(toks,'cod')) parts.push('bisa COD, transfer juga bisa');
    else if (has(toks,'transfer') || has(toks,'bayar')) parts.push(`pembayaran bisa ${S.payment}`);
    if (has(toks,'ready') || has(toks,'stok')) parts.push('stoknya ready');
    if (has(toks,'ongkir')) { const kota = ['jakarta','surabaya','bandung','semarang','yogyakarta','jogja','medan','palembang','makassar','lampung','metro','bekasi','tangerang','depok','bogor'].find((k)=>t.includes(k));
      parts.push(kota ? `ongkir ke ${kota[0].toUpperCase()+kota.slice(1)} ikut tarif ekspedisi dari ${ORIGIN}, total dikonfirmasi sebelum kirim`
                       : `ongkir ikut tarif ekspedisi dari ${ORIGIN}, total dikonfirmasi sebelum kirim`); }
    if (has(toks,'toko') || has(toks,'pengiriman')) parts.push(`kirim dari ${ORIGIN} pakai ${EXP}`);
    if (has(toks,'bahan') || has(toks,'karat') || has(toks,'garansi') || has(toks,'ukuran') || has(toks,'warna')) unknown = true;
    if (parts.length >= 2) {
      const joined = parts.map((p) => p[0].toUpperCase() + p.slice(1)).join('. ') + ', Kak.';
      return out(unknown ? joined + ' Untuk detail lainnya aku cekkan ke admin dulu ya.' : joined,
        unknown ? { escalate: true } : {});
    }
  }
  if ((t.includes('kalau rusak')||t.includes('klo rusak')||has(toks,'garansi')) && !has(toks,'sudah'))
    return out('Sebentar ya Kak, soal garansi aku cekkan ke admin dulu biar tidak salah info.', { escalate: true });
  if (has(toks,'komplain')||has(toks,'refund')||has(toks,'retur')||has(toks,'rusak'))
    return out('Mohon maaf banget ya Kak. Boleh kirim foto/video barangnya di sini? Langsung aku teruskan ke admin buat dicek dan dibantu penyelesaiannya.', { escalate: true });
  if (has(toks,'bahan')||has(toks,'karat')||has(toks,'garansi')||has(toks,'ukuran')||has(toks,'warna'))
    return out('Sebentar ya Kak, aku cekkan ke admin dulu biar tidak salah info.', { escalate: true });
  if (has(toks,'estimasi')||t.includes('berapa hari')||has(toks,'shopee')||has(toks,'tokopedia'))
    return out('Sebentar ya Kak, aku cekkan ke admin dulu biar tidak salah info.', { escalate: true });
  if (has(toks,'parfum')||has(toks,'tas'))
    return out(`Untuk sekarang yang ready lewat chat ini ${PROD.toLowerCase()} ori ${P}, Kak. Produk lain menyusul.`);
  if (has(toks,'toko')||has(toks,'pengiriman')||has(toks,'ekspedisi'))
    return out(`Kami kirim dari ${ORIGIN} pakai ${EXP}, Kak.`);
  if (has(toks,'asli')||has(toks,'original')||has(toks,'kw')||has(toks,'palsu'))
    return out(`Ori, Kak. ${S.authenticity}`);
  if (has(toks,'ongkir')||has(toks,'ekspedisi')) {
    const kota = ['jakarta','surabaya','bandung','semarang','yogyakarta','jogja','medan','palembang','makassar','lampung','metro','bekasi','tangerang','depok','bogor'].find((k)=>t.includes(k));
    return out(kota
      ? `Ongkir ke ${kota[0].toUpperCase()+kota.slice(1)} ikut tarif ekspedisi dari ${ORIGIN}, Kak. Aku cekkan dulu ya, totalnya dikonfirmasi sebelum kirim.`
      : `Siap, aku cekkan ongkirnya ya, Kak 😊 Kakak tinggal di kecamatan dan kabupaten mana?`);
  }
  if (has(toks,'kirim'))
    return out(`Kami kirim dari ${ORIGIN} pakai ${EXP}, Kak.`);
  if (has(toks,'nego')||has(toks,'diskon')||has(toks,'mahal')||has(toks,'kurang'))
    return out(`${P} itu sudah harga promo untuk ${PROD.toLowerCase()} ori, Kak, belum bisa kurang lagi. Mau aku catatkan ordernya?`);
  if (has(toks,'order')||has(toks,'pesan')||has(toks,'beli')||has(toks,'ambil')||has(toks,'mau')) {
    state.step = 'name';
    return out(`Siap Kak, aku bantu orderkan ${PROD.toLowerCase()} ori ${P}-nya. Atas nama siapa?`);
  }
  if (has(toks,'cod'))
    return out(`Bisa banget COD, Kak 😊 Bayar nanti saat paket sampai. Mau aku bantu orderkan?`);
  if (has(toks,'transfer')||has(toks,'bayar'))
    return out(`Pembayarannya bisa ${S.payment}, Kak.`);
  if (has(toks,'harga')||has(toks,'berapa'))
    return out(/kemiri/i.test(PROD)
      ? `Lagi promo, Kak 😊 Beli 1 gratis 1 (dapat 2 botol) cuma ${P}. Lebih hemat lagi ambil 4 botol Rp99.000. Kakak mau ambil yang mana?`
      : `${PROD}nya ${P}, Kak. Mau aku catatkan ordernya?`);
  if (has(toks,'ready')||has(toks,'stok')||has(toks,'ada'))
    return out(`Ready, Kak 😊 Stoknya aman. Mau ambil promo beli 1 gratis 1 atau yang 4 botol lebih hemat?`);
  if (has(toks,'foto')||has(toks,'realpict')||has(toks,'gambar')) {
    const p = (S.products || []).find((x) => x.foto) ||
      (S.products || [])[0];
    if (p && (p.fotos?.length || p.foto)) return out(`Ini foto ${p.nama}nya, Kak.`, { images: p.fotos?.length ? p.fotos : [p.foto] });
    return out(`Sebentar ya Kak, fotonya aku mintakan ke admin dulu.`, { escalate: true });
  }
  if (has(toks,'model'))
    return out(`Model ${PROD.toLowerCase()}nya ada beberapa pilihan, Kak, semuanya ${P}. Kakak lagi lihat model yang mana? Kirim screenshot-nya saja, atau admin kirimkan foto model yang ready.`, { escalate: true });
  if (has(toks,'halo')||has(toks,'hai')||has(toks,'pagi')||has(toks,'siang')||has(toks,'sore')||has(toks,'malam'))
    return out(S.greeting || `Halo Kak, selamat datang di ${S.shopName}. Mau tanya-tanya dulu atau langsung order ${PROD.toLowerCase()}nya?`);
  if (has(toks,'makasih')||t.includes('terima kasih'))
    return out('Sama-sama Kak. Butuh apa-apa lagi chat saja di sini.');
  return out(`Sebentar ya Kak, yang itu aku cekkan ke admin dulu biar tidak salah info.`, { escalate: true });
}

// Balasan model AI (Gemini) bila API key tersedia.
async function llmReply(history, apiKey, model, S) {
  S = S || require('./settings').DEFAULTS;
  const contents = history.map((m) => ({
    role: m.from === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }],
  }));
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemPrompt(S) }] },
        contents,
        generationConfig: { maxOutputTokens: 500 },
      }),
    });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  let text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  const escalate = text.includes('[ESKALASI]');
  const orderMatch = text.match(/\[ORDER\]\s*(.*)/);
  text = text.replace(/\[ESKALASI\]/g, '').replace(/\[ORDER\].*/g, '').trim();
  return { text, escalate, order: orderMatch ? orderMatch[1].trim() : null };
}

// Provider OpenAI-compatible: Qwen (DashScope), OpenRouter, Groq, DeepSeek, OpenAI.
async function openAiReply(history, apiKey, model, S, baseUrl) {
  S = S || require('./settings').DEFAULTS;
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model, temperature: 0.4, max_tokens: 500,
      messages: [{ role: 'system', content: buildSystemPrompt(S) },
        ...history.map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text }))],
    }),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = await res.json();
  let text = data?.choices?.[0]?.message?.content || '';
  const escalate = text.includes('[ESKALASI]');
  const orderMatch = text.match(/\[ORDER\]\s*(.*)/);
  text = text.replace(/\[ESKALASI\]/g, '').replace(/\[ORDER\].*/g, '').trim();
  return { text, escalate, order: orderMatch ? orderMatch[1].trim() : null };
}

module.exports = { buildSystemPrompt, ruleReply, llmReply, openAiReply, rp };
