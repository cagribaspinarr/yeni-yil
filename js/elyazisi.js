// Klavyeyle yazılanı kâğıda kalemle yazılıyormuş gibi gösterir.
// Asıl metin görünmez textarea'dadır; üstteki katman aynı ölçülerle harfleri çizer.
const SURE = 420;

export function elYazisi(alan) {
  const kat = document.createElement('div');
  kat.className = 'murekkep';
  kat.setAttribute('aria-hidden', 'true');
  alan.after(kat);
  const imlec = document.createElement('i');
  imlec.className = 'kalem';
  imlec.innerHTML = '<svg viewBox="0 0 60 60"><path d="M2 58l5-15 9 9Z" fill="#37304f"/><path d="M7 43L45 5q4-4 8 1t1 8L16 52Z" fill="#b87278"/><path d="M39 11l9 9" stroke="#e6c085" stroke-width="3"/></svg>';
  let eski = '', dogum = [], zamanlayici, yaziyor;

  function ciz() {
    const metin = alan.value, simdi = performance.now();
    const yer = document.activeElement === alan ? alan.selectionEnd : -1;
    kat.replaceChildren();
    let duz = '', genc = false;
    const bosalt = () => { if (duz) { kat.append(duz); duz = ''; } };
    for (let i = 0; i <= metin.length;) {
      if (i === yer) { bosalt(); kat.append(imlec); }
      if (i === metin.length) break;
      const harf = String.fromCodePoint(metin.codePointAt(i));
      const yas = simdi - dogum[i];
      if (yas < SURE && harf.trim()) {
        bosalt();
        const s = document.createElement('span');
        s.textContent = harf;
        s.style.animationDelay = `${-yas}ms`;
        kat.append(s);
      } else duz += harf;
      if (yas < SURE) genc = true;
      i += harf.length;
    }
    kat.append(duz + '\u200b');
    clearTimeout(zamanlayici);
    if (genc) zamanlayici = setTimeout(ciz, SURE + 30);
  }

  alan.addEventListener('input', () => {
    const yeni = alan.value;
    let bas = 0, son = 0;
    while (bas < eski.length && bas < yeni.length && eski[bas] === yeni[bas]) bas++;
    while (son < eski.length - bas && son < yeni.length - bas && eski.at(-1 - son) === yeni.at(-1 - son)) son++;
    const n = yeni.length - bas - son, t = performance.now();
    // Yapıştırılan ya da otomatik tamamlanan metin de harf harf, sırayla belirir.
    const adim = Math.min(45, 1500 / Math.max(1, n));
    dogum.splice(bas, eski.length - bas - son, ...Array.from({ length: n }, (_, i) => t + i * adim));
    eski = yeni;
    kat.classList.add('yaziyor');
    clearTimeout(yaziyor);
    yaziyor = setTimeout(() => kat.classList.remove('yaziyor'), 350);
    ciz();
  });
  document.addEventListener('selectionchange', () => { if (document.activeElement === alan) ciz(); });
  alan.addEventListener('focus', ciz);
  alan.addEventListener('blur', ciz);
  return {
    ayarla(metin) {
      alan.value = eski = metin;
      dogum = Array(metin.length).fill(-1e9);
      ciz();
    },
  };
}
