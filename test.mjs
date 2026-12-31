import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HEDEF, gunFarki, kalan, tarihKur, anahtarUret, coz } from './js/ortak.js';

test('gün sayısı Türkiye gece yarısında artar', () => {
  assert.equal(gunFarki('2026-12-31', HEDEF - 1000), 0);
  assert.equal(gunFarki('2026-12-31', HEDEF), 1);
  assert.equal(gunFarki('2024-02-28', Date.parse('2024-03-01T12:00:00+03:00')), 2);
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

  const acik = ['index.html', 'style.css', 'js/app.js', 'js/ortak.js', 'js/gokyuzu.js', 'sifrele.mjs',
    ...fs.readdirSync(new URL('veri', import.meta.url)).map((d) => 'veri/' + d)];
  for (const d of acik) {
    const b = oku(d);
    for (const gizli of [bilgi.sevgili, bilgi.konusma, kod, bilgi.mektup.paragraflar[0]]) {
      assert.ok(!b.includes(gizli), `${d} içinde gizli bilgi var`);
    }
  }
});
