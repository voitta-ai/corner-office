// The styles of the pixel office: what its surfaces show, and the colours of everything in it. Their names and what each is
// about are from wickedapp/openclaw-office, whose license is at the top of pixels.js. That file has the shapes.
import { NearestFilter, NearestMipmapNearestFilter, NormalBlending } from './three.module.js';
import { dice, paintTexture, pick } from './kit.js';
import { styleName } from './look.js';

// --- Textures ---

// Painted when it is first needed, and then kept: a resize builds many rooms.
function pixelTexture(width, height, paint) {
  let texture;
  const retval = () => {
    texture ??= Object.assign(paintTexture(width, height, paint), {
      magFilter: NearestFilter, minFilter: NearestMipmapNearestFilter, anisotropy: 1,
    });
    return texture;
  };
  return retval;
}

const bricks = pixelTexture(112, 96, (context, width, height) => {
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

function planks({ boards, end, gap, streaks }) {
  const retval = pixelTexture(90, 192, (context, width, height) => {
    const roll = dice('pixel floor');
    for (let left = 0; left < width; left += 6) {
      let y = -Math.floor(roll() * height);
      const start = y;
      while (y < start + height) {
        const length = Math.min(60 + Math.floor(roll() * 70), start + height - y);
        const color = pick(boards, roll);
        for (const top of [y, y + height]) {
          context.fillStyle = color;
          context.fillRect(left, top, 6, length);
          context.fillStyle = end;
          context.fillRect(left, top, 6, 1);
        }
        for (let i = 0; i < 2; i += 1) {
          const streak = [left + 2 + Math.floor(roll() * 3), y + Math.floor(roll() * length), 1, 8 + Math.floor(roll() * 26)];
          context.fillStyle = streaks[roll() < 0.5 ? 0 : 1];
          for (const shift of [0, height]) context.fillRect(streak[0], streak[1] + shift, streak[2], streak[3]);
        }
        y += length;
      }
      context.fillStyle = gap;
      context.fillRect(left, 0, 1, height);
    }
  });
  return retval;
}

// Panels, carpet or a ceiling: tiles with a seam between them, and light on their upper edge.
function tiles(across, along, { colors, seam, edge }) {
  const retval = pixelTexture(across * 4, along * 4, (context) => {
    const roll = dice('pixel tiles');
    for (let i = 0; i < 16; i += 1) {
      const [x, y] = [(i % 4) * across, Math.floor(i / 4) * along];
      context.fillStyle = seam;
      context.fillRect(x, y, across, along);
      context.fillStyle = pick(colors, roll);
      context.fillRect(x + 1, y + 1, across - 1, along - 1);
      context.fillStyle = edge;
      context.fillRect(x + 1, y + 1, across - 1, 1);
    }
  });
  return retval;
}

// The city in the windows. The towers in front are lower than those behind them.
function city({ sky, towers, lights }) {
  const retval = pixelTexture(128, 62, (context, width, height) => {
    const roll = dice('pixel city');
    sky.forEach((color, i) => {
      context.fillStyle = color;
      context.fillRect(0, Math.floor(i * height / sky.length), width, height);
    });
    towers.forEach((color, row) => {
      for (let x = 0; x < width; x += 9 + Math.floor(roll() * 8)) {
        const [across, top] = [8 + Math.floor(roll() * 8), Math.floor(height * (0.2 + row * 0.25 + roll() * 0.4))];
        context.fillStyle = color;
        context.fillRect(x, top, across, height);
        for (let y = top + 2; y < height; y += 3) {
          for (let dx = 1; dx < across - 1; dx += 2) {
            context.fillStyle = pick(lights, roll);
            if (roll() < 0.4) context.fillRect(x + dx, y, 1, 1);
          }
        }
      }
    });
  });
  return retval;
}

// The light of a window on the floor.
export const panes = pixelTexture(26, 22, (context) => {
  context.fillStyle = 'rgba(255, 255, 255, 0.42)';
  for (let i = 0; i < 6; i += 1) context.fillRect((i % 3) * 9, Math.floor(i / 3) * 12, 8, 10);
});

function servers(fine, failed) {
  const retval = pixelTexture(38, 84, (context, width, height) => {
    context.fillStyle = '#393840';
    context.fillRect(0, 0, width, height);
    for (let unit = 0; unit < 9; unit += 1) {
      const y = 3 + unit * 7;
      context.fillStyle = '#0a0b18';
      context.fillRect(2, y, 34, 6);
      context.fillStyle = '#292d32';
      context.fillRect(3, y, 32, 5);
      context.fillStyle = '#4e5358';
      for (let i = 0; i < 4; i += 1) context.fillRect(20 + i * 2, y + 1, 1, 3);
      context.fillStyle = fine;
      for (let i = 0; i < 5; i += 1) context.fillRect(5 + i * 2, y + 1, 1, 3);
      for (const dy of [1, 3]) context.fillRect(30, y + dy, 1, 1);
      context.fillStyle = failed;
      context.fillRect(16, y + 2, 2, 1);
      for (const dy of [1, 3]) context.fillRect(32, y + dy, 1, 1);
    }
    context.fillStyle = '#0a0b18';
    context.fillRect(2, 67, 34, 14);
    context.fillStyle = '#4e5358';
    for (let i = 0; i < 15; i += 1) context.fillRect(4 + i * 2, 72, 1, 7);
  });
  return retval;
}

// A plan, on a board or in the air.
function chart({ paper, line, note, sheet, text }) {
  const retval = pixelTexture(48, 28, (context, width, height) => {
    const lines = [
      [10, 7, 1, 3], [6, 9, 9, 1], [6, 9, 1, 2], [14, 9, 1, 2], [18, 13, 3, 1], [27, 7, 1, 3], [34, 13, 3, 1],
      [14, 16, 1, 3], [24, 17, 1, 2], [31, 17, 1, 2], [41, 16, 1, 3],
    ];
    const notes = [
      [7, 4, 7, 3, '#7fb0ea'], [3, 11, 6, 5, '#d8605a'], [12, 11, 6, 5, note], [21, 10, 13, 7, note],
      [22, 2, 11, 5, note], [37, 5, 9, 11, '#e0a83c'], [9, 19, 9, 6, note], [21, 19, 6, 7, '#e0a83c'],
      [29, 19, 5, 5, '#4a9a6a'], [37, 19, 7, 6, note],
    ];
    context.fillStyle = paper;
    context.fillRect(0, 0, width, height);
    context.fillStyle = line;
    for (const each of lines) context.fillRect(...each);
    for (const [x, y, w, h, color] of notes) {
      context.fillStyle = color;
      context.fillRect(x, y, w, h);
      if (h > 3) context.clearRect(x + 1, y + 1, w - 2, h - 2);
      context.fillStyle = sheet;
      if (h > 3) context.fillRect(x + 1, y + 1, w - 2, h - 2);
      context.fillStyle = text;
      for (let i = 2; i < h - 1; i += 2) context.fillRect(x + 2, y + i, w - 4, 1);
    }
  });
  return retval;
}

// A mountain, to motivate. It says nothing: nobody could read that from here.
function poster(sky, sun, rock) {
  const retval = pixelTexture(20, 26, (context, width, height) => {
    context.fillStyle = '#f4f6f8';
    context.fillRect(0, 0, width, height);
    context.fillStyle = sky;
    context.fillRect(2, 2, 16, 17);
    context.fillStyle = sun;
    context.fillRect(12, 4, 4, 4);
    context.fillStyle = rock;
    for (let i = 0; i < 9; i += 1) context.fillRect(8 - Math.min(i, 6), 10 + i, Math.min(i * 2 + 2, 10 + i), 1);
    context.fillStyle = '#ffffff';
    context.fillRect(7, 10, 3, 2);
    context.fillStyle = '#5a6b80';
    context.fillRect(5, 21, 10, 1);
    context.fillRect(7, 23, 6, 1);
  });
  return retval;
}

// --- Styles ---

const GREEN = ['#5f8a3c', '#4c7434', '#79a148', '#3f6230'];
const BOARD = { paper: '#f0f1f2', line: '#4a4d62', note: '#6f7284', sheet: '#ffffff', text: '#8a8da0' };
const DAY = ['#9ccbee', '#b1d8f3', '#c6e4f7', '#dbeffa'];

const STYLES = {
  // The room in their picture.
  cozy: {
    background: '#2a1716',
    wall: bricks,
    floor: planks({
      boards: ['#b0623c', '#ac5f3a', '#b4653e'], end: '#935033', gap: '#7d402d',
      streaks: ['rgba(90, 30, 10, 0.1)', 'rgba(255, 200, 140, 0.1)'],
    }),
    roof: '#656e99',
    sides: ['#c98f74', '#9c6350'],
    timber: '#773e2d',
    skirting: '#5e2d22',
    window: { color: '#fbeec0' },
    sunlight: '#ffb860',
    leaves: GREEN,
    pots: ['#944d3f', '#7b748c'],
    desks: {
      boss: { top: '#9e543f', edge: '#6d3329', front: '#5e322d', panel: '#4c2221', handle: '#723e38', chair: '#3a3d4e' },
      watch: { top: '#77706e', edge: '#4c4a54', front: '#3f3d4b', panel: '#55535f', handle: '#9a9cab', chair: '#383a46' },
      other: { top: '#ad6745', edge: '#8a4c36', front: '#683528', panel: '#7b4232', handle: '#b9805a', chair: '#71415b' },
    },
    shade: '#2a0d0a',
    light: '#ffb45e',
    sign: [['VOITTA', '#ff9a2e', '#ffeeb0'], ['-', '#22b8dc', '#ccfafd']],
    board: chart(BOARD),
    rack: servers('#7fe06a', '#d8434a'),
  },
  cyberpunk: {
    background: '#0a0816',
    wall: tiles(40, 29, { colors: ['#1d1934', '#201b39', '#1b172f'], seam: '#0e0b1c', edge: '#2d2650' }),
    floor: tiles(32, 32, { colors: ['#28223f', '#25203b', '#2b2544'], seam: '#151226', edge: '#352e56' }),
    roof: '#7a76a0',
    sides: ['#2c2549', '#1c1733'],
    timber: '#352d59',
    skirting: '#4a3a86',
    window: {
      view: city({
        sky: ['#170d33', '#24124a', '#3d175c', '#651f69', '#9a3073', '#d04f7f'],
        towers: ['#2d2058', '#1b1438', '#0e0b20'],
        lights: ['#ffd34a', '#22d8ff', '#ff5fa8', '#1b1438'],
      }),
    },
    sunlight: '#5b32a8',
    leaves: ['#1fae9c', '#157f86', '#6a3fd0', '#b03fc0'],
    pots: ['#2b2548', '#43366f'],
    desks: {
      boss: { top: '#5a3a78', edge: '#2a1a3d', front: '#3a2455', panel: '#4c306e', handle: '#ff2e88', chair: '#2c2545' },
      other: { top: '#474070', edge: '#221d3c', front: '#2e274e', panel: '#3b3363', handle: '#22d8ff', chair: '#4a2c66' },
    },
    shade: '#05030c',
    light: '#22d8ff',
    neon: ['#22d8ff', '#ff2e88'],
    sign: [['VOITTA', '#ff2e88', '#ffd9ec'], ['-', '#22d8ff', '#dcfaff']],
    board: chart({ paper: 'rgba(34, 216, 255, 0.14)', line: '#22d8ff', note: '#22d8ff', sheet: 'rgba(34, 216, 255, 0.2)', text: '#b9f4ff' }),
    rack: servers('#22d8ff', '#ff2e88'),
  },
  minimalist: {
    background: '#e4e7ea',
    wall: tiles(64, 58, { colors: ['#f3f3f1', '#f1f1ef'], seam: '#e6e6e3', edge: '#f7f7f5' }),
    floor: planks({
      boards: ['#dcc4a4', '#d9c0a0', '#dfc8a9'], end: '#cdb390', gap: '#c9ad88',
      streaks: ['rgba(120, 80, 40, 0.07)', 'rgba(255, 250, 230, 0.16)'],
    }),
    ceiling: tiles(64, 58, { colors: ['#eceeef'], seam: '#dfe2e4', edge: '#eceeef' }),
    roof: '#ffffff',
    sides: ['#f4f4f2', '#dfe0e0'],
    timber: '#fafaf8',
    skirting: '#d9d9d6',
    window: { view: city({ sky: DAY, towers: ['#c9dbe8', '#b4cbdc'], lights: ['#dbe8f1'] }) },
    sunlight: '#fffdf0',
    leaves: ['#5f9a54', '#4b8245', '#78b06a', '#3f7040'],
    pots: ['#ffffff', '#d3d6da'],
    hasFewPlants: true,
    desks: {
      boss: { top: '#d9bd94', edge: '#b99a6f', front: '#efefec', panel: '#fafaf8', handle: '#a9adb3', chair: '#5f6874' },
      other: { top: '#e6e8e8', edge: '#d9bd94', front: '#dfe0df', panel: '#f7f7f5', handle: '#a9adb3', chair: '#b3b9c2' },
    },
    shade: '#9a8468',
    light: '#ffc56b',
    // Light adds nothing to white, so on this floor it is a colour on top. What is drawn over the room is darker as well.
    blending: NormalBlending,
    routes: { prompt: '#b8740c', reply: '#24663f', peer: '#2a5798', helper: '#7a3fb0' },
    snore: '#5a616b',
    sign: [['VOITTA', null, '#2f343c'], ['-', null, '#e8973a']],
  },
  corporate: {
    background: '#56687f',
    wall: tiles(48, 29, { colors: ['#ccd7e2', '#cad5e0'], seam: '#bfcbd7', edge: '#d3dde7' }),
    floor: tiles(16, 16, { colors: ['#4a6a96', '#476792', '#4d6e9a'], seam: '#41608b', edge: '#4f719e' }),
    ceiling: tiles(38, 19, { colors: ['#e6eaef', '#e2e7ec'], seam: '#b5c0cb', edge: '#f2f5f8' }),
    roof: '#ffffff',
    sides: ['#bccad8', '#98a9bb'],
    timber: '#8496aa',
    skirting: '#34496b',
    window: { view: city({ sky: DAY, towers: ['#8fb0cc', '#6f93b5', '#587c9f'], lights: ['#cfe4f5'] }) },
    sunlight: '#cfe2ff',
    leaves: GREEN,
    pots: ['#5d6b7c', '#8794a4'],
    hasFewPlants: true,
    desks: {
      boss: { top: '#7a5238', edge: '#553726', front: '#5f3f2c', panel: '#6d4933', handle: '#c9a25a', chair: '#26324a' },
      other: { top: '#c2ccd7', edge: '#7f8d9d', front: '#8c9aab', panel: '#9dabbb', handle: '#4f5d70', chair: '#2f4a78' },
    },
    shade: '#152541',
    light: '#bcd8ff',
    sign: [['VOITTA', null, '#1f4f9e'], ['-', null, '#e0a030']],
    board: chart(BOARD),
    posters: [poster('#f2b45a', '#fff2c8', '#3a4a78'), poster('#7fb4e0', '#fff2c8', '#2f6a5a')],
  },
};

// None in the loft.
export const style = STYLES[styleName];
