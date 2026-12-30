// The office sings: the sessions of a real weekend as the choir of Mozart's Lacrimosa. render.mjs steps this page frame
// by frame, so that the picture stays with the music however long a frame takes to draw. The cues come from a file.
import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, PointLight, Scene, Vector3, WebGLRenderer,
} from './three.module.js';
import { ball, box, dice, join, paintTexture, rod } from './kit.js';
import { buildPerson } from './people.js';
import { buildDesk, buildRoom, halo, planRoom, pool, shining, solid } from './room.js';

// --- Time ---

// The recording keeps strict time: 30 bars of this length from its first sample. These are the bars that we use, in order.
export const BAR = 5.937;
export const BARS = [[1, 8], [15, 17], [28, 30]];
const INTRO = 5;
const TAIL = 5.5;
const OUTRO = 11;
const SUNG = BARS.reduce((sum, [first, last]) => sum + last - first + 1, 0);
const LENGTH = INTRO + SUNG * BAR + TAIL + OUTRO;
const FPS = 30;

// Each scene lasts a number of bars. The words are sung in those bars of the score.
const SCENES = [
  { name: 'sleep', bars: 2 },
  { name: 'summons', bars: 2, latin: 'Lacrimosa dies illa', english: 'That day of tears' },
  { name: 'rise', bars: 2, latin: 'qua resurget ex favilla', english: 'when from the ashes shall arise' },
  { name: 'judgment', bars: 2, latin: 'judicandus homo reus', english: 'the guilty one, to be judged' },
  { name: 'mercy', bars: 3, latin: 'Huic ergo parce, Deus', english: 'Spare them therefore, O God' },
  { name: 'rest', bars: 1, latin: 'dona eis requiem', english: 'grant them rest' },
  { name: 'amen', bars: 2, latin: 'Amen', english: '' },
];
let begun = 0;
for (const scene of SCENES) {
  Object.assign(scene, { start: begun, end: begun + scene.bars });
  begun = scene.end;
}

const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => {
  const share = clamp(value);
  const retval = share * share * (3 - 2 * share);
  return retval;
};
// From 0 to 1 while bar goes from start to end.
const ramp = (bar, start, end) => smooth((bar - start) / (end - start));
const mix = (a, b, share) => a + (b - a) * share;

// --- The set ---

const cues = await (await fetch('/cues.json')).json();
const { cast, letters, guilty, spared, scenes: words } = cues;
const element = (id) => document.getElementById(id);

const world = new Scene();
world.background = new Color('#07060d');
world.fog = new Fog('#07060d', 26, 60);
const renderer = new WebGLRenderer({ canvas: element('room'), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
const camera = new PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 200);

const plan = planRoom(cast.length);
const room = buildRoom(plan);
world.add(room);
const altar = (3.7 + 0.5 + plan.width - 1.7) / 2 + 0.45;

const sky = new HemisphereLight('#8f97ff', '#3a2430', 0.5);
const moon = new DirectionalLight('#9db0ff', 1);
moon.position.set(-6, 14, 16);
moon.target.position.set(plan.width / 2, 0, plan.depth / 2);
moon.castShadow = true;
moon.shadow.mapSize.set(4096, 4096);
moon.shadow.normalBias = 0.03;
Object.assign(moon.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 0.1, far: 50 });
const candlelight = new PointLight('#ffb35c', 0, 16, 1.4);
candlelight.position.set(altar, 2.6, 9.2);
const spot = new PointLight('#fff0d0', 0, 5, 1.5);
world.add(sky, moon, moon.target, candlelight, spot);

// A rose window and two lancets, high in the dark above the brick wall. They are there for the choir only.
const rose = paintTexture(1024, 1024, (context) => {
  const roll = dice('rose window');
  const colors = ['#c23a5b', '#2f62c9', '#e0a030', '#2f8f95', '#7a3f8f', '#d86b3a'];
  context.fillStyle = '#07060d';
  context.fillRect(0, 0, 1024, 1024);
  context.translate(512, 512);
  context.lineWidth = 9;
  context.strokeStyle = '#0b0910';
  for (const [inner, outer, count] of [[395, 500, 32], [250, 390, 16], [110, 245, 8], [0, 105, 1]]) {
    for (let i = 0; i < count; i += 1) {
      const [from, to] = [i, i + 1].map((step) => step / count * Math.PI * 2);
      context.beginPath();
      context.arc(0, 0, outer, from, to);
      context.arc(0, 0, inner, to, from, true);
      context.closePath();
      context.fillStyle = count === 1 ? '#ffd98a' : colors[(i + Math.floor(roll() * 3)) % colors.length];
      context.fill();
      context.stroke();
    }
  }
});
const lancet = paintTexture(256, 1024, (context) => {
  const roll = dice('lancet');
  context.fillStyle = '#07060d';
  context.fillRect(0, 0, 256, 1024);
  context.beginPath();
  context.moveTo(14, 1010);
  context.lineTo(14, 250);
  context.quadraticCurveTo(20, 90, 128, 14);
  context.quadraticCurveTo(236, 90, 242, 250);
  context.lineTo(242, 1010);
  context.clip();
  for (let y = 0; y < 1024; y += 64) {
    for (let x = 14; x < 242; x += 57) {
      context.fillStyle = ['#2f62c9', '#c23a5b', '#2f8f95', '#e0a030', '#553078'][Math.floor(roll() * 5)];
      context.fillRect(x + 3, y + 3, 51, 58);
    }
  }
});
const chapel = new Group();
const windowPane = (map, width, height, x, y) => {
  const retval = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map, color: '#b8b0c8', toneMapped: false, fog: false }));
  retval.position.set(x, y, -0.4);
  chapel.add(retval);
};
windowPane(rose, 3.4, 3.4, altar, 5.1);
for (const side of [-1, 1]) windowPane(lancet, 0.95, 3.6, altar + side * 3.3, 4.9);

// The choir stands on four steps, with candles at both ends of each and in front.
const ROWS = 4;
const PER_ROW = Math.ceil((cast.length - 1) / ROWS);
const [GAP, RISE, RUN, FRONT] = [0.62, 0.34, 0.6, 6.6];
const stairs = Array.from({ length: ROWS }, (_, row) => box('#4a2f20', [PER_ROW * GAP + 1.3, RISE * (row + 1), RUN], [altar, RISE * (row + 1) / 2, FRONT - row * RUN], { radius: 0.02 }));
const steps = new Mesh(join(stairs), solid);
steps.castShadow = true;
steps.receiveShadow = true;
chapel.add(steps, pool('#ffb765', 9, [altar, 0.014, FRONT + 1.6], 0.35));
const flames = [];
const candle = (x, y, z, tall) => {
  chapel.add(new Mesh(join([rod('#f4ead5', [0.035, 0.04, tall], [x, y + tall / 2, z]), rod('#d9a441', [0.07, 0.05, 0.03], [x, y + 0.015, z])]), solid));
  const flame = new Group();
  flame.add(new Mesh(ball('#ffe2a0', 0.03, [0, 0, 0], [0.8, 2, 0.8]), shining), halo('#ffb35c', 0.75, [0, 0, 0], 0.6));
  flame.position.set(x, y + tall + 0.06, z);
  chapel.add(flame);
  flames.push(flame);
};
for (let row = 0; row < ROWS; row += 1) {
  for (const side of [-1, 1]) candle(altar + side * (PER_ROW * GAP / 2 + 0.42), RISE * (row + 1), FRONT - row * RUN, 0.45);
}
for (let i = -5; i <= 5; i += 1) if (Math.abs(i) > 1) candle(altar + i * 0.62, 0, FRONT + 0.75, 0.25 + (Math.abs(i) % 2) * 0.12);
world.add(chapel);

// --- The people ---

const BONES = ['hips', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR'];
const NIGHT = '#7d8cff';

function newSinger(seed, index) {
  const rig = buildPerson(seed);
  const bones = Object.fromEntries(BONES.map((name, i) => [name, rig.mesh.skeleton.bones[i]]));
  const mouth = new Mesh(ball('#4a1518', 0.036, [0, 0, 0], [1, 1, 0.45]), solid);
  mouth.position.set(0, 0.125, 0.199);
  bones.head.add(mouth);
  const book = new Mesh(join([
    box('#aeb4c2', [0.34, 0.014, 0.22], [0, 0, 0], { radius: 0.005 }),
    box('#c3c8d4', [0.34, 0.22, 0.012], [0, 0.1, 0.13], { radius: 0.005, turn: [0.45, 0, 0] }),
  ]), solid);
  book.position.set(0, 0.08, 0.37);
  bones.chest.add(book);
  world.add(rig.mesh);
  const retval = { rig, bones, mouth, book, index, arms: 0, roll: dice(`voice ${seed}`)() };
  return retval;
}

const you = newSinger('you', -1);
const baton = new Mesh(rod('#fff6e0', [0.006, 0.011, 0.42], [0, -0.36, 0.1], [-0.5, 0, 0]), solid);
you.bones.foreR.add(baton);
you.book.visible = false;

const singers = cast.map(newSinger);
singers.forEach((singer, i) => {
  singer.seat = plan.seats[i];
  singer.desk = buildDesk(cast[i]);
  singer.desk.position.set(singer.seat.x, 0, singer.seat.z);
  world.add(singer.desk);
});
// The one to be judged stands alone, in front of the others.
singers.filter((_, i) => i !== guilty).forEach((singer, i) => {
  const row = Math.floor(i / PER_ROW);
  const inRow = Math.min(PER_ROW, cast.length - 1 - row * PER_ROW);
  singer.place = [altar + (i % PER_ROW - (inRow - 1) / 2) * GAP, RISE * (row + 1), FRONT - row * RUN];
});
singers[guilty].place = [altar, 0, FRONT + 2.1];

// Who turns the joints of the upper body: [x, y, z] each, as in people.js.
const beat = (bar) => bar * 4 * Math.PI * 2;
const ARMS = {
  singing: (bar, { roll }) => {
    const sway = Math.sin(beat(bar) / 4 + 0.3);
    const retval = {
      chest: [-0.03, 0, sway * 0.045], head: [-0.1 + Math.sin(beat(bar) / 2 + roll) * 0.03, 0, sway * 0.05],
      armL: [-0.62, 0, -0.06], armR: [-0.62, 0, 0.06], foreL: [-0.95, 0, -0.3], foreR: [-0.95, 0, 0.3],
    };
    return retval;
  },
  conducting: (bar) => {
    const [across, down] = [Math.sin(beat(bar) / 2), Math.cos(beat(bar))];
    const retval = {
      chest: [0.04, across * 0.08, 0], head: [-0.04 + down * 0.04, across * 0.08, 0],
      armL: [-1.25 - down * 0.28, 0, 0.35 + across * 0.2], foreL: [-0.55 - down * 0.25, 0, 0],
      armR: [-1.45 - down * 0.4, 0, -0.35 + across * 0.3], foreR: [-0.5 - down * 0.35, 0, 0],
    };
    return retval;
  },
  ashamed: () => {
    const retval = {
      chest: [0.12], head: [0.32, 0.12], armL: [-0.3, 0, -0.1], armR: [-0.3, 0, 0.1], foreL: [-0.75, 0, -0.75], foreR: [-0.75, 0, 0.75],
    };
    return retval;
  },
  bowed: () => {
    const retval = { chest: [0.3], head: [0.55, 0, 0.12], armL: [-0.35], armR: [-0.35], foreL: [-0.6, 0, -0.3], foreR: [-0.6, 0, 0.3] };
    return retval;
  },
};

// Puts someone in a place in a pose of the office, with the arms of the choir as far as `arms` says.
function pose(person, { at, yaw = 0, rest = 'listening', arms = null, share = 1, open = 0, isSitting = false }, bar, clock, seconds) {
  const { rig, bones, mouth } = person;
  rig.mesh.position.set(...at);
  rig.mesh.rotation.y = yaw;
  // Slower than in the office: they get up with the music.
  rig.pose(rest, clock, seconds === null ? 0 : seconds * 0.3, { isSitting });
  if (arms) {
    for (const [name, goal] of Object.entries(ARMS[arms](bar, person))) {
      const { x, y, z } = bones[name].rotation;
      bones[name].rotation.set(mix(x, goal[0] ?? 0, share), mix(y, goal[1] ?? 0, share), mix(z, goal[2] ?? 0, share));
    }
  }
  mouth.visible = open > 0.02;
  mouth.scale.set(0.75 + open * 0.2, 0.2 + open * 0.95, 1);
}

// --- Letters ---

const paper = join([
  box('#fffaf0', [0.34, 0.02, 0.23], [0, 0, 0], { radius: 0.006 }),
  box('#6f95f2', [0.07, 0.014, 0.07], [0, 0.012, 0.005], { radius: 0.006, turn: [0, 0.785, 0] }),
]);
const RISING = SCENES.find(({ name }) => name === 'rise');
const mail = letters.map(([from, to], i) => {
  const letter = new Group();
  letter.add(new Mesh(paper, solid), halo('#6f95f2', 0.6, [0, 0, 0], 0.4));
  world.add(letter);
  const [start, end] = [from, to].map((index) => new Vector3(plan.seats[index].x, 1.2, plan.seats[index].z + 0.25));
  // More and more of them, as the choir gets louder.
  const at = RISING.start + 0.15 + Math.sqrt(i / letters.length) * 1.6;
  const retval = { letter, start, end, at };
  return retval;
});

function flyLetters(bar) {
  for (const { letter, start, end, at } of mail) {
    const share = (bar - at) / 0.26;
    letter.visible = share > 0 && share < 1;
    if (!letter.visible) continue;
    letter.position.lerpVectors(start, end, smooth(share));
    letter.position.y += Math.sin(smooth(share) * Math.PI) * (0.6 + start.distanceTo(end) * 0.2);
    letter.rotation.set(0.5, share * 7, Math.cos(share * 7) * 0.3);
  }
}

// --- Scenes ---

const seatOf = (index) => plan.seats[index];
const wide = { eye: [plan.width / 2 + 13, 15.5, plan.depth / 2 + 21], look: [plan.width / 2 - 0.4, 0.6, plan.depth / 2 - 0.4] };
const near = (index, [x, y, z]) => {
  const seat = seatOf(index);
  const retval = { eye: [seat.x + x, y, seat.z + z], look: [seat.x, 0.8, seat.z + 0.1] };
  return retval;
};

// Where the camera goes from and to, over each scene.
const SHOTS = {
  sleep: [wide, { eye: [plan.width / 2 + 9, 11, plan.depth / 2 + 16], look: [plan.width / 2 - 1, 0.4, plan.depth / 2 - 1] }],
  summons: [{ eye: [9.8, 3.8, 11], look: [3.6, 0.7, 2] }, { eye: [8.6, 2.8, 9], look: [4.2, 0.6, 2.6] }],
  rise: [{ eye: [plan.width / 2 + 3, 3.2, plan.depth / 2 + 5], look: [plan.width / 2 - 0.5, 0.7, 4.5] }, wide],
  judgment: [{ eye: [altar, 2.6, 21], look: [altar, 1.9, 4] }, { eye: [altar - 0.5, 1.6, 15.2], look: [altar, 0.95, 7] }],
  mercy: [near(spared, [2.3, 2.1, 5.4]), near(spared, [1.6, 1.7, 4.2])],
  rest: [{ eye: [altar + 2.5, 2.2, 15.5], look: [altar, 1.4, 5] }, { eye: [altar, 2.5, 19.5], look: [altar, 1.7, 4] }],
  amen: [{ eye: [altar, 1.6, 15.4], look: [altar, 1, 9] }, { eye: [altar, 1.35, 13.6], look: [altar, 0.75, 9] }],
};
const IN_CHAPEL = new Set(['judgment', 'rest', 'amen']);

function sceneAt(bar) {
  const retval = SCENES.find(({ end }) => bar < end) ?? SCENES.at(-1);
  return retval;
}

// How wide a mouth is open: a new vowel on every second eighth, and closed between the phrases.
function voice(bar, { roll }) {
  const phase = (bar * 6 + roll * 0.12) % 1;
  const retval = (0.35 + 0.65 * Math.sin(phase * Math.PI)) * (bar % 2 > 1.9 ? 0 : 1);
  return retval;
}

let last = null;

function act(bar, clock, passed) {
  const { name, start, end } = sceneAt(bar);
  // After a cut, everyone is in their new pose at once.
  const isCut = last !== name && !(last === 'sleep' || last === 'summons');
  const seconds = isCut ? null : passed;
  last = name;
  const isChapel = IN_CHAPEL.has(name);
  const at = (share) => start + (end - start) * share;
  chapel.visible = isChapel;
  // The lamps would hang in front of the choir.
  for (const { userData } of room.userData.lamps) userData.hanging.visible = !isChapel;

  for (const singer of singers) {
    const { index, seat, desk, book } = singer;
    desk.visible = !isChapel;
    const isGuilty = index === guilty;
    // They got up in the order in which the sessions first did something that weekend.
    const wakes = name === 'summons' && isGuilty ? 3.1 : RISING.start + 0.1 + index / cast.length * 1.45;
    const isUp = bar >= wakes && !(name === 'mercy' && !(index === spared && bar > at(0.12) && bar < at(0.72)));
    book.visible = isChapel && !isGuilty;
    if (isChapel) {
      const bow = name === 'rest' ? ramp(bar, start + 0.25 + singer.roll * 0.45, start + 0.6 + singer.roll * 0.4) : Number(name === 'amen');
      const isSinging = name !== 'amen' && bow < 0.3 && !isGuilty;
      const arms = isGuilty ? 'ashamed' : bow > 0.5 ? 'bowed' : 'singing';
      pose(singer, { at: singer.place, arms, share: arms === 'bowed' ? bow : 1, open: isSinging ? voice(bar, singer) : 0 }, bar, clock, seconds);
    } else if (name === 'summons' && isGuilty && isUp) {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'listening', isSitting: true }, bar, clock, seconds);
    } else if (isUp && name === 'mercy') {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'listening', isSitting: true, open: words.mercy.speech && bar > at(0.25) && bar < at(0.5) ? voice(bar * 3, singer) * 0.6 : 0 }, bar, clock, seconds);
    } else if (isUp) {
      pose(singer, { at: [seat.x, 0, seat.z], arms: 'singing', share: ramp(bar, wakes, wakes + 0.3), open: voice(bar, singer) * ramp(bar, wakes + 0.1, wakes + 0.3) }, bar, clock, seconds);
    } else {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'asleep' }, bar, clock, seconds);
    }
    const { lamp, spill } = desk.userData;
    lamp.visible = isUp;
    spill.material.color.set(isUp ? '#ffb45e' : NIGHT);
    spill.material.opacity = isUp ? 0.45 : 0.08;
  }

  if (name === 'judgment' || name === 'rest') {
    pose(you, { at: [altar - 2.7, 0, FRONT + 2.2], yaw: Math.PI - 0.75, arms: 'conducting' }, bar, clock, seconds);
  } else if (name === 'amen') {
    // The choir sleeps on its feet. You turn round and say the one word that you have.
    pose(you, { at: [altar, 0, FRONT + 2.6], yaw: mix(Math.PI, 0, ramp(bar, start + 0.1, start + 0.55)), rest: 'listening', open: ramp(bar, start + 1, start + 1.05) * (1 - ramp(bar, start + 1.12, start + 1.2)) }, bar, clock, seconds);
  } else if (name === 'summons') {
    pose(you, { at: [2.3, 0, 1.7], yaw: 0.75, rest: bar > at(0.2) && bar < at(0.75) ? 'talking' : 'listening' }, bar, clock, seconds);
  } else {
    pose(you, { at: [3.1, 0, 3.1], yaw: 0.45, arms: 'conducting', share: name === 'rise' ? 1 : 0 }, bar, clock, seconds);
  }
  baton.visible = name === 'rise' || name === 'judgment' || name === 'rest';
  if (name === 'amen') singers[guilty].rig.mesh.position.set(altar + 1.5, 0, FRONT + 1.5);

  const flicker = 1 + Math.sin(clock * 11) * 0.04 + Math.sin(clock * 17.3) * 0.03;
  const lit = name === 'rest' ? 1 - 0.55 * ramp(bar, start + 0.2, end) : name === 'amen' ? 0.45 - 0.2 * ramp(bar, start, end) : 1;
  flames.forEach((flame, i) => flame.scale.setScalar((0.9 + Math.sin(clock * 9 + i * 2.1) * 0.12) * mix(0.4, 1, lit)));
  candlelight.intensity = isChapel ? 60 * lit * flicker : 0;
  sky.intensity = isChapel ? 0.42 : 0.75 + (name === 'rise' ? 0.9 * ramp(bar, start, end) : 0);
  moon.intensity = isChapel ? 0.35 : 1.4 + (name === 'rise' ? 1.3 * ramp(bar, start, end) : 0);
  const [spotX, spotZ] = isChapel ? [altar, FRONT + (name === 'amen' ? 5.2 : 4.4)] : name === 'mercy' ? [seatOf(spared).x, seatOf(spared).z + 1.3] : [3, 2.9];
  spot.position.set(spotX, isChapel ? 1.7 : 2.7, spotZ);
  spot.intensity = name === 'judgment' ? 16 * ramp(bar, start + 0.3, start + 1) : { mercy: 9, rest: 5, amen: 12, summons: 9 }[name] ?? 0;
}

function shoot(bar) {
  const { name, start, end } = sceneAt(bar);
  const [from, to] = SHOTS[name];
  const share = name === 'amen' ? smooth((bar - start) / 1.2) : smooth((bar - start) / (end - start)) * 0.6 + (bar - start) / (end - start) * 0.4;
  const [eye, look] = ['eye', 'look'].map((key) => new Vector3(...from[key]).lerp(new Vector3(...to[key]), clamp(share)));
  camera.position.copy(eye);
  camera.lookAt(look);
  camera.updateMatrixWorld();
}

// --- Words ---

function setText(node, text, opacity) {
  if (node.textContent !== text) node.textContent = text;
  node.style.opacity = opacity;
}

function showWords(bar) {
  const { name, start, end, latin = '', english } = sceneAt(bar);
  const { caption = '', speech = '' } = words[name] ?? {};
  const isOver = bar > SUNG;
  const shown = isOver ? 0 : ramp(bar, start + 0.03, start + 0.12) * (1 - ramp(bar, end - 0.1, end - 0.02));
  setText(element('latin'), latin, shown);
  setText(element('english'), english ?? '', shown * 0.8);
  setText(element('caption'), caption, name === 'amen' ? shown * ramp(bar, start + 1.25, start + 1.35) : shown);

  const node = element('speech');
  const [who, from, to] = {
    summons: [you, 0.4, 1.6], judgment: [singers[guilty], 0.95, 1.95], mercy: [singers[spared], 0.7, 1.8], amen: [you, 1, 1.9],
  }[name] ?? [];
  const isSaid = who && speech && !isOver && bar >= start + from && bar < start + to;
  node.style.visibility = isSaid ? 'visible' : 'hidden';
  if (isSaid) {
    node.textContent = speech;
    const { x, y, z } = who.rig.mesh.position;
    const top = new Vector3(x, y + 1.52, z).project(camera);
    node.style.transform = `translate(${(top.x + 1) * innerWidth / 2}px, ${(1 - top.y) * innerHeight / 2}px) translate(-50%, -100%)`;
  }
}

const line = (text, className = '') => {
  const retval = Object.assign(document.createElement('p'), { textContent: text, className });
  return retval;
};
const { opening, closing, small, credits } = cues;
const cards = {
  opening: opening.map((text, i) => line(text, i ? '' : 'title')),
  closing: [...closing.map((text, i) => line(text, i === closing.length - 1 ? 'last' : '')), line(small, 'small'), ...credits.map((text) => line(text, 'small'))],
};

function showCards(time) {
  const over = INTRO + SUNG * BAR + TAIL;
  const isOpening = time < INTRO + 1;
  const card = element('card');
  const name = isOpening ? 'opening' : 'closing';
  if (card.dataset.name !== name) {
    card.dataset.name = name;
    card.replaceChildren(...cards[name]);
  }
  // The lines come one after the other, and the last of them after a rest.
  cards[name].forEach((node, i) => {
    const late = name === 'closing' ? over - 2 + i * 0.75 + (i >= closing.length - 1 ? 1 : 0) : 0.4 + i * 1.1;
    node.style.opacity = smooth((time - late) / 0.6);
  });
  card.style.opacity = isOpening ? 1 - smooth((time - INTRO + 0.6) / 0.6) : smooth((time - over + 2.2) / 0.3);
  element('shade').style.opacity = isOpening ? 1 - smooth((time - INTRO + 0.4) / 2.2) : smooth((time - (over - TAIL)) / 3);
}

// --- Frames ---

const count = Math.round(LENGTH * FPS);
let drawn = -1;

// Everything moves on by one frame at a time, so any frame can be asked for, as long as they come in order.
function frame(index, isDrawn = true) {
  while (drawn < index) {
    drawn += 1;
    const time = drawn / FPS;
    const bar = Math.max(0, (time - INTRO) / BAR);
    act(Math.min(bar, SUNG - 0.001), time, drawn ? 1 / FPS : null);
    if (drawn === index && isDrawn) {
      shoot(Math.min(bar, SUNG - 0.001));
      flyLetters(bar);
      showWords(bar);
      showCards(time);
      renderer.render(world, camera);
    }
  }
}

window.mass = { frame, count, fps: FPS, intro: INTRO, length: LENGTH, bar: BAR, bars: BARS };
