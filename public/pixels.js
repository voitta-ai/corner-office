// The pixel office: the room in the picture of wickedapp/openclaw-office, built anew in code. Its people are in cast.js.
// Both follow that picture closely, so here is its licence:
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
  DepthTexture, Group, HalfFloatType, Mesh, MeshBasicMaterial, MeshToonMaterial, NearestFilter,
  NearestMipmapNearestFilter, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector2, WebGLRenderTarget,
} from './three.module.js';
import { lookOf } from './cast.js';
import { YOU } from './chains.js';
import { ball, box, dice, join, paintTexture, part, pick, rod } from './kit.js';
import { buildNeon, CELL, halo, pool, shining, solid, tones } from './room.js';

const WALL = 3.6;
const STRIP = 3.9;
const ROW = 3.8;
const TEXELS = 32;
const SIDES = [-1, 1];
const INK = '#140b10';
const TIMBER = '#773e2d';
const LEAVES = ['#5f8a3c', '#4c7434', '#79a148', '#3f6230'];
const SIGN = [['VOITTA', '#ff9a2e', '#ffeeb0'], ['-', '#22b8dc', '#ccfafd']];

export const OVERVIEW = { azimuth: 0, elevation: 0.55 };

// --- Surfaces ---

function pixelTexture(width, height, paint) {
  const retval = paintTexture(width, height, paint);
  Object.assign(retval, { magFilter: NearestFilter, minFilter: NearestMipmapNearestFilter, anisotropy: 1 });
  return retval;
}

const brickTexture = pixelTexture(112, 96, (context, width, height) => {
  const roll = dice('pixel brick');
  context.fillStyle = '#462426';
  context.fillRect(0, 0, width, height);
  for (let row = 0; row < height / 6; row += 1) {
    for (let x = (row % 2) * -7; x < width; x += 14) {
      const color = pick(['#653430', '#5e302d', '#6c3933', '#62322d'], roll);
      for (const left of x < 0 ? [x, x + width] : [x]) {
        context.fillStyle = color;
        context.fillRect(left, row * 6, 13, 5);
        context.fillStyle = 'rgba(255, 170, 130, 0.12)';
        context.fillRect(left, row * 6, 13, 1);
        context.fillStyle = 'rgba(30, 5, 15, 0.16)';
        context.fillRect(left, row * 6 + 4, 13, 1);
      }
    }
  }
});

const floorTexture = pixelTexture(90, 192, (context, width, height) => {
  const roll = dice('pixel floor');
  for (let left = 0; left < width; left += 6) {
    let y = -Math.floor(roll() * height);
    const start = y;
    while (y < start + height) {
      const length = Math.min(60 + Math.floor(roll() * 70), start + height - y);
      const color = pick(['#b0623c', '#ac5f3a', '#b4653e'], roll);
      for (const top of [y, y + height]) {
        context.fillStyle = color;
        context.fillRect(left, top, 6, length);
        context.fillStyle = '#935033';
        context.fillRect(left, top, 6, 1);
      }
      for (let i = 0; i < 2; i += 1) {
        const streak = [left + 2 + Math.floor(roll() * 3), y + Math.floor(roll() * length), 1, 8 + Math.floor(roll() * 26)];
        context.fillStyle = roll() < 0.5 ? 'rgba(90, 30, 10, 0.1)' : 'rgba(255, 200, 140, 0.1)';
        for (const shift of [0, height]) context.fillRect(streak[0], streak[1] + shift, streak[2], streak[3]);
      }
      y += length;
    }
    context.fillStyle = '#7d402d';
    context.fillRect(left, 0, 1, height);
  }
});

function surface(texture, width, height) {
  const geometry = new PlaneGeometry(width, height);
  const { uv } = geometry.attributes;
  const { image } = texture;
  const [across, along] = [width * TEXELS / image.width, height * TEXELS / image.height];
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
  const retval = new Mesh(geometry, new MeshToonMaterial({ map: texture, gradientMap: tones }));
  retval.receiveShadow = true;
  return retval;
}

const sunTexture = pixelTexture(26, 22, (context, width, height) => {
  context.fillStyle = 'rgba(255, 255, 255, 0.42)';
  for (let i = 0; i < 6; i += 1) context.fillRect((i % 3) * 9, Math.floor(i / 3) * 12, 8, 10);
});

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
      new SphereGeometry(0.5, 7, 6).translate(0, 0.5, 0), pick(LEAVES, roll), [x, rim + lift, z], [lean, around, 0, 'YXZ'],
      [(isTall ? 0.17 : 0.13) * size, length, 0.04],
    ));
  }
  if (isTall) retval.push(rod('#5d4a2c', [0.02, 0.03, 0.8 * size], [x, rim + 0.4 * size, z]));
  return retval;
}

const timber = (size, position, turn) => {
  const retval = box(TIMBER, size, position, { radius: 0.02, turn });
  return retval;
};

const rackTexture = pixelTexture(38, 84, (context, width, height) => {
  context.fillStyle = '#393840';
  context.fillRect(0, 0, width, height);
  for (let unit = 0; unit < 9; unit += 1) {
    const y = 3 + unit * 7;
    context.fillStyle = '#0a0b18';
    context.fillRect(2, y, 34, 6);
    context.fillStyle = '#292d32';
    context.fillRect(3, y, 32, 5);
    context.fillStyle = '#7fe06a';
    for (let i = 0; i < 5; i += 1) context.fillRect(5 + i * 2, y + 1, 1, 3);
    context.fillStyle = '#d8434a';
    context.fillRect(16, y + 2, 2, 1);
    context.fillStyle = '#4e5358';
    for (let i = 0; i < 4; i += 1) context.fillRect(20 + i * 2, y + 1, 1, 3);
    context.fillStyle = '#8bf07a';
    context.fillRect(30, y + 1, 1, 1);
    context.fillRect(30, y + 3, 1, 1);
    context.fillStyle = '#e0505a';
    context.fillRect(32, y + 1, 1, 1);
    context.fillRect(32, y + 3, 1, 1);
  }
  context.fillStyle = '#0a0b18';
  context.fillRect(2, 67, 34, 14);
  context.fillStyle = '#4e5358';
  for (let i = 0; i < 15; i += 1) context.fillRect(4 + i * 2, 72, 1, 7);
});

const boardTexture = pixelTexture(48, 28, (context, width, height) => {
  const lines = [
    [10, 7, 1, 3], [6, 9, 9, 1], [6, 9, 1, 2], [14, 9, 1, 2], [18, 13, 3, 1], [27, 7, 1, 3], [34, 13, 3, 1],
    [14, 16, 1, 3], [24, 17, 1, 2], [31, 17, 1, 2], [41, 16, 1, 3],
  ];
  const notes = [
    [7, 4, 7, 3, '#7fb0ea'], [3, 11, 6, 5, '#d8605a'], [12, 11, 6, 5, '#6f7284'], [21, 10, 13, 7, '#6f7284'],
    [22, 2, 11, 5, '#6f7284'], [37, 5, 9, 11, '#e0a83c'], [9, 19, 9, 6, '#6f7284'], [21, 19, 6, 7, '#e0a83c'],
    [29, 19, 5, 5, '#4a9a6a'], [37, 19, 7, 6, '#6f7284'],
  ];
  context.fillStyle = '#f0f1f2';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#4a4d62';
  for (const line of lines) context.fillRect(...line);
  for (const [x, y, w, h, color] of notes) {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
    context.fillStyle = '#ffffff';
    if (h > 3) context.fillRect(x + 1, y + 1, w - 2, h - 2);
    context.fillStyle = '#8a8da0';
    for (let i = 2; i < h - 1; i += 2) context.fillRect(x + 2, y + i, w - 4, 1);
  }
});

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
  ], picture(boardTexture, width, height, [0, 1.32, 0.03]));
  return retval;
}

function rack() {
  const cabinet = box('#3f3d4b', [0.94, 1.96, 0.7], [0, 0.98, 0], { radius: 0.02 });
  const retval = furnish([cabinet], picture(rackTexture, 0.8, 1.76, [0, 1, 0.352]));
  return retval;
}

// Bare bulbs on long cords.
function bulbs(x, drops) {
  const cords = drops.flatMap(([dx, drop]) => [
    rod(INK, [0.018, 0.018, drop], [x + dx, WALL - drop / 2, 0.5]),
    rod('#4a3f3c', [0.045, 0.05, 0.12], [x + dx, WALL - drop - 0.04, 0.5]),
  ]);
  const glass = drops.flatMap(([dx, drop]) => [
    ball('#ffdf80', 0.1, [x + dx, WALL - drop - 0.2, 0.5], [1, 1.25, 1]),
    ball('#fffbe0', 0.05, [x + dx, WALL - drop - 0.2, 0.58], [1, 1.5, 1]),
  ]);
  const glows = drops.flatMap(([dx, drop]) => [
    halo('#ffb04a', 0.9, [x + dx, WALL - drop - 0.2, 0.62], 0.55),
    halo('#ff8a3c', 2, [x + dx, WALL - drop - 0.2, 0.05], 0.3),
  ]);
  const retval = { cords, glass, glows };
  return retval;
}

// --- Desks ---

const TOP = 0.54;
const WOOD = { top: '#ad6745', edge: '#8a4c36', front: '#683528', panel: '#7b4232', handle: '#b9805a' };
const STEEL = { top: '#77706e', edge: '#4c4a54', front: '#3f3d4b', panel: '#55535f', handle: '#9a9cab' };
const MAHOGANY = { top: '#9e543f', edge: '#6d3329', front: '#5e322d', panel: '#4c2221', handle: '#723e38' };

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
  const { top, edge, front, panel, handle } = { boss: MAHOGANY, watch: STEEL }[kind] ?? WOOD;
  const width = isBoss ? 1.9 : 1.44;
  const pillar = isBoss ? 0.46 : 0.38;
  const away = width / 2 - pillar / 2 - 0.03;
  const chair = { boss: '#3a3d4e', watch: '#383a46' }[kind] ?? '#71415b';
  const { parts, lights } = THINGS[kind]();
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
  const spill = pool('#ffb45e', 3, [0, 0.014, 0.6], 0.3);
  const shade = new MeshBasicMaterial({ color: '#2a0d0a', transparent: true, opacity: 0.4, depthWrite: false });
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

  const floor = surface(floorTexture, width, far);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(middle, 0, far / 2);
  const back = surface(brickTexture, width, WALL);
  back.position.set(middle, WALL / 2, 0);
  const roof = surface(floorTexture, width + 4, 4);
  roof.material.color.set('#656e99');
  roof.position.set(middle, WALL + 2, 0.08);

  // The window on the left, and its light on the floor.
  const [windowWidth, windowHeight, windowZ] = [2.2, 2, 2.3];
  const pane = new Mesh(new PlaneGeometry(windowWidth, windowHeight), new MeshBasicMaterial({ color: '#fbeec0' }));
  pane.rotation.y = Math.PI / 2;
  pane.position.set(0.03, 1.8, windowZ);
  const shine = new MeshBasicMaterial({ map: sunTexture, color: '#ffb860', transparent: true, depthWrite: false });
  const sunlight = new Mesh(new PlaneGeometry(2.6, 2.2), shine);
  sunlight.rotation.x = -Math.PI / 2;
  sunlight.position.set(1.8, 0.008, 3);

  const walls = new Mesh(join([[-0.06, '#c98f74'], [width + 0.06, '#9c6350']].flatMap(([x, color]) => [
    box(color, [0.12, WALL, far], [x, WALL / 2, far / 2], { radius: 0.005 }),
    timber([0.3, 0.24, far], [x, WALL + 0.05, far / 2]),
    box('#5e2d22', [0.16, 0.18, far], [x, 0.09, far / 2], { radius: 0.01 }),
  ])), solid);

  const posts = [0.12, middle - 2.15, middle + 2.15, width - 0.12];
  const parts = [
    timber([width, 0.3, 0.22], [middle, WALL - 0.1, 0.1]),
    box('#5e3029', [width, 0.16, 0.05], [middle, 0.08, 0.02], { radius: 0.01 }),
    ...posts.map((x) => timber([0.26, WALL, 0.18], [x, WALL / 2, 0.09])),
    ...[[0, 1], [1, -1], [1, 1], [2, -1], [2, 1], [3, -1]].map(([post, side]) => (
      timber([0.16, 0.85, 0.12], [posts[post] + side * 0.36, WALL - 0.5, 0.1], [0, 0, side * -0.8])
    )),
    ...[-1, -1 / 3, 1 / 3, 1].map((share) => (
      timber([0.08, windowHeight + 0.1, 0.1], [0.05, 1.8, windowZ + share * windowWidth / 2])
    )),
    ...[-1, 0, 1].map((share) => timber([0.08, 0.1, windowWidth + 0.1], [0.05, 1.8 + share * windowHeight / 2, windowZ])),
    ...plant(middle - 1.7, 0.45, 1.3, '#944d3f', roll, true),
    ...plant(middle + 1.7, 0.45, 1.2, '#944d3f', roll, true),
    ...plant(middle - 2.55, 0.8, 0.95, '#944d3f', roll),
    ...plant(middle + 2.6, 0.75, 1, '#7b748c', roll),
    ...plant(0.55, STRIP + 1.4, 1.25, '#7b748c', roll, true),
    ...plant(width - 0.55, STRIP + 1.1, 1.3, '#944d3f', roll, true),
    ...plant(middle - 1.9, depth + 0.3, 1.2, '#944d3f', roll),
    ...plant(middle + 1.9, depth + 0.25, 1.3, '#7b748c', roll),
  ];

  // The board stands between two posts, which are close together in a small room.
  const board = whiteboard();
  board.scale.setScalar(Math.min(1, posts[1] / 2.4));
  board.position.set(posts[1] - 1.35 * board.scale.x, 0, 0.55);
  const servers = rack();
  servers.position.set(width - 0.95, 0, 0.5);
  const lamps = [
    bulbs((posts[0] + posts[1]) / 2, [[-0.7, 0.55], [-0.05, 1.05], [0.3, 0.45], [0.75, 0.6]]),
    bulbs((posts[2] + posts[3]) / 2, [[-0.6, 0.5], [0, 0.75], [0.6, 0.48]]),
  ];

  const desk = buildDesk(YOU);
  desk.position.set(plan.you.x, 0, plan.you.z);
  neon ??= buildNeon(SIGN);
  neon.scale.setScalar(1.2);
  neon.position.set(middle, 2.98, 0.03);
  // None of these lamps goes up when the camera comes near.
  retval.userData.lamps = [];
  retval.add(
    floor, back, roof, walls, pane, sunlight, board, servers, desk, neon,
    furnish([...parts, ...lamps.flatMap(({ cords }) => cords)]),
    new Mesh(join(lamps.flatMap(({ glass }) => glass)), shining), ...lamps.flatMap(({ glows }) => glows),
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
