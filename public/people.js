// The people at the desks, and the robots that help them. A person is one mesh with stiff parts on bones.
// Everyone gets their looks from the session id, so a session looks the same on every visit.
import {
  Bone, CapsuleGeometry, Group, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, Sprite, SpriteMaterial, TorusGeometry,
  Uint16BufferAttribute, Float32BufferAttribute,
} from './three.module.js';
import { castParts, lookOf as castFor } from './cast.js';
import { ball, box, dice, join, paintTexture, part, pick, rod } from './kit.js';
import { isPixelArt } from './look.js';
import { solid } from './room.js';
import { style } from './styles.js';

const SKINS = ['#f5cfae', '#e3ab80', '#c98a5c', '#95603c', '#6b4329'];
const HAIRS = ['#2a1c18', '#5a3420', '#a5562a', '#dcb35c', '#9a9ca6', '#7a3f8f', '#1f2a44'];
const SHIRTS = ['#d05f45', '#2f8f95', '#e6a835', '#5b74c4', '#9a5590', '#549a63', '#e0909f', '#4a5878', '#e9dfc8'];
const TROUSERS = ['#2f3550', '#4a3b36', '#3d4a45', '#57607a', '#2b2933'];
const HAIRCUTS = ['short', 'long', 'bun', 'curly', 'beanie', 'cap'];
const YOUR_LOOK = { skin: '#dba67c', hair: '#9a9ca6', haircut: 'short', shirt: '#2f3350', trousers: '#23222e', extra: 'glasses' };

const INK = '#231d26';
const SEAT_DROP = -0.09;

// Where each bone turns, on a person standing at 0, 0 and facing z. Left is x above 0.
const JOINTS = {
  hips: [null, 0, 0.46, 0],
  chest: ['hips', 0, 0.5, 0],
  head: ['chest', 0, 0.9, 0],
  armL: ['chest', 0.2, 0.81, 0],
  foreL: ['armL', 0.225, 0.64, 0],
  armR: ['chest', -0.2, 0.81, 0],
  foreR: ['armR', -0.225, 0.64, 0],
  legL: ['hips', 0.085, 0.44, 0],
  shinL: ['legL', 0.085, 0.24, 0],
  legR: ['hips', -0.085, 0.44, 0],
  shinR: ['legR', -0.085, 0.24, 0],
};

function lookOf(seed) {
  const roll = dice(`look ${seed}`);
  const retval = {
    skin: pick(SKINS, roll),
    hair: pick(HAIRS, roll),
    haircut: pick(HAIRCUTS, roll),
    shirt: pick(SHIRTS, roll),
    trousers: pick(TROUSERS, roll),
    extra: pick(['glasses', 'headphones', 'none', 'none'], roll),
  };
  return retval;
}

function limb(color, radius, length, position) {
  const retval = part(new CapsuleGeometry(radius, length, 3, 10), color, position);
  return retval;
}

function hairParts({ hair, haircut, shirt }) {
  // A dome a little larger than the head, set back so that the forehead stays free.
  const crown = ball(hair, 0.24, [0, 1.165, -0.048], [1, 0.95, 0.93]);
  const nape = box(hair, [0.42, 0.26, 0.16], [0, 1.08, -0.145], { radius: 0.075 });
  const fringe = [
    ball(hair, 0.12, [0.07, 1.305, 0.075], [1.25, 0.6, 1]),
    ball(hair, 0.1, [-0.09, 1.295, 0.085], [1.1, 0.62, 0.95]),
  ];
  let retval = [crown, nape, ...fringe];
  if (haircut === 'long') {
    retval.push(box(hair, [0.45, 0.5, 0.17], [0, 0.98, -0.15], { radius: 0.083 }));
    retval.push(...[-1, 1].map((side) => box(hair, [0.075, 0.4, 0.2], [side * 0.212, 1.05, -0.04], { radius: 0.036 })));
  } else if (haircut === 'bun') {
    retval.push(ball(hair, 0.1, [0, 1.43, -0.1]));
  } else if (haircut === 'curly') {
    retval = [nape];
    for (let i = 0; i < 17; i += 1) {
      const around = i * 2.4;
      const reach = Math.sqrt(i / 17) * 0.2;
      retval.push(ball(hair, 0.085, [Math.sin(around) * reach, 1.31 - reach * 0.5, Math.cos(around) * reach - 0.02]));
    }
  } else if (haircut === 'beanie') {
    retval = [
      nape,
      ball(shirt, 0.245, [0, 1.2, -0.01], [0.97, 0.86, 0.92]),
      part(new TorusGeometry(0.212, 0.036, 8, 20), shirt, [0, 1.225, -0.005], [Math.PI / 2 - 0.08, 0, 0], [1.02, 0.97, 1.2]),
      ball('#f4ead5', 0.052, [0, 1.43, -0.01]),
    ];
  } else if (haircut === 'cap') {
    retval = [
      nape,
      ball(shirt, 0.245, [0, 1.2, -0.01], [0.97, 0.74, 0.92]),
      box(shirt, [0.3, 0.025, 0.16], [0, 1.25, 0.245], { radius: 0.012, turn: [-0.08, 0, 0] }),
    ];
  }
  return retval;
}

function extraParts(extra) {
  let retval = [];
  if (extra === 'glasses') {
    retval = [
      ...[-1, 1].map((side) => part(new TorusGeometry(0.052, 0.009, 6, 18), INK, [side * 0.085, 1.1, 0.212])),
      box(INK, [0.07, 0.012, 0.01], [0, 1.105, 0.216], { radius: 0.004 }),
    ];
  } else if (extra === 'headphones') {
    retval = [
      part(new TorusGeometry(0.235, 0.02, 6, 20, Math.PI), INK, [0, 1.12, -0.01], undefined, [1.03, 1.14, 1.4]),
      ...[-1, 1].map((side) => rod('#d9a441', [0.06, 0.06, 0.05], [side * 0.238, 1.09, -0.01], [0, 0, Math.PI / 2])),
    ];
  }
  return retval;
}

function bodyParts(look) {
  const { skin, shirt, trousers, extra } = look;
  const shade = part(new TorusGeometry(0.034, 0.007, 5, 10, Math.PI), '#7c3a33', [0, 1.035, 0.197], [0.1, 0, Math.PI]);
  const retval = {
    hips: [box(trousers, [0.31, 0.17, 0.23], [0, 0.465, 0], { radius: 0.075 })],
    chest: [
      box(shirt, [0.36, 0.43, 0.26], [0, 0.69, 0], { radius: 0.12 }),
      rod(skin, [0.06, 0.07, 0.08], [0, 0.9, 0]),
      part(new TorusGeometry(0.078, 0.022, 6, 16), shirt, [0, 0.885, 0.005], [Math.PI / 2, 0, 0]),
    ],
    head: [
      box(skin, [0.43, 0.39, 0.39], [0, 1.1, 0], { radius: 0.175 }),
      ...[-1, 1].flatMap((side) => [
        ball(skin, 0.042, [side * 0.218, 1.085, 0]),
        ball(INK, 0.026, [side * 0.085, 1.1, 0.186], [0.9, 1.2, 0.5]),
        ball('#ffffff', 0.008, [side * 0.085 + 0.009, 1.112, 0.2]),
        ball('#e88f7d', 0.03, [side * 0.135, 1.045, 0.172], [1, 0.6, 0.4]),
        box(look.hair, [0.065, 0.014, 0.02], [side * 0.085, 1.16, 0.188], { radius: 0.006, turn: [0, 0, side * -0.12] }),
      ]),
      ball(skin, 0.021, [0, 1.07, 0.2]),
      shade,
      ...hairParts(look),
      ...extraParts(extra),
    ],
  };
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    retval[`arm${side}`] = [limb(shirt, 0.056, 0.13, [x * 0.213, 0.73, 0])];
    retval[`fore${side}`] = [limb(shirt, 0.048, 0.08, [x * 0.225, 0.585, 0]), ball(skin, 0.052, [x * 0.225, 0.5, 0])];
    retval[`leg${side}`] = [limb(trousers, 0.075, 0.12, [x * 0.085, 0.35, 0])];
    retval[`shin${side}`] = [
      limb(trousers, 0.062, 0.1, [x * 0.085, 0.16, 0]),
      box('#efe7da', [0.125, 0.04, 0.21], [x * 0.085, 0.02, 0.03], { radius: 0.018 }),
      box('#b5483a', [0.12, 0.075, 0.19], [x * 0.085, 0.07, 0.028], { radius: 0.036 }),
    ];
  }
  return retval;
}

function buildBody(look) {
  const names = Object.keys(JOINTS);
  const parts = isPixelArt ? castParts(look) : bodyParts(look);
  const counts = names.map((name) => parts[name].reduce((sum, item) => sum + item.attributes.position.count, 0));
  const geometry = join(names.flatMap((name) => parts[name]));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const index = new Uint16Array(total * 4);
  const weight = new Float32Array(total * 4);
  let vertex = 0;
  counts.forEach((count, bone) => {
    for (const end = vertex + count; vertex < end; vertex += 1) {
      index[vertex * 4] = bone;
      weight[vertex * 4] = 1;
    }
  });
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));

  const bones = {};
  for (const [name, [parent, x, y, z]] of Object.entries(JOINTS)) {
    const bone = new Bone();
    const [, px, py, pz] = JOINTS[parent] ?? [null, 0, 0, 0];
    bone.position.set(x - px, y - py, z - pz);
    if (parent) bones[parent].add(bone);
    bones[name] = bone;
  }
  const mesh = new SkinnedMesh(geometry, solid);
  mesh.add(bones.hips);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(Object.values(bones)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const retval = { mesh, bones };
  return retval;
}

// --- Poses ---
// Each gives the angles of the joints at a moment. Below 0, an arm or a leg swings to the front.

const SITTING = { drop: SEAT_DROP, legL: [-1.5, 0.08], legR: [-1.5, -0.08], shinL: [1.35], shinR: [1.35] };

const POSES = {
  typing: (time) => {
    const tap = (shift) => Math.sin(time * 17 + shift) * Math.max(0, Math.sin(time * 1.7 + shift)) * 0.09;
    const retval = {
      ...SITTING,
      chest: [0.1, Math.sin(time * 0.5) * 0.04],
      head: [0.14 + Math.sin(time * 0.9) * 0.03, Math.sin(time * 0.43) * 0.16],
      armL: [-0.62 + tap(0) * 0.3, 0, -0.05],
      armR: [-0.62 + tap(2) * 0.3, 0, 0.05],
      foreL: [-0.98 + tap(0), 0, -0.42],
      foreR: [-0.98 + tap(2), 0, 0.42],
    };
    return retval;
  },
  waving: (time) => {
    const retval = {
      ...SITTING,
      chest: [0, 0.14, 0.05],
      head: [-0.12, 0.26, Math.sin(time * 2) * 0.05],
      armL: [-0.5],
      foreL: [-1, 0, -0.5],
      armR: [-0.3, 0, -2.75],
      foreR: [0, 0, Math.sin(time * 7) * 0.45],
    };
    return retval;
  },
  coffee: (time) => {
    const sip = Math.max(0, Math.min(1, Math.sin(time * 0.7) * 4 - 2.6));
    const retval = {
      ...SITTING,
      chest: [-0.1],
      head: [-0.06 - sip * 0.16, Math.sin(time * 0.31) * 0.4],
      armL: [-0.45],
      foreL: [-1.05, 0, -0.5],
      armR: [-0.55 - sip * 0.5, 0, 0.1],
      foreR: [-1.15 - sip * 1, 0, 0.3 + sip * 0.25],
    };
    return retval;
  },
  asleep: (time) => {
    const breath = Math.sin(time * 1.2);
    const retval = {
      ...SITTING,
      chest: [0.78 + breath * 0.02],
      head: [0.42 + breath * 0.02, 0.5, 0.28],
      armL: [-1.95, 0, -0.35],
      armR: [-1.95, 0, 0.35],
      foreL: [-0.2, 0, -1.2],
      foreR: [-0.2, 0, 1.2],
    };
    return retval;
  },
  walking: (time) => {
    const swing = Math.sin(time * 9.5);
    const retval = {
      drop: Math.abs(Math.cos(time * 9.5)) * 0.03 - 0.01,
      chest: [0.06, swing * 0.08],
      head: [0.02],
      armL: [swing * 0.6, 0, 0.1],
      armR: [-swing * 0.6, 0, -0.1],
      foreL: [-0.45],
      foreR: [-0.45],
      legL: [-swing * 0.62],
      legR: [swing * 0.62],
      shinL: [Math.max(0, Math.cos(time * 9.5)) * 0.75],
      shinR: [Math.max(0, -Math.cos(time * 9.5)) * 0.75],
    };
    return retval;
  },
  talking: (time) => {
    const beat = Math.sin(time * 3.1);
    const retval = {
      chest: [0.03, beat * 0.06],
      head: [0.1 + Math.sin(time * 5.3) * 0.06, beat * 0.08, Math.sin(time * 1.9) * 0.05],
      armL: [-0.45 - Math.max(0, beat) * 0.5, 0, 0.12],
      foreL: [-1.25 - beat * 0.3, 0, 0.2],
      armR: [-0.35 - Math.max(0, -beat) * 0.5, 0, -0.12],
      foreR: [-1.25 + beat * 0.3, 0, -0.2],
    };
    return retval;
  },
  listening: (time) => {
    const retval = {
      chest: [0.02],
      head: [0.1 + Math.max(0, Math.sin(time * 2.6)) * 0.1],
      armL: [0, 0, 0.06],
      armR: [0, 0, -0.06],
      foreL: [-0.25],
      foreR: [-0.25],
    };
    return retval;
  },
};

const cup = () => {
  const retval = new Mesh(join([rod('#f4ead5', [0.045, 0.038, 0.09], [0, 0, 0]), rod('#4a2c1c', [0.038, 0.038, 0.01], [0, 0.042, 0])]), solid);
  retval.castShadow = true;
  return retval;
};

const snoreTexture = paintTexture(64, 64, (context) => {
  context.font = '700 52px "American Typewriter", "Courier New", monospace';
  context.textAlign = 'center';
  context.fillStyle = style?.snore ?? '#fff3d6';
  context.fillText('z', 32, 46);
});

// --- Figures: who can stand, walk and talk in the room ---

export function buildPerson(seed) {
  const look = seed === 'you' ? YOUR_LOOK : lookOf(seed);
  const { mesh, bones } = buildBody(isPixelArt ? castFor(seed) : look);
  const roll = dice(`time ${seed}`);
  const offset = roll() * 60;
  const mug = cup();
  mug.position.set(0, -0.15, 0.05);
  mug.rotation.x = 1.5;
  bones.foreR.add(mug);
  const snores = [0, 1, 2].map(() => {
    const snore = new Sprite(new SpriteMaterial({ map: snoreTexture, transparent: true, depthWrite: false }));
    mesh.add(snore);
    return snore;
  });
  const angles = Object.fromEntries(Object.keys(JOINTS).map((name) => [name, [0, 0, 0]]));
  let drop = 0;

  // Moves every joint part of the way to the pose, so that one pose flows into the next. With no time, it jumps there.
  function pose(name, clock, seconds, { glance = 0, isSitting = false } = {}) {
    const time = clock + offset;
    const goal = { ...POSES[name](time), ...(isSitting ? SITTING : {}) };
    const step = seconds ? 1 - Math.exp(-seconds * 11) : 1;
    drop += ((goal.drop ?? 0) - drop) * step;
    bones.hips.position.y = JOINTS.hips[2] + drop;
    for (const [joint, now] of Object.entries(angles)) {
      const [x = 0, y = 0, z = 0] = goal[joint] ?? [];
      const turn = joint === 'head' ? y + glance * 0.65 : joint === 'chest' ? y + glance * 0.3 : y;
      [x, turn, z].forEach((value, axis) => { now[axis] += (value - now[axis]) * step; });
      bones[joint].rotation.set(...now);
    }
    mug.visible = name === 'coffee';
    snores.forEach((snore, i) => {
      const rise = (time * 0.28 + i / 3) % 1;
      snore.visible = name === 'asleep';
      snore.position.set(0.12 + rise * 0.22, 0.95 + rise * 0.6, 0.4);
      snore.scale.setScalar((0.1 + rise * 0.14) * (isPixelArt ? 2 : 1));
      snore.material.opacity = Math.sin(rise * Math.PI);
    });
  }

  const height = isPixelArt ? 1.54 : 1.42;
  const retval = { mesh, pose, height, sittingHeight: height - 0.09 };
  return retval;
}

export function buildRobot(seed) {
  const roll = dice(`robot ${seed}`);
  const accent = pick(['#5fd3e8', '#ffb454', '#b79bff', '#8be28b', '#ff8fa8'], roll);
  const body = new Mesh(join([
    box('#e9e6f0', [0.3, 0.24, 0.24], [0, 0.4, 0], { radius: 0.09 }),
    box('#1d1b26', [0.23, 0.14, 0.03], [0, 0.41, 0.112], { radius: 0.014 }),
    box('#c9c5d6', [0.2, 0.1, 0.17], [0, 0.25, 0], { radius: 0.048 }),
    rod('#8f8b9e', [0.008, 0.008, 0.09], [0, 0.56, 0]),
    ...[-1, 1].flatMap((side) => [
      rod(accent, [0.035, 0.035, 0.03], [side * 0.16, 0.41, 0], [0, 0, Math.PI / 2]),
      limb('#c9c5d6', 0.02, 0.07, [side * 0.135, 0.25, 0.04]),
    ]),
  ]), solid);
  const lights = new Mesh(join([
    ...[-1, 1].map((side) => ball(accent, 0.02, [side * 0.052, 0.415, 0.128], [1, 1.4, 0.4])),
    ball(accent, 0.026, [0, 0.62, 0]),
    part(new TorusGeometry(0.06, 0.012, 6, 18), accent, [0, 0.17, 0], [Math.PI / 2, 0, 0]),
  ]), new MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  body.castShadow = true;
  const mesh = new Group();
  const hover = new Group();
  hover.add(body, lights);
  mesh.add(hover);
  const offset = roll() * 60;

  function pose(name, clock, seconds, { glance = 0 } = {}) {
    const time = clock + offset;
    const isTalking = name === 'talking';
    hover.position.y = 0.1 + Math.sin(time * 2.4) * 0.03;
    hover.rotation.set(0.06 + (isTalking ? Math.sin(time * 8) * 0.08 : 0), glance + Math.sin(time * 0.8) * 0.25, Math.sin(time * 1.7) * 0.05);
  }

  const retval = { mesh, pose, height: 0.78, sittingHeight: 0.78 };
  return retval;
}
