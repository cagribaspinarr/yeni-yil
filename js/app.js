import { gecen, kalan, tarihKur, anahtarUret, coz } from './ortak.js?v=3';
import { gokyuzuKur } from './gokyuzu.js?v=3';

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
let icerik, anahtar;

/* ---------- şifreli dosyalar ---------- */

async function indir(ad) {
  const y = await fetch('veri/' + ad);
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
  try { hamIcerik ??= await indir('icerik.bin'); } catch { return 'baglanti'; }
  try {
    anahtar = await anahtarUret(tarih, linkKodu, hamIcerik.subarray(0, 16));
    icerik = JSON.parse(new TextDecoder().decode(await coz(anahtar, hamIcerik.subarray(16))));
  } catch { return 'yanlis'; }
  depo.koy('kod', linkKodu);
  depo.koy('tarih', tarih);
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
  const sonuc = await kilidiAc(tarih);
  dugme.disabled = false;
  if (sonuc === 'tamam') {
    document.activeElement?.blur();
    ilkSahne();
  } else if (sonuc === 'baglanti') {
    uyari.textContent = 'Bağlantı kurulamadı. Birazdan yeniden dener misin?';
  } else {
    uyari.textContent = ++yanlis < 3 ? 'O gün değildi. Bir daha düşün.'
      : 'Yine olmadı. Tarih doğruysa sana gönderilen linke yeniden dokun.';
  }
});

function ilkSahne() {
  if (depo.al('goruldu')) { muzikIzni = true; goster('gok'); } else hikayeBaslat();
}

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
};

function hikayeBaslat() {
  hikaye = true;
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
  depo.koy('goruldu', '1');
  goster('gok');
}
$('#atla').addEventListener('click', gokyuzuneGec);
$('#mektup-kapat').addEventListener('click', gokyuzuneGec);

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
  const secilen = icerik.fotograflar.slice(0, innerWidth > 760 ? 8 : 6);
  const sonuc = await Promise.allSettled([...secilen.map(dosyaAc), bekle(azHareket ? 400 : 1700)]);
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

let sira = 0, istek = 0;
async function fotoGoster(i, hemen) {
  const f = icerik.fotograflar[i];
  if (!f) return;
  const bu = ++istek;
  sira = i;
  $('#geri').disabled = i === 0;
  $('#ileri').disabled = i === icerik.fotograflar.length - 1;
  $('#foto-sira').textContent = `${i + 1} / ${icerik.fotograflar.length}`;
  $('#kare').classList.add('gecis');
  const [adres] = await Promise.all([dosyaAc(f).catch(() => null), bekle(hemen ? 0 : 500)]);
  if (bu !== istek) return;
  const img = $('#foto');
  img.src = adres ?? '';
  img.alt = f.not || `Fotoğraf ${i + 1}`;
  $('#foto-not').textContent = adres ? f.not : 'Bu fotoğraf yüklenemedi. Biraz sonra yeniden dene.';
  await img.decode().catch(() => {});
  if (bu !== istek) return;
  $('#kare').classList.remove('gecis');
  const sonraki = icerik.fotograflar[i + 1];
  if (sonraki) dosyaAc(sonraki).catch(() => {});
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

let mektupSira = 0;
async function mektubuYaz() {
  const bu = ++mektupSira, m = icerik.mektup;
  const satirlar = [m.baslik, ...m.paragraflar, m.imza].filter(Boolean).map((yazi) => {
    const p = document.createElement('p');
    p.textContent = yazi;
    return p;
  });
  if (m.imza) satirlar.at(-1).className = 'imza';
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
  $('#zarf-liste').replaceChildren(...icerik.zarflar.map((z) => {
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
$('#not').addEventListener('close', saatVurusu);

/* ---------- figürler ---------- */

let balonSuresi;
$$('[data-soz]').forEach((d, i) => d.addEventListener('click', () => {
  const b = $('#balon');
  b.textContent = d.dataset.soz;
  b.style.setProperty('--uc', `${(i ? 1 : -1) * d.offsetWidth / 2}px`);
  b.classList.add('gor');
  clearTimeout(balonSuresi);
  balonSuresi = setTimeout(() => b.classList.remove('gor'), 6000);
}));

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
  zarflariKur();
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
const kayitli = depo.al('tarih');
if (!kilitli() && kayitli && linkKodu && await kilidiAc(kayitli) === 'tamam') ilkSahne();
else goster('sifre');
