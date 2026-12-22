// The acting: people walk over to each other and talk, letters fly, robots come and go, and a chain is played back.
import {
  CatmullRomCurve3, ConeGeometry, Group, Mesh, MeshBasicMaterial, TubeGeometry, Vector3,
} from './three.module.js';
import { box, join, paintTexture, part } from './kit.js';
import { YOU } from './chains.js';
import { isPixelArt } from './look.js';
import { discard, halo, solid } from './room.js';
import {
  addRobot, addVisitor, CELL, figures, getPlan, isPointedAt, lookAt, onBeat, pin, reducedMotion, removeFigure, world,
} from './scene.js';
import { style } from './styles.js';

const SPEED = 2.4;
const MAX_WORDS = 170;
// Longer chains are played with letters only. With everyone on their feet they would take minutes.
const MAX_WALKED = 12;
const ROBOT_SPOTS = [[0.66, 0.46, 0.5], [0.74, 0.7, -0.12], [-0.66, 0.62, 0.72], [-0.74, 0.8, -0.1], [0.36, 0.95, 0.95], [-0.3, 1, 0.95]];
const GUEST_SPOTS = [0.12, 0.7, -0.45];
const COLORS = style?.routes ?? { prompt: '#f0b03c', reply: '#58c47c', peer: '#6f95f2', helper: '#c58bf0' };

export function kindOf({ from, to }) {
  let retval = 'peer';
  if (from === YOU) retval = 'prompt';
  else if (to === YOU) retval = 'reply';
  else if (from.startsWith('helper:') || to.startsWith('helper:')) retval = 'helper';
  return retval;
}

// --- Shows ---

// A run of motions: what happens live, or one replay. When it is stopped, its motions never end,
// so that whatever was waiting for one of them does not go on either.
function newShow() {
  const motions = new Set();
  const props = new Set();
  let rest = null;

  function advance(seconds) {
    for (const motion of motions) {
      motion.passed += seconds;
      const share = motion.length > 0 ? Math.min(1, motion.passed / motion.length) : 1;
      motion.step(share);
      if (share === 1) {
        motions.delete(motion);
        motion.done();
      }
    }
    if (motions.size === 0) {
      rest();
      rest = null;
    }
  }

  const retval = {
    // Calls step with a share that goes from 0 to 1, and resolves at the end.
    play: (length, step = () => {}) => {
      const ending = new Promise((done) => { motions.add({ passed: 0, length, step, done }); });
      rest ??= onBeat(advance);
      return ending;
    },
    addProp: (prop) => {
      props.add(prop);
      world.add(prop);
    },
    removeProp: (prop) => {
      props.delete(prop);
      discard(prop);
    },
    stop: () => {
      motions.clear();
      props.forEach(discard);
      props.clear();
      rest?.();
      rest = null;
    },
  };
  return retval;
}

const live = newShow();
let replay = null;
let helpers = [];

const smooth = (share) => {
  const retval = share * share * (3 - 2 * share);
  return retval;
};

// --- Walking ---

// Along the aisles and between the desks. To get up or to sit down, people use the side of their desk. You use the exit of
// your office that is nearest.
function route(from, to) {
  const beside = (place, other) => {
    const exits = place.exits ?? (place.isSeat ? [-1, 1].map((side) => place.x + side * CELL.x / 2) : [place.x]);
    const retval = exits.reduce((best, next) => (Math.abs(next - other.x) <= Math.abs(best - other.x) ? next : best));
    return retval;
  };
  const [start, end] = [beside(from, to), beside(to, from)];
  const detour = (aisle) => {
    const retval = Math.abs(aisle - from.z) + Math.abs(aisle - to.z);
    return retval;
  };
  const aisle = getPlan().aisles.reduce((best, next) => (detour(next) < detour(best) - 0.01 ? next : best));
  const crossing = Math.abs(start - end) > 0.05 ? [[start, aisle], [end, aisle]] : [];
  const retval = [[from.x, from.z], [start, from.z], ...crossing, [end, to.z], [to.x, to.z]].map(([x, z]) => ({ x, z }));
  return retval;
}

function pathAlong(points) {
  const legs = points.slice(1).map((point, i) => ({ from: points[i], to: point, length: Math.hypot(point.x - points[i].x, point.z - points[i].z) }));
  const length = legs.reduce((sum, leg) => sum + leg.length, 0);
  const at = (distance) => {
    let left = Math.max(0, Math.min(length, distance));
    const leg = legs.find((item) => {
      if (left <= item.length) return true;
      left -= item.length;
      return false;
    }) ?? legs.at(-1);
    const share = leg.length ? Math.min(1, left / leg.length) : 1;
    const retval = { x: leg.from.x + (leg.to.x - leg.from.x) * share, z: leg.from.z + (leg.to.z - leg.from.z) * share };
    return retval;
  };
  const retval = { length, at };
  return retval;
}

async function walk(show, figure, place) {
  const path = pathAlong(route(figure.at, place));
  if (path.length > 0.05) {
    figure.pose = 'walking';
    figure.isSitting = false;
    figure.glance = 0;
    await show.play(reducedMotion.matches ? 0 : 0.25 + path.length / SPEED, (share) => {
      // Halfway between a step back and a step ahead: that rounds the corners, and gives the direction.
      const distance = smooth(share) * path.length;
      const [back, ahead] = [path.at(distance - 0.3), path.at(distance + 0.3)];
      figure.at = { x: (back.x + ahead.x) / 2, z: (back.z + ahead.z) / 2, yaw: figure.at.yaw };
      figure.facing = Math.atan2(ahead.x - back.x, ahead.z - back.z);
    });
  }
  figure.at = { ...place, yaw: figure.at.yaw };
  figure.facing = place.yaw;
  figure.isSitting = Boolean(place.isSeat);
  figure.pose = null;
}

async function goHome(show, figure) {
  figure.host = null;
  await walk(show, figure, figure.home);
}

const guestsOf = (host) => {
  const retval = [...figures.values()].filter((figure) => figure.host === host.id && figure.kind !== 'robot');
  return retval;
};

function freeSpot(others) {
  const taken = new Set(others.map(({ spot }) => spot));
  let retval = 0;
  while (taken.has(retval)) retval += 1;
  return retval;
}

// Guests stand where the camera can see the faces of both.
async function visit(show, guest, host) {
  const spot = freeSpot(guestsOf(host));
  const place = { x: host.home.x - (host.home.isSeat ? CELL.x / 2 : 0.8), z: host.home.z + GUEST_SPOTS[spot % GUEST_SPOTS.length] };
  place.yaw = Math.atan2(host.home.x - place.x, host.home.z - place.z);
  Object.assign(guest, { host: host.id, spot });
  await walk(show, guest, place);
}

// Puts everyone back at once, without a walk.
function sendHome() {
  meetings.clear();
  for (const figure of figures.values()) {
    Object.assign(figure, {
      at: { ...figure.home }, facing: null, pose: null, glance: 0, cues: 0, isActing: false, isLeaving: false, isSitting: Boolean(figure.home.isSeat),
    });
    figure.rig.mesh.scale.setScalar(1);
    if (figure.kind !== 'robot') figure.host = null;
    figure.speech.textContent = '';
  }
}

// --- Talking ---

// Markdown marks are only in the way in a bubble or an excerpt.
export function plain(text) {
  const retval = text.replace(/\*\*|`|^#+ /gm, '');
  return retval;
}

// What fits in a bubble: the first paragraph, or the start of it.
export function gist(text) {
  const words = plain(text);
  const start = words.split(/\n\s*\n/)[0].slice(0, MAX_WORDS).trimEnd();
  const retval = start.length < words.length ? `${start}...` : start;
  return retval;
}

// Gives back what ends it. By then the speaker may be saying something else, and that stays.
function say(figure, text) {
  const words = gist(text);
  figure.speech.textContent = words;
  const hush = () => {
    if (figure.speech.textContent === words) figure.speech.textContent = '';
  };
  return hush;
}

function timeToRead(text) {
  const retval = 1.5 + gist(text).length * 0.025;
  return retval;
}

function lookToward(figure, other) {
  const direction = Math.atan2(other.at.x - figure.at.x, other.at.z - figure.at.z);
  const gap = direction - (figure.facing ?? figure.home.yaw);
  figure.glance = Math.max(-1.4, Math.min(1.4, Math.atan2(Math.sin(gap), Math.cos(gap))));
}

async function talk(show, speaker, listener, text) {
  const hush = say(speaker, text);
  speaker.pose = 'talking';
  if (listener.kind !== 'robot') listener.pose = 'listening';
  lookToward(speaker, listener);
  lookToward(listener, speaker);
  await show.play(timeToRead(text));
  hush();
  for (const figure of [speaker, listener]) Object.assign(figure, { pose: null, glance: 0 });
}

// --- Letters ---

function buildLetter(color) {
  const paper = new Mesh(join([
    box('#fffaf0', [0.34, 0.02, 0.23], [0, 0, 0], { radius: 0.006 }),
    ...[-1, 1].map((side) => box('#d9cbb0', [0.2, 0.006, 0.008], [side * 0.083, 0.012, -0.045], { radius: 0.002, turn: [0, side * -0.62, 0] })),
    box(color, [0.07, 0.014, 0.07], [0, 0.012, 0.005], { radius: 0.006, turn: [0, 0.785, 0] }),
  ]), solid);
  paper.castShadow = true;
  return paper;
}

function handOf(id) {
  const figure = figures.get(id);
  const { x, z } = figure?.at ?? getPlan().door;
  const retval = new Vector3(x, figure?.kind === 'robot' ? figure.at.y + 0.5 : figure?.isSitting ? 1 : 1.15, z + (figure ? 0.25 : 0));
  return retval;
}

async function post(show, { from, to }) {
  if (reducedMotion.matches) return;
  const color = COLORS[kindOf({ from, to })];
  const [start, end] = [handOf(from), handOf(to)];
  const distance = start.distanceTo(end);
  const letter = new Group();
  const paper = buildLetter(color);
  const trail = Array.from({ length: 9 }, (_, i) => halo(color, 0.42 - i * 0.032, [0, 0, 0], 0.5 - i * 0.05));
  letter.add(paper, ...trail);
  show.addProp(letter);
  const place = (item, share) => {
    const t = smooth(Math.max(0, share));
    item.position.lerpVectors(start, end, t);
    item.position.y += Math.sin(t * Math.PI) * (0.35 + distance * 0.2);
  };
  await show.play(0.75 + distance * 0.09, (share) => {
    place(paper, share);
    trail.forEach((dot, i) => place(dot, share - (i + 1) * 0.018));
    paper.rotation.set(0.5 + Math.sin(share * 9) * 0.25, share * 7, Math.cos(share * 7) * 0.3);
    letter.visible = share < 1;
    paper.scale.setScalar(Math.min(1.25, 0.2 + share * 9, 0.2 + (1 - share) * 9));
  });
  show.removeProp(letter);
}

// --- One message ---

// Two parties come together at a desk: at that of the listener, unless the listener has come to the speaker already.
// Robots are always by the desk of their own session.
async function meet(show, speaker, listener) {
  const [host, guest] = listener.host === speaker.id ? [speaker, listener] : [listener, speaker];
  await Promise.all([
    host.host && goHome(show, host),
    guest.host !== host.id && visit(show, guest, host),
    ...guestsOf(guest).map((figure) => goHome(show, figure)),
  ]);
}

// Sessions talk face to face, and you go to see them when isInPerson says so. Your other prompts and all answers go by
// letter, and so does everything when time is short.
async function act(show, step, { isLetter = false, isInPerson = false, pace = 1 } = {}) {
  const [speaker, listener] = [figures.get(step.from), figures.get(step.to)];
  if (isLetter || !speaker || !listener || (speaker.kind === 'you' && !isInPerson) || listener.kind === 'you') {
    const hush = speaker && say(speaker, step.text);
    await Promise.all([post(show, step), show.play(timeToRead(step.text) * pace)]);
    hush?.();
  } else {
    await meet(show, speaker, listener);
    const isHandover = speaker.kind === 'robot' || listener.kind === 'robot';
    await Promise.all([talk(show, speaker, listener, step.text), isHandover && post(show, step)]);
  }
}

// --- Camera ---

// What the page wants to see comes first, and you with it when you go there. Otherwise the camera moves in on whoever is
// talking right now, but not while someone is pointing at the floor: that would move the desk that they are about to
// click.
let chosen = [];
const meetings = new Map();

function aim() {
  if (stageSet) return;
  const talking = [...new Set([...meetings.values()].flat())];
  const isCalm = talking.length <= 4 && !reducedMotion.matches && !isPointedAt();
  const visit = [...meetings.values()].find((ids) => ids.includes(YOU) && chosen.some((id) => ids.includes(id)));
  lookAt(isCalm && (visit || !chosen.length) ? visit ?? talking : chosen);
}

export function focusOn(ids) {
  chosen = ids;
  aim();
}

// --- Live ---

// Ends whatever is acted out and puts everyone back at once: for a jump to another time of a day gone by.
export function resetStage() {
  stopReplay();
  live.stop();
  sendHome();
}

// Shows messages as they come in. With youWalk, you go to see those you write to or answer. Without it, a letter does.
export function perform(steps, names, youWalk = false) {
  if (replay || document.hidden) return;
  steps.forEach((step, i) => performStep(step, i * 0.25, names, youWalk));
}

async function performStep(step, delay, names, youWalk) {
  callHelper(step, names);
  const robots = [step.from, step.to].map((id) => figures.get(id)).filter((figure) => figure?.kind === 'robot');
  robots.forEach((robot) => { robot.cues += 1; });
  await live.play(delay);
  const [speaker, listener] = [figures.get(step.from), figures.get(step.to)];
  if (!speaker || speaker.isActing) {
    await post(live, step);
  } else {
    // Nobody leaves a visitor alone, goes to see someone who is out, or stands in line behind three others.
    const canMeet = listener && !listener.isActing && !guestsOf(speaker).length && guestsOf(listener).length < GUEST_SPOTS.length;
    // What you write on this page is not read yet when it gets here. What you type in a terminal is.
    const isInPerson = youWalk && speaker.kind === 'you' && (!step.readAt || step.entry?.isAnswer);
    speaker.isActing = true;
    if (canMeet && (speaker.kind === 'desk' || isInPerson) && listener.kind === 'desk') meetings.set(step, [step.from, step.to]);
    aim();
    await act(live, step, { isLetter: !canMeet, isInPerson });
    meetings.delete(step);
    aim();
    if (speaker.host && speaker.kind !== 'robot') await goHome(live, speaker);
    speaker.isActing = false;
  }
  robots.forEach((robot) => { robot.cues -= 1; });
  syncRobots(helpers);
}

// Robots show which helpers are at work. They stay by the desk of the session that called them.
function callRobot(id, parent, name) {
  const spot = freeSpot([...figures.values()].filter(({ host, kind }) => kind === 'robot' && host === parent.id));
  const [x, y, z] = ROBOT_SPOTS[spot % ROBOT_SPOTS.length];
  const level = Math.floor(spot / ROBOT_SPOTS.length) * 0.4;
  const retval = addRobot(id, { x: parent.home.x + x, y: y + level, z: parent.home.z + z, yaw: 0.3 }, name);
  Object.assign(retval, { host: parent.id, spot, cues: 0 });
  grow(retval, 0.5, (share) => smooth(share) * (1 + Math.sin(share * Math.PI) * 0.3));
  return retval;
}

// A helper can be done before its robot was ever called, and a chain can be about one that left long ago.
function callHelper({ from, to }, names) {
  const [id, parent] = from.startsWith('helper:') ? [from, to] : [to, from];
  const isMissing = id.startsWith('helper:') && !figures.has(id) && figures.has(parent);
  const retval = isMissing ? callRobot(id, figures.get(parent), names.get(id)) : null;
  return retval;
}

async function grow(robot, seconds, sizeAt) {
  await live.play(reducedMotion.matches ? 0 : seconds, (share) => robot.rig.mesh.scale.setScalar(Math.max(0.01, sizeAt(share))));
}

async function dismissRobot(robot) {
  robot.isLeaving = true;
  await grow(robot, 0.35, (share) => 1 - smooth(share));
  if (figures.get(robot.id) === robot) removeFigure(robot.id);
}

// Makes the robots match the helpers that are at work now: { id, parent, name } each.
export function syncRobots(open) {
  helpers = open;
  if (replay) return;
  const ids = new Set(open.map(({ id }) => id));
  for (const robot of [...figures.values()].filter(({ kind, isExtra }) => kind === 'robot' && !isExtra)) {
    if (!figures.has(robot.host)) removeFigure(robot.id);
    else if (!ids.has(robot.id) && !robot.cues && !robot.isLeaving) dismissRobot(robot);
  }
  for (const { id, parent, name } of open) {
    if (!figures.has(id) && figures.has(parent)) callRobot(id, figures.get(parent), name);
  }
}

// --- Chains ---

const flowTexture = paintTexture(64, 4, (context) => {
  const fade = context.createLinearGradient(0, 0, 64, 0);
  [[0, 0.12], [0.45, 0.25], [0.95, 1], [1, 0.12]].forEach(([stop, alpha]) => fade.addColorStop(stop, `rgba(255,255,255,${alpha})`));
  context.fillStyle = fade;
  context.fillRect(0, 0, 64, 4);
});

let stageSet = null;

function topOf(id) {
  const { home, kind } = figures.get(id);
  const height = { robot: (home.y ?? 0) + 0.85, desk: 1.5, you: 1.6, visitor: 1.6 }[kind];
  const retval = new Vector3(home.x, height, home.z);
  return retval;
}

// One arc for each direction between two people. It carries the numbers of all steps that went that way.
function buildArc({ from, to, numbers }) {
  const [start, end] = [topOf(from), topOf(to)];
  const span = end.clone().sub(start);
  const distance = Math.hypot(span.x, span.z);
  const side = new Vector3(-span.z, 0, span.x).normalize().multiplyScalar(Math.min(0.45, distance * 0.14));
  const bow = (share) => {
    const lift = Math.sin(share * Math.PI);
    const retval = start.clone().addScaledVector(span, share).addScaledVector(side, lift);
    retval.y += lift * (0.25 + distance * 0.17);
    return retval;
  };
  const curve = new CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => bow(i / 16)));
  const tube = new TubeGeometry(curve, 48, 0.026, 6);
  const { uv } = tube.attributes;
  const length = curve.getLength();
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * length / 0.7);
  const color = COLORS[kindOf({ from, to })];
  const line = new MeshBasicMaterial({ color, map: flowTexture, transparent: true, depthWrite: false, toneMapped: false });
  // In the pixel look, what writes its depth gets a line of ink around it. A dimmed arrow must not.
  const tip = new MeshBasicMaterial({ color, transparent: true, depthWrite: !isPixelArt, toneMapped: false });
  const cone = new Mesh(new ConeGeometry(0.075, 0.2, 12), tip);
  const last = bow(0.97);
  cone.position.copy(last);
  cone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.clone().sub(last).normalize());
  const group = new Group();
  group.add(new Mesh(tube, line), cone);
  const retval = { group, materials: [line, tip], top: bow(0.5), numbers, color };
  return retval;
}

function drawRoute(steps) {
  const arcs = new Map();
  steps.forEach(({ from, to }, index) => {
    const key = `${from} ${to}`;
    if (!arcs.has(key)) arcs.set(key, { from, to, numbers: [] });
    arcs.get(key).numbers.push(index + 1);
  });
  const retval = [...arcs.values()].map(buildArc);
  for (const arc of retval) {
    world.add(arc.group);
    if (retval.length > MAX_WALKED) continue;
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.style.setProperty('--tone', arc.color);
    badge.textContent = arc.numbers.slice(0, 4).join(' ');
    arc.badge = badge;
    arc.unpin = pin(badge, arc.top.toArray());
  }
  return retval;
}

// Lights the arc of one step and dims the others. With null, all are lit.
function lightStep(number) {
  for (const { materials, numbers, badge } of stageSet.arcs) {
    const isOn = number === null || numbers.includes(number);
    for (const material of materials) material.opacity = isOn ? 1 : 0.16;
    badge?.classList.toggle('dim', !isOn);
  }
}

const peopleOf = (steps) => {
  const retval = [...new Set(steps.flatMap(({ from, to }) => [from, to]))];
  return retval;
};

function showEveryone() {
  const people = peopleOf(stageSet.steps);
  lookAt(people.length > 5 ? [] : people);
}

// Makes sure that both parties of a step are in the room, also when they have left since. Gives back who was missing.
function cast(step, names) {
  const visitors = [step.from, step.to]
    .filter((id) => id !== YOU && !id.startsWith('helper:') && !figures.has(id))
    .map((id) => addVisitor(id, names.get(id)));
  const retval = [...visitors, callHelper(step, names) ?? []].flat();
  return retval;
}

// Sets the stage for a chain: everyone who took part is there, and the route is drawn. Call it again when the chain grows.
export function openChain({ id, steps, names }) {
  const isSame = stageSet?.id === id && stageSet.plan === getPlan() && stageSet.steps.length === steps.length;
  if (replay || (isSame && peopleOf(steps).every((person) => figures.has(person)))) return;
  closeChain();
  const extras = steps.flatMap((step) => cast(step, names));
  extras.forEach((figure) => { figure.isExtra = true; });
  const stopFlow = onBeat((seconds) => { if (!reducedMotion.matches) flowTexture.offset.x -= seconds * 1.3; }, 32);
  stageSet = { id, steps, extras, plan: getPlan(), arcs: drawRoute(steps), stopFlow };
  lightStep(null);
  showEveryone();
}

export function closeChain() {
  if (!stageSet) return;
  stopReplay();
  stageSet.stopFlow();
  for (const { group, unpin } of stageSet.arcs) {
    discard(group);
    unpin?.();
  }
  stageSet.extras.filter((figure) => figures.get(figure.id) === figure).forEach(({ id }) => removeFigure(id));
  stageSet = null;
  syncRobots(helpers);
  aim();
}

export function stopReplay() {
  if (!replay) return;
  replay.stop();
  replay = null;
  sendHome();
  lightStep(null);
  showEveryone();
  syncRobots(helpers);
}

// Acts out the steps of the open chain from first to last. Tells which one is on, and gives null at the end.
export async function play(first, last, onStep) {
  stopReplay();
  live.stop();
  sendHome();
  const show = newShow();
  replay = show;
  const { steps } = stageSet;
  const isLong = last - first >= MAX_WALKED;
  await show.play(0.4);
  for (let i = first; i <= last; i += 1) {
    const { from, to } = steps[i];
    onStep(i);
    lightStep(i + 1);
    if (isLong) {
      // The next letter goes out while the last one is still in the air.
      act(show, steps[i], { isLetter: true, pace: 0.5 });
      await show.play(i < last ? 0.7 : 2.5);
    } else {
      lookAt([from, to].filter((id) => figures.has(id)));
      await act(show, steps[i]);
    }
  }
  await Promise.all([...figures.values()].filter(({ host, kind }) => host && kind !== 'robot').map((figure) => goHome(show, figure)));
  stopReplay();
  onStep(null);
}
