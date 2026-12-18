window.mountMap = function (root, { points = [], onPick, heat = false }) {
  let zoom = points.length === 1 && !heat ? 16 : 12,
    center = points.length === 1 && !heat ? points[0] : { lat: 51.679, lng: 7.818 },
    drag,
    chosen = onPick ? points[0] : null;
  root.innerHTML = `<div class="tiles"></div><div class="maptools"><button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button><button type="button">Hamm</button>${onPick ? '<button type="button">Pin centre</button>' : ''}</div><a class="attrib" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>`;
  const surface = root.firstChild;
  surface.tabIndex = 0;
  surface.setAttribute('aria-label', 'Hamm street map. Use arrow keys to pan and Enter to pin.');
  let n = () => 256 * 2 ** zoom;
  function xy({ lat, lng }) {
    return [
      (lng / 360 + 0.5) * n(),
      (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) * n(),
    ];
  }
  function ll(x, y) {
    return {
      lng: (x / n() - 0.5) * 360,
      lat: (Math.atan(Math.sinh((0.5 - y / n()) * 2 * Math.PI)) * 180) / Math.PI,
    };
  }
  function draw() {
    const w = root.clientWidth,
      h = root.clientHeight,
      [x, y] = xy(center),
      left = x - w / 2,
      top = y - h / 2,
      frag = document.createDocumentFragment();
    for (let i = Math.floor(left / 256); i <= (left + w) / 256; i++)
      for (let j = Math.floor(top / 256); j <= (top + h) / 256; j++) {
        const im = new Image();
        im.alt = '';
        im.draggable = false;
        im.src = `https://tile.openstreetmap.org/${zoom}/${i}/${j}.png`;
        im.style.cssText = `position:absolute;left:${Math.round(i * 256 - left)}px;top:${Math.round(j * 256 - top)}px;width:256px;height:256px;pointer-events:none`;
        frag.append(im);
      }
    for (const p of onPick ? (chosen ? [chosen] : []) : points) {
      const [u, v] = xy(p),
        dot = document.createElement('span');
      dot.className = heat ? 'hot' : 'stop';
      dot.style.left = u - left + 'px';
      dot.style.top = v - top + 'px';
      if (heat) {
        const r = Math.min(160, 55 + Math.sqrt(p.count) * 18);
        dot.style.width = dot.style.height = r + 'px';
        dot.style.opacity = Math.min(1, 0.48 + 0.12 * p.count);
      }
      dot.textContent = onPick ? '' : p.count;
      dot.title = (p.label || 'Delivery point') + (p.count ? ' · ' + p.count : '');
      frag.append(dot);
    }
    surface.replaceChildren(frag);
    surface.style.transform = '';
  }
  function pick(p) {
    if (!onPick) return;
    chosen = p;
    onPick(p.lat, p.lng);
    draw();
  }
  const buttons = root.querySelectorAll('button');
  buttons[0].onclick = () => {
    zoom = Math.min(19, zoom + 1);
    draw();
  };
  buttons[1].onclick = () => {
    zoom = Math.max(10, zoom - 1);
    draw();
  };
  buttons[2].onclick = () => {
    center = { lat: 51.679, lng: 7.818 };
    zoom = 12;
    draw();
  };
  if (onPick) buttons[3].onclick = () => pick(center);
  surface.onpointerdown = (e) => {
    surface.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  };
  surface.onpointermove = (e) => {
    if (drag) surface.style.transform = `translate(${e.clientX - drag[0]}px,${e.clientY - drag[1]}px)`;
  };
  surface.onpointercancel = () => {
    drag = null;
    draw();
  };
  surface.onpointerup = (e) => {
    if (!drag) return;
    const [x, y] = xy(center),
      dx = e.clientX - drag[0],
      dy = e.clientY - drag[1],
      b = root.getBoundingClientRect();
    drag = null;
    if (Math.hypot(dx, dy) < 6 && onPick)
      pick(ll(x + e.clientX - b.left - b.width / 2, y + e.clientY - b.top - b.height / 2));
    else {
      center = ll(x - dx, y - dy);
      draw();
    }
  };
  surface.onkeydown = (e) => {
    const [x, y] = xy(center);
    if (e.key === 'Enter') pick(center);
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    center = ll(
      x + ({ ArrowLeft: -80, ArrowRight: 80 }[e.key] || 0),
      y + ({ ArrowUp: -80, ArrowDown: 80 }[e.key] || 0),
    );
    draw();
  };
  const ro = new ResizeObserver(draw);
  ro.observe(root);
  draw();
  return () => ro.disconnect();
};
