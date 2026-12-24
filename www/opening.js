/* Åbningen: et foto tages, og prisskiltet svinger ind. Den varer under to sekunder, og et tryk springer den over.
   Har telefonen slået bevægelser fra, vises det færdige billede uden bevægelse. */
(function () {
  'use strict';

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = document.createElement('div');
  el.id = 'opening';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="op-stage">
      <div class="op-photo">
        <svg viewBox="0 0 120 120"><path d="M42 24 20 36l8 20 12-5v47h40V51l12 5 8-20-22-12c-3 7-10 11-18 11s-15-4-18-11z" fill="#dfe6f3" stroke="#16213a" stroke-width="4" stroke-linejoin="round"/></svg>
        <i></i><i></i><i></i><i></i>
      </div>
      <div class="op-tag"><span></span><b>450</b> kr.</div>
    </div>
    <strong>AI Salgs Agent</strong>
    <p>Tag et billede. Vi klarer resten.</p>
    <div class="op-flash"></div>`;
  document.body.append(el);

  let gone = false;
  const leave = () => {
    if (gone) return;
    gone = true;
    localAi()?.shellReady?.()?.catch?.(() => {}); // Android skifter til de lyse kanter
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 320);
  };
  el.addEventListener('pointerdown', leave);
  setTimeout(leave, still ? 1500 : 1900);
  if (still) return;
  const price = el.querySelector('b'), start = performance.now();
  const count = (now) => {
    const part = Math.min(1, Math.max(0, (now - start - 650) / 600));
    price.textContent = String(Math.round((1 - (1 - part) ** 3) * 45) * 10);
    if (part < 1 && !gone) requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
})();
