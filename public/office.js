// The page: it takes the events of the server, seats the sessions, has the stage act out what is said, and fills the panel.
import { deskId, helperId, keepRecent, linkChains, YOU } from './chains.js';
import { openScene, seatDesks } from './scene.js';
import { closeChain, focusOn, gist, kindOf, openChain, perform, plain, play, stopReplay, syncRobots } from './stage.js';

const REFRESH_MS = 15000;
const FRESH_MS = 10000;
const BUBBLE_MS = 5 * 60000;
const NAP_MS = 30 * 60000;
const HOUR_MS = 60 * 60000;
const MAX_MAIL = 100;
const STATUS_TEXT = { busy: 'working', waiting: 'needs you', idle: 'idle' };
const STOPPED = 'Stopped by you';

const floor = document.getElementById('floor');
const seats = document.getElementById('desks');
const tabs = document.getElementById('tabs');
const back = document.getElementById('back');
const title = document.getElementById('title');
const subtitle = document.getElementById('subtitle');
const problem = document.getElementById('problem');
const playButton = document.getElementById('play');
const list = document.getElementById('list');
const renameButton = document.getElementById('rename');
const nameForm = document.getElementById('name');
const sayForm = document.getElementById('say');
const [nameField] = nameForm.elements;
const [sayField, sendButton] = sayForm.elements;

const desks = new Map();
const closed = new Map();
let talk = { steps: [], chains: [], names: new Map() };
// What the panel shows: { name: 'mail' }, { name: 'chains' }, { name: 'desk', pid } or { name: 'chain', id }.
// A desk can also have isRenaming, and the problem with what you did last. Both go away when you look at something else.
let view = { name: 'mail' };
let tab = 'mail';
let playing = null;
let isOnline = false;
let isFlat = false;

function element(tag, className, ...children) {
  const retval = document.createElement(tag);
  if (className) retval.className = className;
  retval.append(...children);
  return retval;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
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

function count(number, noun) {
  const retval = `${number} ${noun}${number === 1 ? '' : 's'}`;
  return retval;
}

function toolName(tool) {
  const retval = tool.split('__').pop();
  return retval;
}

// --- Desks ---

function statusText(desk) {
  const retval = `${STATUS_TEXT[desk.status] ?? desk.status ?? 'starting'}, ${ago(desk.since ?? desk.startedAt)}`;
  return retval;
}

function poseOf(desk) {
  let retval = 'coffee';
  if (desk.status === 'busy') retval = 'typing';
  else if (desk.status === 'waiting') retval = 'waving';
  else if (Date.now() - (desk.since ?? desk.startedAt) > NAP_MS) retval = 'asleep';
  return retval;
}

function bubbleText(desk) {
  const last = desk.entries.findLast(({ kind, isUnread }) => kind !== 'done' && !isUnread);
  let retval = '';
  if (last && (desk.status !== 'idle' || Date.now() - last.at < BUBBLE_MS)) {
    if (last.kind === 'stop') retval = STOPPED;
    else if (last.kind === 'tool') retval = `${toolName(last.tool)}: ${last.text}`;
    else retval = gist(last.text);
  }
  return retval;
}

function newDesk(pid) {
  const button = element('button', 'desk');
  button.type = 'button';
  const [bubble, nameLabel, statusLabel] = [element('span', 'bubble'), element('strong'), element('span', 'status')];
  button.append(element('span', 'plate', nameLabel, statusLabel));
  button.addEventListener('click', () => show({ name: 'desk', pid }));
  seats.append(element('li', '', button, bubble));
  const retval = { pid, entries: [], draft: '', button, bubble, nameLabel, statusLabel };
  return retval;
}

function syncDesks(state) {
  const live = new Set(state.map(({ pid }) => pid));
  for (const [pid, desk] of desks) {
    if (live.has(pid)) continue;
    desk.button.parentElement.remove();
    desks.delete(pid);
    closed.set(pid, { ...desk, status: 'closed', since: Date.now() });
  }
  for (const { entries, ...fields } of state) {
    const desk = desks.get(fields.pid) ?? newDesk(fields.pid);
    // /clear starts a new session in the same process: same desk, new person, empty conversation.
    if (desk.sessionId !== fields.sessionId) desk.entries = [];
    Object.assign(desk, fields);
    desks.set(desk.pid, desk);
    closed.delete(desk.pid);
  }
}

// --- What was said ---

// A message is known by its id, because it gets here twice: when it is sent, and when it is read.
function keyOf(step) {
  const retval = step.msgId ?? step.entry;
  return retval;
}

// Gives back the steps that have just been made.
function relink() {
  const known = new Set(talk.steps.map(keyOf));
  talk = linkChains([...desks.values(), ...closed.values()]);
  const retval = talk.steps.filter((step) => !known.has(keyOf(step)) && Date.now() - step.at < FRESH_MS);
  return retval;
}

// shortcut: some helpers leave no record of their end, so after an hour a robot goes home anyway. If helpers that run
// longer become common, look at when their own transcripts last grew.
function openHelpers() {
  const retval = [...desks.values()].flatMap(({ pid, entries }) => {
    const open = new Map();
    for (const { kind, id, at, helper } of entries) {
      if (kind === 'task' && Date.now() - at < HOUR_MS) open.set(id, { id: helperId(id), parent: deskId(pid), name: helper });
      else if (kind === 'done') open.delete(id);
    }
    return [...open.values()];
  });
  return retval;
}

// --- The floor ---

function renderFloor() {
  const unread = new Set(talk.steps
    .filter(({ msgId, readAt, at }) => msgId && !readAt && Date.now() - at < HOUR_MS)
    .map(({ to }) => to));
  // Latest activity first when the page opens. After that everyone keeps their seat.
  const activity = (desk) => desk.since ?? desk.startedAt;
  const sorted = [...desks.values()].sort((a, b) => activity(b) - activity(a));
  seatDesks(sorted.map((desk) => {
    const id = deskId(desk.pid);
    const { button, bubble } = desk;
    const retval = { id, seed: desk.sessionId, pose: poseOf(desk), hasMail: unread.has(id), button, bubble };
    return retval;
  }));
  for (const desk of sorted) {
    desk.button.dataset.status = desk.status;
    desk.button.setAttribute('aria-pressed', String(view.pid === desk.pid));
    desk.button.title = `${desk.name}\n${desk.cwd}`;
    setText(desk.nameLabel, desk.name);
    setText(desk.statusLabel, statusText(desk));
    setText(desk.bubble, bubbleText(desk));
  }
  syncRobots(openHelpers());
}

// --- The panel ---

// Fills a list with one element for each item. Elements that are there already stay, and with them the focus and
// the place that you have scrolled to.
function fill(parent, items, { key, build, update }) {
  const old = new Map([...parent.children].map((node) => [node.key, node]));
  items.forEach((item, i) => {
    const node = old.get(key(item)) ?? build(item);
    node.key = key(item);
    update?.(node, item, i);
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
  });
  while (parent.children.length > items.length) parent.lastElementChild.remove();
}

function newRow(onClick) {
  const retval = element('button', '', element('span', 'route', element('strong'), element('time')), element('span', 'excerpt'));
  retval.type = 'button';
  retval.addEventListener('click', () => onClick(retval));
  return retval;
}

function updateRow(node, kind, who, when, text) {
  node.className = `row ${kind}`;
  setText(node.querySelector('strong'), who);
  setText(node.querySelector('time'), when);
  setText(node.querySelector('.excerpt'), plain(text.slice(0, 2000)));
}

function whoToWhom({ from, to }) {
  const retval = `${talk.names.get(from)} to ${to === YOU ? 'you' : talk.names.get(to)}`;
  return retval;
}

function renderMail() {
  const isMail = ({ from, to }) => {
    const retval = !from.startsWith('helper:') && !to.startsWith('helper:');
    return retval;
  };
  fill(list, talk.steps.filter(isMail).slice(-MAX_MAIL).reverse(), {
    key: keyOf,
    build: () => newRow(({ pid }) => show({ name: 'desk', pid })),
    update: (node, step) => {
      node.pid = [step.to, step.from].map((id) => Number(id.split(':')[1])).find((pid) => desks.has(pid) || closed.has(pid));
      updateRow(node, kindOf(step), whoToWhom(step), clock(step.at), step.text);
    },
  });
}

function peopleIn({ steps }) {
  const people = [...new Set(steps.flatMap(({ from, to }) => [from, to]))].map((id) => talk.names.get(id));
  const retval = people.length > 4 ? `${people.slice(0, 3).join(', ')} and ${people.length - 3} more` : people.join(', ');
  return retval;
}

function renderChains() {
  fill(list, talk.chains, {
    key: ({ id }) => id,
    build: ({ id }) => newRow(() => show({ name: 'chain', id })),
    update: (node, chain) => {
      const when = `${count(chain.steps.length, 'step')}, ${clock(chain.steps.at(-1).at)}`;
      updateRow(node, 'chain', peopleIn(chain), when, chain.steps[0].text);
    },
  });
}

function playSteps(first, last) {
  play(first, last, (index) => {
    playing = index;
    renderPanel();
    list.children[index]?.scrollIntoView({ block: 'nearest' });
  });
}

function renderSteps({ steps }) {
  fill(list, steps, {
    key: keyOf,
    build: () => {
      const retval = newRow(({ index }) => playSteps(index, index));
      retval.prepend(element('span', 'number'));
      return retval;
    },
    update: (node, step, index) => {
      node.index = index;
      updateRow(node, `step ${kindOf(step)}`, whoToWhom(step), clock(step.at), step.text);
      setText(node.querySelector('.number'), String(index + 1));
      if (index === playing) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    },
  });
}

// The entry is from the conversation of the session with this pid.
function speakerOf({ kind, from, to, helper, failed, isUnread }, pid) {
  const nameOf = (party) => {
    const retval = talk.names.get(deskId(party.pid)) ?? party.name ?? 'a closed session';
    return retval;
  };
  let retval = isUnread ? 'You, not read yet' : 'You';
  if (kind === 'reply') retval = nameOf({ pid });
  else if (kind === 'peer') retval = `From ${nameOf(from)}`;
  else if (kind === 'sent') retval = `To ${nameOf(to)}${failed ? ', not delivered' : ''}`;
  else if (kind === 'task') retval = `To helper ${helper}`;
  else if (kind === 'report') retval = `From helper ${helper}`;
  return retval;
}

function newMessage(entry) {
  const top = element('span', 'route', element('strong'), element('time', '', clock(entry.at)));
  const retval = element('article', `message ${entry.kind}`, top, element('p', '', entry.kind === 'stop' ? STOPPED : entry.text));
  return retval;
}

function updateTools(node, tools) {
  setText(node.firstElementChild, `${count(tools.length, 'step')}, last: ${toolName(tools.at(-1).tool)}`);
  fill(node.lastElementChild, tools, {
    key: (entry) => entry,
    build: ({ tool, text }) => element('li', '', element('b', '', toolName(tool)), ` ${text}`),
  });
}

// One element for each message. The tool steps between two messages share one, which you can open.
function renderConversation({ pid, entries }) {
  const items = [];
  for (const entry of entries.filter(({ kind }) => kind !== 'done')) {
    if (entry.kind !== 'tool') items.push({ entry });
    else if (items.at(-1)?.tools) items.at(-1).tools.push(entry);
    else items.push({ entry, tools: [entry] });
  }
  fill(list, items, {
    key: ({ entry }) => entry,
    build: ({ entry, tools }) => {
      const retval = tools ? element('details', 'tools', element('summary'), element('ol')) : newMessage(entry);
      return retval;
    },
    update: (node, { entry, tools }) => {
      if (tools) updateTools(node, tools);
      // Each time, because a session can be renamed while you read.
      else setText(node.querySelector('strong'), speakerOf(entry, pid));
    },
  });
}

function summary() {
  const withStatus = (status) => {
    const retval = [...desks.values()].filter((desk) => desk.status === status).length;
    return retval;
  };
  const retval = `${count(desks.size, 'session')}: ${withStatus('waiting')} waiting for you, ${withStatus('busy')} working`;
  return retval;
}

function renderHeader(desk, chain) {
  const isDetail = Boolean(desk ?? chain);
  tabs.hidden = isDetail;
  back.hidden = !isDetail;
  title.hidden = !isDetail;
  playButton.hidden = !chain || isFlat;
  floor.classList.toggle('staged', Boolean(chain));
  for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.view === view.name));
  setText(back, `Back to ${tab}`);
  setText(title, desk?.name ?? (chain ? peopleIn(chain) : ''));
  setText(playButton, playing === null ? 'Play this chain' : 'Stop');
  let text = summary();
  if (!isOnline) text = 'The office server is not answering. Retrying.';
  else if (desk) text = `${statusText(desk)}${desk.cwd ? ` in ${desk.cwd}` : ''}`;
  else if (chain) text = `${count(chain.steps.length, 'step')}, ${clock(chain.steps[0].at)} to ${clock(chain.steps.at(-1).at)}`;
  setText(subtitle, text);
}

// Only a session that is still here can be written to, or be renamed.
function renderForms(desk) {
  const isLive = desks.has(desk?.pid);
  const isRenaming = isLive && Boolean(view.isRenaming);
  renameButton.hidden = !isLive || isRenaming;
  nameForm.hidden = !isRenaming;
  title.hidden ||= isRenaming;
  setText(problem, view.problem ?? '');
  sayForm.hidden = !isLive;
  if (isLive) {
    sayField.placeholder = `Write to ${desk.name}`;
    if (sayField.value !== desk.draft) sayField.value = desk.draft;
  }
}

function renderPanel() {
  const desk = view.name === 'desk' ? desks.get(view.pid) ?? closed.get(view.pid) : undefined;
  const chain = view.name === 'chain' ? talk.chains.find(({ id }) => id === view.id) : undefined;
  if (!desk && !chain && view.name !== tab) {
    // What was open is gone: its first messages are no longer among the recent ones.
    show({ name: tab });
    return;
  }
  renderHeader(desk, chain);
  renderForms(desk);
  if (desk) renderConversation(desk);
  else if (chain) renderSteps(chain);
  else if (view.name === 'chains') renderChains();
  else renderMail();
  if (chain) openChain(chain);
}

function show(next) {
  const hadFocus = [list, back, sayForm].some((node) => node.contains(document.activeElement));
  if (next.name === 'mail' || next.name === 'chains') tab = next.name;
  view = next;
  playing = null;
  closeChain();
  list.replaceChildren();
  renderPanel();
  list.scrollTop = view.name === 'desk' ? list.scrollHeight : 0;
  for (const { pid, button } of desks.values()) button.setAttribute('aria-pressed', String(view.pid === pid));
  if (hadFocus) (back.hidden ? list : back).focus();
  focusOn(desks.has(view.pid) ? [deskId(view.pid)] : []);
}

// --- What you do ---

// Gives back why it did not work, or nothing.
async function post(command, pid, text) {
  let retval = '';
  try {
    const response = await fetch(command, { method: 'POST', body: JSON.stringify({ pid, text }) });
    if (!response.ok) retval = await response.text() || `The office server refused it (${response.status}).`;
  } catch {
    retval = 'The office server is not answering.';
  }
  return retval;
}

// Each form has one field and one button. What you wrote stays in the field until it has worked. If not, the form says why.
function onSend(form, command, done) {
  const [field, button] = form.elements;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const [asked, desk, text] = [view, desks.get(view.pid), field.value];
    button.disabled = true;
    asked.problem = await post(command, desk.pid, text);
    button.disabled = false;
    form.append(problem);
    if (!asked.problem) done({ asked, desk, text });
    renderPanel();
  });
}

function endRename() {
  Object.assign(view, { isRenaming: false, problem: '' });
  renderPanel();
  renameButton.focus();
}

onSend(nameForm, '/rename', ({ asked }) => { if (view === asked) endRename(); });
onSend(sayForm, '/say', ({ asked, desk, text }) => {
  // What you have typed since then stays.
  desk.draft = desk.draft.replace(text, '');
  if (view !== asked) return;
  sayField.focus();
  list.scrollTop = list.scrollHeight;
});

renameButton.addEventListener('click', () => {
  Object.assign(view, { isRenaming: true, problem: '' });
  renderPanel();
  nameField.value = title.textContent;
  nameField.select();
});
sayField.addEventListener('input', () => { desks.get(view.pid).draft = sayField.value; });
sayField.addEventListener('keydown', (event) => {
  // While a word is being composed, as in Japanese, Enter belongs to that.
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  sendButton.click();
});

// --- Server events ---

function render() {
  const isAtEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  renderFloor();
  renderPanel();
  if (view.name === 'desk' && isAtEnd) list.scrollTop = list.scrollHeight;
}

function applySnapshot({ desks: state, closed: gone }) {
  isOnline = true;
  syncDesks(state);
  for (const { pid, entries } of state) desks.get(pid).entries = entries;
  closed.clear();
  for (const desk of gone) closed.set(desk.pid, { ...desk, status: 'closed', since: desk.entries.at(-1).at });
  relink();
  list.replaceChildren();
  render();
}

function applyUpdate({ desks: state, entries }) {
  syncDesks(state);
  for (const { pid, ...entry } of entries) {
    const desk = desks.get(pid);
    desk.entries = keepRecent([...desk.entries, entry]);
  }
  const fresh = relink();
  // Before the floor is brought up to date: a robot that still has something to report must not leave.
  if (!isFlat) perform(fresh, talk.names);
  render();
}

try {
  openScene(document.getElementById('room'), floor);
} catch {
  // No WebGL: the desks become a plain list, and nothing is acted out.
  isFlat = true;
  floor.classList.add('flat');
}

const source = new EventSource('/events');
source.addEventListener('snapshot', (event) => applySnapshot(JSON.parse(event.data)));
source.addEventListener('update', (event) => applyUpdate(JSON.parse(event.data)));
source.addEventListener('error', () => {
  isOnline = false;
  renderPanel();
});

tabs.addEventListener('click', ({ target }) => {
  if (target.dataset.view) show({ name: target.dataset.view });
});
back.addEventListener('click', () => show({ name: tab }));
playButton.addEventListener('click', () => {
  if (playing === null) {
    playSteps(0, list.children.length - 1);
  } else {
    stopReplay();
    playing = null;
    renderPanel();
  }
});
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (view.isRenaming) endRename();
  else if (view.name !== tab) show({ name: tab });
});

setInterval(render, REFRESH_MS);
