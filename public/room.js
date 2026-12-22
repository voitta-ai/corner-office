// The loft: brick walls, windows on a city at dusk, a neon sign, your glass office in the corner, and the furniture.
// The far corner is at 0, 0. The back wall runs along x, the left wall along z, and the open sides face the camera.
import {
  AdditiveBlending, BufferGeometry, CatmullRomCurve3, DataTexture, Float32BufferAttribute, Group, Line,
  LineBasicMaterial, Mesh, MeshBasicMaterial, MeshStandardMaterial, MeshToonMaterial, NormalBlending, PlaneGeometry,
  PointLight, RedFormat, Sprite, SpriteMaterial, TorusGeometry, TubeGeometry, Vector3,
} from './three.module.js';
import { ball, box, dice, glowTexture, join, paintTexture, part, pick, rod } from './kit.js';
import { isPixelArt } from './look.js';

export const CELL = { x: 2.1, z: 2.35 };
const WALL = 3;
const STRIP = 3.1;
const EDGE = 0.8;
const OFFICE = { width: 3.7, depth: 2.7 };
const SKY_WIDTH = 14;

const IRON = '#26242e';
const OAK = '#a07d5e';
const WALNUT = '#6b4329';
const LEAVES = ['#3f7d4a', '#4f9158', '#356b45', '#5da367'];
const BOOKS = ['#c8553d', '#2f7f86', '#e0a030', '#5b6fb5', '#8a4f7d', '#4f8a5b', '#e8dcc4', '#394058'];
const CHAIRS = ['#3d5a80', '#8a4f7d', '#2f7f86', '#b5563f', '#4a4e69', '#58754f'];

// The steps from shade to light in the pixel look.
export const tones = new DataTexture(new Uint8Array([90, 90, 90, 190, 255, 255]), 6, 1, RedFormat);
tones.needsUpdate = true;
export const solid = isPixelArt
  ? new MeshToonMaterial({ vertexColors: true, gradientMap: tones })
  : new MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
export const shining = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const glass = new MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.13, roughness: 0.08, depthWrite: false });

// --- Surfaces ---

const brickTexture = paintTexture(1024, 1024, (context, width) => {
  const roll = dice('brick');
  const courses = 24;
  const height = width / courses;
  const length = width / 8;
  context.fillStyle = '#4b3532';
  context.fillRect(0, 0, width, width);
  for (let row = 0; row < courses; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const x = column * length + (row % 2) * length / 2;
      context.fillStyle = pick(['#8f4d3b', '#84452f', '#9c5a45', '#763a2c', '#a3664f', '#8a4836'], roll);
      for (const left of [x, x - width]) context.fillRect(left + 3, row * height + 3, length - 6, height - 6);
      context.fillStyle = `rgba(30, 16, 20, ${roll() * 0.22})`;
      for (const left of [x, x - width]) context.fillRect(left + 3, row * height + height * 0.62, length - 6, height * 0.3);
    }
  }
  for (let i = 0; i < 9000; i += 1) {
    context.fillStyle = roll() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,190,0.07)';
    context.fillRect(roll() * width, roll() * width, 2 + roll() * 3, 2);
  }
});

const floorTexture = paintTexture(1024, 1024, (context, width) => {
  const roll = dice('floor');
  const planks = 12;
  const plank = width / planks;
  for (let column = 0; column < planks; column += 1) {
    let y = -roll() * width;
    while (y < width) {
      const length = width * (0.5 + roll() * 0.5);
      context.fillStyle = pick(['#7d5f4b', '#715341', '#876751', '#775847', '#8f6f58', '#6a4c3c'], roll);
      context.fillRect(column * plank, y, plank, length);
      for (let i = 0; i < 16; i += 1) {
        context.fillStyle = `rgba(40, 20, 10, ${roll() * 0.14})`;
        context.fillRect(column * plank + roll() * plank, y, 1 + roll() * 2, length);
      }
      context.fillStyle = 'rgba(25, 12, 8, 0.75)';
      context.fillRect(column * plank, y, plank, 2);
      y += length;
    }
    context.fillStyle = 'rgba(25, 12, 8, 0.7)';
    context.fillRect(column * plank, 0, 2.5, width);
  }
});

const skyTexture = paintTexture(2048, 512, (context, width, height) => {
  const roll = dice('city at dusk');
  const sky = context.createLinearGradient(0, 0, 0, height);
  [[0, '#1d1c4d'], [0.3, '#553078'], [0.55, '#b84a78'], [0.74, '#f5895a'], [0.9, '#ffc878']].forEach(([stop, color]) => sky.addColorStop(stop, color));
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 90; i += 1) {
    context.fillStyle = `rgba(255, 245, 230, ${roll() * 0.8})`;
    context.fillRect(roll() * width, roll() * height * 0.35, 2, 2);
  }
  for (const [color, lit, low, high, step] of [['#8a3f6e', 0, 0.3, 0.52, 70], ['#4b2a5c', 0.14, 0.2, 0.46, 95], ['#231b3e', 0.3, 0.1, 0.36, 130]]) {
    for (let x = 0; x < width; x += step * (0.6 + roll() * 0.5)) {
      const tower = { width: step * (0.6 + roll() * 0.6), height: height * (low + roll() * (high - low)) };
      const top = height - tower.height;
      context.fillStyle = color;
      for (const left of [x, x - width]) context.fillRect(left, top, tower.width, tower.height);
      for (let wx = x + 7; lit && wx < x + tower.width - 9; wx += 13) {
        for (let wy = top + 10; wy < height; wy += 17) {
          if (roll() > lit) continue;
          context.fillStyle = pick(['#ffd98a', '#ffc46b', '#ffe9b8', '#ff9f5e'], roll);
          for (const left of [wx, wx - width]) context.fillRect(left, wy, 6, 8);
        }
      }
    }
  }
});

function surface(texture, width, height, texturesWidth, { roughness = 0.9, start = 0, tint = '#ffffff' } = {}) {
  const geometry = new PlaneGeometry(width, height);
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (start + uv.getX(i) * width) / texturesWidth, uv.getY(i) * height / texturesWidth);
  const material = new MeshStandardMaterial({ map: texture, color: tint, roughness, bumpMap: texture, bumpScale: 1.6 });
  const retval = new Mesh(geometry, material);
  retval.receiveShadow = true;
  return retval;
}

// --- Light that can be seen ---

// Light that lies on a surface. Additive, so that it costs no real light. In normal blending it can be a dark patch.
export function pool(color, size, [x, y, z], opacity, blending = AdditiveBlending) {
  const material = new MeshBasicMaterial({ map: glowTexture, color, opacity, transparent: true, blending, depthWrite: false, toneMapped: false });
  const retval = new Mesh(new PlaneGeometry(size, size), material);
  retval.rotation.x = -Math.PI / 2;
  retval.position.set(x, y, z);
  return retval;
}

export function halo(color, size, position, opacity) {
  const material = new SpriteMaterial({ map: glowTexture, color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const retval = new Sprite(material);
  retval.scale.setScalar(size);
  retval.position.set(...position);
  return retval;
}

// --- Neon sign ---

// Letters as strokes on a grid 4 wide and 6 high, y down, in SVG path notation.
const TUBES = {
  C: ['M3.8 1.2 A2 2 0 0 0 0 2 V4 A2 2 0 0 0 3.8 4.8'],
  O: ['M2 0 A2 2 0 0 1 4 2 V4 A2 2 0 0 1 0 4 V2 A2 2 0 0 1 2 0'],
  R: ['M0 6 V0 H2.3 A1.6 1.6 0 0 1 2.3 3.2 H0', 'M2 3.2 L3.9 6'],
  N: ['M0 6 V0 L4 6 V0'],
  E: ['M3.6 0 H0 V6 H3.6', 'M0 3 H3'],
  F: ['M3.6 0 H0 V6', 'M0 3 H3'],
  I: ['M0 6 V0'],
  V: ['M0 0 L2 6 L4 0'],
  T: ['M0 0 H4', 'M2 0 V6'],
  A: ['M0 6 L2 0 L4 6', 'M0.8 3.9 H3.2'],
  '-': ['M0 0 H28'],
};
const WIDTHS = { I: 0, '-': 28 };
const NEON = { unit: 0.095, gap: 1.6 };
const SIGN = [['CORNER', '#ff4f8f', '#ffd9e6'], ['OFFICE', '#ff9a3c', '#ffeccf']];

function neonStrokes(lines) {
  const retval = lines.flatMap(([word, color, core], line) => {
    const widths = [...word].map((letter) => WIDTHS[letter] ?? 4);
    const total = widths.reduce((sum, width) => sum + width + NEON.gap, -NEON.gap);
    let x = -total / 2;
    const strokes = [...word].flatMap((letter, index) => {
      const left = x;
      x += widths[index] + NEON.gap;
      const found = TUBES[letter].map((d) => ({ d, color, core, left, top: line * 7.6 }));
      return found;
    });
    return strokes;
  });
  return retval;
}

function neonGlow(strokes) {
  const size = { width: 44, height: 24 };
  const scale = 1024 / size.width;
  const glow = paintTexture(1024, Math.round(size.height * scale), (context) => {
    context.scale(scale, scale);
    context.translate(size.width / 2, 5);
    context.lineCap = 'round';
    for (const { d, color, left, top } of strokes) {
      context.save();
      context.translate(left, top);
      context.strokeStyle = color;
      context.shadowColor = color;
      for (const [blur, width, alpha] of [[90, 0.8, 0.5], [40, 0.7, 0.6], [14, 0.6, 0.9]]) {
        context.shadowBlur = blur;
        context.lineWidth = width;
        context.globalAlpha = alpha;
        context.stroke(new Path2D(d));
      }
      context.restore();
    }
  });
  const retval = new Mesh(
    new PlaneGeometry(size.width * NEON.unit, size.height * NEON.unit),
    new MeshBasicMaterial({ map: glow, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  retval.position.set(0, (5 - size.height / 2) * NEON.unit, 0.012);
  return retval;
}

// Each line is a word, the colour of its light and that of its tubes. Without light, they are thick letters on the wall.
export function buildNeon(lines) {
  const strokes = neonStrokes(lines);
  const isLit = strokes.every(({ color }) => color);
  const ruler = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const tubes = strokes.map(({ d, core, left, top }) => {
    ruler.setAttribute('d', d);
    const length = ruler.getTotalLength();
    const count = Math.ceil(length / 0.25);
    const points = Array.from({ length: count + 1 }, (_, i) => {
      const { x, y } = ruler.getPointAtLength(length * i / count);
      const point = new Vector3((left + x) * NEON.unit, -(top + y) * NEON.unit, 0.06);
      return point;
    });
    const tube = part(new TubeGeometry(new CatmullRomCurve3(points), count * 2, isLit ? 0.018 : 0.05, 6), core);
    return tube;
  });
  const retval = new Group();
  // Light gets no line of ink around it in the pixel look, so its depth is not written.
  const light = isPixelArt ? new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }) : shining;
  if (isLit) retval.add(neonGlow(strokes));
  retval.add(new Mesh(join(tubes), isLit ? light : solid));
  return retval;
}

// --- Walls ---

// A brick wall along x, facing z. The windows look out on one long painting of the city.
function buildWall(start, length, windows) {
  const bricks = surface(brickTexture, length, WALL, 2, { start, tint: '#dfcbc6' });
  bricks.position.set(start + length / 2, WALL / 2, 0);
  const parts = [
    box('#3a2c30', [length + 0.16, 0.1, 0.2], [start + length / 2, WALL + 0.02, -0.06]),
    box('#2d2329', [length, WALL, 0.14], [start + length / 2, WALL / 2, -0.09]),
    box(WALNUT, [length, 0.13, 0.03], [start + length / 2, 0.065, 0.015]),
  ];
  const retval = new Group();
  for (const { center, width } of windows) {
    const [bottom, height] = [0.85, 1.75];
    const pane = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: skyTexture, toneMapped: false }));
    const { uv } = pane.geometry.attributes;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (center + (uv.getX(i) - 0.5) * width) / SKY_WIDTH, uv.getY(i));
    pane.position.set(center, bottom + height / 2, 0.02);
    retval.add(pane);
    const columns = Math.round(width / 0.5);
    for (let i = 0; i <= columns; i += 1) {
      const thick = i % columns ? 0.025 : 0.07;
      parts.push(box(IRON, [thick, height, 0.05], [center + (i / columns - 0.5) * width, bottom + height / 2, 0.04], { radius: 0.005 }));
    }
    for (const [y, thick] of [[0, 0.07], [0.33, 0.025], [0.67, 0.025], [1, 0.07]]) {
      parts.push(box(IRON, [width + 0.07, thick, 0.05], [center, bottom + height * y, 0.04], { radius: 0.005 }));
    }
    parts.push(box('#8d8078', [width + 0.3, 0.07, 0.2], [center, bottom - 0.07, 0.09]));
  }
  const trim = new Mesh(join(parts), solid);
  trim.receiveShadow = true;
  retval.add(bricks, trim);
  return retval;
}

// --- Furniture ---

function plant(x, z, size, roll) {
  const retval = [
    rod('#d8cbb6', [0.17 * size, 0.12 * size, 0.28 * size], [x, 0.14 * size, z]),
    rod('#3b2a22', [0.15 * size, 0.15 * size, 0.02], [x, 0.28 * size, z]),
  ];
  for (let i = 0; i < 13; i += 1) {
    const around = i * 2.4;
    const lean = 0.25 + roll() * 0.75;
    const length = (0.3 + roll() * 0.28) * size;
    const [dx, dz] = [Math.sin(around), Math.cos(around)];
    const reach = Math.sin(lean) * length;
    const leaf = part(
      new TorusGeometry(0.5, 0.5, 5, 9), pick(LEAVES, roll),
      [x + dx * reach, 0.3 * size + Math.cos(lean) * length, z + dz * reach],
      [lean * dz, around, -lean * dx * 0.4], [0.11 * size, length * 0.62, 0.02],
    );
    retval.push(leaf);
  }
  return retval;
}

function bookshelf(x, z, width, roll) {
  const height = 1.9;
  const retval = [
    box(WALNUT, [0.05, height, 0.3], [x - width / 2, height / 2, z]),
    box(WALNUT, [0.05, height, 0.3], [x + width / 2, height / 2, z]),
    box('#4a2f20', [width, height, 0.02], [x, height / 2, z - 0.13]),
  ];
  for (let shelf = 0; shelf <= 4; shelf += 1) {
    const y = 0.06 + shelf * 0.45;
    retval.push(box(WALNUT, [width, 0.04, 0.3], [x, y, z]));
    let left = x - width / 2 + 0.06;
    while (shelf < 4 && left < x + width / 2 - 0.12) {
      const thick = 0.03 + roll() * 0.04;
      const tall = 0.22 + roll() * 0.12;
      if (roll() < 0.8) retval.push(box(pick(BOOKS, roll), [thick, tall, 0.18], [left + thick / 2, y + 0.02 + tall / 2, z + 0.02], { radius: 0.004 }));
      left += thick + 0.004 + (roll() < 0.12 ? 0.1 : 0);
    }
  }
  return retval;
}

function sofa(x, z, width) {
  const fabric = '#356a6b';
  const retval = [
    box(fabric, [width, 0.22, 0.78], [x, 0.23, z], { radius: 0.07 }),
    box(fabric, [width, 0.5, 0.22], [x, 0.5, z - 0.31], { radius: 0.1 }),
    ...[-1, 1].map((side) => box(fabric, [0.2, 0.42, 0.8], [x + side * width / 2, 0.36, z], { radius: 0.09 })),
    ...[-1, 1].map((side) => box('#3f7c7c', [width / 2 - 0.12, 0.13, 0.58], [x + side * (width / 4 - 0.04), 0.39, z + 0.07], { radius: 0.06 })),
    box('#e0a030', [0.34, 0.32, 0.14], [x - width / 3, 0.58, z - 0.1], { radius: 0.06, turn: [-0.3, 0.2, 0.2] }),
    box('#d86b5a', [0.32, 0.3, 0.14], [x + width / 3.2, 0.57, z - 0.1], { radius: 0.06, turn: [-0.3, -0.2, -0.15] }),
  ];
  return retval;
}

function coffeeBar(x, z) {
  const retval = [
    box('#3b3844', [1.2, 0.78, 0.46], [x, 0.39, z]),
    box(OAK, [1.28, 0.05, 0.54], [x, 0.8, z]),
    ...[-0.3, 0.3].map((dx) => box('#4a4655', [0.54, 0.66, 0.02], [x + dx, 0.4, z + 0.235])),
    ...[-0.3, 0.3].map((dx) => box('#d9a441', [0.16, 0.02, 0.02], [x + dx, 0.66, z + 0.255], { radius: 0.005 })),
    box('#b8bcc8', [0.42, 0.4, 0.34], [x - 0.3, 1.03, z - 0.02], { radius: 0.04 }),
    box('#1f1e26', [0.3, 0.13, 0.05], [x - 0.3, 0.98, z + 0.15]),
    rod('#e8e2d6', [0.04, 0.035, 0.08], [x - 0.3, 0.87, z + 0.17]),
    ...[0.1, 0.22, 0.34].map((dx, i) => rod(BOOKS[i], [0.045, 0.04, 0.09], [x + dx, 0.87, z - 0.06 + (i % 2) * 0.1])),
  ];
  return retval;
}

function door(x) {
  const retval = [
    box('#3c5a57', [0.94, 2.06, 0.06], [x, 1.03, 0.03]),
    ...[-0.52, 0.52].map((dx) => box(IRON, [0.09, 2.16, 0.12], [x + dx, 1.08, 0.04])),
    box(IRON, [1.13, 0.09, 0.12], [x, 2.13, 0.04]),
    ball('#d9a441', 0.04, [x - 0.36, 1, 0.1]),
    box('#4a6d69', [0.66, 0.6, 0.02], [x, 0.5, 0.065]),
  ];
  return retval;
}

// Everything on and around one desk. The person sits at 0, 0 and faces z. Yours is larger and has no clutter.
export function buildDesk(seed, { isYours = false } = {}) {
  const roll = dice(`desk ${seed}`);
  const width = isYours ? 1.7 : 1.3;
  const wood = isYours ? WALNUT : OAK;
  const top = 0.54;
  const chair = isYours ? '#5a2f2a' : pick(CHAIRS, roll);
  const side = width / 2;
  const parts = [
    box(wood, [width, 0.045, 0.64], [0, top - 0.022, 0.56]),
    ...[-1, 1].flatMap((x) => [0.3, 0.82].map((z) => box(IRON, [0.04, 0.5, 0.04], [x * (side - 0.05), 0.25, z], { radius: 0.006 }))),
    box(IRON, [width - 0.1, 0.04, 0.03], [0, 0.46, 0.83], { radius: 0.006 }),
    box(isYours ? '#4e2f1d' : '#8a6444', [width - 0.14, 0.26, 0.02], [0, 0.37, 0.8], { radius: 0.006 }),
    // Laptop, seen from behind.
    box('#aeb4c2', [0.36, 0.016, 0.24], [0, top + 0.008, 0.53], { radius: 0.006 }),
    box('#c3c8d4', [0.36, 0.23, 0.012], [0, top + 0.12, 0.675], { radius: 0.006, turn: [0.22, 0, 0] }),
    // Chair.
    box(chair, [0.42, 0.07, 0.4], [0, 0.29, -0.01], { radius: 0.034 }),
    box(chair, [0.4, 0.4, 0.06], [0, 0.6, -0.24], { radius: 0.03, turn: [-0.1, 0, 0] }),
    box(IRON, [0.06, 0.26, 0.03], [0, 0.4, -0.25]),
    rod(IRON, [0.025, 0.025, 0.2], [0, 0.17, 0]),
    ...[0, 1, 2, 3, 4].map((i) => box(IRON, [0.04, 0.03, 0.24], [Math.sin(i * 1.257) * 0.11, 0.06, Math.cos(i * 1.257) * 0.11], { turn: [0, i * 1.257, 0] })),
    // Desk lamp.
    rod(IRON, [0.06, 0.07, 0.02], [-side + 0.14, top + 0.01, 0.66]),
    rod(IRON, [0.01, 0.01, 0.3], [-side + 0.12, top + 0.15, 0.66], [0, 0, 0.14]),
    rod(isYours ? '#d9a441' : pick(BOOKS, roll), [0.025, 0.075, 0.09], [-side + 0.15, top + 0.31, 0.64], [0.15, 0, 0.5]),
  ];
  const light = [
    box('#bfe3ff', [0.33, 0.2, 0.004], [0, top + 0.122, 0.666], { radius: 0.001, turn: [0.22, 0, 0] }),
    box('#ffffff', [0.05, 0.05, 0.004], [0, top + 0.125, 0.684], { radius: 0.002, turn: [0.22, 0, 0.785] }),
    ball('#fff1cc', 0.032, [-side + 0.165, top + 0.28, 0.645]),
  ];
  const clutter = isYours ? 'sign' : pick(['plant', 'books', 'papers', 'duck'], roll);
  if (clutter === 'sign') {
    parts.push(box('#d9a441', [0.4, 0.09, 0.03], [0.5, top + 0.045, 0.78], { turn: [-0.3, 0, 0] }));
  } else if (clutter === 'plant') {
    parts.push(rod('#d88a5b', [0.055, 0.04, 0.09], [side - 0.16, top + 0.045, 0.7]));
    for (let i = 0; i < 7; i += 1) parts.push(ball(pick(LEAVES, roll), 0.05, [side - 0.16 + Math.sin(i * 2.4) * 0.05, top + 0.13 + roll() * 0.07, 0.7 + Math.cos(i * 2.4) * 0.05], [0.7, 1.3, 0.7]));
  } else if (clutter === 'books') {
    for (let i = 0; i < 4; i += 1) parts.push(box(pick(BOOKS, roll), [0.24, 0.035, 0.17], [side - 0.18, top + 0.018 + i * 0.036, 0.66], { radius: 0.004, turn: [0, roll() * 0.6 - 0.3, 0] }));
  } else if (clutter === 'papers') {
    for (let i = 0; i < 4; i += 1) parts.push(box('#f4ead5', [0.17, 0.006, 0.23], [side - 0.2 - roll() * 0.08, top + 0.004 + i * 0.006, 0.6 + roll() * 0.08], { radius: 0.001, turn: [0, roll() - 0.5, 0] }));
  } else {
    parts.push(ball('#f2c230', 0.055, [side - 0.18, top + 0.045, 0.7], [1, 0.8, 1.2]), ball('#f2c230', 0.038, [side - 0.18, top + 0.11, 0.73]), ball('#e8813a', 0.014, [side - 0.18, top + 0.105, 0.77], [1.3, 0.6, 1.4]));
  }
  const furniture = new Mesh(join(parts), solid);
  furniture.castShadow = true;
  furniture.receiveShadow = true;
  const retval = new Group();
  const lamp = halo('#ffd08a', 0.5, [-side + 0.18, top + 0.26, 0.66], 0.5);
  const spill = pool('#ffb45e', 3, [0, 0.012, 0.6], 0.3);
  const patch = pool('#1a0d12', 2.6, [0, 0.01, 0.5], 0.75, NormalBlending);
  // A message that this session has not read yet.
  const letter = new Mesh(join([
    box('#fffaf0', [0.22, 0.012, 0.15], [0.3, top + 0.008, 0.42], { radius: 0.004, turn: [0, 0.35, 0] }),
    box('#6f95f2', [0.045, 0.01, 0.045], [0.3, top + 0.015, 0.42], { radius: 0.004, turn: [0, 1.1, 0] }),
  ]), solid);
  letter.visible = false;
  retval.add(furniture, new Mesh(join(light), shining), patch, lamp, spill, letter);
  retval.userData = { lamp, spill, letter };
  return retval;
}

// Hangs from above the picture: there is no ceiling, so its cable fades out.
function buildLamp(x, z) {
  const shade = new Mesh(join([
    rod('#2a2833', [0.05, 0.2, 0.15], [0, 2.35, 0]),
    rod('#d9a441', [0.03, 0.05, 0.06], [0, 2.45, 0]),
  ]), solid);
  const bulb = new Mesh(join([ball('#fff0c9', 0.075, [0, 2.26, 0])]), shining);
  const cable = new BufferGeometry();
  cable.setAttribute('position', new Float32BufferAttribute([0, 2.45, 0, 0, 3.9, 0], 3));
  cable.setAttribute('color', new Float32BufferAttribute([0.1, 0.09, 0.12, 1, 0.1, 0.09, 0.12, 0], 4));
  const hanging = new Group();
  hanging.add(
    shade, bulb, new Line(cable, new LineBasicMaterial({ vertexColors: true, transparent: true })),
    halo('#ffc873', 1.1, [0, 2.24, 0], 0.55),
  );
  const retval = new Group();
  retval.add(hanging, pool('#ffb765', 4.2, [0, 0.013, 0], 0.4));
  retval.position.set(x, 0, z);
  retval.userData = { hanging };
  return retval;
}

// --- The whole room ---

export function planRoom(count) {
  const columns = Math.max(3, Math.ceil(Math.sqrt(count * 1.4)));
  const rows = Math.max(2, Math.ceil(count / columns));
  const width = columns * CELL.x + 2 * EDGE;
  const retval = {
    columns,
    rows,
    width,
    height: WALL,
    depth: STRIP + rows * CELL.z + 0.25,
    seats: Array.from({ length: columns * rows }, (_, i) => ({ x: EDGE + (i % columns + 0.5) * CELL.x, z: STRIP + 0.7 + Math.floor(i / columns) * CELL.z })),
    // People walk between the rows, along the z that these give, and between the desks.
    aisles: Array.from({ length: rows }, (_, row) => STRIP + row * CELL.z - 0.1),
    // Your way out is the gap in the glass.
    you: { x: 1.75, z: 0.75, yaw: 0.5, exits: [OFFICE.width - 0.6] },
    door: { x: width - 0.95, z: 0.3 },
    lobby: { x: width - EDGE - CELL.x + 0.65, z: STRIP - 0.75 },
  };
  return retval;
}

export function buildRoom(plan) {
  const { width, depth } = plan;
  const roll = dice('loft');
  const retval = new Group();

  const floor = surface(floorTexture, width, depth, 2.4, { roughness: 0.5, tint: '#c9b6b4' });
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(width / 2, 0, depth / 2);
  const lounge = { left: OFFICE.width + 0.5, right: width - 1.7 };
  lounge.middle = (lounge.left + lounge.right) / 2;
  const isWide = lounge.right - lounge.left > 4;

  const back = buildWall(0, width, [{ center: 1.85, width: 2.6 }]);
  const span = depth - OFFICE.depth - 0.6;
  const count = Math.max(1, Math.round(span / 3));
  const left = buildWall(-depth, depth, [
    { center: -1.35, width: 1.9 },
    ...Array.from({ length: count }, (_, i) => ({ center: -(OFFICE.depth + 0.35 + (i + 0.5) * span / count), width: Math.min(2.6, span / count - 0.6) })),
  ]);
  left.rotation.y = Math.PI / 2;

  const sofaWidth = isWide ? 2 : 1.6;
  const parts = [
    box('#3a2418', [width + 0.14, 0.2, depth + 0.14], [width / 2 - 0.07 + 0.07, -0.105, depth / 2], { radius: 0.02 }),
    ...sofa(lounge.middle, 0.62, sofaWidth),
    box(OAK, [0.9, 0.05, 0.5], [lounge.middle, 0.3, 1.5], { radius: 0.02 }),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => rod(IRON, [0.015, 0.015, 0.28], [lounge.middle + x * 0.38, 0.14, 1.5 + z * 0.18]))),
    ...[0, 1].map((i) => box(BOOKS[i + 1], [0.26, 0.03, 0.19], [lounge.middle - 0.2, 0.34 + i * 0.03, 1.5], { turn: [0, i * 0.4, 0] })),
    ...plant(lounge.middle - sofaWidth / 2 - 0.4, 0.4, 1.25, roll),
    ...door(plan.door.x),
    ...plant(0.45, OFFICE.depth - 0.5, 1.35, roll),
    ...plant(width - 0.4, STRIP - 0.2, 1.4, roll),
    ...(isWide ? [...bookshelf(lounge.left + 0.5, 0.22, 1.1, roll), ...coffeeBar(lounge.right - 0.7, 0.32)] : []),
  ];

  // Your office: glass on the two sides that face the floor, with a gap for a door.
  const panes = [];
  const post = (x, z) => parts.push(box(IRON, [0.07, 2.3, 0.07], [x, 1.15, z], { radius: 0.01 }));
  const wall = (x1, z1, x2, z2) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const turn = [0, Math.atan2(-(z2 - z1), x2 - x1), 0];
    const middle = [(x1 + x2) / 2, 0, (z1 + z2) / 2];
    for (const [y, thick] of [[0.05, 0.1], [2.28, 0.06]]) parts.push(box(IRON, [length, thick, 0.06], [middle[0], y, middle[2]], { turn, radius: 0.01 }));
    parts.push(box(IRON, [length, 0.03, 0.04], [middle[0], 0.9, middle[2]], { turn, radius: 0.01 }));
    const pane = new Mesh(new PlaneGeometry(length, 2.2), glass);
    pane.position.set(middle[0], 1.15, middle[2]);
    pane.rotation.y = turn[1];
    panes.push(pane);
    post(x1, z1);
    post(x2, z2);
  };
  wall(0.05, OFFICE.depth, OFFICE.width - 1.2, OFFICE.depth);
  wall(OFFICE.width, OFFICE.depth, OFFICE.width, 0.05);
  parts.push(box(IRON, [1.2, 0.06, 0.06], [OFFICE.width - 0.6, 2.28, OFFICE.depth], { radius: 0.01 }));

  const furniture = new Mesh(join(parts), solid);
  furniture.castShadow = true;
  furniture.receiveShadow = true;

  const desk = buildDesk('you', { isYours: true });
  desk.position.set(plan.you.x, 0, plan.you.z);
  desk.rotation.y = plan.you.yaw;

  // In line with the desks, so that from the camera each lamp hangs between the faces behind it and covers none.
  const lamps = plan.seats
    .filter((seat, i) => (i % plan.columns + Math.floor(i / plan.columns)) % 2 === 0)
    .map(({ x, z }) => buildLamp(x, z + 0.9));
  retval.userData.lamps = lamps;

  // Over the sofa, but clear of the bookshelf.
  const sign = lounge.middle + (isWide ? 0.45 : 0);
  const neon = buildNeon(SIGN);
  neon.position.set(sign, 2.62, 0.02);
  const neonLight = new PointLight('#ff6a8a', 9, 7, 1.8);
  neonLight.position.set(sign, 2, 0.9);
  const officeLight = new PointLight('#ffc27a', 7, 5, 1.8);
  officeLight.position.set(1.9, 2.1, 1.3);

  retval.add(
    floor, back, left, furniture, ...panes, desk, ...lamps, neon, neonLight, officeLight,
    pool('#ff5f7f', 5.5, [lounge.middle, 0.011, 1.4], 0.3),
    pool('#ffb765', 4.5, [1.9, 0.011, 1.4], 0.35),
  );
  return retval;
}

export function discard(group) {
  group.removeFromParent();
  group.traverse((item) => item.geometry?.dispose());
}
