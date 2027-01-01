// A whole month of the office in one song. Each session takes a desk when it first speaks, works when it worked, and
// sleeps when it was silent. The song ends the month at midnight. All words and times come from the cues.
import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFSoftShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer,
} from './three.module.js';
import { ball, box, dice, join, rod } from './kit.js';
import { buildPerson, buildRobot } from './people.js';
import { buildDesk, buildRoom, planRoom, solid } from './room.js';

// --- Time ---

const FPS = 30;
const INTRO = 1.4;
const TAIL = 6.5;
const BEAT = 0.65;

const cues = await (await fetch('/cues.json')).json();
const { cast, calls, letters, tallies, daily, score, starts, bubbles, lines, captions, days } = cues;
const LENGTH = INTRO + cues.length + TAIL;
// The month begins with the first word and ends on the held note.
const [DAWN, MIDNIGHT] = [starts['v1.1'] - 0.35, starts.hold];
const [ALONE, MAJOR] = [starts.m1, starts.c0];
const PER_DAY = (MIDNIGHT - DAWN) / days;
const dayAt = (second) => (second - DAWN) / PER_DAY;
const timeOf = (day) => DAWN + day * PER_DAY;

const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => {
  const share = clamp(value);
  const retval = share * share * (3 - 2 * share);
  return retval;
};
const ramp = (now, start, end) => smooth((now - start) / (end - start));
const mix = (a, b, share) => a + (b - a) * share;
// How far a moment is inside a span, with soft ends.
const during = (now, start, end, soft = 0.35) => ramp(now, start, start + soft) * (1 - ramp(now, end - soft, end));

const REFRAINS = [[starts['r1.1'], starts.i1 + 1], [starts['r2.1'], starts['r3.1']], [starts['r3.1'], ALONE]];
const refrainAt = (second) => REFRAINS.findIndex(([start, end]) => second >= start - 0.4 && second < end);
const sections = Object.values(starts).sort((a, b) => a - b);
const beatAt = (second) => (second - (sections.findLast((start) => start <= second) ?? 0)) / BEAT;

// --- The set ---

const element = (id) => document.getElementById(id);
const world = new Scene();
world.background = new Color('#070a16');
world.fog = new Fog('#070a16', 60, 150);
const renderer = new WebGLRenderer({ canvas: element('room'), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
const camera = new PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 400);

const plan = planRoom(cast.length);
const room = buildRoom(plan);
for (const { userData } of room.userData.lamps) userData.hanging.visible = false;
for (const lamp of room.userData.lamps) lamp.visible = false;
world.add(room);

const sky = new HemisphereLight('#8f97ff', '#2a2438', 0.5);
const sun = new DirectionalLight('#ffffff', 1);
sun.target.position.set(plan.width / 2, 0, plan.depth / 2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 0.1, far: 90 });
const spot = new PointLight('#fff0d0', 0, 7, 1.4);
world.add(sky, sun, sun.target, spot);

// The first session sits in the middle of the front row, those who speak sit beside it, and the others around them.
const front = plan.seats.length - plan.columns;
const middle = front + Math.floor(plan.columns / 2);
const HOME = plan.seats[middle];
const speakers = [...new Set(bubbles.map(({ who }) => who).filter((who) => typeof who === 'number' && who > 0))];
const nearest = [...plan.seats].sort((a, b) => Math.hypot(a.x - HOME.x, a.z - HOME.z) - Math.hypot(b.x - HOME.x, b.z - HOME.z));
const beside = [1, -1, 2, -2, 3, -3].map((step) => plan.seats[middle + step]);
const seats = [];
seats[0] = HOME;
speakers.forEach((who, i) => { seats[who] = beside[i]; });
const free = nearest.filter((seat) => !seats.includes(seat));
cast.forEach((_, i) => { seats[i] ??= free.shift(); });

// Snow falls outside, and stars stand behind it.
const thrown = new Group();
const tint = (color, options = {}) => new MeshBasicMaterial({ color, toneMapped: false, ...options });
const many = (geometry, material, count) => {
  const retval = new InstancedMesh(geometry, material, count);
  retval.frustumCulled = false;
  world.add(retval);
  return retval;
};
const roll = dice('winter');
const flakes = Array.from({ length: 2600 }, () => {
  let [x, z] = [0, 0];
  do [x, z] = [mix(-32, plan.width + 32, roll()), mix(-22, plan.depth + 34, roll())];
  while (x > -0.6 && x < plan.width + 0.6 && z > -0.6 && z < plan.depth + 0.6);
  const retval = { x, z, y: roll() * 24, speed: 0.9 + roll() * 0.8, sway: roll() * 6 };
  return retval;
});
const snow = many(ball('#ffffff', 0.026, [0, 0, 0]), tint('#c9d6f2'), flakes.length);
const stars = many(ball('#ffffff', 0.22, [0, 0, 0]), tint('#dfe8ff', { fog: false, transparent: true }), 700);
for (let i = 0; i < 700; i += 1) {
  const [around, high] = [roll() * Math.PI * 2, roll() * 1.45 - 0.35];
  thrown.position.set(plan.width / 2 + Math.sin(around) * Math.cos(high) * 170, Math.sin(high) * 170, Math.cos(around) * Math.cos(high) * 170);
  thrown.scale.setScalar(0.4 + roll() * 1.1);
  thrown.updateMatrix();
  stars.setMatrixAt(i, thrown.matrix);
}

// --- The people ---

const BONES = ['hips', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR'];

function newSinger(seed, index) {
  const rig = buildPerson(seed);
  const bones = Object.fromEntries(BONES.map((name, i) => [name, rig.mesh.skeleton.bones[i]]));
  const mouth = new Mesh(ball('#4a1518', 0.036, [0, 0, 0], [1, 1, 0.45]), solid);
  mouth.position.set(0, 0.125, 0.199);
  bones.head.add(mouth);
  world.add(rig.mesh);
  const retval = { rig, bones, mouth, index, roll: dice(`voice ${seed}`)() };
  return retval;
}

const you = newSinger('you', -1);
const baton = new Mesh(rod('#fff6e0', [0.006, 0.011, 0.42], [0, -0.36, 0.1], [-0.5, 0, 0]), solid);
you.bones.foreR.add(baton);
const guest = buildRobot('guest from the future');
guest.mesh.scale.setScalar(1.25);
world.add(guest.mesh);
const note = new Mesh(box('#fffaf0', [0.3, 0.012, 0.22], [0, 0, 0], { radius: 0.004 }), solid);
world.add(note);

const PARTS = ['S', 'S', 'S', 'S', 'A', 'A', 'A', 'T', 'T', 'T', 'B', 'B'];
const desks = plan.seats.map((seat, i) => {
  const desk = buildDesk(`seat ${i}`);
  desk.position.set(seat.x, 0, seat.z);
  world.add(desk);
  return desk;
});
const singers = cast.map(({ id, spans }, i) => {
  const singer = newSinger(id, i);
  const seat = seats[i];
  const retval = Object.assign(singer, {
    seat, spans, desk: desks[plan.seats.indexOf(seat)], comes: timeOf(spans[0][0]), glow: 0, part: i ? PARTS[i % PARTS.length] : 'solo',
    // The far ones go to sleep first.
    sleeps: ALONE + 0.4 + (1 - Math.min(1, Math.hypot(seat.x - HOME.x, seat.z - HOME.z) / 24)) * 6.2 + singer.roll * 0.5,
  });
  return retval;
});
// The second child joins in the second verse, and the third one after it.
const SECOND = singers[speakers[0] ?? 1];
const THIRD = singers[speakers[1] ?? 2];

const wave = (second) => beatAt(second) * Math.PI * 2;
const ARMS = {
  singing: (second, singer) => {
    const sway = Math.sin(wave(second) / 4 + 0.3);
    const retval = {
      chest: [-0.03, 0, sway * 0.06], head: [-0.12 + Math.sin(wave(second) / 2 + singer.roll) * 0.03, 0, sway * 0.07],
      armL: [-0.2, 0, 0.12], armR: [-0.2, 0, -0.12], foreL: [-0.35, 0, -0.1], foreR: [-0.35, 0, 0.1],
    };
    return retval;
  },
  // One arm up and from side to side, all of them together.
  waving: (second, singer) => {
    const sway = Math.sin(wave(second) / 4);
    const retval = {
      chest: [-0.05, 0, sway * 0.08], head: [-0.2, 0, sway * 0.08],
      armL: [-0.2, 0, 0.12], foreL: [-0.35, 0, -0.1], armR: [-0.15, 0, -2.75 + sway * 0.3 + singer.roll * 0.06], foreR: [0, 0, sway * 0.3],
    };
    return retval;
  },
  cheering: (second, { roll: own }) => {
    const pump = Math.abs(Math.sin(wave(second) / 4 + own * 0.5));
    const retval = {
      chest: [-0.12 + pump * 0.1, 0, 0], head: [-0.32 + pump * 0.1, 0, 0],
      armL: [-2.5 - pump * 0.4, 0, 0.3], armR: [-2.5 - pump * 0.4, 0, -0.3], foreL: [-0.4 + pump * 0.3, 0, 0], foreR: [-0.4 + pump * 0.3, 0, 0],
    };
    return retval;
  },
  conducting: (second) => {
    const [across, down] = [Math.sin(wave(second) / 4), Math.cos(wave(second) / 2)];
    const retval = {
      chest: [0.04, across * 0.08, 0], head: [-0.04 + down * 0.04, across * 0.08, 0],
      armL: [-1.25 - down * 0.28, 0, 0.35 + across * 0.2], foreL: [-0.55 - down * 0.25, 0, 0],
      armR: [-1.45 - down * 0.4, 0, -0.35 + across * 0.3], foreR: [-0.5 - down * 0.35, 0, 0],
    };
    return retval;
  },
};

// Puts someone in a place in a pose of the office, with the arms above as far as `share` says.
function pose(person, { at, yaw = 0, rest = 'listening', arms = null, share = 1, open = 0, isSitting = false, haste = 0.5 }, second, clock, seconds) {
  const { rig, bones, mouth } = person;
  rig.mesh.position.set(...at);
  rig.mesh.rotation.y = yaw;
  rig.pose(rest, clock, seconds === null ? 0 : seconds * haste, { isSitting });
  if (arms && share > 0) {
    for (const [name, goal] of Object.entries(ARMS[arms](second, person))) {
      const { x, y, z } = bones[name].rotation;
      bones[name].rotation.set(mix(x, goal[0] ?? 0, share), mix(y, goal[1] ?? 0, share), mix(z, goal[2] ?? 0, share));
    }
  }
  mouth.visible = open > 0.02;
  mouth.scale.set(0.75 + open * 0.2, 0.2 + open * 0.95, 1);
}

// How wide a mouth is open: as long as this part has a note.
function voice(part, second, late = 0) {
  const now = second - late * 0.03;
  const note = score[part].find(([from, to]) => now >= from && now < to - 0.03);
  const retval = note ? 0.45 + 0.55 * Math.sin(Math.sqrt((now - note[0]) / (note[1] - note[0])) * Math.PI) : 0;
  return retval;
}
const talk = (clock) => 0.3 + 0.3 * Math.sin(clock * 21);

function sings(singer, second) {
  const { index, part, roll: own } = singer;
  let retval = 0;
  if (index === 0) retval = Math.max(voice('solo', second), refrainAt(second) >= 0 && second < ALONE ? voice('S', second) : 0);
  else if (singer === SECOND && second > starts.i2 && second < starts['r2.1'] - 0.4) retval = voice('verse', second);
  else if (singer === THIRD && second > starts['v2.4'] + 1.9 && second < starts['r2.1'] - 0.4) retval = voice('verse', second);
  // The low voices come in the second refrain.
  else if (refrainAt(second) >= 0) retval = voice(part === 'B' && refrainAt(second) === 0 ? 'T' : part, second, own);
  return retval;
}

// --- Letters, sparks and sheets ---

const paper = join([
  box('#fffaf0', [0.42, 0.02, 0.29], [0, 0, 0], { radius: 0.006 }),
  box('#6f95f2', [0.09, 0.014, 0.09], [0, 0.012, 0.005], { radius: 0.006, turn: [0, 0.785, 0] }),
]);
const mail = letters.map(([day, from, to]) => {
  const [start, end] = [from, to].map((index) => new Vector3(seats[index].x, 1.2, seats[index].z + 0.25));
  const retval = { at: timeOf(day), start, end, high: 0.7 + start.distanceTo(end) * 0.18 };
  return retval;
});
const flying = many(paper, new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 80);
const sparks = many(ball('#ffffff', 0.05, [0, 0, 0]), tint('#ffc45a'), 2600);
const flights = calls.map(([day, index]) => {
  const retval = { at: timeOf(day), seat: seats[index], across: (roll() - 0.5) * 1.5, along: (roll() - 0.5) * 1.5, high: 0.8 + roll() * 1.3 };
  return retval;
});
const sheets = many(box('#ffffff', [0.3, 0.02, 0.4], [0, 0, 0], { radius: 0.006 }), tint('#ffb52e'), Math.max(1, cues.pulls));
const burst = Array.from({ length: cues.pulls }, () => {
  const retval = { x: roll() * plan.width, z: roll() * plan.depth, high: 3 + roll() * 6, late: roll() ** 2 * 1.5, spin: roll() * 6 };
  return retval;
});
const LETTER = 1.15;
const SPARK = 0.8;

// Draws those of the list, in the order of their times, that are in the air now.
function flyAll(mesh, list, second, takes, place) {
  let shown = 0;
  let i = list.findIndex(({ at }) => at > second - takes);
  while (i >= 0 && i < list.length && list[i].at <= second && shown < mesh.instanceMatrix.count) {
    place(list[i], (second - list[i].at) / takes, i);
    thrown.updateMatrix();
    mesh.setMatrixAt(shown, thrown.matrix);
    shown += 1;
    i += 1;
  }
  mesh.count = shown;
  mesh.instanceMatrix.needsUpdate = true;
}

function flyEverything(second, clock) {
  flyAll(flying, mail, second, LETTER, ({ start, end, high }, share) => {
    thrown.position.lerpVectors(start, end, smooth(share));
    thrown.position.y += Math.sin(smooth(share) * Math.PI) * high;
    thrown.rotation.set(0.5, share * 7, Math.cos(share * 7) * 0.3);
    thrown.scale.setScalar(1.2);
  });
  flyAll(sparks, flights, second, SPARK, ({ seat, across, along, high }, share, i) => {
    thrown.position.set(seat.x + across * share, 0.85 + high * 4 * share * (1 - share * 0.8), seat.z + 0.3 + along * share);
    thrown.rotation.set(share * 5 + i, share * 7, 0);
    thrown.scale.setScalar(1 - share ** 3);
  });
  sheets.visible = second > MIDNIGHT && second < MAJOR;
  if (sheets.visible) {
    burst.forEach(({ x, z, high, late, spin }, i) => {
      const age = Math.max(0, second - MIDNIGHT - late * 0.6);
      const up = high * (1 - Math.exp(-age * 2.6));
      thrown.position.set(x + Math.sin(age * 1.3 + spin) * 0.6, Math.max(0.02, 0.9 + up - Math.max(0, age - 0.8) * 1.05), z + Math.cos(age + spin) * 0.4);
      const isDown = thrown.position.y < 0.05;
      thrown.rotation.set(isDown ? 0 : Math.sin(age * 2 + spin), spin + (isDown ? 0 : age), isDown ? 0 : Math.cos(age * 1.7 + spin));
      thrown.scale.setScalar(age > 0 ? 1 : 0);
      thrown.updateMatrix();
      sheets.setMatrixAt(i, thrown.matrix);
    });
    sheets.instanceMatrix.needsUpdate = true;
  }
  thrown.rotation.set(0, 0, 0);
  flakes.forEach(({ x, y, z, speed, sway }, i) => {
    thrown.position.set(x + Math.sin(clock * 0.8 + sway) * 0.5, ((y - clock * speed) % 24 + 24) % 24 - 4, z);
    thrown.scale.setScalar(1);
    thrown.updateMatrix();
    snow.setMatrixAt(i, thrown.matrix);
  });
  snow.instanceMatrix.needsUpdate = true;
}

// --- The camera ---

const { x: X, z: Z } = HOME;
const CENTER = plan.width / 2;
// Each shot: when it begins, and where the camera goes from and to: [eye, look].
const SHOTS = [
  [-INTRO, [[X + 9, 10, Z + 27], [X - 1, 1.5, Z - 7]], [[X + 1.5, 3.2, Z + 11.5], [X - 0.6, 0.9, Z]]],
  [6.6, [[X + 1.8, 1.9, Z + 8.4], [X - 0.55, 0.95, Z + 0.7]], [[X + 1.4, 1.75, Z + 7.5], [X - 0.5, 0.95, Z + 0.7]]],
  [DAWN, [[X + 1.1, 1.35, Z + 5.4], [X - 0.1, 0.95, Z]], [[X + 0.5, 1.25, Z + 4.3], [X, 0.95, Z]]],
  [starts['v1.3'] - 0.3, [[X - 5.5, 3.2, Z + 11], [X + 0.3, 0.9, Z - 2]], [[X - 7.5, 5, Z + 14], [X + 0.3, 0.6, Z - 3]]],
  [starts['v1.7'] - 0.3, [[X - 1.7, 1.2, Z + 5.2], [X + 0.1, 0.95, Z]], [[X - 1, 1.4, Z + 6.4], [X, 0.95, Z]]],
  [starts['r1.1'] - 0.35, [[X, 2, Z + 10.5], [X, 1.3, Z - 1]], [[X + 1, 6.5, Z + 19], [X, 0.7, Z - 4]]],
  [starts['r1.5'] - 0.3, [[X + 8.5, 2.2, Z + 6.5], [X, 0.8, Z - 3]], [[X + 5, 3.6, Z + 9.5], [X - 0.6, 0.7, Z - 3]]],
  [starts.i1 + 0.5, [[X - 9, 8.5, Z + 13], [X, 1, Z - 4.5]], [[X - 5, 7, Z + 14], [X, 1, Z - 4]]],
  [starts['v2.1'] - 0.4, [[X + 1.6, 1.4, Z + 6.8], [X + 0.9, 1, Z]], [[X + 1.7, 1.4, Z + 6], [X + 1.2, 1, Z]]],
  [starts['v2.3'] - 0.4, [[X - 1.8, 1.4, Z + 6.8], [X - 0.9, 1, Z]], [[X - 1.9, 1.4, Z + 6], [X - 1.2, 1, Z]]],
  [starts['v2.5'] - 0.4, [[X + 2.6, 1.7, Z + 7.6], [X + 2.2, 1, Z]], [[X + 2.9, 1.6, Z + 6.8], [X + 2.6, 1, Z]]],
  [starts['v2.7'] - 0.4, [[X + 1.6, 1.8, Z + 8.6], [X - 0.9, 1, Z + 0.8]], [[X + 1.2, 1.7, Z + 7.8], [X - 0.9, 1, Z + 0.8]]],
  [starts['r2.1'] - 0.35, [[X, 1.5, Z + 9], [X, 1.7, Z - 2]], [[X, 9, Z + 24], [X, 0.6, Z - 7]]],
  [starts['r2.4'], [[X - 11, 3, Z + 5.5], [X - 1, 0.8, Z - 5]], [[X - 9, 5, Z + 9], [X, 0.6, Z - 5]]],
  [starts['r2.7'] - 0.3, [[X + 13, 7, Z + 8], [X, 0.4, Z - 7]], [[X + 10, 9, Z + 14], [X, 0.4, Z - 7]]],
  [starts['r3.1'] - 0.35, [[X, 1.5, Z + 7.5], [X, 1.4, Z - 2]], [[X, 4, Z + 15], [X, 1.4, Z - 5]]],
  [starts['r3.4'], [[X - 14, 9, Z + 15], [CENTER, 0.2, Z - 9]], [[CENTER, 21, Z + 41], [CENTER, 0.6, Z - 11]]],
  [MIDNIGHT, [[X, 2.2, Z + 11], [X, 2.2, Z - 3]], [[X, 15, Z + 32], [X, 1.6, Z - 9]]],
  [ALONE, [[X, 15, Z + 32], [X, 1.6, Z - 9]], [[X + 0.8, 2, Z + 8], [X, 0.95, Z]]],
  [MAJOR, [[X + 0.8, 2, Z + 8], [X, 0.95, Z]], [[X + 1.3, 1.6, Z + 6.8], [X + 0.6, 0.85, Z + 0.4]]],
];

function shoot(second) {
  const i = Math.max(0, SHOTS.findLastIndex(([start]) => second >= start));
  const [start, from, to] = SHOTS[i];
  const end = i + 1 < SHOTS.length ? SHOTS[i + 1][0] : start + 9;
  const share = clamp((second - start) / (end - start));
  const eased = start === ALONE ? smooth(share) : mix(share, smooth(share), 0.5);
  const [eye, look] = [0, 1].map((k) => new Vector3(...from[k]).lerp(new Vector3(...to[k]), eased));
  camera.position.copy(eye);
  camera.lookAt(look);
  camera.updateMatrixWorld();
}

// --- What happens ---

const NIGHT = { sky: new Color('#6f86e8'), sun: new Color('#8fa4ff'), space: new Color('#070a16') };
const NOON = { sky: new Color('#cfe4ff'), sun: new Color('#fff0d8'), space: new Color('#17395a') };
const DUSK = new Color('#ff8f6a');
const GOLD = new Color('#ffc878');
const color = new Color();

function light(second) {
  const day = dayAt(second);
  const isMonth = second >= DAWN && second < MIDNIGHT;
  const hour = isMonth ? (day % 1) * 24 : 0;
  // The sun is up from 7 to 18.
  const high = Math.max(0, Math.sin((hour - 7) / 11 * Math.PI)) * Number(hour > 7 && hour < 18);
  const low = high > 0 ? 1 - Math.min(1, high * 1.6) : 0;
  const party = second >= MIDNIGHT ? 1 - ramp(second, ALONE - 0.5, ALONE + 5) : refrainAt(second) >= 0 ? 0.4 : 0;
  const dawn = ramp(second, MAJOR - 0.5, MAJOR + 5);
  sky.color.copy(NIGHT.sky).lerp(NOON.sky, high);
  sky.intensity = 1.05 + high * 0.55 + party * 1.1 + dawn * 0.35;
  color.copy(NOON.sun).lerp(DUSK, low);
  sun.color.copy(NIGHT.sun).lerp(color, high > 0 ? Math.min(1, high * 3) : dawn * 0.9);
  if (dawn > 0) sun.color.lerp(DUSK, dawn * 0.4);
  // Midnight is gold.
  const gold = second >= MIDNIGHT ? party : 0;
  sky.color.lerp(GOLD, gold * 0.7);
  sun.color.lerp(GOLD, gold * 0.8);
  sun.intensity = 1.7 + high * 1.1 + party * 1.5 + dawn * 0.6;
  // By day the shadows turn. At night the moon stands still.
  const turn = high > 0 ? mix(1, -1, (hour - 7) / 11) : 0;
  sun.position.set(plan.width / 2 + turn * 20 - (high > 0 ? 0 : 8), 17 + high * 9, plan.depth / 2 + 19);
  world.background.copy(NIGHT.space).lerp(NOON.space, high * 0.75 + dawn * 0.35);
  world.fog.color.copy(world.background);
  stars.material.opacity = 1 - high;
}

let previous = null;

function act(second, clock, passed) {
  const day = dayAt(second);
  const refrain = refrainAt(second);
  const isParty = second >= MIDNIGHT && second < ALONE;
  const hop = (own) => Math.abs(Math.sin((beatAt(second) / 2 + own * 0.12) * Math.PI));

  for (const singer of singers) {
    const { index, seat, desk, spans, comes, sleeps, roll: own, rig } = singer;
    const isHere = second >= comes;
    rig.mesh.visible = isHere;
    const { lamp, spill, letter } = desk.userData;
    const isAwake = second < MIDNIGHT ? spans.some(([from, to]) => day >= from && day < to) : second < sleeps;
    const isLeading = index === 0 && second < MAJOR + 3.2;
    const isSpeaking = bubbles.find(({ who, from, to }) => who === index && second >= from && second < to);
    const isDuet = (singer === SECOND && second > starts.i2 && second < starts['r2.1']) || (singer === THIRD && second > starts['v2.3'] && second < starts['r2.1']);
    const isUp = isHere && (isLeading || isDuet || isSpeaking || (refrain >= 0 && second > REFRAINS[refrain][0] - 0.3 + own * 0.5));
    const goal = !isHere ? 0 : isUp ? 1 : isAwake ? 0.9 : 0.12;
    singer.glow += (goal - singer.glow) * (passed === null ? 1 : 1 - Math.exp(-passed * 7));
    lamp.visible = singer.glow > 0.3;
    spill.material.color.set(singer.glow > 0.3 ? '#ffb45e' : '#7d8cff');
    spill.material.opacity = 0.05 + singer.glow * 0.4;
    // What it knows stays on the desk, for whoever comes next.
    letter.visible = false;
    if (!isHere) continue;
    const open = isSpeaking ? talk(clock) : isUp ? sings(singer, second) : 0;
    const born = passed === null || index === 0 ? 1 : ramp(second, comes, comes + 0.4);
    rig.mesh.scale.setScalar(Math.max(0.01, born));
    if (isUp) {
      const arms = isParty ? 'cheering' : refrain === 2 || (refrain === 1 && own > 0.4) ? 'waving' : 'singing';
      const height = isParty ? hop(own) * 0.22 : refrain >= 0 ? hop(own) * 0.05 : 0;
      pose(singer, { at: [seat.x, height, seat.z], arms: isSpeaking ? null : arms, rest: isSpeaking ? 'talking' : 'listening', open }, second, clock, passed);
    } else if (isAwake) {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'typing', haste: 0.8 }, second, clock * 1.6, passed);
    } else {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'asleep' }, second, clock, passed);
    }
  }

  // You come in, ask, and stay to conduct.
  const [awayX, placeX, placeZ] = [X - 9, X - 1.75, Z + 1.55];
  const arrives = 6.4;
  const isWalking = second < arrives;
  const speech = bubbles.find(({ who, from, to }) => who === 'you' && second >= from && second < to);
  const leaves = ALONE + 1;
  const gone = clamp((second - leaves) / 5);
  you.rig.mesh.visible = second > 1.5 && gone < 1;
  const share = clamp((second - 1.5) / (arrives - 1.5));
  // In the second verse others have the word, so you stand aside until you answer.
  const aside = second > starts['v2.1'] - 0.4 && second < starts['v2.7'] - 0.4 ? 7 : 0;
  const at = gone > 0 ? [mix(placeX, awayX - 3, gone), 0, placeZ] : [mix(awayX, placeX, share) - aside, 0, placeZ];
  const isConducting = second > DAWN && !speech && gone === 0;
  const yaw = gone > 0 ? -Math.PI / 2 : isWalking ? Math.PI / 2 : speech ? 0.95 : Math.PI - 0.75;
  pose(you, {
    at, yaw, rest: isWalking || gone > 0 ? 'walking' : speech ? 'talking' : 'listening', haste: 1,
    arms: isConducting ? isParty ? 'cheering' : 'conducting' : null, open: speech ? talk(clock) : 0,
  }, second, clock * (isWalking || gone > 0 ? 0.8 : 1), passed);
  baton.visible = isConducting;

  // The guest comes when the first one sleeps, and reads what it left.
  const near = ramp(second, MAJOR + 0.3, MAJOR + 4.6);
  guest.mesh.visible = second > MAJOR;
  guest.mesh.position.set(mix(X + 8, X + 1.02, near), 0, mix(Z + 2.6, Z + 1.05, near));
  guest.mesh.rotation.y = mix(-1.5, -0.35, ramp(second, MAJOR + 3.6, MAJOR + 5));
  guest.pose(bubbles.some(({ who, from, to }) => who === 'guest' && second >= from && second < to) ? 'talking' : 'listening', clock, passed);

  // What the first one knew stays on its desk, and then comes up to the guest.
  const read = ramp(second, MAJOR + 4.7, MAJOR + 5.4);
  note.visible = second > ALONE;
  note.position.set(mix(X + 0.36, X + 0.86, read), mix(0.56, 0.6, read) + Math.sin(read * Math.PI) * 0.25, mix(Z + 0.62, Z + 1.42, read));
  note.rotation.set(read * 0.9, mix(0.4, -0.35, read), 0);

  light(second);
  spot.position.set(X + (guest.mesh.visible ? 0.7 : -0.3), 2.3, Z + 2.3);
  spot.intensity = second < DAWN ? 5 * ramp(second, 4, 7) : refrain >= 0 ? 4 : 8;
  previous = second;
}

// --- Words ---

function setText(node, text, opacity) {
  if (node.textContent !== text) node.textContent = text;
  node.style.opacity = opacity;
}
const current = (list, second) => list.find(([from, to]) => second >= from && second < to);
// The counters stand side by side along the top. The last one starts again every day.
const counters = [...tallies.map(([label]) => label), 'sessions today'].map((label) => {
  const [node, value, name] = ['div', 'b', 'span'].map((tag) => document.createElement(tag));
  name.textContent = label;
  node.append(value, name);
  element('tally').append(node);
  const retval = { node, value };
  return retval;
});
const DATES = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' });

function showWords(second) {
  const line = current(lines, second);
  const shown = line ? during(second, line[0], line[1], 0.18) : 0;
  setText(element('latin'), line?.[2] ?? '', shown);
  setText(element('english'), line?.[3] ?? '', shown * 0.85);
  const caption = current(captions, second);
  setText(element('caption'), caption?.[2] ?? '', caption ? during(second, caption[0], caption[1]) : 0);

  const day = dayAt(second);
  const isOver = second >= MIDNIGHT;
  const date = isOver ? '2027' : second < DAWN ? 'November 30' : DATES.format(new Date(2026, 11, 1 + Math.floor(day)));
  const calendar = ramp(second, 2.4, 3.2) * (1 - ramp(second, cues.length - 6.5, cues.length - 5.5));
  setText(element('date'), date, calendar);
  const counts = tallies.map(([, times]) => times.filter((at) => at <= day).length);
  counters.forEach(({ value }, i) => setText(value, (counts[i] ?? daily[Math.floor(day)] ?? 0).toLocaleString('en-US'), 1));
  counters.at(-1).node.style.visibility = isOver ? 'hidden' : 'visible';
  element('tally').style.opacity = second < DAWN ? 0 : calendar * (1 - ramp(second, ALONE, ALONE + 1));

  const node = element('speech');
  const bubble = bubbles.find(({ from, to }) => second >= from && second < to);
  node.style.visibility = bubble ? 'visible' : 'hidden';
  if (bubble) {
    node.textContent = bubble.text;
    const { x, y, z } = bubble.who === 'you' ? you.rig.mesh.position : bubble.who === 'guest' ? guest.mesh.position : singers[bubble.who].rig.mesh.position;
    const top = new Vector3(x, y + (bubble.who === 'guest' ? 1.08 : 1.52), z).project(camera);
    const half = node.offsetWidth / 2 + innerHeight * 0.03;
    const left = Math.max(half, Math.min(innerWidth - half, (top.x + 1) * innerWidth / 2));
    node.style.transform = `translate(${left}px, ${(1 - top.y) * innerHeight / 2}px) translate(-50%, -100%)`;
  }
}

const line = (text, className = '') => Object.assign(document.createElement('p'), { textContent: text, className });
const { opening, closing, small, credits } = cues;
const cards = {
  opening: opening.map((text, i) => line(text, i ? '' : 'title')),
  closing: [...closing.map((text, i) => line(text, i === closing.length - 1 ? 'last' : '')), line(small, 'small'), ...credits.map((text) => line(text, 'small'))],
};

function showCards(second) {
  const isOpening = second < 20;
  const over = cues.length - 3.6;
  const card = element('card');
  const name = isOpening ? 'opening' : 'closing';
  if (card.dataset.name !== name) {
    card.dataset.name = name;
    card.replaceChildren(...cards[name]);
  }
  cards[name].forEach((node, i) => {
    const late = isOpening ? -INTRO + 0.15 + i * 0.7 : over + i * 0.55 + (i >= closing.length - 1 ? 0.8 : 0);
    node.style.opacity = smooth((second - late) / 0.5);
  });
  card.style.opacity = isOpening ? 1 - ramp(second, 2, 2.7) : ramp(second, over - 0.3, over);
  element('shade').style.opacity = isOpening ? 1 - 0.55 * ramp(second, 0, 1.2) - 0.45 * ramp(second, 1.8, 3.4) : ramp(second, over - 1.7, over);
}

// --- Frames ---

const count = Math.round(LENGTH * FPS);
let drawn = -1;

// Everything moves on by one frame at a time, so any frame can be asked for, as long as they come in order.
function frame(index) {
  // Poses settle within a few seconds, so nothing before that matters.
  if (drawn < index - 240) drawn = index - 240;
  while (drawn < index) {
    const isFirst = previous === null || drawn === index - 240;
    drawn += 1;
    const second = drawn / FPS - INTRO;
    act(second, drawn / FPS, isFirst ? null : 1 / FPS);
    if (drawn === index) {
      shoot(second);
      flyEverything(second, drawn / FPS);
      showWords(second);
      showCards(second);
      renderer.render(world, camera);
    }
  }
}

window.mass = { frame, count, fps: FPS, intro: INTRO, length: LENGTH };
