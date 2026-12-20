// Pixel art for the office, drawn in code so any number of sessions gets its own person.
// All coordinates are art pixels; one art pixel is SCALE CSS pixels.
export const SCALE = 3;
export const SPRITE = { width: 72, height: 50 };
export const BOSS = { x: 58, y: 58 };
const WALL = 66;
const OFFICE = { width: 118, bottom: 94 };
const DOOR = { width: 20, top: 24, margin: 10 };

const INK = '#1d1a26';
const PAPER = '#f4ead5';
const BRASS = '#d9a441';
const SKINS = ['#f3cfae', '#e0a97e', '#c58454', '#8f5a36', '#5f3a24'];
const HAIRS = ['#2a1c18', '#5a3420', '#a5562a', '#d9b25c', '#8d8f98', '#7a3f8f'];
const SHIRTS = ['#c8553d', '#2f7f86', '#e0a030', '#5b6fb5', '#8a4f7d', '#4f8a5b', '#d98a9a', '#46506b'];
const HAIRCUTS = ['short', 'long', 'bun', 'curly', 'beanie'];
const CLUTTER = ['papers', 'plant', 'books'];
const BOSS_LOOK = { skin: '#d9a27a', hair: '#8d8f98', haircut: 'short', shirt: '#2b2d42', hasGlasses: true };

const GLYPHS = {
  C: ['.###', '#...', '#...', '#...', '.###'],
  O: ['.##.', '#..#', '#..#', '#..#', '.##.'],
  R: ['###.', '#..#', '###.', '#.#.', '#..#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  E: ['####', '#...', '###.', '#...', '####'],
  F: ['####', '#...', '###.', '#...', '#...'],
  I: ['###.', '.#..', '.#..', '.#..', '###.'],
};

function hashOf(text) {
  let retval = 2166136261;
  for (const char of text) retval = Math.imul(retval ^ char.codePointAt(0), 16777619) >>> 0;
  return retval;
}

export function lookOf(seed) {
  const pick = (list, part) => list[hashOf(part + seed) % list.length];
  const retval = {
    skin: pick(SKINS, 'skin'),
    hair: pick(HAIRS, 'hair'),
    haircut: pick(HAIRCUTS, 'cut'),
    shirt: pick(SHIRTS, 'shirt'),
    hasGlasses: pick([true, false, false], 'glasses'),
    clutter: pick(CLUTTER, 'clutter'),
  };
  return retval;
}

function brush(context) {
  const retval = (color, x, y, width, height) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };
  return retval;
}

// --- People ---

function drawHair(paint, { hair, haircut, shirt }) {
  if (haircut === 'beanie') {
    paint(hair, 29, 8, 14, 3);
    paint(shirt, 30, 2, 12, 5);
    paint(PAPER, 29, 6, 14, 2);
  } else if (haircut === 'curly') {
    paint(hair, 29, 2, 14, 6);
    paint(hair, 27, 4, 3, 8);
    paint(hair, 42, 4, 3, 8);
  } else {
    paint(hair, 30, 3, 12, 1);
    paint(hair, 29, 4, 14, 4);
    paint(hair, 29, 8, 2, haircut === 'long' ? 12 : 3);
    paint(hair, 41, 8, 2, haircut === 'long' ? 12 : 3);
    if (haircut === 'bun') paint(hair, 33, 0, 6, 3);
  }
}

function drawHead(paint, look, isAsleep, isBlinking) {
  paint(look.skin, 30, 6, 12, 11);
  paint(look.skin, 29, 11, 14, 3);
  if (isAsleep || isBlinking) {
    paint(INK, 32, 13, 3, 1);
    paint(INK, 37, 13, 3, 1);
  } else {
    paint('#ffffff', 32, 11, 3, 3);
    paint('#ffffff', 37, 11, 3, 3);
    paint(INK, 33, 11, 2, 3);
    paint(INK, 37, 11, 2, 3);
  }
  if (look.hasGlasses && !isAsleep) {
    for (const x of [31, 36]) {
      paint(INK, x, 10, 5, 5);
      paint('#cfeaf0', x + 1, 11, 3, 3);
      if (!isBlinking) paint(INK, x + 2, 12, 1, 1);
    }
  }
  paint('rgba(90, 30, 30, .65)', 35, 15, 2, 1);
  drawHair(paint, look);
}

function drawArm(paint, look, x, y) {
  paint(look.shirt, x, y, 4, 8);
  paint(look.skin, x, y + 7, 4, 2);
}

function drawPerson(context, look, pose, frame) {
  const paint = brush(context);
  const isAsleep = pose === 'asleep';
  const beat = frame % 2;
  paint('#23263a', 26, 9, 20, 20);
  paint('#343955', 27, 10, 18, 18);
  paint(look.shirt, 28, 19, 16, 10);
  paint(look.skin, 34, 17, 4, 3);
  if (isAsleep) {
    paint(look.shirt, 23, 25, 26, 5);
    context.save();
    context.translate(0, 10);
    drawHead(paint, look, true, false);
    context.restore();
  } else {
    drawHead(paint, look, false, frame % 12 === 0);
    drawArm(paint, look, 25, pose === 'typing' ? 20 + beat : 20);
    if (pose === 'waving') {
      paint(look.shirt, 43 + beat, 7, 4, 15);
      paint(look.skin, 43 + beat, 2, 4, 5);
    } else {
      drawArm(paint, look, 43, pose === 'typing' ? 21 - beat : 20);
    }
  }
}

function drawClutter(paint, clutter) {
  if (clutter === 'papers') {
    paint('#cfc3a8', 9, 26, 12, 3);
    paint(PAPER, 10, 22, 11, 4);
    paint('#b9ad92', 12, 23, 7, 1);
  } else if (clutter === 'plant') {
    paint('#3f7d4c', 9, 16, 10, 7);
    paint('#5fa563', 11, 14, 4, 6);
    paint('#b4552f', 11, 23, 6, 6);
  } else {
    paint('#2f7f86', 9, 26, 13, 3);
    paint('#c8553d', 10, 23, 12, 3);
    paint(BRASS, 9, 20, 11, 3);
  }
}

function drawZ(paint, x, y) {
  paint(PAPER, x, y, 4, 1);
  paint(PAPER, x + 2, y + 1, 1, 1);
  paint(PAPER, x + 1, y + 2, 1, 1);
  paint(PAPER, x, y + 3, 4, 1);
}

export function drawDesk(context, look, pose, frame) {
  const paint = brush(context);
  context.clearRect(0, 0, SPRITE.width, SPRITE.height);
  paint('rgba(20, 12, 8, .28)', 2, 47, 68, 3);
  drawPerson(context, look, pose, frame);
  paint('#c98f57', 4, 28, 64, 1);
  paint('#ae7442', 4, 29, 64, 4);
  paint('#7d4e2a', 5, 33, 62, 15);
  paint('#5c3719', 5, 33, 62, 1);
  drawClutter(paint, look.clutter);
  if (pose === 'asleep') {
    paint('#aab0bb', 51, 27, 13, 2);
    drawZ(paint, 47, 11 - (frame % 4));
    drawZ(paint, 53, 5 - (frame % 4));
    // Folded arms go over the desk edge, under the head that was drawn with the person.
    paint(look.shirt, 24, 29, 24, 2);
  } else {
    if (pose === 'typing') {
      paint('rgba(150, 225, 255, .12)', 30, 12, 12, 10);
      paint('#c9f2ff', 29, 21, 14, 1);
    }
    paint('#8b919d', 29, 22, 14, 8);
    paint('#b9bfca', 30, 23, 12, 6);
    paint(pose === 'waving' ? '#e4572e' : pose === 'typing' ? '#7ee08a' : '#8b919d', 35, 25, 2, 2);
    paint('#6e7480', 27, 30, 18, 1);
  }
  if (pose === 'resting') {
    paint(PAPER, 51, 24, 5, 5);
    paint(PAPER, 56, 25, 2, 3);
    paint('rgba(255, 255, 255, .5)', 52 + (frame % 2), 20, 1, 3);
  }
}

export function drawEnvelope(context, seal) {
  const paint = brush(context);
  paint(INK, 0, 0, 16, 11);
  paint(PAPER, 1, 1, 14, 9);
  for (let step = 0; step < 6; step += 1) {
    paint('#b9a985', 1 + step, 1 + step, 1, 1);
    paint('#b9a985', 14 - step, 1 + step, 1, 1);
  }
  paint(seal, 6, 4, 4, 4);
}

// --- The room ---

function drawText(paint, color, text, x, y) {
  [...text].forEach((char, index) => {
    (GLYPHS[char] ?? []).forEach((row, rowIndex) => {
      [...row].forEach((cell, column) => {
        if (cell === '#') paint(color, x + index * 5 + column, y + rowIndex, 1, 1);
      });
    });
  });
}

function drawWindow(paint, x, y, width, height) {
  paint('#e6d3ad', x - 2, y - 2, width + 4, height + 4);
  const sky = ['#3b2c55', '#5f3763', '#95465f', '#cc6450', '#eb9a52', '#f6c66e'];
  const band = Math.ceil(height / sky.length);
  sky.forEach((color, index) => {
    const top = index * band;
    if (top < height) paint(color, x, y + top, width, Math.min(band, height - top));
  });
  for (let left = 0; left < width;) {
    const random = hashOf(`${x}:${left}`);
    const tower = Math.min(5 + (random % 7), width - left);
    const rise = 8 + ((random >>> 5) % Math.floor(height * 0.55));
    paint(random % 2 ? '#231d35' : '#2e2643', x + left, y + height - rise, tower, rise);
    for (let light = 2; light < rise - 1; light += 3) {
      if ((random >>> (light % 24)) % 3 === 0) paint('#f7d774', x + left + 1 + (light % Math.max(1, tower - 2)), y + height - rise + light, 1, 1);
    }
    left += tower;
  }
  paint('#e6d3ad', x + Math.floor(width / 2), y, 1, height);
  paint('#c7b286', x - 3, y + height + 2, width + 6, 2);
}

function drawFloor(paint, width, height) {
  const planks = ['#b78350', '#bd8956', '#b17c4a'];
  for (let y = WALL, row = 0; y < height; y += 8, row += 1) {
    paint(planks[row % planks.length], 0, y, width, 8);
    paint('#98683a', 0, y + 7, width, 1);
    for (let x = hashOf(`row${row}`) % 60; x < width; x += 60) paint('#98683a', x, y, 1, 7);
  }
}

function drawPlant(paint, x, y) {
  paint('rgba(20, 12, 8, .25)', x - 1, y + 25, 16, 3);
  paint('#2f6b40', x, y + 4, 14, 8);
  paint('#4b9155', x + 2, y, 4, 12);
  paint('#4b9155', x + 8, y + 2, 4, 10);
  paint('#78b56c', x + 5, y + 5, 4, 9);
  paint('#a94f2b', x + 2, y + 15, 10, 11);
  paint('#c9693c', x + 1, y + 14, 12, 3);
}

function drawDoor(paint, width) {
  const x = width - DOOR.width - DOOR.margin;
  paint('#e6d3ad', x - 2, DOOR.top - 2, DOOR.width + 4, WALL - DOOR.top + 2);
  paint('#6b4226', x, DOOR.top, DOOR.width, WALL - DOOR.top);
  paint('#54321c', x + 3, DOOR.top + 4, DOOR.width - 6, 13);
  paint('#54321c', x + 3, DOOR.top + 21, DOOR.width - 6, 15);
  paint(BRASS, x + DOOR.width - 4, DOOR.top + 20, 2, 3);
}

function drawCornerOffice(context, paint) {
  const { width, bottom } = OFFICE;
  paint('#4d2d27', 0, 0, width, WALL);
  for (let x = 10; x < width; x += 12) paint('#5a3730', x, 0, 1, WALL);
  paint('#6d2f3c', 0, WALL, width, bottom - WALL);
  paint('#7f3b48', 4, WALL + 4, width - 8, bottom - WALL - 8);
  drawWindow(paint, 10, 24, width - 22, 28);
  context.save();
  context.translate(BOSS.x - 36, BOSS.y - 24);
  drawPerson(context, BOSS_LOOK, 'resting', 1);
  context.restore();
  paint('#a8663a', 16, 62, 84, 1);
  paint('#8a4d29', 16, 63, 84, 4);
  paint('#5e311a', 18, 67, 80, 19);
  paint('#4a2513', 18, 67, 80, 1);
  paint('#cfc3a8', 22, 58, 14, 4);
  paint(PAPER, 23, 55, 12, 3);
  paint('#3f7d4c', 84, 51, 10, 6);
  paint('#b4552f', 86, 57, 6, 5);
  // Glass front and side of the room, with the doorway left open.
  paint('rgba(200, 235, 240, .10)', 0, 20, width - 22, bottom - 20);
  for (let step = 0; step < 18; step += 1) paint('rgba(255, 255, 255, .13)', 12 + step, 88 - step * 3, 5, 3);
  paint(INK, 0, 10, width, 10);
  paint(BRASS, 0, 9, width, 1);
  paint(BRASS, 0, 20, width, 1);
  drawText(paint, BRASS, 'CORNER OFFICE', 27, 13);
  paint('#b88a3a', width - 2, 10, 2, bottom - 10);
  paint('#b88a3a', width - 24, 20, 2, bottom - 20);
  paint('#b88a3a', 0, bottom - 2, width - 22, 2);
}

export function drawRoom(canvas, width, height) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const paint = brush(context);
  paint('#27474a', 0, 0, width, WALL);
  for (let x = 4; x < width; x += 8) paint('#2c5053', x, 0, 2, WALL);
  paint('#1c3436', 0, WALL - 8, width, 8);
  paint('#3c6265', 0, WALL - 9, width, 1);
  drawFloor(paint, width, height);
  const doorLeft = width - DOOR.width - DOOR.margin;
  for (let x = OFFICE.width + 22; x + 44 < doorLeft - 8; x += 62) {
    drawWindow(paint, x, 12, 44, 34);
    for (let row = 0; row < 30; row += 1) paint('rgba(255, 200, 120, .13)', x + 6 + Math.floor(row / 2), WALL + row, 40, 1);
  }
  if (doorLeft > OFFICE.width + 20) {
    drawDoor(paint, width);
    drawPlant(paint, OFFICE.width + 4, WALL - 14);
  }
  drawCornerOffice(context, paint);
}

export function doorPoint(width) {
  const retval = { x: width - DOOR.margin - DOOR.width / 2, y: (DOOR.top + WALL) / 2 };
  return retval;
}
