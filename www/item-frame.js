// Coordinates are fractions of the original photo. The listing only receives the crop when the seller ticks the box.
function openItemFrame({ photo, previous, web, onScan }) {
  if (document.querySelector('#item-frame')) return;
  const initial = () => ({ l: .16, t: .16, r: .84, b: .84 });
  const image = h('img', { src: photo.ocrUrl || photo.dataUrl, alt: 'Varefoto', draggable: 'false' });
  const box = h('div', { class: 'crop-box' }, ['lt','rt','lb','rb'].map(side =>
    h('i', { 'data-side': side, 'aria-hidden': 'true' })));
  const stage = h('div', { class: 'crop-stage' }, image, box);
  const note = h('span', { class: 'hint', role: 'status' });
  let rect = previous || initial(), drag;
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  function paint() {
    Object.assign(box.style, { left: rect.l * 100 + '%', top: rect.t * 100 + '%',
      width: (rect.r - rect.l) * 100 + '%', height: (rect.b - rect.t) * 100 + '%' });
  }
  function point(e) {
    const bounds = stage.getBoundingClientRect();
    return { x: clamp((e.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((e.clientY - bounds.top) / bounds.height, 0, 1) };
  }
  stage.onpointerdown = e => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, side: e.target.dataset.side || (e.target === box ? 'move' : 'draw'),
      start: point(e), rect };
  };
  stage.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const { side, start, rect: origin } = drag;
    const { x, y } = point(e);
    const dx = x - start.x, dy = y - start.y;
    const minX = Math.min(.25, 38 / stage.clientWidth), minY = Math.min(.25, 38 / stage.clientHeight);
    const { l, t, r, b } = origin;
    if (side === 'move') {
      const mx = clamp(dx, -l, 1 - r), my = clamp(dy, -t, 1 - b);
      rect = { l: l + mx, r: r + mx, t: t + my, b: b + my };
    } else if (side === 'draw') {
      if (Math.abs(dx) < minX || Math.abs(dy) < minY) return;
      rect = { l: Math.min(start.x,x), t: Math.min(start.y,y), r: Math.max(start.x,x), b: Math.max(start.y,y) };
    } else {
      rect = { ...origin };
      if (side.includes('l')) rect.l = clamp(l + dx, 0, r - minX);
      if (side.includes('r')) rect.r = clamp(r + dx, l + minX, 1);
      if (side.includes('t')) rect.t = clamp(t + dy, 0, b - minY);
      if (side.includes('b')) rect.b = clamp(b + dy, t + minY, 1);
    }
    paint();
  };
  stage.onlostpointercapture = e => { if (drag?.id === e.pointerId) drag = null; };

  async function scan(e) {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await image.decode();
      if (!dialog.open) return;
      const w = image.naturalWidth, height = image.naturalHeight;
      const sw = (rect.r - rect.l) * w, sh = (rect.b - rect.t) * height;
      if (Math.min(sw, sh) < 32) throw Error();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 2048 / Math.max(sw, sh));
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      canvas.getContext('2d').drawImage(image, rect.l * w, rect.t * height, sw, sh, 0, 0, canvas.width, canvas.height);
      const selection = { rect, dataUrl: drawScaled(canvas, 1024, .87), ocrUrl: canvas.toDataURL('image/jpeg', .93),
        useInListing: useCrop.checked, listUrl: drawScaled(canvas, 1600, .87), thumb: drawScaled(canvas, 160, .6) };
      dialog.close();
      onScan(selection);
    } catch {
      button.disabled = false;
      note.textContent = 'Prøv en lidt større ramme eller et skarpere foto.';
    }
  }
  const useCrop = h('input', { type: 'checkbox', id: 'crop-listing' });
  const dialog = h('dialog', { id: 'item-frame', 'aria-labelledby': 'frame-title' },
    h('div', { class: 'stack' },
      h('h2', { id: 'frame-title' }, 'Hvad vil du sælge?'),
      h('p', {}, 'Flyt rammen, eller træk i hjørnerne, så kun varen er med.'),
      stage,
      h('div', { class: 'frame-tools' },
        h('button', { onclick: () => { rect = initial(); paint(); } }, 'Nulstil'),
        h('label', { for: 'crop-listing' }, useCrop, ' Brug også udsnittet i annoncen')),
      note,
      web && !autoWeb() ? h('p', { class: 'hint' }, 'Send udsnittet til Google for at finde varen.') : null,
      h('button', { class: 'btn go', id: 'scan-selection', onclick: scan }, 'Scan udsnittet'),
      h('button', { class: 'btn quiet small', id: 'cancel-selection', onclick: () => dialog.close() }, 'Annuller')));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  paint();
  document.body.append(dialog);
  dialog.showModal();
}
