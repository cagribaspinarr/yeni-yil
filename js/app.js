import { gecen, kalan, tarihKur, anahtarUret, coz } from './ortak.js?v=6';
import { gokyuzuKur } from './gokyuzu.js?v=6';
import { bellekDepo, cihazDepo, defterKur } from './defter.js?v=6';
import { elYazisi } from './elyazisi.js?v=6';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const azHareket = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// Yalnızca yerelde deneme için: ?simdi=2026-12-31T23:59:50
const yerel = ['localhost', '127.0.0.1'].includes(location.hostname);
const deneme = yerel && new URLSearchParams(location.search).get('simdi');
const saatFarki = deneme ? Date.parse(deneme + '+03:00') - Date.now() : 0;
const simdi = () => Date.now() + saatFarki;
// Gece yarısı kilidi. true: geri sayım bitmeden şifre girilemez.
const KILIT = false;
// ?onizle ile açılırsa gece yarısı kilidi beklenmez.
const onizleme = new URLSearchParams(location.search).has('onizle');
const kilitli = () => KILIT && !onizleme && kalan(simdi()) !== null;

const depo = {
  al(k) { try { return localStorage.getItem('yb-' + k); } catch { return null; } },
  koy(k, v) { try { localStorage.setItem('yb-' + k, v); } catch { /* gizli sekme */ } },
};

const gok = gokyuzuKur($('#gokyuzu'), azHareket);
let sahne = 'bekle';
let hikaye = false;
let icerik, anahtar, defter;

/* ---------- şifreli dosyalar ---------- */

async function indir(ad, secenek) {
  const y = await fetch('veri/' + ad, secenek);
  if (!y.ok) throw new Error('indirilemedi: ' + ad);
  return new Uint8Array(await y.arrayBuffer());
}

const adresler = new Map();
/** Dosyayı bir kez indirip çözer, tarayıcı içi adresini verir. */
function dosyaAc({ ad, tur }) {
  if (!adresler.has(ad)) {
    const is = indir(ad).then((b) => coz(anahtar, b))
      .then((b) => URL.createObjectURL(new Blob([b], { type: tur })));
    is.catch(() => adresler.delete(ad)); // sonraki deneme yeniden indirsin
    adresler.set(ad, is);
  }
  return adresler.get(ad);
}

/* ---------- giriş ---------- */

const linkKodu = location.hash.slice(1) || depo.al('kod') || '';
let hamIcerik, yanlis = 0;

/** 'tamam' | 'yanlis' | 'baglanti' */
async function kilidiAc(tarih) {
  try { hamIcerik ??= await indir('icerik.bin', { cache: 'no-cache' }) /* adı hep aynı: önbellekteki eski sürüm kullanılmasın */; } catch { return 'baglanti'; }
  try {
    anahtar = await anahtarUret(tarih, linkKodu, hamIcerik.subarray(0, 16));
    icerik = JSON.parse(new TextDecoder().decode(await coz(anahtar, hamIcerik.subarray(16))));
  } catch { return 'yanlis'; }
  depo.koy('kod', linkKodu);
  // Defter kurulamazsa bile site açılır; eklenenler o oturumda saklanmaz.
  try { defter = await defterKur({ ...icerik.defter, depo: await cihazDepo() }); }
  catch { defter = await defterKur({ anahtar: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))), depo: bellekDepo() }); }
  hazirla();
  return 'tamam';
}

const kutular = ['#gun', '#ay', '#yil'].map($);
kutular.forEach((k, i) => {
  k.addEventListener('input', () => {
    k.value = k.value.replace(/\D/g, '');
    if (k.value.length === k.maxLength) kutular[i + 1]?.focus();
  });
  k.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !k.value) kutular[i - 1]?.focus();
  });
});

$('#sifre-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (kilitli()) return;
  const uyari = $('#uyari'), dugme = $('#sifre-ac');
  uyari.textContent = '';
  if (linkKodu.length !== 22) {
    uyari.textContent = 'Link eksik açılmış. Sana gönderilen linke yeniden dokunur musun?';
    return;
  }
  const tarih = tarihKur(...kutular.map((k) => k.value));
  if (!tarih) { uyari.textContent = 'Gün, ay ve yılı tam yazar mısın?'; return; }
  dugme.disabled = true;
  const sonuc = await kilidiAc(tarih).catch(() => 'baglanti');
  dugme.disabled = false;
  if (sonuc === 'tamam') {
    document.activeElement?.blur();
    hikayeBaslat();
  } else if (sonuc === 'baglanti') {
    uyari.textContent = 'Bağlantı kurulamadı. Birazdan yeniden dener misin?';
  } else {
    uyari.textContent = ++yanlis < 3 ? 'O gün değildi. Bir daha düşün.'
      : 'Yine olmadı. Tarih doğruysa sana gönderilen linke yeniden dokun.';
  }
});

/* ---------- müzik ---------- */

const ses = $('#ses');
let muzik, muzikIzni = false, caliyor = false, ctx, kazanc;

function muzikCal() {
  if (!muzik || caliyor) return;
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    kazanc = ctx.createGain();
    kazanc.gain.value = 0;
    ctx.createMediaElementSource(muzik).connect(kazanc).connect(ctx.destination);
  }
  ctx.resume();
  caliyor = true;
  sesDurumu();
  muzik.play().then(() => sesiGotur(0.55, 5), () => { caliyor = false; sesDurumu(); });
}
function sesiGotur(hedef, sure) {
  const t = ctx.currentTime;
  kazanc.gain.cancelScheduledValues(t);
  kazanc.gain.setValueAtTime(kazanc.gain.value, t);
  kazanc.gain.linearRampToValueAtTime(hedef, t + sure);
}
async function muzikDur() {
  caliyor = false;
  sesDurumu();
  sesiGotur(0, 0.6);
  await bekle(650);
  if (!caliyor) muzik.pause();
}
function sesDurumu() {
  ses.hidden = !(muzik && muzikIzni);
  ses.setAttribute('aria-pressed', caliyor);
}
ses.addEventListener('click', () => {
  if (caliyor) { depo.koy('sessiz', '1'); muzikDur(); } else { depo.koy('sessiz', ''); muzikCal(); }
});
// Tarayıcı sesi ancak dokunuşla başlatır: izin varsa ilk uygun dokunuşta çalar.
document.addEventListener('click', (e) => {
  if (muzikIzni && !e.target.closest('#ses') && !depo.al('sessiz')) muzikCal();
});
document.addEventListener('visibilitychange', () => {
  if (!caliyor) return;
  if (document.hidden) muzik.pause(); else { ctx.resume(); muzik.play().catch(() => {}); }
});

/* ---------- sahneler ---------- */

function goster(ad) {
  if (ad === sahne) return;
  $('#' + sahne).classList.remove('acik');
  sahne = ad;
  document.body.dataset.sahne = ad;
  document.body.classList.toggle('hikaye', hikaye);
  const el = $('#' + ad);
  el.scrollTop = 0;
  el.classList.add('acik');
  girisler[ad]?.();
  el.focus({ preventScroll: true });
  saatVurusu();
}
$$('[data-git]').forEach((d) => d.addEventListener('click', () => {
  goster(sahne === 'album' && !hikaye ? 'gok' : d.dataset.git);
}));

const girisler = {
  album() { $('.donus').textContent = hikaye ? 'Mektubunu aç' : 'Gökyüzüne dön'; fotoGoster(0, true); },
  mektup: mektubuYaz,
  mektuplar: mektuplariKur,
  zarflar: zarflariKur,
  ekler: ekleriKur,
  gok: esitle,
};

function hikayeBaslat() {
  hikaye = true;
  acikMektup = icerik.mektup;
  const z = $('#zarf');
  z.classList.remove('acildi', 'soluyor', 'dagildi');
  $('#sacilan').replaceChildren();
  goster('zarf');
}
$('#bastan').addEventListener('click', hikayeBaslat);
function gokyuzuneGec() {
  hikaye = false;
  muzikIzni = true;
  sesDurumu();
  goster('gok');
}
$('#atla').addEventListener('click', gokyuzuneGec);
$('#mektup-kapat').addEventListener('click', () => (hikaye ? gokyuzuneGec() : goster('mektuplar')));

/* ---------- zarf ---------- */

function yerler(n) {
  const en = innerWidth, boy = innerHeight, sutun = en > 760 ? Math.min(4, n) : Math.min(2, n);
  const satir = Math.ceil(n / sutun);
  const alanEn = Math.min(en - 24, 1000), alanBoy = boy - 150;
  const foto = Math.min(210, alanEn / sutun * 0.86, alanBoy / satir / 1.16 * 0.98);
  return Array.from({ length: n }, (_, i) => {
    const s = Math.floor(i / sutun), buSatir = s === satir - 1 ? n - s * sutun : sutun;
    const oyna = (g) => (Math.random() - 0.5) * g;
    return {
      en: foto,
      x: ((i % sutun) - (buSatir - 1) / 2) * (alanEn / sutun) + oyna(16),
      y: 30 + (s + 0.5) * (alanBoy / satir) - boy * 0.46 + oyna(14),
      d: oyna(16),
    };
  });
}

$('#zarf-ac').addEventListener('click', async () => {
  const z = $('#zarf');
  if (z.classList.contains('acildi')) return;
  z.classList.add('acildi');
  muzikIzni = true; // belge düzeyindeki dinleyici bu dokunuşta müziği başlatır
  sesDurumu();
  const secilen = album().slice(0, innerWidth > 760 ? 8 : 6);
  const sonuc = await Promise.allSettled([...secilen.map((f) => f.ac()), bekle(azHareket ? 400 : 1700)]);
  if (sahne !== 'zarf') return;
  const adres = sonuc.slice(0, -1).filter((s) => s.status === 'fulfilled').map((s) => s.value);
  const kartlar = yerler(adres.length).map((y, i) => {
    const k = document.createElement('div');
    k.className = 'anlik';
    k.style.cssText = `--en:${y.en}px;--x:${y.x}px;--y:${y.y}px;--d:${y.d}deg`;
    const img = new Image();
    img.alt = '';
    img.src = adres[i];
    k.append(img);
    return k;
  });
  $('#sacilan').replaceChildren(...kartlar);
  await Promise.allSettled(kartlar.map((k) => k.firstChild.decode()));
  for (const [i, k] of kartlar.entries()) {
    if (i === 1) z.classList.add('soluyor');
    k.getBoundingClientRect();
    k.classList.add('ucus');
    await bekle(420);
  }
  z.classList.add('soluyor');
  await bekle(2200);
  z.classList.add('dagildi');
});

/* ---------- albüm ---------- */

const ekAdres = new Map();
function ekAc(k) {
  if (!ekAdres.has(k.id)) ekAdres.set(k.id, URL.createObjectURL(new Blob([k.ek], { type: 'image/jpeg' })));
  return ekAdres.get(k.id);
}
/** Baştaki fotoğraflar ve sonradan eklenenler. */
const album = () => [
  ...icerik.fotograflar.map((f) => ({ not: f.not, ac: () => dosyaAc(f) })),
  ...defter.liste('foto').map((k) => ({ not: k.not, ac: async () => ekAc(k) })),
];

let sira = 0, istek = 0;
async function fotoGoster(i, hemen) {
  const fotolar = album(), f = fotolar[i];
  if (!f) return;
  const bu = ++istek;
  sira = i;
  $('#geri').disabled = i === 0;
  $('#ileri').disabled = i === fotolar.length - 1;
  $('#foto-sira').textContent = `${i + 1} / ${fotolar.length}`;
  $('#kare').classList.add('gecis');
  const [adres] = await Promise.all([f.ac().catch(() => null), bekle(hemen ? 0 : 500)]);
  if (bu !== istek) return;
  const img = $('#foto');
  img.src = adres ?? '';
  img.alt = f.not || `Fotoğraf ${i + 1}`;
  $('#foto-not').textContent = adres ? f.not : 'Bu fotoğraf yüklenemedi. Biraz sonra yeniden dene.';
  await img.decode().catch(() => {});
  if (bu !== istek) return;
  $('#kare').classList.remove('gecis');
  fotolar[i + 1]?.ac().catch(() => {});
}
const ileri = () => fotoGoster(sira + 1);
const geri = () => fotoGoster(sira - 1);
$('#ileri').addEventListener('click', ileri);
$('#foto-dugme').addEventListener('click', ileri);
$('#geri').addEventListener('click', geri);
let dokunX = null;
$('#album').addEventListener('touchstart', (e) => { dokunX = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
$('#album').addEventListener('touchend', (e) => {
  if (dokunX === null) return;
  const fark = e.changedTouches[0].clientX - dokunX;
  if (Math.abs(fark) > 45) (fark < 0 ? ileri : geri)();
});
addEventListener('keydown', (e) => {
  if (sahne !== 'album') return;
  if (e.key === 'ArrowRight') ileri();
  if (e.key === 'ArrowLeft') geri();
});

/* ---------- mektup ---------- */

let mektupSira = 0, acikMektup;
async function mektubuYaz() {
  const bu = ++mektupSira, m = acikMektup;
  $('#kagit').classList.toggle('resimli', Boolean(m.resim));
  const satirlar = (m.resim ? [m.ad] : [m.baslik, ...m.paragraflar, m.imza]).filter(Boolean).map((yazi) => {
    const p = document.createElement('p');
    p.textContent = yazi;
    return p;
  });
  if (m.imza) satirlar.at(-1).className = 'imza';
  if (m.resim) {
    const img = new Image();
    img.alt = `${m.ad}: el yazısı mektubun fotoğrafı`;
    satirlar[0].replaceChildren(img);
    dosyaAc(m.resim).then((a) => { img.src = a; })
      .catch(() => { satirlar[0].textContent = 'Mektup yüklenemedi. Biraz sonra yeniden aç.'; });
  }
  $('#kagit').replaceChildren(...satirlar);
  $('#mektup-kapat').classList.remove('gor');
  await bekle(1300);
  for (const p of satirlar) {
    if (bu !== mektupSira) return;
    p.classList.add('gor');
    await bekle(Math.min(4500, 1100 + p.textContent.length * 22));
  }
  if (bu === mektupSira) $('#mektup-kapat').classList.add('gor');
}
$('#kagit').addEventListener('click', () => {
  mektupSira++;
  $$('#kagit p, #mektup-kapat').forEach((e) => e.classList.add('gor'));
});

/* ---------- zarflar ---------- */

const ZARF = `<svg viewBox="0 0 170 112" aria-hidden="true"><rect width="170" height="112" rx="4" fill="#efe1cb"/>
<path d="M1 110L74 58M169 110L96 58" stroke="#d3bd9d" fill="none"/>
<path d="M3 0H167Q171 0 168 4L93 63Q85 69 77 63L2 4Q-1 0 3 0Z" fill="#f8eedd" stroke="#dcc8ab"/>
<circle cx="85" cy="62" r="13" fill="#b87278"/><path d="M85 69C78 64 78 57 82 57q2 0 3 3 1-3 3-3c4 0 4 7-3 12Z" fill="#f0cfc6"/></svg>`;

function zarflariKur() {
  $('#zarf-liste').replaceChildren(...[...icerik.zarflar, ...defter.liste('zarf')].map((z) => {
    const d = document.createElement('button');
    d.innerHTML = ZARF;
    d.append(z.baslik);
    d.addEventListener('click', () => {
      $('#not-baslik').textContent = z.baslik;
      $('#not-mesaj').textContent = z.mesaj;
      $('#not').showModal();
    });
    return d;
  }));
}

const gunYaz = (z) => new Date(z).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
function mektuplariKur() {
  const hepsi = [
    ...(icerik.fotoMektuplar ?? []),
    icerik.mektup,
    ...defter.liste('mektup').map((k) => ({ paragraflar: k.metin.split(/\n+/), ad: gunYaz(k.zaman) })),
  ];
  $('#mektup-liste').replaceChildren(...hepsi.map((m) => {
    const d = document.createElement('button'), y = document.createElement('span');
    y.className = 'yaprak';
    if (m.resim) {
      const img = new Image();
      img.alt = '';
      dosyaAc(m.resim).then((a) => { img.src = a; }).catch(() => {});
      y.classList.add('resimli');
      y.append(img);
    } else y.textContent = [m.baslik, ...m.paragraflar].filter(Boolean).join(' ').slice(0, 110);
    d.append(y, m.ad);
    d.addEventListener('click', () => { acikMektup = m; goster('mektup'); });
    return d;
  }));
}
$('#not').addEventListener('close', saatVurusu);

/* ---------- figürler ---------- */

$$('[data-soz]').forEach((d, i) => d.addEventListener('click', () => {
  const b = $('#balon');
  if (b.classList.contains('gor') && b.textContent === d.dataset.soz) {
    b.classList.remove('gor');
    return;
  }
  b.textContent = d.dataset.soz;
  b.style.setProperty('--uc', `${(i ? 1 : -1) * d.offsetWidth / 2}px`);
  b.classList.add('gor');
}));

/* ---------- menü ve ekleme ---------- */

const TURLER = {
  foto: { baslik: 'Albüme fotoğraf ekle', etiket: 'Fotoğrafın altına yazılacak not', kaydet: 'Albüme ekle', sonra: 'album' },
  mektup: { baslik: 'Yeni mektup', etiket: 'Mektup', kaydet: 'Mektubu kaydet', sonra: 'mektuplar' },
  zarf: { baslik: 'Yeni zarf', etiket: 'Zarfın içindeki mesaj', kaydet: 'Zarfı kapat', sonra: 'zarflar' },
};
const metin = $('#metin'), yazi = elYazisi(metin), taslak = { mektup: depo.al('taslak') ?? '' };
let ekTuru, secilenFoto;

$('#menu-ac').addEventListener('click', () => $('#menu').showModal());
$('#menu').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$$('[data-ekle]').forEach((d) => d.addEventListener('click', () => { $('#menu').close(); ekleAc(d.dataset.ekle); }));
$('#ekler-ac').addEventListener('click', () => { $('#menu').close(); goster('ekler'); });

function ekleAc(tur) {
  ekTuru = tur;
  const t = TURLER[tur];
  $('#ekle-form').dataset.tur = tur;
  $('#ekle-baslik').textContent = t.baslik;
  $('#metin-etiket').textContent = t.etiket;
  $('#kaydet').textContent = t.kaydet;
  $('#foto-alan').hidden = tur !== 'foto';
  $('#zarf-ad-alan').hidden = tur !== 'zarf';
  $('#ekle-uyari').textContent = '';
  yazi.ayarla(taslak[tur] ?? '');
  goster('ekle');
}
// Yarım kalan yazı kaybolmaz; mektup taslağı sayfa kapansa da cihazda durur.
metin.addEventListener('input', () => {
  taslak[ekTuru] = metin.value;
  if (ekTuru === 'mektup') depo.koy('taslak', metin.value);
});
$('#vazgec').addEventListener('click', () => goster('gok'));

/** Fotoğrafı en çok 1600 piksele küçültüp JPEG yapar. Konum gibi gizli bilgiler de böylece silinir. */
async function kucult(dosya) {
  const adres = URL.createObjectURL(dosya);
  try {
    const img = new Image();
    img.src = adres;
    await img.decode();
    const o = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const t = document.createElement('canvas');
    t.width = Math.round(img.naturalWidth * o);
    t.height = Math.round(img.naturalHeight * o);
    t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
    const b = await new Promise((r) => t.toBlob(r, 'image/jpeg', 0.85));
    return new Uint8Array(await b.arrayBuffer());
  } finally { URL.revokeObjectURL(adres); }
}
function fotoOnizle() {
  const on = $('#foto-on');
  if (on.src) URL.revokeObjectURL(on.src);
  on.hidden = !secilenFoto;
  if (secilenFoto) on.src = URL.createObjectURL(new Blob([secilenFoto], { type: 'image/jpeg' })); else on.removeAttribute('src');
  $('#foto-yazi').textContent = secilenFoto ? 'Başka fotoğraf seç' : 'Fotoğraf seç';
}
$('#foto-dosya').addEventListener('change', async (e) => {
  const dosya = e.target.files[0];
  e.target.value = '';
  if (!dosya) return;
  $('#ekle-uyari').textContent = '';
  try { secilenFoto = await kucult(dosya); fotoOnizle(); } catch { $('#ekle-uyari').textContent = 'Bu fotoğraf açılamadı. Başka bir fotoğraf dener misin?'; }
});

const SONUC = {
  paylasildi: 'Kaydedildi, ikiniz de görebilirsiniz.',
  bekliyor: 'Bu cihaza kaydedildi. Bağlantı gelince paylaşılacak.',
  cihazda: 'Bu cihaza kaydedildi.',
  gecici: 'Eklendi ama bu tarayıcı saklamaya izin vermiyor. Sayfa kapanınca silinir.',
};
function bildir(yaziMetni) {
  const b = $('#bildirim');
  b.textContent = yaziMetni;
  b.classList.add('gor');
  clearTimeout(bildir.sure);
  bildir.sure = setTimeout(() => b.classList.remove('gor'), 5000);
}
$('#ekle-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tur = ekTuru, m = metin.value.trim(), ad = $('#zarf-ad').value.trim();
  const eksik = tur === 'foto' ? !secilenFoto && 'Önce bir fotoğraf seç.'
    : tur === 'zarf' && !ad ? 'Zarfın üstüne bir şey yaz.' : !m && 'Kâğıt henüz boş.';
  $('#ekle-uyari').textContent = eksik || '';
  if (eksik) return;
  $('#kaydet').disabled = true;
  try {
    navigator.storage?.persist?.().catch(() => {});
    const sonuc = tur === 'foto' ? await defter.ekle({ tur, not: m }, secilenFoto)
      : tur === 'zarf' ? await defter.ekle({ tur, baslik: ad, mesaj: m })
        : await defter.ekle({ tur, metin: m });
    taslak[tur] = '';
    if (tur === 'mektup') depo.koy('taslak', '');
    if (tur === 'zarf') $('#zarf-ad').value = '';
    if (tur === 'foto') { secilenFoto = null; fotoOnizle(); }
    metin.blur();
    goster(TURLER[tur].sonra);
    if (tur === 'foto') fotoGoster(album().length - 1, true);
    bildir(SONUC[sonuc]);
  } catch {
    $('#ekle-uyari').textContent = 'Kaydedilemedi. Yazdıkların duruyor, yeniden dener misin?';
  } finally { $('#kaydet').disabled = false; }
});

function ekleriKur() {
  const hepsi = defter.liste().reverse();
  $('#ek-liste').replaceChildren(...hepsi.map((k) => {
    const li = document.createElement('li'), s = document.createElement('span'), t = document.createElement('small'), d = document.createElement('button');
    const ozet = (k.tur === 'foto' ? k.not || 'Notsuz fotoğraf' : k.tur === 'zarf' ? k.baslik : k.metin).slice(0, 70);
    t.textContent = `${{ foto: 'Fotoğraf', mektup: 'Mektup', zarf: 'Zarf' }[k.tur]}, ${gunYaz(k.zaman)}`;
    s.append(ozet, t);
    d.className = 'bag';
    d.textContent = 'Sil';
    d.addEventListener('click', async () => {
      if (d.textContent === 'Sil') { d.textContent = 'Silinsin mi?'; setTimeout(() => { d.textContent = 'Sil'; }, 4000); return; }
      d.disabled = true;
      await defter.sil(k.id);
      ekleriKur();
    });
    li.append(s, d);
    return li;
  }));
  if (!hepsi.length) $('#ek-liste').textContent = 'Henüz bir şey eklemediniz.';
}

let sonEsitleme = 0;
/** Öteki cihazdan gelenleri alır, bekleyenleri gönderir. En sık dakikada bir. */
function esitle() {
  if (!defter?.paylasimli || Date.now() - sonEsitleme < 60000) return;
  sonEsitleme = Date.now();
  defter.esitle().then((yeni) => {
    if (yeni && ['zarflar', 'mektuplar', 'ekler'].includes(sahne)) girisler[sahne]();
  }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) esitle(); });

/* ---------- saat ve havai fişek ---------- */

let kilitVardi = false, kutlamaSonu = 0, gokGoruldu = false;
function saatVurusu() {
  const kilit = kilitli();
  $('#sifre').classList.toggle('kilitli', kilit);
  if (kilit) yaz($('#sayac'), kalan(simdi()));
  if (kilitVardi && !kilit) kutlamaSonu = Date.now() + 60000; // tam gece yarısı
  kilitVardi = kilit;

  if (icerik) {
    const g = gecen(icerik.baslangic, simdi());
    for (const ad of ['gun', 'saat', 'dakika']) yaz($('#g-' + ad), String(g[ad]));
    const sn = $('#g-saniye'), yeniSn = String(g.saniye).padStart(2, '0');
    if (sn.textContent !== yeniSn) {
      sn.textContent = yeniSn;
      if (!azHareket) sn.animate([{ opacity: 0.35 }, { opacity: 1 }], 600);
    }
  }
  if (sahne === 'gok' && !gokGoruldu) {
    gokGoruldu = true;
    kutlamaSonu = Date.now() + 25000;
  }
  const gece = (sahne === 'gok' || sahne === 'sifre') && !$('#not').open;
  gok.modAyarla(!gece ? 'kapali' : Date.now() < kutlamaSonu ? 'kutlama' : 'sakin');
}
function yaz(el, metin) { if (el.textContent !== metin) el.textContent = metin; }

/* ---------- başlangıç ---------- */

function hazirla() {
  esitle();
  icerik.fotograflar.slice(0, 6).forEach((f) => dosyaAc(f).catch(() => {}));
  if (icerik.muzik) {
    dosyaAc(icerik.muzik).then((adres) => {
      muzik = new Audio(adres);
      muzik.loop = true;
      sesDurumu();
    }).catch(() => {});
  }
}

setInterval(saatVurusu, 250);
goster('sifre');
// Geri tuşuyla dönülen eski sayfa da baştan başlasın.
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
