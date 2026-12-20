import { BOSS, SCALE, SPRITE, doorPoint, drawDesk, drawEnvelope, drawRoom, lookOf } from './art.js';

const FRAME_MS = 400;
const REFRESH_MS = 15000;
const FLIGHT_MS = 1600;
const FRESH_MS = 10000;
const BUBBLE_MS = 5 * 60000;
const NAP_MS = 30 * 60000;
const MAX_ENTRIES = 400;
const MAX_MAIL = 100;
const STATUS_TEXT = { busy: 'working', waiting: 'needs you', idle: 'idle' };
const SEALS = { prompt: '#d9a441', reply: '#2f8f5b', peer: '#3f6fc4' };

const floor = document.getElementById('floor');
const room = document.getElementById('room');
const seats = document.getElementById('desks');
const back = document.getElementById('back');
const title = document.getElementById('title');
const subtitle = document.getElementById('subtitle');
const list = document.getElementById('list');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const desks = new Map();
let mail = [];
let openPid = null;
let frame = 1;
let isOnline = false;

function element(tag, className, text) {
  const retval = document.createElement(tag);
  if (className) retval.className = className;
  if (text !== undefined) retval.textContent = text;
  return retval;
}

function ago(since) {
  const minutes = Math.max(0, Math.floor((Date.now() - since) / 60000));
  let retval = `${Math.floor(minutes / 1440)}d`;
  if (minutes < 1) retval = 'just now';
  else if (minutes < 60) retval = `${minutes}m`;
  else if (minutes < 1440) retval = `${Math.floor(minutes / 60)}h`;
  return retval;
}

function clock(at) {
  const date = new Date(at);
  const time = { hour: 'numeric', minute: '2-digit' };
  const isToday = date.toDateString() === new Date().toDateString();
  const retval = date.toLocaleString([], isToday ? time : { month: 'short', day: 'numeric', ...time });
  return retval;
}

function statusText(desk) {
  const retval = `${STATUS_TEXT[desk.status] ?? desk.status ?? 'starting'}, ${ago(desk.since ?? desk.startedAt)}`;
  return retval;
}

function toolName(tool) {
  const retval = tool.split('__').pop();
  return retval;
}

function peerName({ pid, name }) {
  const retval = name ?? desks.get(pid)?.name ?? 'a closed session';
  return retval;
}

// --- Desks ---

function poseOf(desk) {
  let retval = 'resting';
  if (desk.status === 'busy') retval = 'typing';
  else if (desk.status === 'waiting') retval = 'waving';
  else if (Date.now() - (desk.since ?? desk.startedAt) > NAP_MS) retval = 'asleep';
  return retval;
}

function bubbleText(desk) {
  const last = desk.entries.at(-1);
  let retval = '';
  if (last && (desk.status !== 'idle' || Date.now() - last.at < BUBBLE_MS)) {
    retval = last.kind === 'tool' ? `${toolName(last.tool)}: ${last.text}` : last.text.slice(0, 160);
  }
  return retval;
}

function paintDesk(desk) {
  drawDesk(desk.canvas.getContext('2d'), desk.look, poseOf(desk), frame);
}

function renderDesk(desk) {
  desk.button.dataset.status = desk.status;
  desk.button.setAttribute('aria-pressed', String(desk.pid === openPid));
  desk.button.title = `${desk.name}\n${desk.cwd}`;
  desk.nameLabel.textContent = desk.name;
  desk.statusLabel.textContent = statusText(desk);
  desk.bubble.textContent = bubbleText(desk);
  paintDesk(desk);
}

function seatDesk(pid) {
  const button = element('button', 'desk');
  button.type = 'button';
  const bubble = element('span', 'bubble');
  const canvas = element('canvas');
  canvas.width = SPRITE.width;
  canvas.height = SPRITE.height;
  const plate = element('span', 'plate');
  const nameLabel = element('strong');
  const statusLabel = element('span', 'status');
  plate.append(nameLabel, statusLabel);
  button.append(bubble, canvas, plate);
  button.addEventListener('click', () => openConversation(pid));
  // Reuse a seat someone left, so that nobody else has to move.
  const seat = [...seats.children].find((item) => !item.firstChild) ?? seats.appendChild(element('li'));
  seat.append(button);
  const retval = { pid, entries: [], button, bubble, canvas, nameLabel, statusLabel };
  return retval;
}

function syncDesks(state) {
  const live = new Set(state.map((desk) => desk.pid));
  for (const [pid, desk] of desks) {
    if (!live.has(pid)) {
      desk.button.remove();
      desks.delete(pid);
    }
  }
  while (seats.lastElementChild && !seats.lastElementChild.firstChild) seats.lastElementChild.remove();
  // Latest activity first when the page opens; after that everyone keeps their seat.
  const activity = (desk) => desk.since ?? desk.startedAt;
  for (const data of [...state].sort((a, b) => activity(b) - activity(a))) {
    const desk = desks.get(data.pid) ?? seatDesk(data.pid);
    // /clear starts a new session in the same process: same desk, new person, empty conversation.
    if (desk.sessionId !== data.sessionId) {
      desk.entries = [];
      desk.look = lookOf(data.sessionId);
      if (desk.pid === openPid) list.replaceChildren();
    }
    const { entries, ...fields } = data;
    Object.assign(desk, fields);
    desks.set(desk.pid, desk);
  }
}

// --- Envelopes ---

function deskPoint(desk) {
  const retval = {
    x: desk.button.offsetLeft + desk.button.offsetWidth / 2,
    y: desk.button.offsetTop + desk.button.offsetHeight / 3,
  };
  return retval;
}

function scaled({ x, y }) {
  const retval = { x: x * SCALE, y: y * SCALE };
  return retval;
}

function fly(from, to, kind) {
  if (reducedMotion.matches || document.hidden) return;
  const envelope = element('canvas', 'envelope');
  envelope.width = 16;
  envelope.height = 11;
  drawEnvelope(envelope.getContext('2d'), SEALS[kind]);
  floor.append(envelope);
  const at = (point, scale) => `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) scale(${scale})`;
  const peak = { x: (from.x + to.x) / 2, y: Math.max(20, Math.min(from.y, to.y) - 50) };
  const flight = envelope.animate([
    { transform: at(from, 0.4), opacity: 0 },
    { transform: at(from, 1), opacity: 1, offset: 0.15 },
    { transform: at(peak, 1.5), opacity: 1, offset: 0.55 },
    { transform: at(to, 1), opacity: 1, offset: 0.92 },
    { transform: at(to, 0.4), opacity: 0 },
  ], { duration: FLIGHT_MS, easing: 'ease-in-out' });
  flight.onfinish = () => envelope.remove();
}

function deliver(desk, entry) {
  if (Date.now() - entry.at > FRESH_MS) return;
  const here = deskPoint(desk);
  const boss = scaled(BOSS);
  if (entry.kind === 'prompt') {
    fly(boss, here, 'prompt');
  } else if (entry.kind === 'reply' && entry.final) {
    fly(here, boss, 'reply');
  } else if (entry.kind === 'peer' && entry.from.pid !== desk.pid) {
    const sender = desks.get(entry.from.pid);
    fly(sender ? deskPoint(sender) : scaled(doorPoint(room.width)), here, 'peer');
  }
}

// --- Panel: all mail, or one conversation ---

function isMail(entry) {
  const retval = entry.kind === 'prompt' || entry.kind === 'peer' || (entry.kind === 'reply' && entry.final);
  return retval;
}

function mailRow({ pid, name, entry }) {
  const route = { prompt: `You to ${name}`, reply: `${name} to you`, peer: entry.from && `${peerName(entry.from)} to ${name}` }[entry.kind];
  const retval = element('button', `mail ${entry.kind}`);
  retval.type = 'button';
  const top = element('span', 'route');
  top.append(element('strong', '', route), element('time', '', clock(entry.at)));
  retval.append(top, element('span', 'excerpt', entry.text.slice(0, 300)));
  retval.addEventListener('click', () => openConversation(pid));
  return retval;
}

function addMail(desk, entry) {
  const item = { pid: desk.pid, name: desk.name, entry };
  mail = [item, ...mail].slice(0, MAX_MAIL);
  if (openPid === null) {
    list.prepend(mailRow(item));
    if (list.children.length > MAX_MAIL) list.lastElementChild.remove();
  }
}

function addStep(entry) {
  let group = list.lastElementChild;
  if (!group?.matches('details')) {
    group = element('details', 'steps');
    group.append(element('summary'), element('ol'));
    list.append(group);
  }
  const step = element('li', '', entry.text);
  step.prepend(element('b', '', toolName(entry.tool)), ' ');
  group.lastElementChild.append(step);
  const count = group.lastElementChild.children.length;
  group.firstElementChild.textContent = `${count} ${count === 1 ? 'step' : 'steps'}, last: ${toolName(entry.tool)}`;
}

function addEntry(entry) {
  if (entry.kind === 'tool') {
    addStep(entry);
    return;
  }
  const who = { prompt: 'You', reply: 'Claude', peer: entry.from && `From ${peerName(entry.from)}`, sent: entry.to && `To ${peerName(entry.to)}` }[entry.kind];
  const item = element('article', `message ${entry.kind}`);
  const top = element('span', 'route');
  top.append(element('strong', '', who), element('time', '', clock(entry.at)));
  item.append(top, element('p', '', entry.text));
  list.append(item);
}

function renderHeader() {
  const desk = desks.get(openPid);
  const count = (status) => [...desks.values()].filter((item) => item.status === status).length;
  back.hidden = !desk;
  title.textContent = desk ? desk.name : 'Mail';
  if (!isOnline) subtitle.textContent = 'The office server is not answering. Retrying.';
  else if (desk) subtitle.textContent = `${statusText(desk)} in ${desk.cwd}`;
  else subtitle.textContent = `${desks.size} sessions: ${count('waiting')} waiting for you, ${count('busy')} working`;
}

function renderPanel() {
  const desk = desks.get(openPid);
  list.replaceChildren();
  if (desk) {
    desk.entries.forEach(addEntry);
    list.scrollTop = list.scrollHeight;
  } else {
    openPid = null;
    list.append(...mail.map(mailRow));
    list.scrollTop = 0;
  }
  renderOffice();
}

function openConversation(pid) {
  openPid = pid;
  renderPanel();
}

function renderOffice() {
  desks.forEach(renderDesk);
  renderHeader();
}

// --- Server events ---

function applySnapshot({ desks: state }) {
  isOnline = true;
  desks.clear();
  seats.replaceChildren();
  syncDesks(state);
  for (const { pid, entries } of state) desks.get(pid).entries = entries;
  mail = state
    .flatMap(({ pid, name, entries }) => entries.filter(isMail).map((entry) => ({ pid, name, entry })))
    .sort((a, b) => b.entry.at - a.entry.at)
    .slice(0, MAX_MAIL);
  renderPanel();
}

function applyUpdate({ desks: state, entries }) {
  const isAtEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  syncDesks(state);
  for (const { pid, ...entry } of entries) {
    const desk = desks.get(pid);
    desk.entries = [...desk.entries, entry].slice(-MAX_ENTRIES);
    if (isMail(entry)) addMail(desk, entry);
    if (pid === openPid) addEntry(entry);
    deliver(desk, entry);
  }
  if (openPid !== null && !desks.has(openPid)) renderPanel();
  else renderOffice();
  if (openPid !== null && isAtEnd) list.scrollTop = list.scrollHeight;
}

const source = new EventSource('/events');
source.addEventListener('snapshot', (event) => applySnapshot(JSON.parse(event.data)));
source.addEventListener('update', (event) => applyUpdate(JSON.parse(event.data)));
source.addEventListener('error', () => {
  isOnline = false;
  renderHeader();
});

back.addEventListener('click', () => openConversation(null));
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && openPid !== null) openConversation(null);
});

const you = document.getElementById('you');
you.style.left = `${BOSS.x * SCALE}px`;
you.style.top = `${(BOSS.y + 18) * SCALE}px`;
new ResizeObserver(() => {
  drawRoom(room, Math.ceil(floor.offsetWidth / SCALE), Math.ceil(floor.offsetHeight / SCALE));
}).observe(floor);

setInterval(() => {
  if (reducedMotion.matches) return;
  frame += 1;
  desks.forEach(paintDesk);
}, FRAME_MS);
setInterval(renderOffice, REFRESH_MS);
