'use strict';
// Procedural bouquet. Surfaces and all moving poses are built locally.
// The camera, lighting, depth buffer and glyph renderer all run locally.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d', {
  alpha: false
});
// Edit these settings, save the file and refresh the browser.
const settings = {
  duration: 15,       // seconds per cycle
  wingSpeed: 3.07,    // beats per second at normal speed
  flowerScale: 1,     // raise for a tighter crop
  brightness: 1.14,
  trailLength: .88
};
const brightness = settings.brightness;
let angle, tilt = Math.PI / 6;
// Directions, roll angles and sizes from the seed-4 arrangement.
const lilyLayout = [
  [0.248091, 0.868992, 0.428141, 3.381386, 0.963527, 0.97],
  [0.273715, 0.867267, -0.415847, 2.156834, 0.95569, 0.991],
  [-0.46391, 0.885846, -0.008001, 2.318918, 1.043521, 0.998],
  [-0.043159, 0.312146, 0.949053, 2.353033, 0.950979, 0.951],
  [0.827612, 0.3052, 0.471075, 6.2043, 1.057664, 0.957],
  [0.827064, 0.302149, -0.473994, 3.975725, 1.04097, 0.998],
  [-0.0378, 0.34885, -0.936416, 4.236902, 1.036373, 0.984],
  [-0.818933, 0.293958, -0.492886, 2.073222, 0.955289, 1.0],
  [-0.797275, 0.295481, 0.526349, 4.272049, 0.972818, 0.951]
];
const roseLayout = [
  [-0.861656, 0.487478, -0.141117, 0.00092, 2.640097],
  [-0.367755, 0.319858, -0.873182, 0.631436, 5.874534],
  [0.693823, 0.125856, 0.709063, 0.923677, 2.0568],
  [-0.176648, 0.649802, 0.739292, 0.988861, 1.179196],
  [-0.56857, 0.693321, -0.442758, 0.823252, 0.98809],
  [0.779814, 0.567148, 0.265015, 0.405099, 0.461646],
  [0.292545, 0.956126, -0.015489, 0.858039, 5.207492],
  [0.297618, 0.519243, 0.801131, 0.139789, 3.311908],
  [-0.147966, 0.761578, -0.630956, 0.258141, 3.089918],
  [0.967116, 0.003686, -0.254311, 0.553206, 0.667664],
  [0.496514, -0.044964, -0.866863, 0.864376, 1.751101],
  [0.300189, 0.673748, -0.67524, 0.447123, 0.359766],
  [-0.991024, 0.012149, -0.133129, 0.002745, 1.226223],
  [-0.087789, 0.010148, 0.996087, 0.341675, 5.831509],
  [0.964732, 0.135299, 0.2258, 0.889728, 3.019077],
  [-0.690945, 0.701086, 0.176279, 0.45476, 4.190841],
  [-0.920964, -0.0041, 0.389626, 0.858755, 2.119303],
  [-0.524453, 0.349191, 0.77654, 0.793655, 2.506911],
  [-0.025384, 0.961367, 0.274096, 0.594054, 4.633642],
  [0.865322, 0.458739, -0.201931, 0.501357, 4.340272],
  [-0.849725, -0.033176, -0.526182, 0.697313, 0.035894],
  [-0.145099, 0.966227, -0.212959, 0.039066, 0.936435],
  [-0.041543, 0.009123, -0.999095, 0.213635, 1.276835],
  [0.621381, 0.339019, -0.706365, 0.048966, 1.364779],
  [0.548984, 0.762696, -0.341923, 0.600947, 5.567374],
  [0.339341, 0.029537, 0.9402, 0.349504, 2.302189],
  [-0.659879, -0.044521, 0.750052, 0.416742, 4.274713]
];
// Build all surfaces in object space. No external assets are needed.
const {
  sin,
  cos,
  abs,
  exp,
  sqrt,
  PI,
  pow
} = Math, TAU = 2 * PI;
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * Math.min(1, Math.max(0, t)));
const mul = (a, t) => a.map(v => v * t);
const add = (a, b) => a.map((v, k) => v + b[k]);
const sub = (a, b) => a.map((v, k) => v - b[k]);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const norm = a => unit(...a);
const bell = x => exp(-x * x);
let seed = 4;

function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function curve(x, stops, values) {
  let i = 1;
  while (i < stops.length - 1 && x > stops[i]) i++;
  const u = Math.min(1, Math.max(0, (x - stops[i - 1]) / (stops[i] - stops[i - 1])));
  return values[i - 1] * (1 - u) + values[i] * u;
}

function basis(axis, spin) {
  const side = norm(cross(abs(axis[1]) > .9 ? [0, 0, 1] : [0, 1, 0], axis));
  const other = cross(side, axis);
  const a = add(mul(side, cos(spin)), mul(other, sin(spin)));
  const b = cross(a, axis);
  return (x, y, z) => [0, 1, 2].map(k => x * a[k] + y * axis[k] + z * b[k]);
}
// Each record stores XYZ, unit surface normal, RGB, and material number.
const storage = new Float32Array(450000 * 10),
  groups = [];
let total = 0;

function put(p, n, color, m) {
  const i = 10 * total++;
  storage.set(p, i);
  storage.set(n, i + 3);
  storage.set(color, i + 6);
  storage[i + 9] = m;
}

function finish(axis = [0, 0, 0], threshold = -1) {
  const start = groups.length ? groups[groups.length - 1][1] : 0;
  groups.push([start, total, ...axis, threshold]);
}
// Differentiate neighbouring grid samples to get both sides of each sheet.
function sheet(rows, cols, material, vertex) {
  const start = total;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const [pos, color] = vertex(r / (rows - 1), c / (cols - 1));
      put(pos, [0, 1, 0], color, material);
    }
  for (let i = start; i < total; i++) {
    const k = i - start,
      col = k % cols;
    const a = 10 * (k < cols ? i : i - cols),
      b = 10 * (i + cols >= total ? i : i + cols);
    const c = 10 * (col ? i - 1 : i),
      d = 10 * (col + 1 === cols ? i : i + 1);
    const delta = (u, v) => [storage[v] - storage[u], storage[v + 1] - storage[u + 1], storage[v + 2] - storage[u + 2]];
    const n = cross(delta(a, b), delta(c, d));
    if (Math.hypot(...n) > 1e-10) storage.set(norm(n), 10 * i + 3);
  }
}

function wrapping() {
  const stops = [0, .1, .16, .5, .78, 1, 1.2];
  for (let layer = 0; layer < 2; layer++) {
    const corners = 5 + layer;
    sheet(176, 245, 5, (s, u) => {
      const a = TAU * u,
        wedge = abs(((u * corners + (layer ? .75 : .2)) % 1) * 2 - 1);
      const q = s * (.84 + (.25 - .05 * layer) * wedge ** 1.2);
      const fold = sin(a * corners * 3 + 1.4 * layer) + .5 * sin(a * corners * 5 + 2);
      let r = curve(q, stops, [.95, .42, .36, 1.34, 2.16, 2.76, 3.18]) + .09 * layer * smooth(.2, .8, q);
      r *= 1 + .04 * fold * smooth(.02, .35, q) * (1 - .45 * q) + .05 * fold * smooth(.12, 0, q);
      const y = curve(q, stops, [-5.15, -4.42, -4.1, -2.1, -.8, .02, .52]) - .1 * layer * smooth(.3, .9, q);
      const tone = .62 + .1 * fold + .22 * smooth(.35, 1, s) - .45 * bell((q - .14) / .06);
      return [
        [r * sin(a), y, r * cos(a)], mix(mix([150, 62, 92], [246, 164, 184], tone), [255, 226, 232], .75 * smooth(.975, .99, s))
      ];
    });
  }
  finish();
}

function ribbon() {
  const silk = t => mix([176, 120, 124], [255, 236, 226], t);
  sheet(18, 110, 6, (u, v) => {
    const r = .44 + .03 * cos((2 * u - 1) * 2.5);
    return [
      [r * sin(TAU * v), -4.39 + .34 * u, r * cos(TAU * v)], silk(.8 + .2 * sin(18 * u))
    ];
  });
  for (const sign of [-1, 1])
    for (const loop of [true, false]) {
      const path = t => {
        const a = 3 * t * (1 - t) ** 2,
          b = 3 * t * t * (1 - t),
          c = t ** 3;
        return loop ? [sign * (.85 * a + 1.45 * b), -4.2 + .8 * a - .25 * b, .52 + .16 * a + .2 * b + .1 * c] : [sign * (.20 * a + .28 * b + .62 * c), -4.2 - .35 * a - .75 * b - 1.22 * c, .57 + .17 * a + .15 * b + .25 * c];
      };
      sheet(100, 17, 6, (t, u) => {
        const v = 2 * u - 1,
          flat = norm(cross(sub(path(t + .001), path(t - .001)), [0, 0, 1]));
        const w = (loop ? .17 : .13) * (.35 + .65 * smooth(0, .3, t) * (loop ? smooth(1, .7, t) : 1));
        return [add(path(t), mul([.75 * flat[0], .75 * flat[1], .66], w * v)), silk(.55 + .45 * abs(v) + .2 * sin(5 * t))];
      });
    }
  for (let i = 0; i < 380; i++) {
    const n = norm([random() - .5, random() - .5, random() - .5]);
    put(add([0, -4.2, .6], mul(n, .145)), n, silk(1), 6);
  }
  finish();
}

function greenery() {
  const green = t => mix([16, 46, 26], [104, 158, 74], t);
  for (let i = 0; i < 9500; i++) {
    const h = 1 - 1.4 * i / 9500,
      r = sqrt(1 - h * h),
      a = 2.399963 * i;
    const n = [r * sin(a), h, r * cos(a)];
    put(add([0, -.45, 0], mul(n, 1.56)), n, mul(green(.22), .6), 4);
  }
  for (let i = 0; i < 26; i++) {
    const a = TAU * (i + random() * .6 - .3) / 26,
      b = (58 + 28 * random()) * PI / 180;
    const axis = [sin(b) * sin(a), cos(b), sin(b) * cos(a)];
    if (lilyLayout.some(l => axis.reduce((v, x, k) => v + x * l[k], 0) > cos(.36))) continue;
    const orient = basis(axis, random() - .5);
    sheet(40, 12, 4, (s, u) => {
      const v = 2 * u - 1;
      return [add([0, -.45, 0], orient(.17 * sin(PI * s ** .8) ** .8 * v, 1.45 + 1.1 * s, .22 * s * s + .05 * abs(v))), green(.35 + .45 * s - .35 * bell(v / .22))];
    });
  }
  finish();
}

function roses() {
  for (const [x, y, z, shade, spin] of roseLayout) {
    const axis = [x, y, z],
      rotate = basis(axis, spin),
      root = add([0, -.45, 0], mul(axis, 1.6));
    const dark = shade < .4 ? [146, 98, 56] : [128, 34, 52],
      light = shade < .4 ? [250, 230, 188] : [244, 150, 150];
    for (let k = 0; k < 17; k++) {
      const q = k / 16,
        reach = .43 * (.95 + .22 * q),
        lean = (3 + 62 * q ** 1.15) * PI / 180;
      sheet(12, 9 + k, 3, (t, v) => {
        const s = .25 + .75 * t,
          u = 2 * v - 1,
          edge = 1 - .2 * abs(u) ** 2.6,
          curl = .55 * q * smooth(.62, 1, s);
        const r = .035 + .11 * q + reach * s * edge * sin(lean) * .8 + .11 * curl + .03 * u * (1 - .4 * q);
        const h = reach * s * edge * cos(lean) * (1 - .12 * q) - .09 * curl + .06 * (1 - q);
        const a = 2.399963 * k + u * (1.35 - .5 * q);
        const color = mix(dark, light, smooth(.62, 1, s) * (.85 + .15 * q) + .08 * sin(2.1 * k));
        return [add(root, rotate(r * cos(a), h, r * sin(a))), mul(color, .92 - .4 * smooth(.7, 1.22, r / .43))];
      });
    }
    finish(axis, -.60);
  }
}
// Each flower bends along six spines. Integrating their tangent angles
// preserves petal length as the buds unfold into the open pose.
const lilies = [];

function makeLilies() {
  for (const [x, y, z, spin, size, openness] of lilyLayout) {
    const axis = [x, y, z],
      root = add([0, -.45, 0], mul(axis, 1.8));
    const orient = basis(axis, spin);
    const petals = [];
    for (let k = 0; k < 6; k++) {
      const width = k % 2 ? .22 : .33,
        phase = TAU * random(),
        a = k * PI / 3;
      const radial = orient(cos(a), 0, sin(a)),
        across = orient(-sin(a), 0, cos(a));
      const strips = [];
      for (let i = 0; i <= 60; i++) {
        const s = i / 60,
          shape = Math.max(0, sin(PI * (.07 + .93 * s) ** .95)) ** .8;
        const start = total;
        for (let j = 0; j <= 24; j++) {
          const v = j / 12 - 1,
            u = abs(v),
            wave = 17 * s + phase + 1.2 * Math.sign(v);
          const lift = (.17 * v * v - .055 * bell(v / .16)) * shape * width / .29 + .05 * sin(wave) * u ** 2.5 * shape;
          const edge = .8 + .06 * sin(23 * s + 2 * Math.sign(v)) - .22 * smooth(.55, 1, s);
          const blush = smooth(edge + .14, edge - .4, u) * (.25 + .75 * smooth(1.04, .62, s));
          let color = mix([255, 242, 248], [250, 98, 168], blush);
          color = mix(color, [214, 14, 100], .8 * bell(v / (.46 - .22 * s)) * smooth(1.02, .50, s));
          color = mix(color, [255, 242, 248], .28 * bell(v / .055) + .55 * smooth(.26, .10, s));
          color = mix(color, [190, 216, 84], smooth(.30, .12, s) * bell(v / .3));
          if (s > .16 && s < .64 && u < .7 && random() < .079) color = mix(color, [122, 0, 44], .83);
          const dew = s > .34 && s < .9 && u < .75 && random() < .007;
          const slope = -(.8 * v + .55 * Math.sign(v) * bell((u - .12) / .14) + .1 * sin(v * 30) * (1 - v * v));
          put([v * shape * width, lift, -.48 * cos(wave) * u ** 2.5], [slope, 0, 0], dew ? mix(color, [255, 255, 255], .6) : color, dew ? 8 : 1);
        }
        const stops = [0, .2, .4, .6, .8, 1];
        strips.push({
          start,
          closed: curve(s, stops, [24, 14, 4, -4, -10, -15]),
          open: curve(s, stops, k % 2 ? [26, 43, 64, 88, 124, 176] : [22, 38, 56, 76, 108, 158])
        });
      }
      petals.push({
        strips,
        radial,
        across
      });
    }
    const first = total;
    for (let k = 0; k < 7; k++) {
      const a = TAU * (k + .5) / 6,
        reach = k === 6 ? .9 : .72,
        spread = k === 6 ? .14 : .46;
      for (let i = 0; i < 160; i++) {
        const t = Math.min(i / 96, 1),
          tip = i >= 96;
        const r = spread * (.51 * t + .12 * t * t + .37 * t * t * t);
        const n = norm([random() - .5, random() - .5, random() - .5]);
        const side = tip ? (i - 128) / 320 : 0;
        const center = orient(r * cos(a) + side * sin(a), reach * t - 3 * side * side, r * sin(a) - side * cos(a));
        put(add(center, mul(n, tip ? .034 : .014)), n, tip ? (k === 6 ? [150, 70, 110] : [164, 60, 16]) : [224, 226, 172], 2);
      }
    }
    lilies.push({
      root,
      axis,
      size,
      openness,
      petals,
      first,
      end: total,
      previous: -1
    });
    finish(axis, -.56);
  }
}

function flowers(t) {
  const delays = [.2, .5, 0, .8, .4, .95, .6, .1, .7];
  lilies.forEach((flower, index) => {
    const {
      root,
      axis,
      size,
      openness,
      petals,
      first,
      end
    } = flower;
    const offset = delays[index] * .44;
    const bloom = openness * smooth(2.72 + offset, 3.65 + offset, t);
    if (bloom === flower.previous) return;
    flower.previous = bloom;
    for (const {
        strips,
        radial,
        across
      }
      of petals) {
      let radius = .05,
        height = 0;
      for (const {
          start,
          closed,
          open
        }
        of strips) {
        const theta = (closed + (open - closed) * bloom) * PI / 180;
        const sn = sin(theta),
          cs = cos(theta);
        radius += sn * 1.22 / 60;
        height += cs * 1.22 / 60;
        for (let i = start * 10; i < (start + 25) * 10; i += 10) {
          const width = rest[i] * (.55 + .45 * bloom),
            lift = rest[i + 1],
            along = rest[i + 2],
            side = rest[i + 3];
          const r = radius - lift * cs,
            h = height + lift * sn;
          const inv = 1 / sqrt(1 + along * along + side * side);
          for (let d = 0; d < 3; d++) {
            points[i + d] = root[d] + size * (radial[d] * r + axis[d] * h + across[d] * width);
            points[i + 3 + d] = inv * (radial[d] * (along * sn - cs) + axis[d] * (sn + along * cs) + across[d] * side);
          }
        }
      }
    }
    for (let i = first * 10; i < end * 10; i += 10)
      for (let d = 0; d < 3; d++) points[i + d] = root[d] + rest[i + d] * size * (.35 + .65 * bloom);
  });
}

function butterflyGeometry() {
  const start = total;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 72; i++)
      for (let j = -70; j <= 70; j++) {
        const x = i / 65,
          z = j / 65,
          a = Math.atan2(z, x) * 180 / PI;
        const fore = curve(a, [-12, 2, 22, 42, 58, 72], [.4, .74, .96, 1.08, .8, 0]);
        const hind = curve(a, [-84, -70, -48, -28, -8, 6], [0, .55, .8, .8, .66, 0]);
        const q = Math.hypot(x, z) / Math.max(fore, hind, .001);
        if (q >= 1) continue;
        let color = mix([120, 222, 255], [26, 120, 246], smooth(.1, .62, q));
        color = mix(color, [22, 34, 84], smooth(.80, .88, q));
        if (sin(a * .42) > .75) color = mix(color, [230, 240, 255], smooth(.9, .93, q));
        put([sign * x * .675, 0, z * .675], [0, 1, 0], color, 7);
      }
  }
  const count = (total - start) / 2;
  for (let i = 0; i < 500; i++) {
    const t = i / 500;
    put([.05 * cos(144 * t) * sin(PI * t), .01, .66 * t - .35], [0, 1, 0], [92, 70, 62], 7);
    if (i % 5 === 0)
      for (const sign of [-1, 1]) put([sign * .16 * t, .08 * t, .26 + .28 * t], [0, 1, 0], [165, 142, 112], 7);
  }
  return count;
}
wrapping();
ribbon();
greenery();
roses();
makeLilies();
const butterflyStart = total,
  wingCount = butterflyGeometry();
const points = storage.subarray(0, total * 10),
  rest = points.slice();
const local = new Float32Array((total - butterflyStart) * 3);
for (let i = butterflyStart; i < total; i++) local.set(points.subarray(i * 10, i * 10 + 3), (i - butterflyStart) * 3);
const camera = new Float32Array(points.length);
const indices = new Int32Array(points.length / 10);
let depth, rgb, count, mat, sparkle, cols, rows, cells, frame, offsetX, offsetY, spread;
const statusBox = document.querySelector("#status");
// Render directly into a viewport-sized grid. Keep world units square.
function resize() {
  const ratio = innerWidth / innerHeight;
  const portrait = ratio < .8;
  rows = portrait ? Math.round(108 / ratio) : 117;
  cols = portrait ? 180 : Math.round(195 * ratio);
  canvas.width = cols * 6;
  canvas.height = rows * 10;
  offsetX = (canvas.width - 1080) / 2;
  offsetY = portrait ? Math.max(0, (canvas.height - 1170) / 2) : 0;
  spread = Math.max(1, canvas.width / 1080);
  cells = cols * rows;
  depth = new Float32Array(cells);
  rgb = new Float32Array(cells * 3);
  count = new Uint32Array(cells);
  mat = new Uint8Array(cells);
  sparkle = new Float32Array(cells);
  frame = ctx.createImageData(canvas.width, canvas.height);
}

function flightX(x) {
  const outside = smooth(260, 440, abs(x - 360));
  return canvas.width / 2 + (x - 360) * 1.5 * (1 + (spread - 1) * outside);
}
resize();
const tokens = [
  [' ', ' ', ' '],
  ['~;', 'lily()', 'bloom{}lily()'],
  ['i;', 'ij', '01'],
  ['(;)', 'rose()', 'rose(){}'],
  [';,', 'leaf;', 'leaf()'],
  [':;', 'wrap=', 'paper[]='],
  ['=-', 'bow()', 'ribbon[]'],
  ['\\/', 'fly()', 'morpho{}'],
  ['o', 'o', '@']
];
const ambient = [0, .50, .54, .46, .38, .60, .58, .66, .62];
const shine = [0, .13, .25, .04, .12, .10, .38, .30, .20];
const shadowTint = [236, 128, 184];

function unit(x, y, z) {
  const length = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / length, y / length, z / length];
}
const [kx, ky, kz] = unit(-.50, .68, .54), [rx, ry, rz] = unit(.80, .35, .10);

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Rotate model points into camera space, then find the nearest depth per cell.
function project() {
  const yaw = angle * Math.PI / 180,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const ct = Math.cos(tilt),
    st = Math.sin(tilt);
  depth.fill(Infinity);
  indices.fill(-1);

  function transform(start, end, cos, sin) {
    for (let j = start; j < end; j++) {
      if (timeline < 3.55) {
        const kind = points[j * 10 + 9];
        const grain = ((j * 16807) % 65521) / 65521;
        if (kind === 5 && points[j * 10 + 1] + grain * .24 > reveal) continue;
        if (kind === 6 && timeline < 1.25 + grain * .35) continue;
        if (kind !== 5 && kind !== 6 && timeline < 2.59 + grain * .39 + Math.max(0, points[j * 10 + 1]) * .16) continue;
      }
      const i = j * 10,
        z = cos * points[i + 2] - sin * points[i];
      const x = cos * points[i] + sin * points[i + 2],
        y = ct * points[i + 1] - st * z;
      const d = Math.fround(17 - travel - (st * points[i + 1] + ct * z));
      const scale = 1080 * 17 / 6.7 * (zoom - travel * zoom / 14.5) / d;
      const col = Math.floor((centerX + x * scale) / 6),
        row = Math.floor((centerY - (y + 1.05) * scale) / 10);
      if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
      const cell = row * cols + col;
      if (d > depth[cell] + .04) continue;
      indices[j] = cell;
      depth[cell] = Math.min(depth[cell], d);
      camera[i] = x;
      camera[i + 1] = y;
      camera[i + 2] = d;
      const nz = cos * points[i + 5] - sin * points[i + 3];
      camera[i + 3] = cos * points[i + 3] + sin * points[i + 5];
      camera[i + 4] = ct * points[i + 4] - st * nz;
      camera[i + 5] = st * points[i + 4] + ct * nz;
    }
  }
  for (const [start, end, x, y, z, hidden] of groups) {
    if ((timeline < 3.3 && points[start * 10 + 9] === 5) || st * y + ct * (c * z - s * x) > hidden) transform(start, end, c, s);
  }
  // The butterfly flies in front of the camera independently of the bouquet.
  if (flying) projectWings();
}

// Combine diffuse, rim and specular light for samples on the front surface.
function shade() {
  count.fill(0);
  rgb.fill(0);
  mat.fill(0);
  sparkle.fill(0);
  for (let j = 0; j < indices.length; j++) {
    const cell = indices[j],
      i = j * 10,
      d = camera[i + 2];
    if (cell < 0 || d > depth[cell] + .04) continue;
    const m = points[i + 9];
    if (d === depth[cell]) mat[cell] = m;
    count[cell]++;
    const [vx, vy, vz] = unit(-camera[i], -camera[i + 1], d);
    let x = camera[i + 3],
      y = camera[i + 4],
      z = camera[i + 5];
    const facing = x * vx + y * vy + z * vz;
    if (facing < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    const diffuse = Math.max(0, (x * kx + y * ky + z * kz + .35) / 1.35);
    const rim = Math.max(0, x * rx + y * ry + z * rz) * (1 - Math.abs(facing)) ** 2;
    const [hx, hy, hz] = unit(kx + vx, ky + vy, kz + vz);
    const mirror = Math.max(0, x * hx + y * hy + z * hz);
    const light = (m === 5 ? .30 * (1 - smooth(2.5, 3.4, timeline)) : 0) + ambient[m] + (1.1 - ambient[m]) * diffuse + .30 * rim;
    const shadow = (m === 1 || m === 8) ? Math.max(0, Math.min(1, (1.05 - light) * 2)) : 0;
    const spec = 255 * shine[m] * mirror ** 24;
    for (let k = 0; k < 3; k++)
      rgb[cell * 3 + k] += points[i + 6 + k] * light * (1 + shadow * (shadowTint[k] / 255 - 1)) + spec;
    if (m === 8) {
      const g = smooth(.90, .985, mirror);
      if (g > .2) sparkle[cell] = Math.max(sparkle[cell], g);
    }
  }
  for (let i = 0; i < cells; i++) {
    if (!count[i]) continue;
    const near = Math.min(depth[i - cols] ?? 99, depth[i + cols] ?? 99,
      i % cols ? depth[i - 1] : 99, (i + 1) % cols ? depth[i + 1] : 99);
    const scale = (1 - .55 * smooth(.1, .5, depth[i] - near)) * brightness / count[i];
    if (sparkle[i] > .45) mat[i] = 8;
    for (let k = i * 3; k < i * 3 + 3; k++) rgb[k] = rgb[k] * scale * (1 - sparkle[i]) + 255 * sparkle[i];
  }
  // In a macro shot a model sample can span several character cells.
  // Expand the nearest front layer before applying the normal gap filter.
  if (zoom > 1.15 || timeline < 3.1) {
    const old = depth.slice();
    const radial = zoom > 1.7 ? 8 : 4;
    const offsets = [-1, 1, -cols, cols, cols + 1, cols - 1, -cols + 1, -cols - 1];
    for (let i = cols + 1; i < cells - cols - 1; i++) {
      if (!Number.isFinite(old[i]) && i % cols && (i + 1) % cols) {
        let best = -1,
          distance = Infinity,
          hits = 0;
        for (let k = 0; k < radial; k++) {
          const j = i + offsets[k];
          if (old[j] < Infinity) hits++;
          if (old[j] < distance) {
            best = j;
            distance = old[j];
          }
        }
        if (hits < 2) continue;
        depth[i] = distance;
        mat[i] = mat[best];
        for (let k = 0; k < 3; k++) rgb[i * 3 + k] = rgb[best * 3 + k];
      }
    }
  }
  // Fill single-cell holes where the two sides have similar depth.
  for (const stride of [1, cols, 1, cols]) {
    const old = depth.slice();
    for (let i = stride; i < cells - stride; i++) {
      if (stride === 1 && (!(i % cols) || !((i + 1) % cols))) continue;
      const a = i - stride,
        b = i + stride,
        far = Math.max(old[a], old[b]);
      if (old[i] > far + .09 && Math.abs(old[a] - old[b]) < .16 + .4 * (zoom - 1)) {
        depth[i] = far;
        mat[i] = mat[a];
        for (let k = 0; k < 3; k++) rgb[3 * i + k] = (rgb[3 * a + k] + rgb[3 * b + k]) / 2;
      }
    }
  }
}

// Rasterize the glyphs once. Each visible cell receives its own lighting.
const atlas = {};
const tile = document.createElement('canvas');
tile.width = 6;
tile.height = 10;
const pen = tile.getContext('2d', {
  willReadFrequently: true
});
pen.font = 'bold 10px Consolas, monospace';
for (const ch of new Set(tokens.flat().join(''))) {
  pen.clearRect(0, 0, 6, 10);
  pen.fillText(ch, 0, 8);
  const data = pen.getImageData(0, 0, 6, 10).data;
  atlas[ch] = Uint8Array.from({
    length: 60
  }, (_, k) => 143 + .44 * data[k * 4 + 3]);
}

function paint() {
  const pixels = frame.data;
  new Uint32Array(pixels.buffer).fill(0xff050505);
  let letters = 0;
  for (let i = 0; i < cells; i++) {
    if (!mat[i]) continue;
    const col = i % cols,
      row = Math.floor(i / cols);
    let r = Math.min(255, rgb[3 * i]),
      g = Math.min(255, rgb[3 * i + 1]),
      b = Math.min(255, rgb[3 * i + 2]);
    const light = .30 * r + .59 * g + .11 * b;
    let word = tokens[mat[i]][(light > 52) + (light > 118)];
    const ch = light < 6 ? ' ' : word[(col + 5 * row) % word.length];
    if (ch !== ' ') letters++;
    const mask = atlas[ch];
    r |= 0;
    g |= 0;
    b |= 0;
    for (let y = 0; y < 10; y++) {
      let p = 4 * ((row * 10 + y) * canvas.width + col * 6);
      for (let x = 0; x < 6; x++, p += 4) {
        const v = mask[y * 6 + x];
        pixels[p] = Math.max(5, (r * v + 255) >> 8);
        pixels[p + 1] = Math.max(5, (g * v + 255) >> 8);
        pixels[p + 2] = Math.max(5, (b * v + 255) >> 8);
      }
    }
  }
  ctx.putImageData(frame, 0, 0);
}

let reveal = 0,
  flying = true;
// Editable flight controls in seconds and design-space coordinates.
// Cubic Hermite interpolation joins the bends with continuous velocity.
const flight = [
  [0,80,534],[.2,106,460],[.45,30,430],[.75,-22,540],
  [1,152,597],[1.2,330,579],[1.4,501,519],[1.6,582,405],
  [1.8,573,318],[2,519,267],[2.2,399,184],[2.4,304,175],
  [2.6,185,134],[2.85,104,170],[3,80,154],[3.3,145,166],
  [3.6,244,151],[4,362,89],[4.4,430,56],[4.6,465,74],
  [4.8,500,45],[5,521,81],[5.2,557,53],[5.4,567,85],
  [5.6,588,52],[5.8,602,72],[6.2,645,55],[6.6,683,43],
  [6.8,710,78],[7.05,850,75],[12.3,-130,85],[12.8,31,95],
  [13,54,111],[13.3,110,108],[13.6,155,93],[13.8,184,130],
  [14,205,107],[14.2,239,138],[14.4,260,109],[14.6,300,125],
  [14.8,325,98],[15,360,106]
];

function butterflyAt(t) {
  let i = 1;
  while (i < flight.length - 1 && flight[i][0] < t) i++;
  const p = flight[Math.max(0, i - 2)], a = flight[i - 1];
  const b = flight[i], q = flight[Math.min(flight.length - 1, i + 1)];
  const dt = b[0] - a[0];
  const u = Math.max(0, Math.min(1, (t - a[0]) / dt));
  return [1, 2].map(k => {
    const m = dt * (b[k] - p[k]) / (b[0] - p[0]);
    const n = dt * (q[k] - a[k]) / (q[0] - a[0]);
    return a[k] + (b[k] - a[k]) * u*u*(3-2*u)
      + m*u*(1-u)**2 - n*u*u*(1-u);
  });
}

// Frame, yaw (unwrapped), zoom and optical centre in the 720px reference.
const keys = [
  [0, -174, 1, 360, 390],
  [45, -96, 1, 360, 390],
  [105, 6, 1, 360, 390],
  [150, 82, 1, 360, 390],
  [180, 128, 1, 360, 390],
  [192, 144, 1.10, 385, 427],
  [204, 157, 1.31, 417, 500],
  [216, 169, 1.61, 452, 605],
  [228, 180, 1.91, 472, 716],
  [240, 188, 2.18, 470, 809],
  [252, 195, 2.32, 452, 860],
  [264, 200, 2.36, 429, 878],
  [282, 208, 2.36, 387, 878],
  [300, 216, 2.36, 340, 878],
  [318, 225, 2.36, 286, 878],
  [330, 233, 2.32, 257, 858],
  [342, 243, 2.18, 230, 805],
  [354, 252, 1.93, 226, 712],
  [366, 264, 1.61, 256, 604],
  [378, 277, 1.31, 298, 499],
  [390, 292, 1.1, 341, 427],
  [405, 313, 1, 360, 390],
  [420, 338, 1, 360, 390],
  [450, 388, 1, 360, 390]
];

function sample(table, frame) {
  let i = 1;
  while (i < table.length - 1 && table[i][0] < frame) i++;
  const a = table[i - 1],
    b = table[i];
  const u = Math.min(1, Math.max(0, (frame - a[0]) / (b[0] - a[0])));
  return a.slice(1).map((v, j) => v + u * (b[j + 1] - v));
}
let travel, timeline, zoom, centerX, centerY, flyX, flyY;

function projectWings() {
  const t = timeline;
  const yaw = sample([
    [0, -1.1],
    [.5, -2.4],
    [.85, -4.8],
    [1.7, -6],
    [2.6, -7.9],
    [3, -6.7],
    [3.8, -5],
    [6.9, -4.65],
    [12.5, -4.9],
    [15, -5.18]
  ], t)[0];
  const originX = flightX(flyX);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const flap = .49 + .90 * Math.sin(2 * Math.PI * (settings.wingSpeed * t + .24 * Math.sin(2.6 * t)));
  const scale = 1.12 * sample([
    [0, 115],
    [1, 151],
    [2, 183],
    [3, 110],
    [4, 196],
    [5, 146],
    [7, 115],
    [12, 120],
    [15, 203]
  ], t)[0];
  for (let j = butterflyStart; j < indices.length; j++) {
    const k = (j - butterflyStart) * 3,
      i = j * 10;
    const wing = j < butterflyStart + 2 * wingCount;
    const u = local[k],
      v = local[k + 2];
    const across = wing ? u * Math.cos(flap) : u;
    const h = wing ? Math.abs(u) * Math.sin(flap) : local[k + 1];
    const dx = across * .86 + h * .51,
      dy = -v;
    const x = originX + scale * (dx * c - dy * s);
    const y = offsetY + flyY * 1.5 + scale * (dx * s + dy * c);
    const col = Math.floor(x / 6),
      row = Math.floor(y / 10);
    if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
    const cell = row * cols + col;
    camera[i] = camera[i + 1] = 0;
    camera[i + 2] = wing ? 9 - h * .4 + across * .18 : 8.6;
    camera[i + 3] = wing ? Math.sin(flap) * Math.sign(u) : 0;
    camera[i + 4] = 0;
    camera[i + 5] = wing ? Math.cos(flap) : 1;
    depth[cell] = Math.min(depth[cell], camera[i + 2]);
    indices[j] = cell;
  }
}
// Repeatable particle ages allow seeking and replay without storing old frames.
function trail(t) {
  if (t > 3.6) return;
  const alpha = 1 - smooth(2.6, 3.6, t);
  ctx.fillStyle = '#c7dcf7';
  for (let n = 0; n < 80; n++) {
    const age = n / 80,
      [x, y] = butterflyAt(t - age * settings.trailLength);
    ctx.globalAlpha = alpha * (1 - age) ** 2 * .72;
    const radius = 18 + age * 165;
    const trailX = flightX(x);
    for (let m = 0; m < 54; m++) {
      const k = n * 54 + m,
        a = 6.28 * ((k * 12347 % 65537) / 65537) + t * 1.3;
      const r = radius * ((k * 2897 % 101) / 101);
      ctx.fillRect(trailX + Math.sin(a) * r, offsetY + 1.5 * y + Math.cos(a) * r + age * 89, 2, 2);
    }
  }
  ctx.globalAlpha = 1;
}
function sceneAt(t) {
  timeline = t;
  [angle, zoom, centerX, centerY] = sample(keys, t * 30);
  const close = smooth(1, 2.36, zoom);
  travel = 7.8 * close;
  tilt = (30 + 3 * close) * Math.PI / 180;
  zoom *= settings.flowerScale * (.946 + .174 * close);
  centerX = (centerX + (centerX - 360) * .12 * close) * 1.5;
  centerY = (centerY + 49 * close) * 1.5;
  reveal = -5.25 + 5.85 * Math.min(1, (t - .87) / 1.62);
  [flyX, flyY] = butterflyAt(t);
  flying = t < 7.05 || t > 12.3;
  centerX += offsetX;
  centerY += offsetY;
  flowers(t);
  project();
  shade();
  paint();
  trail(t);
}
let start = null,
  paused = false,
  elapsed = 0,
  last = -1;

function tick(now) {
  if (start === null) start = now - elapsed * 1000;
  if (!paused) {
    elapsed = ((now - start) / 1000) % settings.duration;
    const id = Math.floor(elapsed * 60);
    if (id !== last) {
      sceneAt(15 * elapsed / settings.duration);
      last = id;
      statusBox.hidden = true;
    }
  }
  requestAnimationFrame(tick);
}

function toggle() {
  paused = !paused;
  statusBox.hidden = !paused;
  statusBox.textContent = "Paused · Press Space or tap to play";
  start = null;
}
const stage = document.querySelector('main');
const full = document.querySelector('#full');

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
}
full.addEventListener('click', fullscreen);
canvas.addEventListener('click', toggle);
window.addEventListener('resize', () => {
  resize();
  sceneAt(15 * elapsed / settings.duration);
});

document.addEventListener('keydown', event => {
  if (event.code === 'KeyF') fullscreen();
  if (event.code === 'KeyC') {
    stage.classList.toggle('clean');
    resize();
    sceneAt(15 * elapsed / settings.duration);
  }
  if (event.code === 'Space') {
    event.preventDefault();
    toggle();
  }
  if (event.code === 'KeyR') {
    paused = false;
    start = null;
    elapsed = 0;
    last = -1;
  }
});
document.addEventListener('visibilitychange', () => {
  start = null;
});
requestAnimationFrame(tick);
