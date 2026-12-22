// The pixel office: the room in the picture of wickedapp/openclaw-office, built anew in code. Its people are in cast.js.
// Both follow that picture closely, so here is its license:
//
// MIT License
//
// Copyright (c) 2025 WickedApp
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
import {
  AdditiveBlending, CatmullRomCurve3, ConeGeometry, DepthTexture, DoubleSide, Group, HalfFloatType, Mesh,
  MeshBasicMaterial, MeshToonMaterial, NearestFilter, PlaneGeometry, ShaderMaterial, SphereGeometry, TubeGeometry,
  Vector2, Vector3, WebGLRenderTarget,
} from './three.module.js';
import { lookOf } from './cast.js';
import { YOU } from './chains.js';
import { ball, box, dice, join, part, pick, rod } from './kit.js';
import { styleName } from './look.js';
import { buildNeon, CELL, halo, pool, shining, solid, tones } from './room.js';
import { panes, style } from './styles.js';

const WALL = 3.6;
const STRIP = 3.9;
const ROW = 3.8;
const TEXELS = 32;
const SIDES = [-1, 1];
const INK = '#140b10';

export const OVERVIEW = { azimuth: 0, elevation: 0.55 };

// --- Surfaces ---

// A texture in its own size, as often as it takes. It starts at some point along the wall.
function surface(texture, width, height, { start = 0, material = new MeshToonMaterial({ map: texture, gradientMap: tones }) } = {}) {
  const geometry = new PlaneGeometry(width, height);
  const { uv } = geometry.attributes;
  const { image } = texture;
  const [across, along] = [width * TEXELS / image.width, height * TEXELS / image.height];
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, start * TEXELS / image.width + uv.getX(i) * across, uv.getY(i) * along);
  const retval = new Mesh(geometry, material);
  retval.receiveShadow = true;
  return retval;
}

// A picture that shines by itself.
function picture(texture, width, height, [x, y, z]) {
  const retval = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture }));
  retval.position.set(x, y, z);
  return retval;
}

// --- Furniture ---

function plant(x, z, size, pot, roll, isTall = false) {
  const rim = 0.3 * size;
  const retval = [
    rod(pot, [0.17 * size, 0.12 * size, rim], [x, rim / 2, z]),
    rod(pot, [0.19 * size, 0.19 * size, 0.07 * size], [x, rim, z]),
    rod('#3b2220', [0.15 * size, 0.15 * size, 0.02], [x, rim + 0.036 * size, z]),
  ];
  const count = isTall ? 20 : 13;
  for (let i = 0; i < count; i += 1) {
    const share = i / count;
    const around = i * 2.4;
    const lift = isTall ? share * 0.75 * size : 0;
    // Those at the front stand up more, or they would hang over the pot.
    const lean = ((isTall ? 1.25 - share * 0.95 : 1 - share * 0.9) + roll() * 0.2) * (1 - Math.max(0, Math.cos(around)) * 0.6);
    const length = (isTall ? 0.42 - share * 0.12 : 0.5 + share * 0.16) * size;
    retval.push(part(
      new SphereGeometry(0.5, 7, 6).translate(0, 0.5, 0), pick(style.leaves, roll), [x, rim + lift, z], [lean, around, 0, 'YXZ'],
      [(isTall ? 0.17 : 0.13) * size, length, 0.04],
    ));
  }
  if (isTall) retval.push(rod('#5d4a2c', [0.02, 0.03, 0.8 * size], [x, rim + 0.4 * size, z]));
  return retval;
}

const timber = (size, position, turn) => {
  const retval = box(style.timber, size, position, { radius: 0.02, turn });
  return retval;
};

function furnish(parts, ...others) {
  const furniture = new Mesh(join(parts), solid);
  furniture.castShadow = true;
  furniture.receiveShadow = true;
  const retval = new Group();
  retval.add(furniture, ...others);
  return retval;
}

function whiteboard() {
  const [width, height] = [1.85, 1.08];
  const retval = furnish([
    box('#8d90a0', [width + 0.12, height + 0.12, 0.05], [0, 1.32, 0], { radius: 0.01 }),
    ...SIDES.flatMap((side) => [
      box('#8d90a0', [0.07, 1.3, 0.05], [side * (width / 2 + 0.08), 0.75, 0], { radius: 0.01 }),
      box('#5a5d6c', [0.09, 0.08, 0.5], [side * (width / 2 + 0.08), 0.08, 0], { radius: 0.02 }),
    ]),
    box('#8d90a0', [width + 0.16, 0.05, 0.1], [0, 0.7, 0.03], { radius: 0.01 }),
    box('#3a4468', [0.2, 0.05, 0.05], [-0.2, 0.75, 0.05]),
  ], picture(style.board(), width, height, [0, 1.32, 0.03]));
  return retval;
}

// The same plan, in the air over a projector.
function hologram() {
  const air = { transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide };
  const plan = new Mesh(new PlaneGeometry(1.85, 1.08), new MeshBasicMaterial({ map: style.board(), ...air }));
  plan.position.set(0, 1.5, 0);
  const beam = new Mesh(new ConeGeometry(0.9, 0.75, 4, 1, true), new MeshBasicMaterial({ color: style.light, opacity: 0.12, ...air }));
  beam.rotation.set(Math.PI, Math.PI / 4, 0);
  beam.scale.z = 0.2;
  beam.position.set(0, 0.6, 0);
  const retval = furnish([
    rod('#2b2548', [0.3, 0.36, 0.16], [0, 0.08, 0]),
    rod(style.light, [0.24, 0.24, 0.02], [0, 0.17, 0]),
  ], beam, plan);
  return retval;
}

function rack(x) {
  const cabinet = box('#3f3d4b', [0.94, 1.96, 0.7], [0, 0.98, 0], { radius: 0.02 });
  const retval = furnish([cabinet], picture(style.rack(), 0.8, 1.76, [0, 1, 0.352]));
  retval.position.set(x, 0, 0.5);
  return retval;
}

function cabinet(x) {
  const retval = [
    box('#8f9dad', [0.5, 1.36, 0.55], [x, 0.68, 0.36], { radius: 0.01 }),
    ...[0, 1, 2, 3].flatMap((drawer) => [
      box('#a9b6c4', [0.44, 0.29, 0.02], [x, 0.2 + drawer * 0.33, 0.64], { radius: 0.005 }),
      box('#56657a', [0.16, 0.03, 0.02], [x, 0.26 + drawer * 0.33, 0.655], { radius: 0.005 }),
    ]),
  ];
  return retval;
}

function waterCooler(x) {
  const retval = [
    box('#eef2f5', [0.36, 1, 0.36], [x, 0.5, 0.36], { radius: 0.02 }),
    box('#8796a6', [0.24, 0.2, 0.02], [x, 0.78, 0.54], { radius: 0.005 }),
    box('#d8605a', [0.05, 0.05, 0.03], [x - 0.06, 0.82, 0.555]),
    box('#4a8fd8', [0.05, 0.05, 0.03], [x + 0.06, 0.82, 0.555]),
    rod('#8cc6ec', [0.15, 0.15, 0.34], [x, 1.24, 0.36]),
    rod('#b5def5', [0.06, 0.15, 0.08], [x, 1.04, 0.36]),
  ];
  return retval;
}

function sideboard(x, width) {
  const doors = Math.round(width / 0.5);
  const books = ['#c8a06a', '#7d93a8', '#e8973a', '#5f6874', '#b9bec6'];
  const retval = [
    box('#efefec', [width, 0.52, 0.42], [x, 0.4, 0.34], { radius: 0.01 }),
    box('#d9bd94', [width + 0.06, 0.05, 0.46], [x, 0.68, 0.34], { radius: 0.01 }),
    ...SIDES.map((side) => box('#d9bd94', [0.05, 0.16, 0.36], [x + side * (width / 2 - 0.12), 0.08, 0.34])),
    ...Array.from({ length: doors }, (_, i) => box('#fafaf8', [width / doors - 0.05, 0.44, 0.02], [x + ((i + 0.5) / doors - 0.5) * width, 0.4, 0.555], { radius: 0.005 })),
    ...books.map((color, i) => box(color, [0.05, 0.24 + (i % 3) * 0.03, 0.18], [x - width / 2 + 0.15 + i * 0.06, 0.83 + (i % 3) * 0.015, 0.34], { radius: 0.004 })),
    rod('#ffffff', [0.06, 0.09, 0.2], [x + width / 2 - 0.25, 0.8, 0.34]),
    ...[-0.4, 0, 0.45].map((lean) => rod(style.leaves[1], [0.02, 0.012, 0.34], [x + width / 2 - 0.25 - lean * 0.15, 1.04, 0.34], [0, 0, lean])),
  ];
  return retval;
}

// A window in the wall at the back, as wide as the space between two posts allows.
function backWindow([left, right]) {
  const [width, height, x, y] = [right - left - 0.8, 1.9, (left + right) / 2, 2.1];
  const count = Math.max(1, Math.round(width / 1.1));
  const map = style.window.view();
  const view = surface(map, width, height, { start: left, material: new MeshBasicMaterial({ map }) });
  view.position.set(x, y, 0.02);
  const retval = {
    parts: [
      ...Array.from({ length: count + 1 }, (_, i) => timber([0.08, height + 0.08, 0.08], [x + (i / count - 0.5) * width, y, 0.05])),
      ...SIDES.map((side) => timber([width + 0.16, 0.08, 0.1], [x, y + side * height / 2, 0.05])),
    ],
    view,
  };
  return retval;
}

// --- Lamps ---

const cord = (x, drop) => {
  const retval = rod(INK, [0.018, 0.018, drop], [x, WALL - drop / 2, 0.5]);
  return retval;
};

// Bare bulbs on long cords.
function bulbs(x, drops) {
  const retval = {
    parts: drops.flatMap(([dx, drop]) => [cord(x + dx, drop), rod('#4a3f3c', [0.045, 0.05, 0.12], [x + dx, WALL - drop - 0.04, 0.5])]),
    lights: drops.flatMap(([dx, drop]) => [
      ball('#ffdf80', 0.1, [x + dx, WALL - drop - 0.2, 0.5], [1, 1.25, 1]),
      ball('#fffbe0', 0.05, [x + dx, WALL - drop - 0.2, 0.58], [1, 1.5, 1]),
    ]),
    others: drops.flatMap(([dx, drop]) => [
      halo('#ffb04a', 0.9, [x + dx, WALL - drop - 0.2, 0.62], 0.55),
      halo('#ff8a3c', 2, [x + dx, WALL - drop - 0.2, 0.05], 0.3),
    ]),
  };
  return retval;
}

// Light in a long box, on two cords.
function bar(x, drop, size, color, glow) {
  const retval = {
    parts: SIDES.map((side) => cord(x + side * size[0] * 0.4, drop)),
    lights: [box(color, size, [x, WALL - drop, 0.5])],
    others: SIDES.map((side) => halo(glow, 2.4, [x + side * size[0] * 0.3, WALL - drop, 0.1], 0.35)),
  };
  return retval;
}

function globes(x, drops) {
  const retval = {
    parts: drops.map(([dx, drop]) => cord(x + dx, drop)),
    lights: drops.map(([dx, drop]) => ball('#ffffff', 0.16, [x + dx, WALL - drop - 0.14, 0.5])),
  };
  return retval;
}

// --- Desks ---

const TOP = 0.54;

// The place of a part of something on the desk that is turned: dx to its right, y above the desk and dz to its front.
function onDesk([x, z, yaw], dx, y, dz) {
  const [sine, cosine] = [Math.sin(yaw), Math.cos(yaw)];
  const retval = [x + dx * cosine + dz * sine, TOP + y, z - dx * sine + dz * cosine];
  return retval;
}

function monitor(...spot) {
  const turn = [0, spot[2], 0];
  const retval = [
    box('#3b3947', [0.58, 0.37, 0.045], onDesk(spot, 0, 0.33, 0), { radius: 0.012, turn }),
    box('#5b5966', [0.58, 0.02, 0.05], onDesk(spot, 0, 0.52, 0), { radius: 0.008, turn }),
    box('#2b2a36', [0.07, 0.26, 0.05], onDesk(spot, 0, 0.14, 0.045), { radius: 0.01, turn }),
    box('#2b2a36', [0.28, 0.025, 0.18], onDesk(spot, 0, 0.012, 0.04), { radius: 0.01, turn }),
  ];
  return retval;
}

const keyboard = () => {
  const retval = [
    box('#2f2d39', [0.4, 0.025, 0.15], [0, TOP + 0.012, 0.42]),
    box('#4b4956', [0.36, 0.01, 0.11], [0, TOP + 0.026, 0.42]),
    box('#2f2d39', [0.06, 0.03, 0.09], [0.28, TOP + 0.015, 0.42]),
  ];
  return retval;
};

// A pile of paper with lines of text on the top sheet.
function papers(x, z, count, yaw = 0) {
  const turn = [0, yaw, 0];
  const sheets = Array.from({ length: count }, (_, i) => {
    const place = [x + (i % 3) * 0.007, TOP + 0.011 + i * 0.022, z];
    const sheet = box(i % 2 ? '#c4c5d0' : '#f3f4f6', [0.21, 0.022, 0.27], place, { radius: 0.003, turn });
    return sheet;
  });
  const lines = [-0.08, -0.03, 0.02, 0.07].map((dz, i) => {
    const [length, dx] = i % 2 ? [0.1, -0.02] : [0.14, 0];
    const line = box('#7d8092', [length, 0.004, 0.016], onDesk([x, z, yaw], dx, count * 0.022, dz), { radius: 0.002, turn });
    return line;
  });
  const retval = [...sheets, ...lines];
  return retval;
}

function laptop() {
  const retval = [
    box('#8b8d9c', [0.42, 0.016, 0.26], [0, TOP + 0.008, 0.47], { radius: 0.006 }),
    box('#a3a5b4', [0.42, 0.26, 0.016], [0, TOP + 0.13, 0.63], { radius: 0.006, turn: [0.2, 0, 0] }),
  ];
  return retval;
}

// The sign on its lid.
const sign = () => {
  const retval = box('#f4f6ff', [0.05, 0.05, 0.02], [0, TOP + 0.14, 0.64], { turn: [0.2, 0, 0] });
  return retval;
};

const book = (color, x, z, yaw) => {
  const turn = [0, yaw, 0];
  const retval = [
    box('#f1e9dc', [0.18, 0.04, 0.24], [x, TOP + 0.022, z], { turn }),
    box(color, [0.19, 0.012, 0.25], [x, TOP + 0.048, z], { turn }),
  ];
  return retval;
};

// What each of the seven has on the desk, and what shines there for as long as they are awake.
const THINGS = {
  laptop: () => {
    const retval = {
      parts: [
        ...laptop(), ...book('#c8403c', -0.5, 0.44, 0.5), ...papers(-0.44, 0.75, 1, 0.3), ...papers(0.42, 0.55, 1, -0.2),
        ...papers(0.6, 0.6, 1, -0.4), box('#e0b03a', [0.16, 0.016, 0.024], [0.3, TOP + 0.01, 0.8], { turn: [0, -0.9, 0] }),
      ],
      lights: [sign()],
    };
    return retval;
  },
  papers: () => {
    const pens = ['#3a5fa8', '#c8403c', '#e0b03a'];
    const retval = {
      parts: [
        ...papers(-0.52, 0.52, 9), ...papers(0.54, 0.48, 12), ...papers(0.04, 0.5, 1), ...papers(0.28, 0.6, 2, -0.15),
        box('#8d8494', [0.08, 0.1, 0.08], [-0.3, TOP + 0.05, 0.66]),
        ...pens.map((color, i) => rod(color, [0.01, 0.01, 0.12], [-0.325 + i * 0.025, TOP + 0.13, 0.66], [0, 0, 0.2 - i * 0.2])),
      ],
      lights: [],
    };
    return retval;
  },
  bolt: () => {
    const spot = [0.4, 0.62, 0.45];
    const bar = (dx, y, size, tilt) => box('#ffd61f', size, onDesk(spot, dx, y, 0.026), { turn: [0, spot[2], tilt, 'YXZ'] });
    const retval = {
      parts: [...monitor(...spot), ...keyboard()],
      lights: [
        bar(0.17, 0.42, [0.045, 0.1, 0.012], -0.5), bar(0.16, 0.37, [0.1, 0.03, 0.012], 0.2),
        bar(0.145, 0.32, [0.045, 0.1, 0.012], -0.5),
      ],
    };
    return retval;
  },
  code: () => {
    const retval = {
      parts: [
        ...monitor(-0.45, 0.64, -0.35), ...monitor(0.45, 0.64, 0.35), ...keyboard(),
        box('#f4f1ea', [0.08, 0.11, 0.08], [0.05, TOP + 0.055, 0.78]),
        box('#b5622c', [0.082, 0.05, 0.082], [0.05, TOP + 0.04, 0.78]),
      ],
      lights: SIDES.map((side) => box('#7fe06a', [0.03, 0.015, 0.02], [side * 0.65, TOP + 0.18, 0.59], { turn: [0, side * 0.35, 0] })),
    };
    return retval;
  },
  watch: () => {
    const turn = [0, 0.3, 0];
    const retval = {
      parts: [
        ...monitor(-0.45, 0.64, -0.4), ...keyboard(),
        box('#20222c', [0.09, 0.012, 0.17], [0.42, TOP + 0.008, 0.55], { turn }),
        box('#7fb0c8', [0.07, 0.006, 0.13], [0.42, TOP + 0.016, 0.55], { turn }),
      ],
      lights: [box('#ff4a4a', [0.03, 0.02, 0.02], [0.4, 0.42, 0.915]), box('#59f0a8', [0.03, 0.02, 0.02], [0.48, 0.42, 0.915])],
    };
    return retval;
  },
  plan: () => {
    const chart = [
      [-0.12, -0.07, '#6b9be0'], [-0.12, 0.07, '#d8605a'], [0.03, 0, '#e0a83c'], [0.15, -0.07, '#5a5e74'], [0.15, 0.07, '#4a9a6a'],
    ];
    const retval = {
      parts: [
        ...laptop(), box('#eef3f7', [0.46, 0.008, 0.28], [-0.42, TOP + 0.005, 0.78], { radius: 0.003, turn: [0, 0.12, 0] }),
        ...chart.map(([dx, dz, color]) => box(color, [0.07, 0.01, 0.05], [-0.42 + dx, TOP + 0.01, 0.78 + dz], { radius: 0.003 })),
        rod('#3c9d92', [0.045, 0.04, 0.1], [0.44, TOP + 0.05, 0.5]), ...book('#3a5fa8', 0.5, 0.74, -0.3),
      ],
      lights: [sign()],
    };
    return retval;
  },
  boss: () => {
    const retval = { parts: [...monitor(-0.6, 0.6, -0.5), ...papers(0.02, 0.62, 1), ...papers(0.6, 0.52, 3)], lights: [] };
    return retval;
  },
};

export function buildDesk(seed) {
  const kind = lookOf(seed).desk;
  const isBoss = kind === 'boss';
  const { top, edge, front, panel, handle, chair } = style.desks[kind] ?? style.desks.other;
  const width = isBoss ? 1.9 : 1.44;
  const pillar = isBoss ? 0.46 : 0.38;
  const away = width / 2 - pillar / 2 - 0.03;
  const { parts, lights } = THINGS[kind]();
  if (style.neon) lights.push(box(pick(style.neon, dice(seed)), [width - 0.04, 0.025, 0.012], [0, TOP - 0.03, 0.968]));
  parts.push(
    box(top, [width, 0.05, 0.74], [0, TOP - 0.025, 0.58], { radius: 0.012 }),
    box(edge, [width, 0.05, 0.02], [0, TOP - 0.03, 0.955], { radius: 0.004 }),
    ...SIDES.flatMap((side) => [
      box(front, [pillar, TOP - 0.05, 0.6], [side * away, TOP / 2 - 0.025, 0.6], { radius: 0.008 }),
      ...(isBoss ? [0.24] : [0.13, 0.355]).flatMap((y) => [
        box(panel, [pillar - 0.09, isBoss ? 0.34 : 0.19, 0.014], [side * away, y, 0.902], { radius: 0.004 }),
        box(handle, [isBoss ? pillar - 0.09 : 0.1, 0.022, 0.02], [side * away, isBoss ? 0.075 : y + 0.02, 0.912], { radius: 0.004 }),
      ]),
    ]),
    // The chair.
    box(chair, [0.46, 0.08, 0.42], [0, 0.29, -0.01], { radius: 0.036 }),
    rod('#2f2c38', [0.03, 0.03, 0.2], [0, 0.17, 0]),
    ...[0, 1.257, 2.514, 3.771, 5.028].map((yaw) => (
      box('#2f2c38', [0.05, 0.04, 0.26], [Math.sin(yaw) * 0.13, 0.06, Math.cos(yaw) * 0.13], { turn: [0, yaw, 0] })
    )),
  );
  if (isBoss) {
    parts.push(
      box(front, [width - 2 * pillar - 0.06, 0.42, 0.03], [0, 0.28, 0.87], { radius: 0.006 }),
      box(panel, [width - 2 * pillar - 0.2, 0.28, 0.014], [0, 0.28, 0.885], { radius: 0.004 }),
      box(handle, [width - 2 * pillar - 0.2, 0.022, 0.02], [0, 0.145, 0.89], { radius: 0.004 }),
      box(chair, [0.62, 1.05, 0.12], [0, 0.86, -0.3], { radius: 0.05, turn: [-0.08, 0, 0] }),
      ...SIDES.map((side) => box(chair, [0.14, 0.86, 0.26], [side * 0.36, 0.94, -0.23], { radius: 0.06 })),
    );
  } else {
    parts.push(box(chair, [0.5, 0.56, 0.09], [0, 0.64, -0.26], { radius: 0.045, turn: [-0.08, 0, 0] }));
  }
  const lamp = new Group();
  if (lights.length) lamp.add(new Mesh(join(lights), shining));
  const spill = pool(style.light, 3, [0, 0.014, 0.6], 0.3, style.blending);
  const shade = new MeshBasicMaterial({ color: style.shade, transparent: true, opacity: 0.4, depthWrite: false });
  const patch = new Mesh(new PlaneGeometry(width + 0.16, 1.2), shade);
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(0, 0.01, 0.5);
  const letter = new Mesh(join([
    box('#fffaf0', [0.24, 0.02, 0.17], [0.16, TOP + 0.05, 0.74], { radius: 0.004, turn: [0, 0.35, 0] }),
    box('#d8434a', [0.06, 0.02, 0.06], [0.16, TOP + 0.06, 0.74], { radius: 0.004, turn: [0, 1.1, 0] }),
  ]), solid);
  letter.visible = false;
  const retval = furnish(parts, patch, lamp, spill, letter);
  retval.userData = { lamp, spill, letter };
  return retval;
}

// --- What each style has beside your desk ---

const middleOf = ([left, right]) => (left + right) / 2;

// The board stands between two posts, which are close together in a small room.
function placed(board, [, right]) {
  board.scale.setScalar(Math.min(1, right / 2.4));
  board.position.set(right - 1.35 * board.scale.x, 0, 0.55);
  return board;
}

// Each gets the space on the left and on the right, from post to post. It gives groups of parts to join to one mesh, of
// lights to join to another, and of others that are meshes already.
const DECOR = {
  cozy: (left, right) => {
    const lamps = [
      bulbs(middleOf(left), [[-0.7, 0.55], [-0.05, 1.05], [0.3, 0.45], [0.75, 0.6]]),
      bulbs(middleOf(right), [[-0.6, 0.5], [0, 0.75], [0.6, 0.48]]),
    ];
    const braces = [[left[0], 1], [left[1], -1], [left[1], 1], [right[0], -1], [right[0], 1], [right[1], -1]].map(([x, side]) => (
      timber([0.16, 0.85, 0.12], [x + side * 0.36, WALL - 0.5, 0.1], [0, 0, side * -0.8])
    ));
    const retval = [...lamps, { parts: braces, others: [placed(whiteboard(), left), rack(right[1] - 0.83)] }];
    return retval;
  },
  cyberpunk: (left, right) => {
    const [cyan, pink] = style.neon;
    const width = right[1] + 0.12;
    const night = backWindow(left);
    const count = Math.round(width / 0.62);
    const strips = Array.from({ length: count }, (_, i) => box(style.neon[i % 2], [width / count - 0.08, 0.05, 0.02], [(i + 0.5) * width / count, WALL - 0.2, 0.22]));
    const edges = [...left, ...right].map((x, i) => box(style.neon[(i + 1) % 2], [0.04, 2.9, 0.02], [x, 1.7, 0.19]));
    // From the post to the racks, with some slack.
    const cables = [[3.2, 2.4, 0.7], [3, 2.1, 0.95]].map(([high, low, end]) => {
      const reach = right[1] - end - right[0];
      const points = [[0, high], [0.4, low], [0.8, low + 0.2], [1, 1.9]].map(([share, y]) => new Vector3(right[0] + share * reach, y, 0.16));
      const cable = part(new TubeGeometry(new CatmullRomCurve3(points), 20, 0.03, 5), '#0b0818');
      return cable;
    });
    const retval = [
      bar(middleOf(left), 0.6, [1.2, 0.07, 0.07], '#ffd9ec', pink), bar(middleOf(right), 0.6, [1.2, 0.07, 0.07], '#dcfaff', cyan),
      {
        parts: [...night.parts, ...cables],
        lights: [...strips, ...edges],
        others: [
          night.view, placed(hologram(), left), rack(right[1] - 0.83), ...(right[1] - right[0] > 2.6 ? [rack(right[1] - 1.8)] : []),
          pool('#7a3ff0', 9, [left[1], 0.006, 5], 0.3), pool(cyan, 9, [right[1] - 1, 0.007, 7], 0.16),
        ],
      },
    ];
    return retval;
  },
  minimalist: (left, right) => {
    const windows = [left, right].map(backWindow);
    const retval = [
      ...[left, right].map((bay) => globes(middleOf(bay), [[-0.45, 0.35], [0, 0.65], [0.4, 0.45]])),
      {
        parts: [...windows.flatMap(({ parts }) => parts), ...sideboard(middleOf(right) + 0.2, Math.min(1.6, right[1] - right[0] - 0.7))],
        others: windows.map(({ view }) => view),
      },
    ];
    return retval;
  },
  corporate: (left, right) => {
    const space = right[1] - right[0] - 0.4;
    const count = Math.min(4, Math.floor((space - 0.45) / 0.54));
    const posters = style.posters.slice(0, Math.floor(space / 0.9)).map((paint, i, { length }) => (
      picture(paint(), 0.7, 0.9, [middleOf(right) + (i + 0.5 - length / 2) * 0.95, 2.25, 0.05])
    ));
    const retval = [
      ...[left, right].map((bay) => bar(middleOf(bay), 0.4, [Math.min(1.8, bay[1] - bay[0] - 0.4), 0.08, 0.4], '#ffffff', '#ffffff')),
      {
        parts: [
          box('#46628e', [right[1], 0.95, 0.03], [right[1] / 2, 0.475, 0.015], { radius: 0 }),
          ...posters.map(({ position: { x, y } }) => box('#34496b', [0.78, 0.98, 0.04], [x, y, 0.025], { radius: 0.005 })),
          ...Array.from({ length: count }, (_, i) => cabinet(right[1] - 0.45 - i * 0.54)).flat(),
          ...waterCooler(right[1] - 0.45 - count * 0.54),
        ],
        others: [placed(whiteboard(), left), ...posters],
      },
    ];
    return retval;
  },
};

// --- The whole room ---

// As many desks side by side as make them the largest on the screen, in a room just wide enough to fill it.
export function planRoom(count, aspect) {
  const { elevation } = OVERVIEW;
  const top = WALL - 0.3;
  const rowsOf = (columns) => Math.max(1, Math.ceil(count / columns));
  const frontOf = (rows) => STRIP + rows * ROW - 1.5;
  const tallOf = (rows) => frontOf(rows) * Math.sin(elevation) + top * Math.cos(elevation);
  const scaleOf = (columns) => Math.min(1 / tallOf(rowsOf(columns)), aspect / (columns * CELL.x + 1));
  const choices = Array.from({ length: Math.max(1, count - 2) }, (_, i) => i + 3);
  const columns = choices.reduce((best, next) => (scaleOf(next) > scaleOf(best) ? next : best));
  const rows = rowsOf(columns);
  const front = frontOf(rows);
  // What is further away looks smaller, so a deep room has to be wider at the back.
  const width = Math.max(columns * CELL.x + 1.8, aspect * (tallOf(rows) + front * 0.15 - 0.5));
  const gap = Math.min((width - 1.8) / columns, 2.8);
  const edge = (columns - 1) / 2 * gap;
  const retval = {
    columns,
    rows,
    width,
    depth: STRIP + rows * ROW,
    seats: Array.from({ length: columns * rows }, (_, i) => {
      const seat = { x: width / 2 - edge + (i % columns) * gap, z: STRIP + 0.7 + Math.floor(i / columns) * ROW };
      return seat;
    }),
    aisles: Array.from({ length: rows }, (_, row) => STRIP + row * ROW - 0.1),
    // Your desk is wider than the others.
    you: { x: width / 2, z: 0.85, yaw: 0, exits: SIDES.map((side) => width / 2 + side * 1.25) },
    door: { x: width - 0.4, z: STRIP },
    lobby: { x: width - 2.4, z: STRIP - 1.2 },
    // What the camera has to show.
    corners: [[width / 2, top, 0], ...SIDES.map((side) => [width / 2 + side * (edge + 1), 0, front])],
  };
  return retval;
}

// Kept for the next room: a resize builds many, and the glow of the sign takes longer to paint than all the rest to build.
let neon;

export function buildRoom(plan) {
  const { width, depth } = plan;
  const middle = width / 2;
  const far = depth + 5;
  const roll = dice('pixel office');
  const retval = new Group();

  const floor = surface(style.floor(), width, far);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(middle, 0, far / 2);
  const back = surface(style.wall(), width, WALL);
  back.position.set(middle, WALL / 2, 0);
  const roof = surface((style.ceiling ?? style.floor)(), width + 4, 4);
  roof.material.color.set(style.roof);
  roof.position.set(middle, WALL + 2, 0.08);

  // The window on the left, and its light on the floor.
  const [windowWidth, windowHeight, windowZ] = [2.2, 2, 2.3];
  const { color = '#ffffff', view } = style.window;
  const pane = new Mesh(new PlaneGeometry(windowWidth, windowHeight), new MeshBasicMaterial({ color, map: view?.() ?? null }));
  pane.rotation.y = Math.PI / 2;
  pane.position.set(0.03, 1.8, windowZ);
  const shine = new MeshBasicMaterial({ map: panes(), color: style.sunlight, transparent: true, depthWrite: false });
  const sunlight = new Mesh(new PlaneGeometry(2.6, 2.2), shine);
  sunlight.rotation.x = -Math.PI / 2;
  sunlight.position.set(1.8, 0.008, 3);

  const walls = new Mesh(join([-0.06, width + 0.06].flatMap((x, i) => [
    box(style.sides[i], [0.12, WALL, far], [x, WALL / 2, far / 2], { radius: 0.005 }),
    timber([0.3, 0.24, far], [x, WALL + 0.05, far / 2]),
    box(style.skirting, [0.16, 0.18, far], [x, 0.09, far / 2], { radius: 0.01 }),
  ])), solid);

  const posts = [0.12, middle - 2.15, middle + 2.15, width - 0.12];
  const decor = DECOR[styleName](posts.slice(0, 2), posts.slice(2));
  const plants = [
    [middle - 1.7, 0.45, 1.3, 0, true], [middle + 1.7, 0.45, 1.2, 0, true], [middle - 2.55, 0.8, 0.95, 0], [middle + 2.6, 0.75, 1, 1],
    // Small and close to the wall, because the guests of the first desk stand beside it.
    [0.42, STRIP + 1.6, 1, 1, true],
    [width - 0.55, STRIP + 1.1, 1.3, 0, true],
    [middle - 1.9, depth + 0.3, 1.2, 0], [middle + 1.9, depth + 0.25, 1.3, 1],
  ];
  const parts = [
    timber([width, 0.3, 0.22], [middle, WALL - 0.1, 0.1]),
    box(style.skirting, [width, 0.16, 0.05], [middle, 0.08, 0.02], { radius: 0.01 }),
    ...posts.map((x) => timber([0.26, WALL, 0.18], [x, WALL / 2, 0.09])),
    ...[-1, -1 / 3, 1 / 3, 1].map((share) => (
      timber([0.08, windowHeight + 0.1, 0.1], [0.05, 1.8, windowZ + share * windowWidth / 2])
    )),
    ...[-1, 0, 1].map((share) => timber([0.08, 0.1, windowWidth + 0.1], [0.05, 1.8 + share * windowHeight / 2, windowZ])),
    ...plants.filter(([, , , , isTall]) => isTall || !style.hasFewPlants)
      .flatMap(([x, z, size, pot, isTall]) => plant(x, z, size, style.pots[pot], roll, isTall)),
    ...decor.flatMap((group) => group.parts),
  ];

  const desk = buildDesk(YOU);
  desk.position.set(plan.you.x, 0, plan.you.z);
  neon ??= buildNeon(style.sign);
  neon.scale.setScalar(1.2);
  neon.position.set(middle, 2.98, 0.03);
  // None of these lamps goes up when the camera comes near.
  retval.userData.lamps = [];
  retval.add(
    floor, back, roof, walls, pane, sunlight, desk, neon, furnish(parts),
    new Mesh(join(decor.flatMap(({ lights = [] }) => lights)), shining), ...decor.flatMap(({ others = [] }) => others),
  );
  return retval;
}

// --- From a picture to pixels ---

// The picture is drawn small, and the page shows each of its dots as a square. Whatever stands out from what is behind it
// gets a line of ink around it.
export function newPixelPass(renderer) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(1, 1),
  });
  const size = new Vector2();
  const uniforms = {
    colors: { value: target.texture },
    depths: { value: target.depthTexture },
    dot1: { value: new Vector2() },
    near: { value: 0 },
    far: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D colors;
      uniform sampler2D depths;
      uniform vec2 dot1;
      uniform float near;
      uniform float far;
      varying vec2 at;
      float depthAt(vec2 offset) {
        float depth = texture2D(depths, at + offset * dot1).x;
        return depth;
      }
      void main() {
        float here = depthAt(vec2(0.0));
        float distance = near * far / (far - here * (far - near));
        float across = depthAt(vec2(1.0, 0.0)) + depthAt(vec2(-1.0, 0.0)) - 2.0 * here;
        float along = depthAt(vec2(0.0, 1.0)) + depthAt(vec2(0.0, -1.0)) - 2.0 * here;
        float gap = max(across, along) * distance * distance * (far - near) / (near * far);
        gl_FragColor = texture2D(colors, at);
        #include <colorspace_fragment>
        vec3 color = floor(gl_FragColor.rgb * 32.0 + 0.5) / 32.0;
        gl_FragColor.rgb = mix(color, vec3(0.08, 0.04, 0.06), smoothstep(0.05, 0.08, gap));
      }`,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  const retval = (world, camera) => {
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x, size.y);
    uniforms.dot1.value.set(1 / size.x, 1 / size.y);
    uniforms.near.value = camera.near;
    uniforms.far.value = camera.far;
    renderer.setRenderTarget(target);
    renderer.render(world, camera);
    renderer.setRenderTarget(null);
    renderer.render(sheet, camera);
  };
  return retval;
}
