// Sonradan eklenen fotoğraf, mektup ve zarflar.
// Kayıtlar şifreli olarak cihazda durur; `uzak` verilirse özel bir GitHub reposuyla eşitlenir.
import { sifrele, coz } from './ortak.js?v=5';

/* Kayıt biçimi: 4 bayt başlık uzunluğu + JSON başlık + (varsa) fotoğraf baytları */
function paketle(bilgi, ek = new Uint8Array()) {
  const b = new TextEncoder().encode(JSON.stringify(bilgi));
  const c = new Uint8Array(4 + b.length + ek.length);
  new DataView(c.buffer).setUint32(0, b.length);
  c.set(b, 4);
  c.set(ek, 4 + b.length);
  return c;
}
function paketAc(c) {
  const n = new DataView(c.buffer, c.byteOffset).getUint32(0);
  return { ...JSON.parse(new TextDecoder().decode(c.subarray(4, 4 + n))), ek: c.slice(4 + n) };
}
function base64(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}

export function bellekDepo() {
  const m = new Map();
  return {
    kalici: false,
    tumu: async () => [...m.values()],
    koy: async (k) => { m.set(k.id, k); },
    sil: async (id) => { m.delete(id); },
  };
}

export async function cihazDepo() {
  try {
    const db = await new Promise((tamam, hata) => {
      const i = indexedDB.open('yeni-yil', 1);
      i.onupgradeneeded = () => i.result.createObjectStore('kayitlar', { keyPath: 'id' });
      i.onsuccess = () => tamam(i.result);
      i.onerror = () => hata(i.error);
      setTimeout(hata, 3000, new Error('zaman aşımı')); // bazı tarayıcılarda hiç yanıt gelmiyor
    });
    const is = (mod, f) => new Promise((tamam, hata) => {
      const t = db.transaction('kayitlar', mod), r = f(t.objectStore('kayitlar'));
      t.oncomplete = () => tamam(r.result);
      t.onerror = t.onabort = () => hata(t.error);
    });
    return {
      kalici: true,
      tumu: () => is('readonly', (s) => s.getAll()),
      koy: (k) => is('readwrite', (s) => s.put(k)),
      sil: (id) => is('readwrite', (s) => s.delete(id)),
    };
  } catch { return bellekDepo(); }
}

export async function defterKur({ anahtar, uzak, depo, getir = (...a) => fetch(...a) }) {
  const ham = Uint8Array.from(atob(anahtar), (h) => h.charCodeAt(0));
  const gizli = await crypto.subtle.importKey('raw', ham, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const acik = new Map();
  for (const k of await depo.tumu()) {
    if (k.silindi) continue;
    try { acik.set(k.id, paketAc(await coz(gizli, k.veri))); } catch { /* başka anahtarla yazılmış */ }
  }

  const istek = (yol, secenek = {}) => getir(`https://api.github.com/repos/${uzak.repo}/contents/kayitlar${yol}`, {
    cache: 'no-store', ...secenek,
    headers: { Authorization: `Bearer ${uzak.jeton}`, Accept: 'application/vnd.github+json', ...secenek.headers },
  });

  async function esitlemeTuru() {
    const y = await istek('');
    if (!y.ok && y.status !== 404) throw new Error('liste ' + y.status);
    // 404, erişim yok demek de olabilir. O durumda cihazdaki hiçbir şey silinmez.
    const uzakta = y.ok
      ? new Map((await y.json()).filter((d) => d.name.endsWith('.bin')).map((d) => [d.name.slice(0, -4), d.sha]))
      : null;
    let degisti = false;
    for (const k of await depo.tumu()) {
      const sha = uzakta?.get(k.id);
      if (k.silindi) {
        if (sha) {
          const s = await istek(`/${k.id}.bin`, { method: 'DELETE', body: JSON.stringify({ message: 'sil', sha }) });
          if (!s.ok && s.status !== 404) throw new Error('silme ' + s.status);
        }
        if (uzakta) await depo.sil(k.id);
      } else if (!k.gonderildi) {
        if (!sha) {
          const s = await istek(`/${k.id}.bin`, { method: 'PUT', body: JSON.stringify({ message: 'ekle', content: base64(k.veri) }) });
          if (!s.ok) throw new Error('gonderme ' + s.status);
        }
        await depo.koy({ ...k, gonderildi: true });
      } else if (uzakta && !sha) { // öteki cihazdan silinmiş
        await depo.sil(k.id);
        acik.delete(k.id);
        degisti = true;
      }
    }
    const bizde = new Set((await depo.tumu()).map((k) => k.id));
    for (const id of uzakta?.keys() ?? []) {
      if (bizde.has(id)) continue;
      const d = await istek(`/${id}.bin`, { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (!d.ok) throw new Error('indirme ' + d.status);
      const veri = new Uint8Array(await d.arrayBuffer());
      let kayit;
      try { kayit = paketAc(await coz(gizli, veri)); } catch { continue; }
      await depo.koy({ id, veri, gonderildi: true });
      acik.set(id, kayit);
      degisti = true;
    }
    return degisti;
  }

  let sira = Promise.resolve();
  /** Eşitlemeleri sıraya koyar. Yeni bir şey geldiyse true döner. */
  function esitle() {
    if (!uzak) return Promise.resolve(false);
    const is = sira.then(esitlemeTuru);
    sira = is.catch(() => {});
    return is;
  }

  return {
    paylasimli: Boolean(uzak),
    esitle,
    liste: (tur) => [...acik.values()].filter((k) => !tur || k.tur === tur).sort((a, b) => a.zaman - b.zaman),
    /** Önce cihaza yazar, sonra göndermeyi dener. 'paylasildi' | 'bekliyor' | 'cihazda' | 'gecici' */
    async ekle(bilgi, ek) {
      const zaman = Date.now();
      const id = zaman.toString(36) + '-' + [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const paket = paketle({ ...bilgi, id, zaman }, ek);
      await depo.koy({ id, veri: await sifrele(gizli, paket), gonderildi: false });
      acik.set(id, paketAc(paket));
      if (uzak) return esitle().then(() => 'paylasildi', () => 'bekliyor');
      return depo.kalici ? 'cihazda' : 'gecici';
    },
    async sil(id) {
      acik.delete(id);
      if (!uzak) return depo.sil(id);
      await depo.koy({ id, silindi: true });
      await esitle().catch(() => {});
    },
  };
}
