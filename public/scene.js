// The stage for the office: camera, light, who stands where, and the labels that follow them. stage.js makes them act.
import {
  AmbientLight, BackSide, BasicShadowMap, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  NeutralToneMapping, NoToneMapping, PerspectiveCamera, PMREMGenerator, BoxGeometry, Scene, Vector3, WebGLRenderer,
} from './three.module.js';
import { YOU } from './chains.js';
import { isPixelArt } from './look.js';
import { buildPerson, buildRobot } from './people.js';
import * as pixels from './pixels.js';
import * as loft from './room.js';
import { style } from './styles.js';

const { CELL, discard } = loft;
const { buildDesk, buildRoom, planRoom } = isPixelArt ? pixels : loft;

const FOV = 22;
const OVERVIEW = isPixelArt ? pixels.OVERVIEW : { azimuth: 0.6, elevation: 0.62 };
const CLOSE_UP = isPixelArt ? { azimuth: 0, elevation: 0.42 } : { azimuth: 0.48, elevation: 0.45 };
const SUN = isPixelArt
  ? { color: '#ffffff', strength: 1.5, from: [-0.45, 1.3, 0.65] }
  : { color: '#ffdcb8', strength: 2.2, from: [0.75, 1.25, 0.5] };
const LIGHT = style?.light ?? '#ffb45e';
const GLOW = { typing: [LIGHT, 0.2], waving: ['#ff4330', 0.95], coffee: [LIGHT, 0.06], asleep: ['#7d8cff', 0.1] };

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const world = new Scene();
export const figures = new Map();

const camera = new PerspectiveCamera(FOV, 1, 1, 200);
const view = { ...OVERVIEW, eye: new Vector3() };
const beats = new Map();
const pins = new Map();
let renderer;
let draw;
let sun;
let floor;
let plan;
let room;
let focus = [];
let size = { width: 1, height: 1 };
let clock = 0;
let last = 0;
let frames = 0;
let isCut = true;
let isStale = true;
let lastPointed = -Infinity;

// --- Where things are on the screen ---

export function project(x, y, z) {
  const point = new Vector3(x, y, z).project(camera);
  const retval = { x: (point.x + 1) * size.width / 2, y: (1 - point.y) * size.height / 2, depth: point.z };
  return retval;
}

function placeLabels() {
  // Whoever is on their feet can stand in front of desks further back. The labels there must not cover that face.
  // In the pixel office the desks stand right behind each other, so that goes for whoever you look at too.
  const isInFront = ({ id, isSitting, kind }) => kind !== 'robot' && (!isSitting || (isPixelArt && focus.includes(id)));
  const faces = [...figures.values()].filter(isInFront).map(({ at }) => project(at.x, 1.25, at.z));
  for (const { at, rig, seat, button, bubble, speech, label, isSitting, kind, host } of figures.values()) {
    const { x, y } = project(at.x, (at.y ?? 0) + (isSitting ? rig.sittingHeight : rig.height) + 0.08, at.z);
    if (button) {
      const desk = project(seat.x, 0.77, seat.z + 0.3);
      const unit = (desk.y - project(seat.x, 1.77, seat.z + 0.3).y) / Math.cos(view.elevation);
      const isInTheWay = (left, top) => {
        const retval = faces.some((face) => face.depth < desk.depth && Math.abs(face.x - left) < 65 + unit * 0.3 && Math.abs(face.y - top) < 18 + unit * 0.3);
        return retval;
      };
      button.style.transform = `translate(${desk.x}px, ${desk.y}px) translate(-50%, -50%)`;
      button.style.width = `${unit * 1.5}px`;
      button.style.height = `${unit * 1.5}px`;
      button.style.zIndex = Math.round((1 - desk.depth) * 100000);
      button.classList.toggle('quiet', isInTheWay(desk.x, desk.y + unit * 0.75));
      // What someone says out loud replaces what they are working on, and so does being away from the desk.
      bubble.classList.toggle('quiet', !isSitting || Boolean(speech.textContent) || isInTheWay(x, y - 14));
      bubble.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
    if (kind === 'robot') {
      // It works right beside a face, so its name stands on the other side of it. From afar there is no room for that.
      const side = at.x < figures.get(host)?.home.x ? -1 : 1;
      const beside = project(at.x + side * 0.3, at.y + rig.height / 2, at.z);
      label.style.transform = `translate(${beside.x}px, ${beside.y}px) translate(${side < 0 ? '-100%' : '0%'}, -50%)`;
      label.hidden = !focus.length;
    } else {
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
    if (speech.textContent) {
      const side = speech.offsetWidth / 2 + 6;
      const place = { x: Math.max(side, Math.min(size.width - side, x)), y: Math.max(speech.offsetHeight + 6, y) };
      speech.style.transform = `translate(${place.x}px, ${place.y}px) translate(-50%, -100%)`;
    }
  }
  for (const [tag, point] of pins) {
    const { x, y } = project(...point);
    tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }
}

// Keeps an element over a point in the room, until the function that this gives back is called.
export function pin(tag, point) {
  floor.append(tag);
  pins.set(tag, point);
  isStale = true;
  const retval = () => {
    pins.delete(tag);
    tag.remove();
  };
  return retval;
}

// --- Camera ---

// Where the camera must be, looking in a given direction, for all the points to just fit.
function eyeFor(points, { azimuth, elevation }) {
  const back = new Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
  const right = new Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth));
  const up = new Vector3().crossVectors(back, right);
  const tall = Math.tan(FOV / 2 * Math.PI / 180);
  const reach = (axis, slope) => {
    const near = Math.max(...points.map((point) => point.dot(axis) + point.dot(back) * slope));
    const far = Math.max(...points.map((point) => -point.dot(axis) + point.dot(back) * slope));
    const retval = { middle: (near - far) / 2, distance: (near + far) / 2 / slope };
    return retval;
  };
  const across = reach(right, tall * camera.aspect * 0.97);
  const along = reach(up, tall * 0.93);
  const retval = new Vector3()
    .addScaledVector(right, across.middle)
    .addScaledVector(up, along.middle)
    .addScaledVector(back, Math.max(across.distance, along.distance));
  return retval;
}

function pointsToShow() {
  let retval;
  if (focus.length) {
    const spread = focus.length === 1 ? 1.9 : 1.3;
    retval = focus.flatMap((id) => {
      const { x, z } = (figures.get(id) ?? figures.get(YOU)).at;
      const corners = [[-spread, 0], [spread, 0], [0, -spread], [0, spread]].flatMap(([dx, dz]) => [0, 1.75].map((y) => new Vector3(x + dx, y, z + dz)));
      return corners;
    });
  } else {
    const { width, height, aisles, corners } = plan;
    const seats = [...figures.values()].flatMap(({ seat }) => seat ?? []);
    const front = Math.max(aisles[0] + 2, ...seats.map(({ z }) => z + 1.6));
    retval = (corners ?? [
      [0, height + 0.1, 0], [width - 1, height, 0], [0, height, front - 1], [0, 0, front], [width, 0, aisles[0]],
      ...seats.flatMap(({ x, z }) => [-1, 1].map((side) => [x + side, 0, z + 1.6])),
    ]).map((corner) => new Vector3(...corner));
  }
  return retval;
}

function moveCamera(seconds) {
  const goal = focus.length ? CLOSE_UP : OVERVIEW;
  const step = isCut || reducedMotion.matches ? 1 : 1 - Math.exp(-seconds * 3.2);
  view.azimuth += (goal.azimuth - view.azimuth) * step;
  view.elevation += (goal.elevation - view.elevation) * step;
  const eye = eyeFor(pointsToShow(), view);
  const distance = view.eye.distanceTo(eye);
  view.eye.lerp(eye, step);
  camera.position.copy(view.eye);
  camera.rotation.set(-view.elevation, view.azimuth, 0, 'YXZ');
  camera.updateMatrixWorld();
  // Like on a film set, the lamps go up when the camera comes down.
  const rise = (OVERVIEW.elevation - view.elevation) / (OVERVIEW.elevation - CLOSE_UP.elevation) * 4;
  for (const { userData } of room.userData.lamps) userData.hanging.position.y = rise;
  isCut = false;
  const retval = distance > 0.01;
  return retval;
}

// Moves the camera in on some people, or back to the whole office when there are none.
export function lookAt(ids) {
  focus = ids;
}

export function isPointedAt() {
  const retval = performance.now() - lastPointed < 3000;
  return retval;
}

// --- People and robots ---

function element(className, text = '') {
  const retval = document.createElement('span');
  retval.className = className;
  retval.textContent = text;
  floor.append(retval);
  return retval;
}

// A figure rests in its own place in its own pose. While it acts, `pose`, `glance` and `at` say otherwise.
export function addFigure(id, { rig, home, rest, name = '', kind }) {
  const retval = {
    id, rig, home, rest, kind, at: { ...home }, pose: null, glance: 0, host: null,
    isSitting: Boolean(home.isSeat), speech: element('speech'), label: element('name', name),
  };
  figures.set(id, retval);
  world.add(rig.mesh);
  isStale = true;
  return retval;
}

export function removeFigure(id) {
  const { rig, speech, label, desk } = figures.get(id);
  figures.delete(id);
  discard(rig.mesh);
  if (desk) discard(desk);
  speech.remove();
  label.remove();
}

export function addRobot(id, home, name) {
  const retval = addFigure(id, { rig: buildRobot(id), home, rest: 'working', name, kind: 'robot' });
  return retval;
}

export function addVisitor(id, name) {
  const others = [...figures.values()].filter(({ kind }) => kind === 'visitor').length;
  const home = { x: plan.lobby.x - others * 0.75, z: plan.lobby.z, yaw: 0.35 };
  const retval = addFigure(id, { rig: buildPerson(id), home, rest: 'listening', name, kind: 'visitor' });
  return retval;
}

export function getPlan() {
  const retval = plan;
  return retval;
}

function layOut(count) {
  // The pixel office has the shape of the window, in steps, so that not every pixel of a resize builds it anew.
  const next = planRoom(count, Math.round(size.width / size.height * 8) / 8);
  if (plan?.columns === next.columns && plan.rows === next.rows && plan.width === next.width) return;
  if (room) discard(room);
  plan = next;
  room = buildRoom(plan);
  world.add(room);
  // The shadows reach as far as the room does.
  const reach = Math.hypot(plan.width, plan.depth) / 2 + 1;
  sun.target.position.set(plan.width / 2, 0, plan.depth / 2);
  sun.position.copy(sun.target.position).add(new Vector3(...SUN.from).multiplyScalar(reach));
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 3 });
  sun.shadow.camera.updateProjectionMatrix();
  const home = { ...plan.you, isSeat: true };
  if (!figures.has(YOU)) addFigure(YOU, { rig: buildPerson(YOU), home, rest: 'coffee', name: 'You', kind: 'you' });
  const you = figures.get(YOU);
  Object.assign(you.home, home);
  if (you.isSitting) Object.assign(you.at, home);
  for (const { id, seat, desk, home: place, at, isSitting } of figures.values()) {
    if (!desk) continue;
    Object.assign(seat, plan.seats[seat.index]);
    // The robots move along with the desk that they work at.
    const robots = [...figures.values()].filter(({ kind, host }) => kind === 'robot' && host === id);
    for (const spot of robots.flatMap((robot) => [robot.home, robot.at])) {
      spot.x += seat.x - place.x;
      spot.z += seat.z - place.z;
    }
    Object.assign(place, { x: seat.x, z: seat.z });
    if (isSitting) Object.assign(at, place);
    desk.position.set(seat.x, 0, seat.z);
  }
}

// Gives every session a desk: { id, seed, pose, hasMail, button, bubble } each. Those who are here keep their seat, unless the
// room has to grow.
export function seatDesks(desks) {
  const live = new Set(desks.map(({ id }) => id));
  for (const { id, kind } of [...figures.values()]) {
    if (kind === 'desk' ? !live.has(id) : live.has(id)) removeFigure(id);
  }
  const taken = new Set([...figures.values()].map(({ seat }) => seat?.index));
  const free = desks.filter(({ id }) => !figures.has(id));
  const indexes = Array.from({ length: desks.length + taken.size }, (_, index) => index).filter((index) => !taken.has(index));
  layOut(Math.max(desks.length, ...[...taken].map((index = 0) => index + 1), ...free.map((_, i) => indexes[i] + 1)));
  free.forEach(({ id, seed, button, bubble }, i) => {
    const seat = { ...plan.seats[indexes[i]], index: indexes[i] };
    const figure = addFigure(id, { rig: buildPerson(seed), home: { x: seat.x, z: seat.z, yaw: 0, isSeat: true }, rest: 'coffee', kind: 'desk' });
    const desk = buildDesk(seed);
    desk.position.set(seat.x, 0, seat.z);
    world.add(desk);
    Object.assign(figure, { seat, desk, button, bubble, seed });
  });
  for (const { id, seed, pose, hasMail } of desks) {
    const figure = figures.get(id);
    if (figure.seed !== seed) {
      discard(figure.rig.mesh);
      Object.assign(figure, { seed, rig: buildPerson(seed) });
      world.add(figure.rig.mesh);
    }
    figure.rest = pose;
    const [color, opacity] = GLOW[pose];
    const { spill, lamp, letter } = figure.desk.userData;
    letter.visible = hasMail;
    spill.material.color.set(color);
    spill.material.opacity = opacity;
    lamp.visible = pose !== 'asleep';
  }
  isStale = true;
}

// --- Frames ---

// Calls step(seconds) on every frame, until the function that this gives back is called. A gap in milliseconds allows
// fewer frames, if nothing else needs them.
export function onBeat(step, gap = 0) {
  beats.set(step, gap);
  const retval = () => beats.delete(step);
  return retval;
}

function turnTo(from, to, share) {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const retval = from + gap * share;
  return retval;
}

function moveFigure(figure, seconds) {
  const { at, home, rig, rest } = figure;
  const facing = figure.facing ?? home.yaw;
  at.yaw = turnTo(at.yaw, facing, seconds ? 1 - Math.exp(-seconds * 9) : 1);
  rig.mesh.position.set(at.x, at.y ?? 0, at.z);
  rig.mesh.rotation.y = at.yaw;
  rig.pose(figure.pose ?? (figure.host ? 'listening' : rest), clock, seconds, { glance: figure.glance, isSitting: figure.isSitting });
}

function tick(now) {
  requestAnimationFrame(tick);
  const isBusy = [...figures.values()].some(({ rest }) => rest === 'typing' || rest === 'waving');
  const gap = reducedMotion.matches ? 400 : isCut || view.isMoving ? 0 : Math.min(isBusy ? 48 : 96, ...beats.values());
  if (now - last < gap || !plan) return;
  const seconds = Math.min(reducedMotion.matches ? 0.5 : 0.1, (now - last) / 1000);
  last = now;
  if (!reducedMotion.matches) clock += seconds;
  for (const beat of [...beats.keys()]) beat(seconds);
  for (const figure of figures.values()) moveFigure(figure, reducedMotion.matches ? 0 : seconds);
  view.isMoving = moveCamera(seconds);
  frames += 1;
  // People who sit and type hardly change their shadow, and their labels stay where they are.
  if (gap === 0 || reducedMotion.matches || isStale || frames % 8 === 0) {
    renderer.shadowMap.needsUpdate = true;
    placeLabels();
    isStale = false;
  }
  draw(world, camera);
}

function light() {
  world.add(isPixelArt ? new AmbientLight('#ffffff', 1.65) : new HemisphereLight('#a9a6ff', '#5a3d3a', 0.95));
  sun = new DirectionalLight(SUN.color, SUN.strength);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.03;
  world.add(sun, sun.target);
}

// What shiny things reflect: a dim room with a warm ceiling and the dusk in its windows.
function reflect() {
  const mirror = new Scene();
  const slab = (color, strength, scale, position) => {
    const material = new MeshBasicMaterial({ color, side: BackSide });
    material.color.multiplyScalar(strength);
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    mirror.add(mesh);
  };
  slab('#3a3048', 1, [20, 12, 20], [0, 0, 0]);
  slab('#ffb27a', 7, [0.2, 4, 12], [-9, 1, 0]);
  slab('#ff8fa0', 5, [8, 3, 0.2], [0, 2, -9]);
  slab('#ffe3b8', 9, [6, 0.2, 6], [2, 5.5, 2]);
  const generator = new PMREMGenerator(renderer);
  world.environment = generator.fromScene(mirror, 0.05).texture;
  world.environmentIntensity = 0.55;
  generator.dispose();
}

// Throws if the browser has no WebGL. Calls onReshape when the desks have to be seated anew, for a window of another shape.
export function openScene(canvas, container, onReshape) {
  floor = container;
  light();
  renderer = new WebGLRenderer({ canvas, antialias: !isPixelArt, alpha: true });
  renderer.toneMapping = isPixelArt ? NoToneMapping : NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  if (isPixelArt) {
    renderer.shadowMap.type = BasicShadowMap;
    world.background = new Color(style.background);
    draw = pixels.newPixelPass(renderer);
  } else {
    reflect();
    draw = (...args) => renderer.render(...args);
  }
  new ResizeObserver(() => {
    size = { width: floor.clientWidth, height: floor.clientHeight };
    renderer.setPixelRatio(isPixelArt ? 1 / Math.max(2, Math.round(size.height / 400)) : Math.min(devicePixelRatio, 2));
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    isCut = true;
    if (plan && isPixelArt) onReshape();
  }).observe(floor);
  floor.addEventListener('pointermove', () => { lastPointed = performance.now(); });
  floor.addEventListener('pointerleave', () => { lastPointed = -Infinity; });
  requestAnimationFrame(tick);
}

export { CELL };
