// The people of the pixel office: the seven in the picture of wickedapp/openclaw-office, built anew in code. Its license is
// at the top of pixels.js. Each has a face, an outfit and a kind of desk.
import { CapsuleGeometry, Color, ConeGeometry, TorusGeometry } from './three.module.js';
import { YOU } from './chains.js';
import { ball, box, dice, part, pick, rod } from './kit.js';

const CAST = [
  {
    face: 'turban', skin: '#b5713f', hair: '#2b2630',
    outfit: 'polo', shirt: '#98a32f', trousers: '#3e6a77', shoes: '#6b3a2c', desk: 'code',
  },
  {
    face: 'short', skin: '#e3a47e', hair: '#5a3a2e', glasses: '#f3ece4',
    outfit: 'jacket', shirt: '#c4201d', trousers: '#4b464a', shoes: '#2b2a30', desk: 'watch',
  },
  {
    face: 'beret', skin: '#97503e', hair: '#2a2532',
    outfit: 'sweater', shirt: '#dc7f38', trousers: '#3f6fae', shoes: '#c8504a', desk: 'laptop',
  },
  {
    face: 'long', skin: '#efa484', hair: '#6a3638',
    outfit: 'blazer', shirt: '#683f88', trousers: '#2f3550', shoes: '#6b2f8f', desk: 'papers',
  },
  {
    face: 'parted', skin: '#db9169', hair: '#4a3530', glasses: '#a5e6df',
    outfit: 'shirt', shirt: '#2f9a8c', trousers: '#4b515e', shoes: '#6b3a2c', desk: 'plan',
  },
  {
    face: 'spiky', skin: '#f1a978', hair: '#f0902a',
    outfit: 'hoodie', shirt: '#e67826', trousers: '#3b4a6b', shoes: '#2f2c38', desk: 'bolt',
  },
];
const BOSS = {
  face: 'horned', skin: '#f1a090', hair: '#ea6f9c',
  outfit: 'hoodie', shirt: '#e86892', trousers: '#2f3442', shoes: '#2f2c38', desk: 'boss',
};

const INK = '#1c1418';
// The camera looks down on the office. With their heads back a little, people still show their faces.
const TILT = 0.3;
const SIDES = [-1, 1];

// Six people do not fill every office, so some have the face of one and the clothes of another.
export function lookOf(seed) {
  const roll = dice(`cast ${seed}`);
  const person = pick(CAST, roll);
  const { face, skin, hair, glasses } = person;
  const clothes = roll() < 0.5 ? person : pick(CAST, roll);
  const retval = seed === YOU ? BOSS : { ...clothes, face, skin, hair, glasses };
  return retval;
}

const dark = (color, share = 0.5) => {
  const retval = new Color(color).multiplyScalar(share);
  return retval;
};

const ring = (color, radius, thickness, position, turn = [Math.PI / 2, 0, 0], scale) => {
  const retval = part(new TorusGeometry(radius, thickness, 8, 18), color, position, turn, scale);
  return retval;
};

const cropped = (hair) => {
  const retval = [
    box(hair, [0.36, 0.16, 0.35], [0, 1.265, -0.015], { radius: 0.075 }),
    box(hair, [0.355, 0.24, 0.2], [0, 1.14, -0.09], { radius: 0.06 }),
    ...SIDES.map((side) => box(hair, [0.03, 0.12, 0.1], [side * 0.163, 1.17, 0.05])),
  ];
  return retval;
};

const FACES = {
  horned: ({ hair }) => {
    const retval = [
      ...cropped(hair),
      box(hair, [0.13, 0.04, 0.03], [0, 1.2, 0.155], { turn: [0, 0, 0.78] }),
      ...SIDES.flatMap((side) => [
        rod('#c02a4e', [0.036, 0.055, 0.13], [side * 0.13, 1.37, 0.03], [0, 0, side * -0.5]),
        rod('#e03a62', [0.006, 0.038, 0.14], [side * 0.172, 1.48, 0.03], [0, 0, side * 0.12]),
      ]),
    ];
    return retval;
  },
  turban: ({ hair }) => {
    const [red, yellow, green] = ['#dc3c52', '#e8c93c', '#2f9e78'];
    const bands = [
      [green, 0.165, 1.2], [red, 0.172, 1.245], [yellow, 0.166, 1.29], [red, 0.145, 1.33], [green, 0.11, 1.365], [red, 0.06, 1.385],
    ];
    const retval = [
      ...bands.map(([color, radius, y]) => ring(color, radius, 0.04, [0, y, -0.01], [Math.PI / 2 - 0.1, 0.24, 0])),
      ball(red, 0.17, [0, 1.27, -0.01], [1, 0.7, 1]),
      box(hair, [0.3, 0.13, 0.12], [0, 0.965, 0.1], { radius: 0.05 }),
      ...SIDES.map((side) => box(hair, [0.05, 0.18, 0.2], [side * 0.15, 1.04, 0.05], { radius: 0.02 })),
      box(hair, [0.17, 0.035, 0.03], [0, 1.035, 0.165]),
      box('#c06a50', [0.07, 0.018, 0.02], [0, 1, 0.162]),
    ];
    return retval;
  },
  beret: ({ hair }) => {
    const curls = Array.from({ length: 15 }, (_, i) => {
      const around = Math.PI + (i / 14 - 0.5) * 4.7;
      const curl = ball(hair, 0.066, [Math.sin(around) * 0.175, 1.03 + (i % 3) * 0.075, Math.cos(around) * 0.16]);
      return curl;
    });
    const retval = [
      ...curls,
      box(hair, [0.36, 0.34, 0.2], [0, 1.11, -0.09], { radius: 0.08 }),
      box(hair, [0.3, 0.05, 0.05], [0, 1.225, 0.14], { radius: 0.02 }),
      ring('#cf8f1f', 0.155, 0.03, [0, 1.255, -0.01]),
      ball('#f5b433', 0.22, [-0.03, 1.32, -0.02], [1.08, 0.4, 1]),
      rod('#cf8f1f', [0.01, 0.014, 0.06], [-0.03, 1.425, -0.02], [0, 0, -0.3]),
    ];
    return retval;
  },
  long: ({ hair }) => {
    const retval = [
      box(hair, [0.36, 0.16, 0.35], [0, 1.265, -0.015], { radius: 0.075 }),
      box(hair, [0.37, 0.5, 0.15], [0, 1.02, -0.12], { radius: 0.06 }),
      ...SIDES.flatMap((side) => [
        box(hair, [0.06, 0.4, 0.26], [side * 0.17, 1.05, 0], { radius: 0.025 }),
        box(hair, [0.17, 0.055, 0.035], [side * 0.085, 1.21, 0.155], { turn: [0, 0, side * -0.45] }),
      ]),
    ];
    return retval;
  },
  short: ({ hair }) => {
    const retval = [...cropped(hair), box(hair, [0.3, 0.05, 0.05], [0, 1.225, 0.145], { radius: 0.02 })];
    return retval;
  },
  parted: ({ hair }) => {
    const retval = [
      ...cropped(hair),
      box(hair, [0.32, 0.09, 0.3], [0.02, 1.33, 0], { radius: 0.04, turn: [0, 0, 0.12] }),
      box(hair, [0.2, 0.05, 0.05], [0.06, 1.225, 0.145], { radius: 0.02, turn: [0, 0, 0.2] }),
    ];
    return retval;
  },
  spiky: ({ hair }) => {
    const spikes = Array.from({ length: 19 }, (_, i) => {
      const cone = new ConeGeometry(0.06, 0.19, 5).translate(0, 0.19, 0);
      const turn = [Math.sqrt(i / 18) * 1.25, i * 2.4, 0, 'YXZ'];
      const spike = part(cone, i % 3 ? hair : dark(hair, 0.7), [0, 1.17, -0.01], turn);
      return spike;
    });
    const retval = [...cropped(hair), ...spikes, box('#ffffff', [0.09, 0.022, 0.016], [0, 1.008, 0.162])];
    return retval;
  },
};

function headParts(look) {
  const { face, skin, hair, glasses } = look;
  const brow = face === 'horned' || face === 'spiky' ? 0.22 : -0.08;
  const frame = glasses ? [
    ...SIDES.flatMap((side) => [
      box(INK, [0.105, 0.085, 0.012], [side * 0.076, 1.105, 0.16]),
      box(INK, [0.012, 0.018, 0.17], [side * 0.168, 1.12, 0.08]),
    ]),
    box(INK, [0.05, 0.016, 0.012], [0, 1.115, 0.163]),
  ] : [];
  const retval = [
    box(skin, [0.33, 0.36, 0.32], [0, 1.09, 0], { radius: 0.085 }),
    box(dark(skin), [0.034, 0.026, 0.014], [0, 1.06, 0.163]),
    box('#8a4038', [0.085, 0.015, 0.012], [0, 0.998, 0.16]),
    ...SIDES.flatMap((side) => [
      ball(skin, 0.035, [side * 0.172, 1.085, 0], [0.7, 1.2, 1]),
      box(dark(hair, 0.6), [0.09, 0.022, 0.014], [side * 0.076, 1.16, 0.163], { turn: [0, 0, side * brow] }),
      box(glasses ?? '#ffffff', [0.064, 0.052, 0.012], [side * 0.074, 1.105, 0.163]),
      box(INK, [0.034, 0.054, 0.012], [side * 0.07, 1.105, 0.168]),
    ]),
    ...frame,
    ...FACES[face](look),
  ];
  for (const geometry of retval) geometry.translate(0, -0.9, 0).rotateX(-TILT).translate(0, 0.9, 0);
  return retval;
}

const collar = (color) => {
  const retval = SIDES.map((side) => box(color, [0.1, 0.05, 0.03], [side * 0.052, 0.875, 0.115], { turn: [0, 0, side * 0.6] }));
  return retval;
};

const OUTFITS = {
  hoodie: ({ shirt }) => {
    const retval = [
      ring(dark(shirt, 0.7), 0.115, 0.05, [0, 0.895, -0.02], [Math.PI / 2 - 0.25, 0, 0], [1.15, 1, 1]),
      ...SIDES.map((side) => box('#ffffff', [0.017, 0.13, 0.014], [side * 0.052, 0.79, 0.133])),
      box(dark(shirt, 0.7), [0.25, 0.1, 0.02], [0, 0.575, 0.127]),
    ];
    return retval;
  },
  polo: ({ shirt }) => {
    const retval = [...collar(dark(shirt)), box(dark(shirt), [0.02, 0.13, 0.012], [0, 0.79, 0.13])];
    return retval;
  },
  jacket: ({ shirt }) => {
    const zip = box(dark(shirt, 0.35), [0.02, 0.38, 0.012], [0, 0.69, 0.13]);
    const retval = [ring(dark(shirt), 0.08, 0.032, [0, 0.9, 0]), zip];
    return retval;
  },
  sweater: ({ shirt }) => {
    const hem = box(dark(shirt, 0.7), [0.39, 0.05, 0.265], [0, 0.505, 0]);
    const retval = [ring(dark(shirt, 0.7), 0.075, 0.026, [0, 0.89, 0.005]), hem];
    return retval;
  },
  blazer: ({ shirt }) => {
    const retval = [
      box('#f4efe8', [0.11, 0.24, 0.02], [0, 0.79, 0.124]),
      ...SIDES.map((side) => box(dark(shirt, 0.6), [0.055, 0.27, 0.02], [side * 0.075, 0.77, 0.131], { turn: [0, 0, side * 0.26] })),
    ];
    return retval;
  },
  shirt: ({ shirt }) => {
    const retval = [
      ...collar(dark(shirt, 0.7)), box(dark(shirt), [0.014, 0.38, 0.012], [0, 0.69, 0.13]),
      box(dark(shirt, 0.7), [0.085, 0.09, 0.012], [0.1, 0.76, 0.129]),
    ];
    return retval;
  },
};

const limb = (color, radius, length, position) => {
  const retval = part(new CapsuleGeometry(radius, length, 3, 10), color, position);
  return retval;
};

// The parts for each bone of a body in people.js.
export function castParts(look) {
  const { skin, shirt, trousers, shoes, outfit } = look;
  const sleeve = outfit === 'polo' || outfit === 'shirt' ? skin : shirt;
  const retval = {
    hips: [
      box(trousers, [0.33, 0.17, 0.23], [0, 0.465, 0], { radius: 0.07 }),
      box('#4a2c20', [0.335, 0.04, 0.24], [0, 0.53, 0]),
      box('#d9a93e', [0.05, 0.035, 0.02], [0, 0.53, 0.115]),
    ],
    chest: [
      box(shirt, [0.41, 0.42, 0.26], [0, 0.69, 0], { radius: 0.09 }),
      rod(skin, [0.06, 0.07, 0.08], [0, 0.9, 0]),
      ...OUTFITS[outfit](look),
    ],
    head: headParts(look),
  };
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    retval[`arm${side}`] = [limb(shirt, 0.066, 0.12, [x * 0.228, 0.73, 0])];
    retval[`fore${side}`] = [limb(sleeve, 0.052, 0.08, [x * 0.23, 0.585, 0]), ball(skin, 0.055, [x * 0.23, 0.5, 0])];
    retval[`leg${side}`] = [limb(trousers, 0.075, 0.12, [x * 0.085, 0.35, 0])];
    retval[`shin${side}`] = [
      limb(trousers, 0.062, 0.1, [x * 0.085, 0.16, 0]),
      box(shoes, [0.12, 0.08, 0.2], [x * 0.085, 0.045, 0.028], { radius: 0.03 }),
    ];
  }
  return retval;
}
