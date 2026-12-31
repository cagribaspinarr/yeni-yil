// icerik/ klasörünü şifreleyip veri/ klasörüne yazar.  Kullanım: node sifrele.mjs
import fs from 'node:fs';
import path from 'node:path';
import { anahtarUret, sifrele } from './js/ortak.js';

const kok = import.meta.dirname;
const icerik = path.join(kok, 'icerik');
const veri = path.join(kok, 'veri');
const TUR = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
};
const tur = (ad) => TUR[path.extname(ad).toLowerCase()];

const bilgi = JSON.parse(fs.readFileSync(path.join(icerik, 'icerik.json'), 'utf8'));
if (!/^\d{4}-\d\d-\d\d$/.test(bilgi.sevgili)) throw new Error('sevgili tarihi YYYY-AA-GG biçiminde olmalı');
if (!/^\d\d:\d\d$/.test(bilgi.saat)) throw new Error('saat SS:DD biçiminde olmalı');

// Link kodu bir kez üretilir. Dosya silinirse eski link çalışmaz.
const kodYolu = path.join(icerik, 'link-kodu.txt');
if (!fs.existsSync(kodYolu)) {
  fs.writeFileSync(kodYolu, Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'));
}
const kod = fs.readFileSync(kodYolu, 'utf8').trim();
const tuz = crypto.getRandomValues(new Uint8Array(16));
const anahtar = await anahtarUret(bilgi.sevgili, kod, tuz);

fs.rmSync(veri, { recursive: true, force: true });
fs.mkdirSync(veri);

async function ekle(yol) {
  const ad = Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString('hex') + '.bin';
  fs.writeFileSync(path.join(veri, ad), await sifrele(anahtar, fs.readFileSync(yol)));
  return { ad, tur: tur(yol) };
}

const notlar = bilgi.notlar ?? {};
const dosyalar = fs.readdirSync(path.join(icerik, 'foto'))
  .sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
const fotograflar = [];
for (const d of dosyalar) {
  if (!tur(d)?.startsWith('image/')) { console.warn(`Atlandı, desteklenmeyen tür: ${d}`); continue; }
  fotograflar.push({ ...await ekle(path.join(icerik, 'foto', d)), not: notlar[path.parse(d).name] ?? '' });
}
const fotoMektuplar = [];
for (const m of bilgi.fotoMektuplar ?? []) {
  fotoMektuplar.push({ ad: m.ad, resim: await ekle(path.join(icerik, 'mektup', m.dosya)) });
}
const muzikAdi = fs.readdirSync(icerik).find((d) => tur(d)?.startsWith('audio/'));
const muzik = muzikAdi ? await ekle(path.join(icerik, muzikAdi)) : null;

// Sonradan eklenenlerin anahtarı da bir kez üretilir. Silinirse eklenenler okunamaz.
const defterYolu = path.join(icerik, 'defter-anahtari.txt');
if (!fs.existsSync(defterYolu)) {
  fs.writeFileSync(defterYolu, Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'));
}
// İsteğe bağlı: iki cihaz arasında paylaşım için özel repo ve yalnızca ona yetkili GitHub jetonu.
const jetonYolu = path.join(icerik, 'jeton.txt');
const jeton = fs.existsSync(jetonYolu) ? fs.readFileSync(jetonYolu, 'utf8').trim() : '';
const defter = {
  anahtar: fs.readFileSync(defterYolu, 'utf8').trim(),
  uzak: jeton && bilgi.defterRepo ? { repo: bilgi.defterRepo, jeton } : null,
};

const paket = {
  baslangic: `${bilgi.sevgili}T${bilgi.saat}:00+03:00`,
  mektup: bilgi.mektup, fotoMektuplar, zarflar: bilgi.zarflar, fotograflar, muzik, defter,
};
fs.writeFileSync(path.join(veri, 'icerik.bin'), Buffer.concat([
  tuz, await sifrele(anahtar, new TextEncoder().encode(JSON.stringify(paket)))]));

console.log(`${fotograflar.length} fotoğraf, müzik: ${muzikAdi ?? 'yok'}, paylaşım: ${defter.uzak ? 'açık' : 'kapalı'}`);
console.log(`Linkin sonuna eklenecek kod: #${kod}`);
