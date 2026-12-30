// The office sings: the sessions of a real weekend as the choir of Mozart's Requiem. render.mjs steps this page frame
// by frame, so that the picture stays with the music however long a frame takes to draw. The cues come from a file.
import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Vector3, WebGLRenderer,
} from './three.module.js';
import { ball, box, dice, join, paintTexture, rod } from './kit.js';
import { buildPerson } from './people.js';
import { buildDesk, buildRoom, halo, planRoom, pool, shining, solid } from './room.js';

// --- Time ---

// The recording follows the scenes from its first sample. A bar of the Lacrimosa is slow, and one of the Dies irae is not.
const INTRO = 5;
const TAIL = 4;
const OUTRO = 11;
const FPS = 30;
const [SLOW, FAST] = [5.2, 1.5];

// Each scene lasts a number of bars of so many seconds. A line shows from its bar in the scene, when it is sung.
const SCENES = [
  { name: 'sleep', bars: 2, seconds: SLOW },
  { name: 'summons', bars: 2, seconds: SLOW, lines: [[0, 'Lacrimosa dies illa', 'That day of tears']] },
  { name: 'rise', bars: 2, seconds: SLOW, lines: [[0, 'qua resurget ex favilla', 'when from the ashes shall arise']] },
  { name: 'judgment', bars: 2, seconds: SLOW, lines: [[0, 'judicandus homo reus', 'the guilty one, to be judged']] },
  {
    name: 'wrath', bars: 9, seconds: FAST, lines: [
      [0, 'Dies irae', 'Day of wrath'], [2, 'dies illa', 'that day'],
      [3.7, 'solvet saeclum in favilla', 'shall dissolve the world in ashes'], [5.7, 'teste David cum Sibylla', 'as David and the Sibyl foretold'],
    ],
  },
  {
    name: 'judge', bars: 10, seconds: FAST, captionFrom: 4.6, lines: [
      [0, 'Quantus tremor est futurus', 'What trembling there shall be'], [4, 'quando judex est venturus', 'when the judge has come'],
      [7, 'cuncta stricte discussurus', 'to examine everything strictly'],
    ],
  },
  { name: 'strict', bars: 9, seconds: FAST, lines: [[0, 'cuncta stricte discussurus', 'to examine everything strictly']] },
  { name: 'coda', bars: 3, seconds: FAST },
  { name: 'mercy', bars: 1, seconds: 5 },
  { name: 'rest', bars: 1, seconds: 5.6, lines: [[0, 'dona eis requiem', 'grant them rest']] },
  { name: 'amen', bars: 2, seconds: 5.6, lines: [[0, 'Amen', '']] },
];
let [begun, played] = [0, 0];
for (const scene of SCENES) {
  Object.assign(scene, { start: begun, end: begun + scene.bars, from: played });
  begun = scene.end;
  played += scene.bars * scene.seconds;
}
const [SUNG, MUSIC] = [begun, played];
const LENGTH = INTRO + MUSIC + TAIL + OUTRO;
const sceneNamed = (wanted) => SCENES.find(({ name }) => name === wanted);

// The bar, with its fraction, at a second of the recording.
function barAt(second) {
  const { start, from, seconds } = SCENES.findLast((scene) => second >= scene.from) ?? SCENES[0];
  const retval = Math.max(0, start + (second - from) / seconds);
  return retval;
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
const { cast, letters, tools, pulls, guilty, spared, scenes: words } = cues;
// When each of the four parts sings: [from, to] of every note, in seconds of the recording.
const score = await (await fetch('/score.json')).json();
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
  const retval = { rig, bones, mouth, book, index, notes: Object.values(score)[Math.max(0, index) % 4], roll: dice(`voice ${seed}`)() };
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

// Whoever comes to examine everything is not of this scale.
const JUDGE = 4.6;
const judge = newSinger('codex', -1);
const giant = new Group();
giant.add(judge.rig.mesh);
giant.scale.setScalar(JUDGE);
world.add(giant);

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
  raging: (bar, { roll }) => {
    const pump = Math.abs(Math.sin(beat(bar) / 4 + roll * 0.5));
    const retval = {
      chest: [-0.12 + pump * 0.1, 0, 0], head: [-0.28 + pump * 0.16, 0, 0],
      armL: [-2.1 - pump * 0.6, 0, 0.25], armR: [-2.1 - pump * 0.6, 0, -0.25], foreL: [-0.7 + pump * 0.5, 0, 0], foreR: [-0.7 + pump * 0.5, 0, 0],
    };
    return retval;
  },
  examining: (bar) => {
    const scan = Math.sin(bar * Math.PI / 2);
    const retval = {
      chest: [0.12, scan * 0.12, 0], head: [0.34, scan * 0.3, 0], armL: [-0.62, 0, -0.06], armR: [-0.62, 0, 0.06], foreL: [-0.95, 0, -0.3], foreR: [-0.95, 0, 0.3],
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
function pose(person, { at, yaw = 0, rest = 'listening', arms = null, share = 1, open = 0, isSitting = false, haste = 0.3 }, bar, clock, seconds) {
  const { rig, bones, mouth } = person;
  rig.mesh.position.set(...at);
  rig.mesh.rotation.y = yaw;
  // Slower than in the office, unless in haste: they get up with the music.
  rig.pose(rest, clock, seconds === null ? 0 : seconds * haste, { isSitting });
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
const RISING = sceneNamed('rise');
const WRATH = sceneNamed('wrath');
const STRICT = sceneNamed('strict');
const CODA = sceneNamed('coda');
// A few while they get up, and the rest in the storm.
const EARLY = Math.round(letters.length * 0.25);
const mail = letters.map(([from, to], i) => {
  const letter = new Group();
  letter.add(new Mesh(paper, solid), halo('#6f95f2', 0.6, [0, 0, 0], 0.4));
  world.add(letter);
  const [start, end] = [from, to].map((index) => new Vector3(plan.seats[index].x, 1.2, plan.seats[index].z + 0.25));
  const late = (i - EARLY) / (letters.length - EARLY);
  const at = i < EARLY ? RISING.start + 0.15 + Math.sqrt(i / EARLY) * 1.6 : late < 0.6 ? WRATH.start + late / 0.6 * 8.4 : STRICT.start + (late - 0.6) / 0.4 * 8.4;
  const retval = { letter, start, end, at, takes: i < EARLY ? 0.26 : 0.9 };
  return retval;
});

function flyLetters(bar) {
  for (const { letter, start, end, at, takes } of mail) {
    const share = (bar - at) / takes;
    letter.visible = share > 0 && share < 1;
    if (!letter.visible) continue;
    letter.position.lerpVectors(start, end, smooth(share));
    letter.position.y += Math.sin(smooth(share) * Math.PI) * (0.6 + start.distanceTo(end) * 0.2);
    letter.rotation.set(0.5, share * 7, Math.cos(share * 7) * 0.3);
  }
}

// --- Sparks and pull requests ---

// One spark for each tool call, from the desk that made it, and one gold sheet for each pull request that was merged.
const throwing = dice('sparks');
const shuffled = (list) => {
  const retval = list.map((item) => [throwing(), item]).sort(([a], [b]) => a - b).map(([, item]) => item);
  return retval;
};
function throwAll(geometry, color, seats, { scene, height, spread, takes }) {
  const mesh = new InstancedMesh(geometry, new MeshBasicMaterial({ color, toneMapped: false }), seats.length);
  mesh.frustumCulled = false;
  world.add(mesh);
  const flights = shuffled(seats).map((seat, i) => {
    const [across, along, high] = [(throwing() - 0.5) * spread, (throwing() - 0.5) * spread, (0.6 + throwing() * 0.7) * height];
    const retval = { seat, at: scene.start + i / seats.length * (scene.bars - 0.4), across, along, high, takes };
    return retval;
  });
  const retval = { mesh, flights };
  return retval;
}
const thrown = new Group();
function flyAll({ mesh, flights }, bar, isShown) {
  mesh.visible = isShown;
  if (!isShown) return;
  flights.forEach(({ seat, at, across, along, high, takes }, i) => {
    const share = clamp((bar - at) / takes);
    thrown.position.set(seat.x + across * share, 0.85 + high * 4 * share * (1 - share * 0.8), seat.z + 0.3 + along * share);
    thrown.rotation.set(share * 5 + i, share * 7, 0);
    thrown.scale.setScalar(share > 0 ? 1 - share ** 3 : 0);
    thrown.updateMatrix();
    mesh.setMatrixAt(i, thrown.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}
const callers = tools.flatMap((many, i) => Array.from({ length: many }, () => plan.seats[i]));
const sparks = throwAll(ball('#ffffff', 0.045, [0, 0, 0]), '#ffc45a', callers, { scene: WRATH, height: 1.5, spread: 1.6, takes: 0.8 });
const mergers = Array.from({ length: pulls }, (_, i) => plan.seats[i % cast.length]);
const sheets = throwAll(box('#ffffff', [0.3, 0.02, 0.4], [0, 0, 0], { radius: 0.006 }), '#ffb52e', mergers, { scene: STRICT, height: 2.1, spread: 2.4, takes: 1.5 });

// --- Scenes ---

const seatOf = (index) => plan.seats[index];
const wide = { eye: [plan.width / 2 + 13, 15.5, plan.depth / 2 + 21], look: [plan.width / 2 - 0.4, 0.6, plan.depth / 2 - 0.4] };
const near = (index, [x, y, z]) => {
  const seat = seatOf(index);
  const retval = { eye: [seat.x + x, y, seat.z + z], look: [seat.x, 0.8, seat.z + 0.1] };
  return retval;
};

// The desks with the most to do, for the close shots.
const busiest = tools.map((many, i) => [many, i]).sort(([a], [b]) => b - a).map(([, i]) => i);
const wider = { eye: [plan.width / 2 + 17, 20, plan.depth / 2 + 27], look: wide.look };
const above = { eye: [plan.width / 2 + 7, 8, plan.depth / 2 + 13], look: [plan.width / 2 - 0.4, 0.9, plan.depth / 2 - 0.6] };

// Where the camera goes from and to, over each scene. A scene with cuts has more shots, each with the bar where it begins.
const SHOTS = {
  sleep: [wide, { eye: [plan.width / 2 + 9, 11, plan.depth / 2 + 16], look: [plan.width / 2 - 1, 0.4, plan.depth / 2 - 1] }],
  summons: [{ eye: [9.8, 3.8, 11], look: [3.6, 0.7, 2] }, { eye: [8.6, 2.8, 9], look: [4.2, 0.6, 2.6] }],
  rise: [{ eye: [plan.width / 2 + 3, 3.2, plan.depth / 2 + 5], look: [plan.width / 2 - 0.5, 0.7, 4.5] }, wide],
  judgment: [{ eye: [altar, 2.6, 21], look: [altar, 1.9, 4] }, { eye: [altar - 0.5, 1.6, 15.2], look: [altar, 0.95, 7] }],
  wrath: [
    [0, wider, above],
    [2, near(busiest[0], [2.2, 1.5, 4.6]), near(busiest[0], [1.6, 1.3, 3.8])],
    [4, near(busiest[1], [-1.4, 1.7, 5]), near(busiest[1], [1.2, 1.5, 4.2])],
    [5, near(busiest[2], [1.8, 2.2, 5.2]), near(busiest[2], [1.2, 1.7, 4.2])],
    [6, above, wide],
  ],
  judge: [
    [0, { eye: [altar + 3, 1.3, 15.5], look: [altar, 1.7, 5] }, { eye: [altar + 1.5, 1.3, 14.5], look: [altar, 1.9, 5] }],
    [3.6, { eye: [altar, 1.5, 21], look: [altar, 3, 4] }, { eye: [altar, 1.2, 17.5], look: [altar, 3.3, 4] }],
    [7, { eye: [altar - 3.4, 1, 13.5], look: [altar, 3.4, 3.5] }, { eye: [altar - 2.4, 1, 12.6], look: [altar, 3.7, 3.5] }],
  ],
  strict: [
    [0, near(busiest[3], [2, 1.8, 5.2]), near(busiest[3], [1.5, 1.6, 4.4])],
    [1, { eye: [altar, 1.1, 14.5], look: [altar, 3, 4] }, { eye: [altar, 1.1, 13.8], look: [altar, 3.2, 4] }],
    [2, above, wide],
    [3, { eye: [altar + 2.6, 1.8, 11.8], look: [altar + 0.6, 1.6, 5] }, { eye: [altar + 2.2, 1.8, 11.2], look: [altar + 0.4, 1.7, 5] }],
    [4, near(busiest[4], [-1.6, 1.7, 5]), near(busiest[4], [-1, 1.5, 4.2])],
    [5, { eye: [altar - 1.8, 1, 13], look: [altar, 4, 3.4] }, { eye: [altar - 1.2, 1, 12.4], look: [altar, 4.3, 3.4] }],
    [6, wide, above],
    [8, { eye: [altar, 1.3, 20], look: [altar, 3, 4] }, { eye: [altar, 1.2, 17], look: [altar, 3.3, 4] }],
  ],
  coda: [above, wider],
  mercy: [near(spared, [2.3, 2.1, 5.4]), near(spared, [1.9, 1.9, 4.7])],
  rest: [{ eye: [altar + 2.5, 2.2, 15.5], look: [altar, 1.4, 5] }, { eye: [altar, 2.5, 19.5], look: [altar, 1.7, 4] }],
  amen: [{ eye: [altar, 1.6, 15.4], look: [altar, 1, 9] }, { eye: [altar, 1.35, 13.6], look: [altar, 0.75, 9] }],
};
const IN_CHAPEL = new Set(['judgment', 'judge', 'rest', 'amen']);
const RAGING = new Set(['wrath', 'judge', 'strict', 'coda']);

function sceneAt(bar) {
  const retval = SCENES.find(({ end }) => bar < end) ?? SCENES.at(-1);
  return retval;
}

// The shot at this bar: [the bar where it begins, the bar where it ends, from, to].
function shotAt(bar) {
  const { name, start, end } = sceneAt(bar);
  const shots = SHOTS[name];
  if (!Array.isArray(shots[0])) return [start, end, ...shots];
  const i = shots.findLastIndex(([first]) => bar >= start + first);
  const [first, from, to] = shots[i];
  const retval = [start + first, i + 1 < shots.length ? start + shots[i + 1][0] : end, from, to];
  return retval;
}

// In "cuncta stricte" the office and the choir take turns.
function isChapelAt(bar) {
  const { name, start } = sceneAt(bar);
  const retval = IN_CHAPEL.has(name) || (name === 'strict' && [1, 3, 5, 8].includes(Math.floor(bar - start)));
  return retval;
}

// How wide a mouth is open: as long as the part of this singer has a note.
let second = 0;
function voice({ notes, roll }) {
  const now = second - roll * 0.03;
  const note = notes.find(([from, to]) => now >= from && now < to - 0.03);
  const retval = note ? 0.45 + 0.55 * Math.sin(Math.sqrt((now - note[0]) / (note[1] - note[0])) * Math.PI) : 0;
  return retval;
}
const talk = (clock) => 0.3 + 0.3 * Math.sin(clock * 21);

let last = null;

function act(bar, clock, passed) {
  const { name, start, end } = sceneAt(bar);
  // After a cut, everyone is in their new pose at once.
  const isChapel = isChapelAt(bar);
  const isRaging = RAGING.has(name);
  const setting = `${name} ${isChapel}`;
  const isCut = last !== setting && !(last?.startsWith('sleep') || last?.startsWith('summons'));
  const seconds = isCut ? null : passed;
  last = setting;
  // Two jumps in a bar.
  const hop = (roll) => Math.abs(Math.sin((bar * 2 + roll * 0.16) * Math.PI));
  const at = (share) => start + (end - start) * share;
  chapel.visible = isChapel;
  // The lamps would hang in front of the choir.
  for (const { userData } of room.userData.lamps) userData.hanging.visible = !isChapel;

  for (const singer of singers) {
    const { index, seat, desk, book } = singer;
    desk.visible = !isChapel;
    singer.rig.mesh.visible = true;
    const isGuilty = index === guilty;
    // They got up in the order in which the sessions first did something that weekend.
    const wakes = name === 'summons' && isGuilty ? 3.1 : RISING.start + 0.1 + index / cast.length * 1.45;
    const isUp = bar >= wakes && !(name === 'mercy' && !(index === spared && bar > at(0.12) && bar < at(0.72)));
    book.visible = isChapel && !isGuilty;
    if (isChapel) {
      const bow = name === 'rest' ? ramp(bar, start + 0.25 + singer.roll * 0.45, start + 0.6 + singer.roll * 0.4) : Number(name === 'amen');
      const isSinging = name !== 'amen' && bow < 0.3 && !isGuilty;
      const arms = isGuilty ? 'ashamed' : bow > 0.5 ? 'bowed' : 'singing';
      pose(singer, { at: singer.place, arms, share: arms === 'bowed' ? bow : 1, open: isSinging ? voice(singer) : 0 }, bar, clock, seconds);
      if (isRaging && !isGuilty) singer.rig.mesh.position.y += hop(singer.roll) * 0.09;
    } else if (isRaging) {
      // One in three is on their feet. The others type as if it helped.
      const isOnFeet = index % 3 === 0 || name === 'coda';
      const manner = isOnFeet ? { arms: 'raging' } : { rest: 'typing', isSitting: true };
      pose(singer, { at: [seat.x, hop(singer.roll) * (isOnFeet ? 0.24 : 0.07), seat.z], ...manner, open: voice(singer), haste: 1 }, bar, clock * 2.2, seconds);
    } else if (name === 'summons' && isGuilty && isUp) {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'listening', isSitting: true }, bar, clock, seconds);
    } else if (isUp && name === 'mercy') {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'listening', isSitting: true, open: words.mercy.speech && bar > at(0.28) && bar < at(0.5) ? talk(clock) : 0 }, bar, clock, seconds);
    } else if (isUp) {
      pose(singer, { at: [seat.x, 0, seat.z], arms: 'singing', share: ramp(bar, wakes, wakes + 0.3), open: voice(singer) * ramp(bar, wakes + 0.1, wakes + 0.3) }, bar, clock, seconds);
    } else {
      pose(singer, { at: [seat.x, 0, seat.z], rest: 'asleep' }, bar, clock, seconds);
    }
    const { lamp, spill } = desk.userData;
    lamp.visible = isUp;
    spill.material.color.set(isUp ? '#ffb45e' : NIGHT);
    spill.material.opacity = isUp ? 0.45 : 0.08;
  }

  giant.visible = isChapel && isRaging;
  if (giant.visible) {
    // Up through the floor at "quando judex est venturus".
    const risen = name === 'judge' ? ramp(bar, start + 3.6, start + 6.6) : 1;
    pose(judge, { at: [0, 0, 0], arms: 'examining' }, bar, clock, seconds);
    giant.position.set(altar, mix(-1.75, -0.12, risen) * JUDGE, 2.4);
  }

  if (name === 'judgment' || name === 'rest' || (isRaging && isChapel)) {
    pose(you, { at: [altar - 2.7, 0, FRONT + 2.2], yaw: Math.PI - 0.75, arms: 'conducting' }, bar, clock, seconds);
  } else if (name === 'amen') {
    // The choir sleeps on its feet. You turn round and say the one word that you have.
    pose(you, { at: [altar, 0, FRONT + 2.6], yaw: mix(Math.PI, 0, ramp(bar, start + 0.1, start + 0.55)), rest: 'listening', open: ramp(bar, start + 1, start + 1.05) * (1 - ramp(bar, start + 1.12, start + 1.2)) }, bar, clock, seconds);
  } else if (name === 'summons') {
    pose(you, { at: [2.3, 0, 1.7], yaw: 0.75, rest: bar > at(0.2) && bar < at(0.75) ? 'talking' : 'listening' }, bar, clock, seconds);
  } else {
    pose(you, { at: [3.1, 0, 3.1], yaw: 0.45, arms: 'conducting', share: name === 'rise' || isRaging ? 1 : 0 }, bar, clock, seconds);
  }
  baton.visible = isRaging || name === 'rise' || name === 'judgment' || name === 'rest';
  if (name === 'amen') singers[guilty].rig.mesh.position.set(altar + 1.5, 0, FRONT + 1.5);

  const flicker = 1 + Math.sin(clock * 11) * 0.04 + Math.sin(clock * 17.3) * 0.03;
  const lit = name === 'rest' ? 1 - 0.55 * ramp(bar, start + 0.2, end) : name === 'amen' ? 0.45 - 0.2 * ramp(bar, start, end) : 1;
  flames.forEach((flame, i) => flame.scale.setScalar((0.9 + Math.sin(clock * 9 + i * 2.1) * 0.12) * mix(0.4, 1, lit)));
  candlelight.intensity = isChapel ? 60 * lit * flicker : 0;
  sky.intensity = isChapel ? 0.42 : 0.75 + (name === 'rise' ? 0.9 * ramp(bar, start, end) : 0);
  moon.intensity = isChapel ? 0.35 : 1.4 + (name === 'rise' ? 1.3 * ramp(bar, start, end) : 0);
  const [spotX, spotZ] = isChapel ? [altar, FRONT + (name === 'amen' ? 5.2 : 4.4)] : name === 'mercy' ? [seatOf(spared).x, seatOf(spared).z + 1.3] : [3, 2.9];
  // Red, and brighter on each beat that the drums mark.
  const blow = isRaging ? Math.exp(-((bar * 2) % 1) * 3.5) : 0;
  sky.color.set(isRaging ? '#ff8a70' : '#8f97ff');
  moon.color.set(isRaging ? '#ff9a78' : '#9db0ff');
  world.background.set(isRaging ? '#1c0508' : '#07060d');
  world.fog.color.copy(world.background);
  if (isRaging) {
    sky.intensity = (isChapel ? 0.6 : 2.1) + blow * (isChapel ? 0.7 : 1.3);
    moon.intensity = (isChapel ? 0.8 : 3) + blow * (isChapel ? 1.6 : 2.6);
  }
  spot.position.set(spotX, isChapel ? 1.7 : 2.7, spotZ);
  spot.intensity = name === 'judgment' ? 16 * ramp(bar, start + 0.3, start + 1) : { mercy: 9, rest: 5, amen: 12, summons: 9 }[name] ?? 0;
}

function shoot(bar) {
  const { name } = sceneAt(bar);
  const [start, end, from, to] = shotAt(bar);
  const share = name === 'amen' ? smooth((bar - start) / 1.2) : smooth((bar - start) / (end - start)) * 0.6 + (bar - start) / (end - start) * 0.4;
  const [eye, look] = ['eye', 'look'].map((key) => new Vector3(...from[key]).lerp(new Vector3(...to[key]), clamp(share)));
  const shake = RAGING.has(name) ? Math.exp(-((bar * 2) % 1) * 5) * 0.004 * eye.distanceTo(look) : 0;
  eye.x += Math.sin(bar * 71) * shake;
  eye.y += Math.sin(bar * 97) * shake;
  camera.position.copy(eye);
  camera.lookAt(look);
  // Nobody's head may fill the picture.
  if (!isChapelAt(bar)) {
    for (const { rig, desk, seat } of singers) {
      const isClose = Math.hypot(seat.x - eye.x, seat.z - eye.z) < 2.9 && eye.y < 3;
      rig.mesh.visible = !isClose;
      desk.visible = !isClose;
    }
  }
  camera.updateMatrixWorld();
}

// --- Words ---

function setText(node, text, opacity) {
  if (node.textContent !== text) node.textContent = text;
  node.style.opacity = opacity;
}

function showWords(bar) {
  const { name, start, end, captionFrom = 0, lines = [] } = sceneAt(bar);
  const { caption = '', speech = '', tally } = words[name] ?? {};
  const [, latin, english] = lines.findLast(([first]) => bar >= start + first) ?? [0, '', ''];
  const isRaging = RAGING.has(name);
  element('titles').className = isRaging ? 'raging' : '';
  const isOver = bar > SUNG;
  const shown = isOver ? 0 : isRaging ? 1 : ramp(bar, start + 0.03, start + 0.12) * (1 - ramp(bar, end - 0.1, end - 0.02));
  setText(element('latin'), latin, shown);
  setText(element('english'), english, shown * 0.8);
  const counted = tally ? Math.round(tally.count * clamp((bar - start) / (end - start - 0.4))) : 0;
  setText(element('tally'), tally ? `${counted.toLocaleString('en-US')} ${tally.label}` : '', shown);
  setText(element('caption'), bar < start + captionFrom ? '' : caption, name === 'amen' ? shown * ramp(bar, start + 1.25, start + 1.35) : shown);

  const node = element('speech');
  const [who, from, to] = {
    summons: [you, 0.4, 1.6], judgment: [singers[guilty], 0.95, 1.95], mercy: [singers[spared], 0.26, 0.95], amen: [you, 1, 1.9],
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
  const over = INTRO + MUSIC + TAIL;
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
    second = time - INTRO;
    const bar = barAt(second);
    act(Math.min(bar, SUNG - 0.001), time, drawn ? 1 / FPS : null);
    if (drawn === index && isDrawn) {
      shoot(Math.min(bar, SUNG - 0.001));
      const isOffice = !isChapelAt(Math.min(bar, SUNG - 0.001));
      flyLetters(isOffice ? bar : -1);
      flyAll(sparks, bar, isOffice && bar >= WRATH.start && bar < WRATH.end);
      flyAll(sheets, bar, isOffice && bar >= STRICT.start && bar < CODA.end);
      showWords(bar);
      showCards(time);
      renderer.render(world, camera);
    }
  }
}

window.mass = { frame, count, fps: FPS, intro: INTRO, length: LENGTH };
