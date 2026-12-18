'use strict';
// The illustration uses a small isometric grid. It doesn't request location or map data.
(() => {
  const view = document.getElementById('cityMap');
  const layer = document.createElement('canvas');
  const scale = 1.6;
  view.width = layer.width = 1000 * scale;
  view.height = layer.height = 810 * scale;
  const screen = view.getContext('2d'),
    town = layer.getContext('2d');
  for (const ctx of [screen, town]) {
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  let pen = town,
    seed = 1903;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const iso = (x, y, z = 0) => [500 + 78 * (x - y), 410 + 41 * (x + y - 6) - 78 * z];
  const screenPath = (points, fill, stroke, width = 1) => {
    pen.beginPath();
    points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    if (fill) {
      pen.closePath();
      pen.fillStyle = fill;
      pen.fill();
    }
    if (stroke) {
      pen.strokeStyle = stroke;
      pen.lineWidth = width;
      pen.stroke();
    }
  };
  const poly = (points, fill, stroke, width) =>
    screenPath(
      points.map((p) => iso(...p)),
      fill,
      stroke,
      width,
    );
  function circle(x, y, r, color) {
    pen.beginPath();
    pen.arc(x, y, r, 0, Math.PI * 2);
    pen.fillStyle = color;
    pen.fill();
  }
  function box(x, y, z, w, d, h, colors) {
    const corners = [
      [x, y, z + h],
      [x + w, y, z + h],
      [x + w, y + d, z + h],
      [x, y + d, z + h],
    ];
    poly([corners[1], [x + w, y, z], [x + w, y + d, z], corners[2]], colors[0]);
    poly([corners[2], [x + w, y + d, z], [x, y + d, z], corners[3]], colors[1]);
    poly(corners, colors[2], colors[3], 0.8);
  }
  const lamp = ['#fc9e56', '#ffe6ab', '#f9b37a', '#604c42'];
  const facades = [
    ['#353e4a', '#20262e', '#505a66'],
    ['#434955', '#272c36', '#606571'],
    ['#39393e', '#26262a', '#5a5a60'],
    ['#3e4148', '#22262b', '#515762'],
  ];
  function building(x, y, w, d, h, tone, roof) {
    const swatch = facades[tone];
    box(x, y, 0, w, d, h, swatch);
    for (let i = 0; i < Math.floor(h / 0.13); i++) {
      const z = 0.05 + i * 0.13;
      for (let j = 0.058; j < w - 0.04; j += 0.102) {
        const c = rand() < 0.25 ? lamp[Math.floor(rand() * 4)] : '#161c24';
        poly(
          [
            [x + j, y + d, z],
            [x + j + 0.042, y + d, z],
            [x + j + 0.042, y + d, z + 0.073],
            [x + j, y + d, z + 0.073],
          ],
          c,
        );
      }
      for (let j = 0.058; j < d - 0.04; j += 0.102) {
        const c = rand() < 0.25 ? lamp[Math.floor(rand() * 4)] : '#202631';
        poly(
          [
            [x + w, y + j, z],
            [x + w, y + j + 0.042, z],
            [x + w, y + j + 0.042, z + 0.073],
            [x + w, y + j, z + 0.073],
          ],
          c,
        );
      }
    }
    if (roof) {
      poly(
        [
          [x, y + d, h],
          [x + w, y + d, h],
          [x + w / 2, y + d, h + 0.15],
        ],
        swatch[1],
      );
      poly(
        [
          [x + w, y, h],
          [x + w, y + d, h],
          [x + w / 2, y + d, h + 0.15],
          [x + w / 2, y, h + 0.15],
        ],
        '#555963',
      );
      poly(
        [
          [x, y, h],
          [x, y + d, h],
          [x + w / 2, y + d, h + 0.15],
          [x + w / 2, y, h + 0.15],
        ],
        '#30353e',
      );
    } else if (w > 0.2) {
      box(x + 0.05, y + 0.07, h, w * 0.47, d * 0.34, 0.035, ['#20262e', '#262c35', '#717784']);
    }
  }
  function tree(x, y) {
    const [u, v] = iso(x, y),
      r = 6 + rand() * 5;
    pen.fillStyle = '#0c131aa8';
    pen.beginPath();
    pen.ellipse(u, v, r, r * 0.44, 0, 0, 2 * Math.PI);
    pen.fill();
    screenPath(
      [
        [u, v],
        [u, v - r * 1.6],
      ],
      null,
      '#3f3933',
      2,
    );
    circle(u, v - r * 1.76, r, '#1b3337');
    circle(u + 2, v - r * 2, r * 0.76, '#2d4d4d');
  }
  function church(x, y) {
    building(x + 0.15, y + 0.19, 0.7, 0.35, 0.51, 2, true);
    const a = x + 0.44,
      b = y + 0.49;
    box(a, b, 0, 0.24, 0.24, 0.94, ['#424854', '#282c33', '#515866']);
    const apex = [a + 0.12, b + 0.12, 1.58];
    poly([[a, b + 0.24, 0.94], [a + 0.24, b + 0.24, 0.94], apex], '#252d36');
    poly([[a + 0.24, b, 0.94], [a + 0.24, b + 0.24, 0.94], apex], '#536572');
    const [u, v] = iso(a + 0.12, b + 0.24, 0.83);
    circle(u, v, 4, '#ffb367');
    circle(u, v, 2.4, '#513821');
    const q = iso(...apex);
    circle(q[0], q[1], 1.9, '#ffbc71');
  }
  function drawTown() {
    pen = town;
    pen.save();
    pen.shadowColor = '#030405';
    pen.shadowBlur = 65;
    pen.shadowOffsetY = 35;
    box(0, 0, -0.22, 6, 6, 0.22, ['#252932', '#181c23', '#242931', '#3c4248']);
    pen.restore();
    for (let i = 1; i < 6; i++) {
      pen.setLineDash([6, 8]);
      poly(
        [
          [0, i],
          [6, i],
        ],
        null,
        '#ffffff3d',
        1.25,
      );
      poly(
        [
          [i, 0],
          [i, 6],
        ],
        null,
        '#ffffff3d',
        1.25,
      );
      pen.setLineDash([]);
    }
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        box(i + 0.088, j + 0.088, 0, 0.824, 0.824, 0.018, ['#2d3238', '#1f2228', '#343b44', '#484c54']);
        if (i === 2 && j === 1) {
          church(i, j);
          continue;
        }
        if ((i === 4 && j === 3) || (i === 1 && j === 4) || (i === 0 && j === 2)) {
          for (let l = 0; l < 12; l++) tree(i + 0.18 + rand() * 0.65, j + 0.18 + rand() * 0.64);
          continue;
        }
        if (i === 0 && j === 4) {
          box(0.17, 4.14, 0.02, 0.69, 0.66, 0.28, ['#c05b32', '#753624', '#fc8554']);
          box(0.22, 4.19, 0.3, 0.59, 0.56, 0.035, ['#753624', '#563430', '#333b43']);
          for (let k = 0; k < 3; k++)
            box(0.86, 4.21 + 0.18 * k, 0.02, 0.02, 0.13, 0.19, ['#ddd4c6', '#777', '#f2dbc8']);
          continue;
        }
        const many = rand() > 0.42;
        const base = 0.2 + rand() * 0.35;
        for (let k = 0; k < (many ? 2 : 1); k++) {
          const w = many ? 0.3 : 0.65;
          const h = base + rand() * 0.24;
          building(
            i + 0.16 + 0.38 * k,
            j + 0.17,
            w,
            0.38 + rand() * 0.22,
            h,
            Math.floor(rand() * 4),
            rand() > 0.44,
          );
        }
        if (rand() > 0.24) tree(i + 0.29, j + 0.8);
        if (rand() > 0.28) tree(i + 0.74, j + 0.81);
      }
    pen = screen;
  }
  drawTown();
  const stops = [
    [1, 5],
    [1, 1],
    [5, 1],
    [4, 5],
  ];
  const routes = [
    [
      [1, 5],
      [1, 1],
      [5, 1],
      [5, 5],
      [4, 5],
      [1, 5],
    ],
    [
      [1, 5],
      [4, 5],
      [4, 3],
      [5, 3],
      [5, 1],
      [1, 1],
      [1, 5],
    ],
  ];
  const coords = routes.map((route) => route.map((p) => iso(...p)));
  const lengths = routes.map((route) =>
    route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1])),
  );
  let share = true,
    paused = false,
    visible = false,
    raf = 0,
    elapsed = 2100,
    last = 0;
  function routeLine(n, color) {
    const pts = coords[n];
    pen.save();
    pen.shadowBlur = 21;
    pen.shadowColor = color;
    screenPath(pts, null, color, 7);
    pen.shadowBlur = 0;
    screenPath(pts, null, '#fff6', 1.4);
    pen.restore();
  }
  function vehicle(n, progress, color) {
    const lens = lengths[n],
      r = routes[n];
    let left = progress * lens.reduce((a, b) => a + b),
      i = 0;
    while (i < lens.length - 1 && left > lens[i]) {
      left -= lens[i++];
    }
    const frac = left / lens[i],
      a = r[i],
      b = r[i + 1];
    const x = a[0] + (b[0] - a[0]) * frac,
      y = a[1] + (b[1] - a[1]) * frac;
    const [u, v] = iso(x, y);
    pen.save();
    pen.shadowColor = '#000d';
    pen.shadowBlur = 10;
    if (share) {
      const flip = b[0] - a[0] - (b[1] - a[1]) > 0 ? 1 : -1;
      pen.translate(u, v - 5);
      pen.scale(flip, 1);
      for (const wx of [-12, 13]) {
        circle(wx, 0, 7, '#11161b');
        circle(wx, 0, 4.5, '#999ea5');
        circle(wx, 0, 3.3, '#222831');
      }
      screenPath(
        [
          [-12, 0],
          [-7, -10],
          [0, -1],
          [-12, 0],
          [1, -10],
          [6, -10],
          [13, 0],
        ],
        null,
        '#f2eee6',
        2,
      );
      screenPath(
        [
          [-8, -10],
          [-5, -21],
          [2, -14],
          [4, -14],
        ],
        null,
        color,
        5,
      );
      circle(-4, -26, 4.6, '#fff2de');
      screenPath(
        [
          [-8, -27],
          [-6, -30],
          [-2, -30],
          [1, -27],
        ],
        null,
        '#101114',
        3,
      );
      pen.fillStyle = '#ff8d52';
      pen.fillRect(4, -17, 14, 10);
    } else {
      const movingX = a[0] !== b[0],
        w = movingX ? 0.32 : 0.17,
        d = movingX ? 0.17 : 0.32;
      box(x - w / 2, y - d / 2, 0.045, w, d, 0.19, [color, '#bfc9d3', '#fafaf9']);
      box(x - w / 2 + 0.03, y - d / 2 + 0.03, 0.24, w - 0.06, d - 0.06, 0.005, [color, color, color]);
    }
    pen.restore();
  }
  function label(stop, text, dx, dy, color) {
    const [u, v] = iso(...stop);
    pen.font = '700 23px Manrope,Arial,sans-serif';
    const width = pen.measureText(text).width + 36;
    const x = Math.max(width / 2 + 4, Math.min(996 - width / 2, u + dx)),
      y = v + dy;
    screenPath(
      [
        [u, v],
        [u, y],
        [x, y],
      ],
      null,
      '#edeceb85',
      1.7,
    );
    circle(u, v, 11, '#141519');
    circle(u, v, 7, '#fff');
    circle(u, v, 4, color);
    pen.beginPath();
    pen.roundRect(x - width / 2, y - 23, width, 46, 23);
    pen.fillStyle = '#0c0d0ff2';
    pen.fill();
    pen.strokeStyle = '#ffffff40';
    pen.lineWidth = 1.6;
    pen.stroke();
    pen.textBaseline = 'middle';
    pen.textAlign = 'center';
    pen.fillStyle = 'white';
    pen.fillText(text, x, y);
  }
  function paint() {
    pen.clearRect(0, 0, 1000, 810);
    pen.drawImage(layer, 0, 0, 1000, 810);
    if (share) routeLine(0, '#ff743d');
    else {
      pen.save();
      pen.translate(-4, -4);
      routeLine(0, '#64b4ff');
      pen.translate(8, 8);
      routeLine(1, '#93d3a9');
      pen.restore();
    }
    label(stops[0], 'Hub', -56, -97, '#ff7740');
    label(stops[1], 'Stop 1', 0, -105, '#ff7740');
    label(stops[2], 'Stop 2', 47, -95, '#ff7740');
    label(stops[3], 'Stop 3', -10, 134, '#ff7740');
    vehicle(0, (elapsed % 11500) / 11500, share ? '#ff743d' : '#64b4ff');
    if (!share) vehicle(1, ((elapsed + 3100) % 12800) / 12800, '#93d3a9');
  }
  function step(now) {
    if (last && now - last < 31) {
      raf = requestAnimationFrame(step);
      return;
    }
    if (last) elapsed += Math.min(now - last, 90);
    last = now;
    paint();
    raf = requestAnimationFrame(step);
  }
  function schedule() {
    cancelAnimationFrame(raf);
    last = 0;
    paint();
    if (visible && !paused) raf = requestAnimationFrame(step);
  }
  window.streets = {
    setShared(value) {
      share = value;
      schedule();
    },
    pause(value) {
      paused = value;
      schedule();
    },
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(view);
  document.fonts.ready.then(paint);
})();
