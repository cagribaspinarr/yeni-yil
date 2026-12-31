// Tarayıcı ve Node tarafının birlikte kullandığı işlevler.
export const HEDEF = Date.parse('2027-01-01T00:00:00+03:00');
/** Başlangıçtan bu yana geçen tam gün, saat, dakika ve saniye. */
export function gecen(baslangic, simdi) {
  const sn = Math.max(0, Math.floor((simdi - Date.parse(baslangic)) / 1000));
  return { gun: Math.floor(sn / 86400), saat: Math.floor(sn / 3600) % 24, dakika: Math.floor(sn / 60) % 60, saniye: sn % 60 };
}

/** Kalan süre "SS:DD:ss" olarak; bir günden fazlaysa saat 24'ü aşar. Süre dolduysa null. */
export function kalan(simdi) {
  const sn = Math.ceil((HEDEF - simdi) / 1000);
  if (sn <= 0) return null;
  return [Math.floor(sn / 3600), Math.floor(sn / 60) % 60, sn % 60]
    .map((n) => String(n).padStart(2, '0')).join(':');
}

/** Kutulardaki değerleri "YYYY-AA-GG" yapar. Takvimde olmayan gün için null. */
export function tarihKur(gun, ay, yil) {
  const [g, a, y] = [gun, ay, yil].map((s) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN));
  const d = new Date(Date.UTC(y, a - 1, g));
  if (!(y >= 1900) || d.getUTCDate() !== g || d.getUTCMonth() !== a - 1) return null;
  return d.toISOString().slice(0, 10);
}

export async function anahtarUret(tarih, kod, tuz) {
  const ham = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(`${tarih}:${kod}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: tuz, iterations: 300000 },
    ham, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function sifrele(anahtar, veri) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sonuc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, anahtar, veri));
  const cikti = new Uint8Array(12 + sonuc.length);
  cikti.set(iv);
  cikti.set(sonuc, 12);
  return cikti;
}

export async function coz(anahtar, veri) {
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: veri.subarray(0, 12) }, anahtar, veri.subarray(12)));
}
