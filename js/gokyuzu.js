// Yıldızlar ve havai fişekler. Mod: 'kapali' | 'sakin' | 'kutlama'
const RENKLER = ['#f7e3c0', '#e8a9a4', '#e6bd78', '#c9b6e4', '#f4ead9'];

export function gokyuzuKur(tuval, azHareket) {
  const c = tuval.getContext('2d');
  let en, boy, yildizlar = [], roketler = [], parcalar = [], isiklar = [];
  let mod = 'kapali', sonraki = 0, onceki = 0;

  function boyutla() {
    const oran = Math.min(devicePixelRatio || 1, 2);
    const yeniEn = innerWidth, yeniBoy = innerHeight;
    if (yeniEn === en && yeniBoy === boy) return;
    const enDegisti = yeniEn !== en;
    en = yeniEn; boy = yeniBoy;
    tuval.width = en * oran; tuval.height = boy * oran;
    c.setTransform(oran, 0, 0, oran, 0, 0);
    // Telefonda adres çubuğu yalnızca yüksekliği değiştirir; yıldızlar yerinde kalsın.
    if (!enDegisti) return;
    yildizlar = Array.from({ length: Math.min(260, Math.round(en * boy / 3600)) }, () => ({
      x: Math.random() * en, y: Math.random() ** 1.3 * boy * 0.85,
      r: 0.4 + Math.random() ** 3 * 1.3, a: 0.25 + Math.random() * 0.65,
      h: 0.3 + Math.random() * 0.9, f: Math.random() * 6.3,
    }));
  }

  function patlat(x, y) {
    const renk = RENKLER[Math.floor(Math.random() * RENKLER.length)];
    const ikinci = RENKLER[Math.floor(Math.random() * RENKLER.length)];
    const guc = Math.min(en, 620) * (0.3 + Math.random() * 0.16);
    const n = 64;
    isiklar.push({ x, y, r: guc * 1.1, renk, yas: 0 });
    for (let i = 0; i < n; i++) {
      const aci = (i / n) * 6.283 + Math.random() * 0.1;
      const v = guc * (Math.random() < 0.6 ? 0.85 + Math.random() * 0.15 : 0.25 + Math.random() * 0.5);
      parcalar.push({
        x, y, vx: Math.cos(aci) * v, vy: Math.sin(aci) * v,
        renk: i % 4 ? renk : ikinci, yas: 0, omur: 1.9 + Math.random() * 1.3,
      });
    }
  }

  function firlat() {
    const x = en * (0.14 + Math.random() * 0.72), hedef = boy * (0.1 + Math.random() * 0.3);
    if (azHareket) return patlat(x, hedef);
    roketler.push({ x, bas: boy * 0.88, hedef, yas: 0, sure: 1.3 + Math.random() * 0.4 });
  }

  function ciz(t) {
    requestAnimationFrame(ciz);
    const dt = Math.min(0.12, (t - onceki) / 1000);
    onceki = t;
    c.clearRect(0, 0, en, boy);

    c.fillStyle = '#fdf3df';
    for (const y of yildizlar) {
      c.globalAlpha = azHareket ? y.a : y.a * (0.68 + 0.32 * Math.sin(t / 1000 * y.h + y.f));
      c.beginPath(); c.arc(y.x, y.y, y.r, 0, 6.3); c.fill();
    }

    if (mod !== 'kapali' && t > sonraki) {
      firlat();
      const ara = mod === 'kutlama' ? 520 + Math.random() * 600 : 4200 + Math.random() * 3600;
      sonraki = t + (azHareket ? ara * 2.5 : ara);
    }

    c.globalCompositeOperation = 'lighter';
    roketler = roketler.filter((r) => {
      r.yas += dt;
      const p = Math.min(1, r.yas / r.sure), y = r.bas + (r.hedef - r.bas) * (1 - (1 - p) ** 2);
      if (p === 1) { patlat(r.x, r.hedef); return false; }
      const kuyruk = c.createLinearGradient(0, y, 0, y + 46 * (1 - p) + 6);
      kuyruk.addColorStop(0, '#f7dca8'); kuyruk.addColorStop(1, '#f7dca800');
      c.globalAlpha = 0.8; c.fillStyle = kuyruk;
      c.fillRect(r.x - 0.9, y, 1.8, 46 * (1 - p) + 6);
      return true;
    });

    isiklar = isiklar.filter((i) => {
      i.yas += dt;
      const p = i.yas / 1.8;
      if (p >= 1) return false;
      const g = c.createRadialGradient(i.x, i.y, 0, i.x, i.y, i.r);
      g.addColorStop(0, i.renk + '55'); g.addColorStop(1, i.renk + '00');
      c.globalAlpha = azHareket ? Math.sin(p * Math.PI) : (1 - p) ** 2;
      c.fillStyle = g; c.fillRect(i.x - i.r, i.y - i.r, i.r * 2, i.r * 2);
      return true;
    });

    c.lineCap = 'round'; c.lineWidth = 2;
    parcalar = parcalar.filter((p) => {
      p.yas += dt;
      const o = p.yas / p.omur;
      if (o >= 1) return false;
      // Hava direnci: hız üstel azalır, konum kapalı formülle bulunur.
      const yer = (z) => {
        const d = azHareket ? 0.75 : (1 - Math.exp(-1.7 * z)) / 1.7 * 1.25;
        return [p.x + p.vx * d * 0.62, p.y + p.vy * d * 0.62 + (azHareket ? 0 : 13 * z * z)];
      };
      const [x, y] = yer(p.yas), [kx, ky] = yer(Math.max(0, p.yas - 0.14));
      c.globalAlpha = azHareket ? Math.sin(o * Math.PI) * 0.7 : (1 - o) ** 1.4;
      c.strokeStyle = p.renk;
      c.beginPath(); c.moveTo(kx, ky); c.lineTo(x + 0.01, y); c.stroke();
      return true;
    });
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }

  addEventListener('resize', boyutla);
  boyutla();
  requestAnimationFrame(ciz);
  return {
    modAyarla(yeni) {
      if (yeni === mod) return;
      mod = yeni;
      sonraki = performance.now() + (yeni === 'kutlama' ? 0 : 900);
    },
  };
}
