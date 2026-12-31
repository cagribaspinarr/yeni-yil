import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defterKur, bellekDepo } from './js/defter.js';
import { HEDEF, gecen, kalan, tarihKur, anahtarUret, coz } from './js/ortak.js';

test('ilişki süresi saniyesine kadar sayılır', () => {
  const b = '2026-12-01T10:30:00+03:00';
  assert.deepEqual(gecen(b, Date.parse(b) + 59999), { gun: 0, saat: 0, dakika: 0, saniye: 59 });
  assert.deepEqual(gecen(b, Date.parse('2026-12-02T10:29:00+03:00')), { gun: 0, saat: 23, dakika: 59, saniye: 0 });
  assert.deepEqual(gecen(b, HEDEF), { gun: 30, saat: 13, dakika: 30, saniye: 0 });
  assert.deepEqual(gecen(b, 0), { gun: 0, saat: 0, dakika: 0, saniye: 0 });
});

test('geri sayım', () => {
  assert.equal(kalan(HEDEF - 1), '00:00:01');
  assert.equal(kalan(HEDEF - 3661000), '01:01:01');
  assert.equal(kalan(HEDEF), null);
});

test('tarih kutuları', () => {
  assert.equal(tarihKur('5', '3', '2024'), '2024-03-05');
  assert.equal(tarihKur('05', '03', '2024'), '2024-03-05');
  assert.equal(tarihKur('31', '2', '2024'), null);
  assert.equal(tarihKur('', '3', '2024'), null);
  assert.equal(tarihKur('5', '3', '24'), null);
});

test('şifreli içerik yalnızca doğru tarih ve kodla açılır, düz metin sızmaz', async () => {
  const oku = (y) => fs.readFileSync(new URL(y, import.meta.url));
  const bilgi = JSON.parse(oku('icerik/icerik.json'));
  const kod = oku('icerik/link-kodu.txt').toString().trim();
  const ham = new Uint8Array(oku('veri/icerik.bin'));
  const dene = async (t, k) => coz(await anahtarUret(t, k, ham.subarray(0, 16)), ham.subarray(16));

  const paket = JSON.parse(new TextDecoder().decode(await dene(bilgi.sevgili, kod)));
  assert.deepEqual(paket.mektup, bilgi.mektup);
  await assert.rejects(dene('1999-01-01', kod));
  await assert.rejects(dene(bilgi.sevgili, 'A'.repeat(22)));

  const anahtar = await anahtarUret(bilgi.sevgili, kod, ham.subarray(0, 16));
  const ilk = await coz(anahtar, new Uint8Array(oku('veri/' + paket.fotograflar[0].ad)));
  assert.ok(ilk.length > 0);

  const anahtarlar = ['defter-anahtari.txt', 'jeton.txt'].filter((d) => fs.existsSync(new URL('icerik/' + d, import.meta.url)))
    .map((d) => oku('icerik/' + d).toString().trim()).filter(Boolean);
  const acik = ['index.html', 'style.css', 'js/app.js', 'js/ortak.js', 'js/gokyuzu.js', 'js/defter.js', 'js/elyazisi.js', 'sifrele.mjs',
    ...fs.readdirSync(new URL('veri', import.meta.url)).map((d) => 'veri/' + d)];
  for (const d of acik) {
    const b = oku(d);
    for (const gizli of [bilgi.sevgili, kod, ...anahtarlar, bilgi.mektup.paragraflar[0]]) {
      assert.ok(!b.includes(gizli), `${d} içinde gizli bilgi var`);
    }
  }
});

/** GitHub içerik API'sinin küçük bir taklidi. */
function sahteGitHub() {
  const dosya = new Map([['BENIOKU.md', { sha: 'x', veri: new Uint8Array() }]]);
  const g = { dosya, durum: null, istekler: 0 };
  g.getir = async (adres, s = {}) => {
    g.istekler++;
    if (g.durum) return new Response('{}', { status: g.durum });
    const ad = adres.split('/kayitlar')[1].slice(1);
    if (!ad) return Response.json([...dosya].map(([name, d]) => ({ name, sha: d.sha })));
    if (s.method === 'PUT') {
      dosya.set(ad, { sha: 's' + g.istekler, veri: new Uint8Array(Buffer.from(JSON.parse(s.body).content, 'base64')) });
      return new Response('{}', { status: 201 });
    }
    if (s.method === 'DELETE') { assert.equal(JSON.parse(s.body).sha, dosya.get(ad).sha); dosya.delete(ad); return new Response('{}'); }
    return new Response(dosya.get(ad).veri);
  };
  return g;
}
const anahtar = Buffer.alloc(32, 7).toString('base64');
const uzak = { repo: 'a/b', jeton: 'j' };

test('eklenen kayıt cihazda şifreli durur ve yeniden açılınca okunur', async () => {
  const depo = bellekDepo();
  const d = await defterKur({ anahtar, depo });
  await d.ekle({ tur: 'mektup', metin: 'Çok gizli şğı' });
  await d.ekle({ tur: 'foto', not: 'n' }, new Uint8Array([1, 2, 3]));
  assert.ok((await depo.tumu()).every((k) => !Buffer.from(k.veri).includes('gizli')));
  const d2 = await defterKur({ anahtar, depo });
  assert.equal(d2.liste('mektup')[0].metin, 'Çok gizli şğı');
  assert.deepEqual([...d2.liste('foto')[0].ek], [1, 2, 3]);
});

test('iki cihaz ekleme ve silmeyi birbirinden alır', async () => {
  const g = sahteGitHub();
  const a = await defterKur({ anahtar, uzak, depo: bellekDepo(), getir: g.getir });
  const b = await defterKur({ anahtar, uzak, depo: bellekDepo(), getir: g.getir });
  const buyuk = new Uint8Array(100000).fill(9);
  assert.equal(await a.ekle({ tur: 'foto', not: 'n' }, buyuk), 'paylasildi');
  assert.equal(await b.esitle(), true);
  assert.equal(b.liste('foto')[0].ek.length, 100000);
  await b.sil(b.liste()[0].id);
  assert.equal(await a.esitle(), true);
  assert.equal(a.liste().length, 0);
  assert.equal(g.dosya.size, 1);
});

test('bağlantı ya da yetki yokken hiçbir kayıt kaybolmaz', async () => {
  const g = sahteGitHub(), depo = bellekDepo();
  const a = await defterKur({ anahtar, uzak, depo, getir: g.getir });
  await a.ekle({ tur: 'zarf', baslik: 'x', mesaj: 'y' });
  for (const durum of [404, 401, 500]) {
    g.durum = durum;
    await a.esitle().catch(() => {});
    assert.equal(a.liste().length, 1);
  }
  assert.equal(await a.ekle({ tur: 'zarf', baslik: 'z', mesaj: 'y' }), 'bekliyor');
  g.durum = null;
  await a.esitle();
  assert.equal(g.dosya.size, 3);
});
