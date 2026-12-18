'use strict';
(() => {
  const ui = document.createElement('dialog');
  ui.id = 'shipPopup';
  ui.setAttribute('aria-labelledby', 'sh-title');
  const el = (selector) => ui.querySelector(selector);
  let onApply,
    picture = null,
    points = [],
    cursor = null,
    sequence = 0;
  const esc = (val) =>
    String(val).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const button = (cmd, label, style = 'text') =>
    `<button type="button" class="${style}" data-shipping="${cmd}">${label}</button>`;
  const actions = (...items) => `<div class="sh-actions">${items.join('')}</div>`;
  const icon = (path) =>
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const lens = icon(
    '<path d="M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.5" r="4"/>',
  );
  function present(title, body, section = 'Parcel size') {
    ui.innerHTML = `<div class="sh-head"><div><div class="sh-caption">${section}</div><h2 tabindex="-1" id="sh-title">${title}</h2></div><button type="button" class="round sh-x" aria-label="Close measurement" data-shipping="close">${icon('<path d="m6 6 12 12M6 18 18 6"/>')}</button></div>${body}`;
    if (!ui.open) ui.showModal();
    ui.scrollTop = 0;
    el('h2').focus({ preventScroll: true });
  }
  // Three measured segments share one top-down image plane. Height is entered separately.
  function releaseImage() {
    sequence++;
    if (picture?.url) URL.revokeObjectURL(picture.url);
    picture = null;
    points = [];
    cursor = null;
  }
  function photo() {
    releaseImage();
    present(
      'Measure with a photo',
      `
      <div class="sh-step"><b>1</b><p>Lay a blank card 85.6 mm wide on top of the parcel. Keep it flat and leave all four corners of the box visible.</p></div>
      <div class="sh-step"><b>2</b><p>Take a photo directly from above. Mark both ends of the card’s long edge, then two adjacent edges of the box.</p></div>
      <div class="sh-step"><b>3</b><p>Check the estimated length and width. Enter height and weight separately.</p></div>
      <input hidden type="file" id="sh-camera" capture="environment" accept="image/*">
      <input hidden type="file" id="sh-file" accept="image/*">
      <div class="sh-file">${button('camera', lens + 'Take a photo', 'go')}${button('file', 'Choose a photo', 'go alt')}</div>
      <p class="sh-hint">The photo stays on this device and is discarded when you leave this step. Avoid cards with personal details.</p>
      <p role="alert"></p>
      ${actions(button('close', 'Enter manually'))}
    `,
    );
  }
  function measureView() {
    const h = picture.h;
    const mark = `<image href="${esc(picture.url)}" width="1000" height="${h}"/>`;
    present(
      'Mark the edges',
      `
      <p class="sh-hint">Use the long edge of the card as a scale.</p>
      <p class="sh-legend" id="sh-prompt" role="status"></p>
      <svg class="sh-photo" id="sh-image" role="button" aria-label="Mark an endpoint on the parcel photo" aria-describedby="sh-prompt sh-keys" tabindex="0" viewBox="0 0 1000 ${h}" xmlns="http://www.w3.org/2000/svg">${mark}<g id="sh-lines"></g></svg>
      <div class="sh-align">${button('undo', 'Undo point', 'text minor')}${button('restart', 'Start again')}${button('photo', 'Change photo')}</div>
      <small id="sh-keys">Tap to mark points, or use the arrow keys and Enter. Hold Shift to move farther.</small>
      <p role="alert"></p>${actions(button('apply', 'Use these dimensions', 'go'), button('close', 'Enter manually'))}
    `,
      'Parcel size',
    );
    drawMeasurement();
  }
  const lineLength = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function estimate() {
    const cmPerUnit = 8.56 / lineLength(points[0], points[1]);
    return [2, 4]
      .map((i) => Math.round(lineLength(points[i], points[i + 1]) * cmPerUnit * 10) / 10)
      .sort((a, b) => b - a);
  }
  function drawMeasurement() {
    const guides = [
      'Tap one end of the card’s long edge.',
      'Tap the other end of the same card edge.',
      'Tap one end of the box’s long side.',
      'Tap the other end of that side.',
      'Tap the shared corner again to start the short side.',
      'Tap the far end of the short side.',
    ];
    const fmt = ['Card', 'Length', 'Width'],
      colors = ['#ffc14b', '#96d9ff', '#a2f5ca'];
    const ordered = points
      .map(([x, y], i) => {
        const color = colors[i >> 1],
          prev = points[i - 1];
        const line =
          i % 2
            ? `<line x1="${prev[0]}" y1="${prev[1]}" x2="${x}" y2="${y}" stroke="#111" stroke-width="14"/><line x1="${prev[0]}" y1="${prev[1]}" x2="${x}" y2="${y}" stroke="${color}" stroke-width="7"/>`
            : '';
        return (
          line + `<circle cx="${x}" cy="${y}" r="11" fill="${color}" stroke="#101214" stroke-width="4"/>`
        );
      })
      .join('');
    const cross = cursor
      ? `<path d="M ${cursor[0] - 33} ${cursor[1]}h66 M ${cursor[0]} ${cursor[1] - 33}v66" stroke="white" stroke-width="6"/><circle cx="${cursor[0]}" cy="${cursor[1]}" r="18" stroke="#141414" stroke-width="4" fill="none"/>`
      : '';
    el('#sh-lines').innerHTML = ordered + cross;
    const n = points.length;
    el('#sh-prompt').textContent =
      n === 6
        ? 'Estimated top · ' + estimate().join(' × ') + ' cm'
        : n + 1 + '/6 · ' + fmt[n >> 1] + ' · ' + guides[n];
    el('[data-shipping="undo"]').disabled = !n;
    el('[data-shipping="restart"]').disabled = !n;
    el('[data-shipping="apply"]').hidden = n !== 6;
    if (n === 6) el('[data-shipping="apply"]').scrollIntoView({ block: 'nearest' });
  }
  function addPoint(x, y) {
    if (!picture || points.length === 6 || x < 0 || x > 1000 || y < 0 || y > picture.h) return;
    const error = el('[role=alert]');
    const next = [x, y];
    if (points.length % 2 === 1 && lineLength(points.at(-1), next) < 12) {
      error.textContent = 'The two points are too close. Choose the opposite end of the edge.';
      return;
    }
    error.textContent = '';
    points.push(next);
    drawMeasurement();
  }
  async function loadPhoto(file) {
    if (!file) return;
    const alert = el('[role=alert]');
    alert.textContent = '';
    if (
      !file.type.startsWith('image/') ||
      file.type === 'image/svg+xml' ||
      file.size > 25 * 1024 * 1024
    ) {
      alert.textContent = 'Choose a photo of up to 25 MB, such as a JPEG or PNG.';
      return;
    }
    const gen = ++sequence,
      path = URL.createObjectURL(file),
      image = new Image();
    image.src = path;
    try {
      await image.decode();
      if (gen !== sequence || !ui.open || !el('#sh-file')) {
        URL.revokeObjectURL(path);
        return;
      }
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image');
      picture = { url: path, h: (1000 * image.naturalHeight) / image.naturalWidth };
      measureView();
    } catch {
      URL.revokeObjectURL(path);
      if (gen === sequence && el('[role=alert]'))
        el('[role=alert]').textContent =
          'That image could not be opened. Try a JPEG or PNG, or enter dimensions by hand.';
    }
  }
  ui.addEventListener('keydown', (e) => {
    if (e.target.id !== 'sh-image') return;
    const step = e.shiftKey ? 30 : 4;
    const delta = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (!delta[e.key] && !['Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    cursor = cursor || [500, picture.h / 2];
    if (delta[e.key]) {
      cursor = delta[e.key].map((v, i) => Math.min(i ? picture.h : 1000, Math.max(0, cursor[i] + v)));
      drawMeasurement();
    } else addPoint(...cursor);
  });
  ui.addEventListener('change', (e) => {
    const f = e.target;
    if (f.type === 'file') {
      const file = f.files[0];
      f.value = '';
      loadPhoto(file);
    }
  });
  ui.addEventListener('click', (e) => {
    const image = e.target.closest('#sh-image');
    if (image) {
      const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(image.getScreenCTM().inverse());
      cursor = null;
      addPoint(pos.x, pos.y);
      return;
    }
    const b = e.target.closest('[data-shipping]');
    if (!b) return;
    const cmd = b.dataset.shipping;
    switch (cmd) {
      case 'close':
        ui.close();
        break;
      case 'photo':
        photo();
        break;
      case 'camera':
      case 'file':
        el('#sh-' + cmd).click();
        break;
      case 'restart':
      case 'undo':
        if (cmd === 'restart') points = [];
        else points.pop();
        el('[role=alert]').textContent = '';
        drawMeasurement();
        break;
      case 'apply':
        if (points.length !== 6) return;
        const [length, width] = estimate();
        if (width < 1 || length > 200) {
          el('[role=alert]').textContent =
            'The estimate falls outside the 1–200 cm range. Check the edges or enter the size by hand.';
          return;
        }
        const apply = onApply;
        ui.close();
        apply(length, width);
        break;
    }
  });
  ui.addEventListener('close', () => {
    if (ui.open) return;
    releaseImage();
    ui.replaceChildren();
    onApply = null;
  });
  window.measureBox = (callback) => {
    if (ui.open || typeof callback !== 'function') return;
    if (!ui.isConnected) document.body.append(ui);
    onApply = callback;
    photo();
  };
})();
