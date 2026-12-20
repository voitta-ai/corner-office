// Building blocks for the 3D office: shapes that carry their colour in their vertices, so that a desk or a whole person
// can be a single mesh, and textures painted in code. Lengths are in metres.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4,
  Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3,
} from './three.module.js';

// Numbers from 0 to 1 that look random but are the same on every visit.
export function dice(seed) {
  let state = 2166136261;
  for (const char of String(seed)) state = Math.imul(state ^ char.codePointAt(0), 16777619);
  const retval = () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5 | 0;
    const mixed = Math.imul(state ^ (state >>> 13), 3266489909);
    const number = ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
    return number;
  };
  return retval;
}

export function pick(list, roll) {
  const retval = list[Math.floor(roll() * list.length)];
  return retval;
}

// --- Shapes ---

// Gives a shape its place and its colour. The result can be joined with others.
export function part(geometry, color, position = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1]) {
  const retval = geometry.index ? geometry.toNonIndexed() : geometry;
  const rotation = new Quaternion().setFromEuler(new Euler(...turn));
  retval.applyMatrix4(new Matrix4().compose(new Vector3(...position), rotation, new Vector3(...scale)));
  const { r, g, b } = new Color(color);
  const colors = new Float32Array(retval.attributes.position.array.length);
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
  retval.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return retval;
}

export function join(parts) {
  const retval = new BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arrays = parts.map((item) => item.attributes[name].array);
    const all = new Float32Array(arrays.reduce((sum, array) => sum + array.length, 0));
    let offset = 0;
    for (const array of arrays) {
      all.set(array, offset);
      offset += array.length;
    }
    retval.setAttribute(name, new Float32BufferAttribute(all, 3));
  }
  parts.forEach((item) => item.dispose());
  return retval;
}

// A box with rounded edges. Every edge is a strip of `smoothness` segments bent around the corner.
function roundedBox(size, radius, smoothness) {
  const segments = smoothness * 2 + 1;
  const retval = new BoxGeometry(1, 1, 1, segments, segments, segments);
  const { position, normal } = retval.attributes;
  const core = size.map((length) => length / 2 - radius);
  const direction = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const corner = [position.getX(i), position.getY(i), position.getZ(i)];
    direction.set(...corner.map((value) => value - Math.sign(value) * 0.5 / segments)).normalize();
    const bend = direction.toArray();
    position.setXYZ(i, ...corner.map((value, axis) => core[axis] * Math.sign(value) + bend[axis] * radius));
    normal.setXYZ(i, ...bend);
  }
  return retval;
}

export function box(color, size, position, { radius = 0.015, turn } = {}) {
  const limit = Math.min(radius, ...size.map((length) => length / 2));
  const retval = part(roundedBox(size, limit, limit > 0.15 ? 6 : limit > 0.05 ? 3 : 1), color, position, turn);
  return retval;
}

export function ball(color, radius, position, scale) {
  const detail = radius > 0.15 ? 32 : 14;
  const retval = part(new SphereGeometry(radius, detail, detail * 0.7), color, position, undefined, scale);
  return retval;
}

export function rod(color, [top, bottom, height], position, turn) {
  const retval = part(new CylinderGeometry(top, bottom, height, 14), color, position, turn);
  return retval;
}

// --- Textures ---

export function paintTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const retval = new CanvasTexture(canvas);
  retval.colorSpace = SRGBColorSpace;
  retval.wrapS = RepeatWrapping;
  retval.wrapT = RepeatWrapping;
  retval.anisotropy = 8;
  return retval;
}

// A soft round glow, for light that falls on something or hangs around a lamp.
export const glowTexture = paintTexture(128, 128, (context) => {
  const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  [[0, 1], [0.15, 0.72], [0.4, 0.26], [0.7, 0.06], [1, 0]].forEach(([stop, alpha]) => fade.addColorStop(stop, `rgba(255,255,255,${alpha})`));
  context.fillStyle = fade;
  context.fillRect(0, 0, 128, 128);
});
