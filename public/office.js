// The page: it takes the events of the server, seats the sessions, has the stage act out what is said, and fills the panel.
// Or it plays back a day gone by, which it does in the same way.
import { deskId, helperId, keepRecent, linkChains, YOU } from './chains.js';
import { kept, styleName } from './look.js';
import { canRecord, openRecorder } from './record.js';
import {
  deskAt, firstFor, lastFor, leaveOut, loadDay, localDate, newClock, oldestDate,
} from './review.js';
import { openScene, seatDesks } from './scene.js';
import {
  closeChain, focusOn, gist, kindOf, openChain, perform, plain, play, resetStage, stopReplay, syncRobots,
} from './stage.js';

const REFRESH_MS = 15000;
const FRESH_MS = 10000;
const BUBBLE_MS = 5 * 60000;
const NAP_MS = 30 * 60000;
const HOUR_MS = 60 * 60000;
const MAX_MAIL = 100;
// The clock is at the end of the day as soon as the last message is sent. This leaves time to act that out in the video.
const LINGER_MS = 10000;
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
const elsewhere = document.getElementById('elsewhere');
const asksList = document.getElementById('asks');
const reviewButton = document.getElementById('to-review');
const liveButton = document.getElementById('to-live');
const daysField = document.getElementById('days');
const dayField = document.getElementById('day');
const lastDayField = document.getElementById('last-day');
const player = document.getElementById('player');
const pauseButton = document.getElementById('pause');
const speedField = document.getElementById('speed');
const timeField = document.getElementById('time');
const timeLabel = document.getElementById('time-label');
const exportButton = document.getElementById('export');
const dayStatus = document.getElementById('day-status');
const leaveOutField = document.getElementById('leave-out');
const leaveOutList = leaveOutField.querySelector('ul');
const showDayButton = document.getElementById('show-day');
const lookField = document.getElementById('look');
const walkField = document.getElementById('walk');

const desks = new Map();
const closed = new Map();
let talk = { steps: [], chains: [], names: new Map() };
// What the panel shows: { name: 'mail' }, { name: 'chains' }, { name: 'desk', pid } or { name: 'chain', id }.
// A desk can also have isRenaming, and the problem with what you did last. Both go away when you look at something else.
let view = { name: 'mail' };
let tab = 'mail';
let playing = null;
let isOnline = false;
// Whether this browser has opened the link that the office printed. Only then can you write as you, and answer.
let isSignedIn = false;
let isFlat = false;
let source = null;
// A day gone by, or up to a week of them, that is played back: { first, last, reading }, then also { whole } once it is read, and { day, clock } once it is
// shown, without the sessions left out. Without one, the office is live.
let review = null;
// The video that is made of it: { recorder, linger }, without a recorder until you have shared the tab.
let video = null;
// The ids of the transcripts of the sessions left out. The address of the page can name them, with the day to show.
const address = new URLSearchParams(location.search);
let leftOut = new Set(address.get('leave-out')?.split(',').filter(Boolean));

// The time that the floor is at: now, or a time of the day that is played back.
function now() {
  const retval = review?.clock?.t ?? Date.now();
  return retval;
}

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
  const minutes = Math.max(0, Math.floor((now() - since) / 60000));
  let retval = `${Math.floor(minutes / 1440)}d`;
  if (minutes < 1) retval = 'just now';
  else if (minutes < 60) retval = `${minutes}m`;
  else if (minutes < 1440) retval = `${Math.floor(minutes / 60)}h`;
  return retval;
}

function clock(at) {
  const date = new Date(at);
  const time = { hour: 'numeric', minute: '2-digit' };
  const isToday = date.toDateString() === new Date(now()).toDateString();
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
  else if (now() - (desk.since ?? desk.startedAt) > NAP_MS) retval = 'asleep';
  return retval;
}

function bubbleText(desk) {
  const last = desk.entries.findLast(({ kind, isUnread }) => kind !== 'done' && !isUnread);
  let retval = '';
  if (last && (desk.status !== 'idle' || now() - last.at < BUBBLE_MS)) {
    if (last.kind === 'stop') retval = STOPPED;
    else if (last.kind === 'tool') retval = `${toolName(last.tool)}: ${last.text}`;
    else retval = gist(last.text);
  }
  return retval;
}

function newDesk(pid) {
  const button = element('button', 'desk');
  button.type = 'button';
  const [bubble, nameLabel, statusLabel, bridgeLabel] = [element('span', 'bubble'), element('strong'), element('span', 'status'), element('span', 'bridge')];
  button.append(element('span', 'plate', nameLabel, statusLabel, bridgeLabel));
  button.addEventListener('click', () => show({ name: 'desk', pid }));
  seats.append(element('li', '', button, bubble));
  const retval = { pid, entries: [], draft: '', button, bubble, nameLabel, statusLabel, bridgeLabel };
  return retval;
}

function syncDesks(state) {
  const live = new Set(state.map(({ pid }) => pid));
  for (const [pid, desk] of desks) {
    if (live.has(pid)) continue;
    desk.button.parentElement.remove();
    desks.delete(pid);
    closed.set(pid, { ...desk, status: 'closed', since: now() });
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
  const retval = talk.steps.filter((step) => !known.has(keyOf(step)) && (review || now() - step.at < FRESH_MS));
  return retval;
}

// shortcut: some helpers leave no record of their end, so after an hour a robot goes home anyway. If helpers that run
// longer become common, look at when their own transcripts last grew.
function openHelpers() {
  const retval = [...desks.values()].flatMap(({ pid, entries }) => {
    const open = new Map();
    for (const { kind, id, at, helper } of entries) {
      if (kind === 'task' && now() - at < HOUR_MS) open.set(id, { id: helperId(id), parent: deskId(pid), name: helper });
      else if (kind === 'done') open.delete(id);
    }
    return [...open.values()];
  });
  return retval;
}

// --- The floor ---

function renderFloor() {
  const unread = new Set(talk.steps
    .filter(({ msgId, readAt, at }) => msgId && !readAt && now() - at < HOUR_MS)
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
    setText(desk.bridgeLabel, desk.bridge ? `with the ${desk.bridge}` : '');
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
  if (kind === 'prompt' && failed) retval = `You, not delivered: ${failed}`;
  else if (kind === 'reply') retval = nameOf({ pid });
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
  else if (desk) text = `${statusText(desk)}${desk.cwd ? ` in ${desk.cwd}` : ''}${desk.bridge ? `, with the ${desk.bridge}` : ''}`;
  else if (chain) text = `${count(chain.steps.length, 'step')}, ${clock(chain.steps[0].at)} to ${clock(chain.steps.at(-1).at)}`;
  setText(subtitle, text);
}

function newAsk(pid, { requestId, tool, description, preview }) {
  const buttons = ['Allow', 'Deny'].map((label) => element('button', '', label));
  const retval = element('li', 'ask', element('strong', '', `${toolName(tool)}: ${description}`), element('pre', '', preview),
    element('span', 'route', ...buttons), element('span', 'hint', 'Answer it in its terminal, or sign in to answer it here.'));
  for (const button of buttons) {
    button.type = 'button';
    button.addEventListener('click', async () => {
      const asked = view;
      for (const each of buttons) each.disabled = true;
      asked.problem = await post('/verdict', { pid, requestId, behavior: button.textContent.toLowerCase() });
      for (const each of buttons) each.disabled = false;
      // No transcript tells of a verdict, so it is acted out from here.
      if (!asked.problem && !isFlat) perform([{ from: YOU, to: deskId(pid), text: button.textContent }], talk.names, walkField.checked);
      renderPanel();
    });
  }
  return retval;
}

// What Claude asks you, with the options that it gives, for one question or several. Picking needs no sign-in, sending does.
function newQuestions(pid, { requestId, questions }) {
  const form = element('form', '', ...questions.map(({ question, multiSelect, options }, i) => element('fieldset', '',
    element('legend', '', question), ...options.map(({ label, description }) => {
      const input = Object.assign(element('input'), { type: multiSelect ? 'checkbox' : 'radio', name: String(i), value: label, required: !multiSelect });
      const retval = element('label', '', input, element('span', '', label), element('small', '', description));
      return retval;
    }))), element('span', 'route', element('button', '', 'Answer')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const [asked, button, data] = [view, form.querySelector('button'), new FormData(form)];
    const answers = questions.map((_, i) => data.getAll(String(i)));
    button.disabled = true;
    asked.problem = await post('/verdict', { pid, requestId, answers });
    button.disabled = false;
    renderPanel();
  });
  const retval = element('li', 'ask', form, element('span', 'hint', 'Answer it in its terminal, or sign in to answer it here.'));
  return retval;
}

// What a session asks you: to allow a tool, or what Claude asks. Its terminal asks too, and the first answer counts.
function renderAsks(desk) {
  const open = desk?.asks ?? [];
  asksList.hidden = open.length === 0;
  fill(asksList, open, {
    key: ({ requestId }) => `${desk.pid} ${requestId}`,
    build: (ask) => (ask.questions ? newQuestions : newAsk)(desk.pid, ask),
    update: (node) => {
      node.querySelector('.route').hidden = !isSignedIn;
      node.querySelector('.hint').hidden = isSignedIn;
    },
  });
}

// Once you have signed in, the mod or the channel of the office, if the session runs one, gives Claude what you write as
// if you had typed it. Without them, it goes to the session's inbox.
function canBeYou(desk) {
  const retval = !review && desks.has(desk?.pid) && isSignedIn && Boolean(desk.bridge);
  return retval;
}

// Only a session that is still here can be written to, or be renamed. A day gone by is only there to be watched.
function renderForms(desk) {
  const isLive = !review && desks.has(desk?.pid);
  const isRenaming = isLive && Boolean(view.isRenaming);
  renameButton.hidden = !isLive || isRenaming;
  nameForm.hidden = !isRenaming;
  title.hidden ||= isRenaming;
  setText(problem, view.problem ?? '');
  sayForm.hidden = !isLive;
  if (isLive) {
    sayField.placeholder = `Write to ${desk.name}${canBeYou(desk) ? ' as you' : ''}`;
    if (sayField.value !== desk.draft) sayField.value = desk.draft;
    // It waits for something that did not get here: it has no mod, or the mod leaves that to the terminal, as with a plan.
    // Right after you answer here it still counts as waiting, but what it asked did get here.
    if (desk.asks.length) desk.askedSince = desk.since;
    elsewhere.hidden = desk.status !== 'waiting' || desk.askedSince === desk.since;
    elsewhere.querySelector('span').hidden = desk.bridge === 'mod';
  }
  renderAsks(isLive ? desk : undefined);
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
async function post(command, body) {
  let retval = '';
  try {
    const response = await fetch(command, { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) retval = await response.text() || `The office server refused it (${response.status}).`;
  } catch {
    retval = 'The office server is not answering.';
  }
  return retval;
}

// Each form has one field and one button. What you wrote stays in the field until it has worked. If not, the form says why.
// commandOf says which command the form sends now.
function onSend(form, commandOf, done) {
  const [field, button] = form.elements;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const [asked, desk, text] = [view, desks.get(view.pid), field.value];
    button.disabled = true;
    asked.problem = await post(commandOf(), { pid: desk.pid, text });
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

onSend(nameForm, () => '/rename', ({ asked }) => { if (view === asked) endRename(); });
onSend(sayForm, () => (canBeYou(desks.get(view.pid)) ? '/as-you' : '/say'), ({ asked, desk, text }) => {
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

function applySnapshot({ desks: state, closed: gone, isSignedIn: signedIn }) {
  isOnline = true;
  isSignedIn = signedIn;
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
  if (!isFlat) perform(fresh, talk.names, walkField.checked);
  render();
}

function listen() {
  source = new EventSource('/events');
  source.addEventListener('snapshot', (event) => applySnapshot(JSON.parse(event.data)));
  source.addEventListener('update', (event) => applyUpdate(JSON.parse(event.data)));
  source.addEventListener('error', () => {
    isOnline = false;
    renderPanel();
  });
}

// --- A day gone by ---

function clearDesks() {
  for (const desk of desks.values()) desk.button.parentElement.remove();
  desks.clear();
  closed.clear();
  resetStage();
  playing = null;
  relink();
  show({ name: tab });
}

// The time of a review, with the day when there are several.
function timeText({ first, last, clock: { t } }) {
  const day = first === last ? {} : { weekday: 'short', month: 'short', day: 'numeric' };
  const retval = new Date(t).toLocaleString([], { ...day, hour: 'numeric', minute: '2-digit' });
  return retval;
}

function renderPlayer() {
  reviewButton.hidden = Boolean(review);
  liveButton.hidden = !review;
  daysField.hidden = !review;
  // In a day gone by you can only watch, and without WebGL nobody walks.
  walkField.parentElement.hidden = Boolean(review) || isFlat;
  player.hidden = !review?.clock;
  exportButton.hidden = !canRecord || isFlat;
  setText(exportButton, video ? 'Stop and save' : 'Export to MP4');
  exportButton.disabled = Boolean(video && !video.recorder);
  if (!review?.clock) return;
  setText(pauseButton, review.clock.isPlaying ? 'Pause' : 'Play');
  timeField.value = String(review.clock.t);
  setText(timeLabel, timeText(review));
  if (video?.recorder) syncVideo();
}

// The video waits while the day is paused, and ends with the day.
function syncVideo() {
  const { recorder } = video;
  const { isPlaying, t } = review.clock;
  clearTimeout(video.linger);
  if (isPlaying && recorder.state === 'paused') recorder.resume();
  else if (!isPlaying && t >= review.day.until) video.linger = setTimeout(endVideo, LINGER_MS);
  else if (!isPlaying && recorder.state === 'recording') recorder.pause();
}

function endVideo() {
  clearTimeout(video?.linger);
  if (video?.recorder && video.recorder.state !== 'inactive') video.recorder.stop();
}

// Plays the day on from the time it is at, and records the floor.
async function exportDay() {
  const asked = review;
  const made = { recorder: null, linger: null };
  video = made;
  asked.clock.pause();
  setText(dayStatus, 'Recording. Keep this tab in front.');
  renderPlayer();
  const onEnd = (error) => {
    clearTimeout(made.linger);
    video = null;
    if (review === asked) {
      asked.clock.pause();
      setText(dayStatus, error ? `The recording broke off: ${error.message}` : '');
    }
    renderPlayer();
  };
  try {
    const { recorder, release } = await openRecorder(floor, `corner-office-${[...new Set([asked.first, asked.last])].join('-to-')}.mp4`, onEnd);
    if (review !== asked) {
      // You went to another day, or back to live, before it began.
      release();
      onEnd();
      return;
    }
    recorder.start();
    made.recorder = recorder;
    asked.clock.play();
    renderPlayer();
  } catch (error) {
    // Not sharing the tab is a choice, not a problem.
    onEnd(error.name === 'NotAllowedError' ? null : error);
  }
}

// Brings the floor to the time of the day that is played back. After a jump, nothing that came before it is acted out.
function showTime(isJump) {
  const { day } = review;
  const state = day.desks.map((desk) => deskAt(desk, review.clock.t, day.from));
  if (isJump) {
    resetStage();
    playing = null;
  }
  syncDesks(state);
  for (const { pid, entries } of state) desks.get(pid).entries = entries;
  const fresh = relink();
  if (!isJump && !isFlat) perform(fresh, talk.names);
  renderPlayer();
  render();
}

// Hidden is not enough: the names on the boxes would still be in the page.
function closeChooser() {
  leaveOutField.hidden = true;
  leaveOutList.replaceChildren();
}

// Draws the day, without the sessions left out.
function showDay(whole) {
  const day = leaveOut(whole, leftOut);
  closeChooser();
  Object.assign(review, { day, clock: newClock(day, showTime) });
  review.clock.speed = Number(speedField.value);
  timeField.min = String(day.from);
  timeField.max = String(day.until);
  let text = '';
  if (!whole.desks.length) text = 'No session did anything then.';
  else if (!day.desks.length) text = 'Every session of that time is left out.';
  setText(dayStatus, text);
  showTime(true);
}

// Before a day is drawn: a box to tick for each of its sessions, to leave it out. The transcripts of one session, after
// /clear or in an agent team, have one box.
function chooseSessions(whole) {
  const sessions = Map.groupBy(whole.desks, ({ group }) => group[0]);
  leaveOutList.replaceChildren(...[...sessions].map(([id, members]) => {
    const box = element('input');
    Object.assign(box, { type: 'checkbox', value: id, checked: members[0].group.some((one) => leftOut.has(one)) });
    const names = new Set(members.flatMap(({ name, names: named }) => (named.length ? named.map((item) => item.name) : [name])));
    const { cwd, startedAt } = members[0];
    const where = `${cwd ? ` in ${cwd}` : ''}, from ${clock(startedAt)}${members.length > 1 ? `, ${count(members.length, 'desk')}` : ''}`;
    const retval = element('li', '', element('label', '', box, ` ${[...names].join(', ')}${where}`));
    return retval;
  }));
  leaveOutField.hidden = false;
  setText(dayStatus, '');
}

// isChosen: the address of the page says what to leave out, so the day is drawn at once, without the boxes.
async function reviewDays(first, last, isChosen = false) {
  endVideo();
  review?.clock?.pause();
  // Days go by fast while you type or hold an arrow key. Only the last one is read to the end.
  review?.reading.abort();
  const asked = { first, last, reading: new AbortController() };
  review = asked;
  clearDesks();
  closeChooser();
  setText(dayStatus, `Reading the transcripts of ${first === last ? first : `${first} to ${last}`}.`);
  renderPlayer();
  try {
    const whole = await loadDay(first, last, asked.reading.signal);
    if (review !== asked) return;
    review.whole = whole;
    isOnline = true;
    if (isChosen || !whole.desks.length) showDay(whole);
    else chooseSessions(whole);
  } catch (error) {
    if (review === asked) setText(dayStatus, error.message);
  }
}

function goLive() {
  endVideo();
  review?.clock?.pause();
  review?.reading.abort();
  review = null;
  clearDesks();
  closeChooser();
  // So that the page opens live again.
  history.replaceState(null, '', location.pathname);
  setText(dayStatus, '');
  renderPlayer();
  listen();
}

function startReview(first, last, isChosen) {
  source?.close();
  for (const field of [dayField, lastDayField]) field.max = localDate(Date.now());
  dayField.value = first;
  lastDayField.value = last;
  reviewDays(first, last, isChosen);
  oldestDate().then((oldest) => {
    for (const field of [dayField, lastDayField]) field.min = oldest;
  });
}

reviewButton.addEventListener('click', () => {
  const today = localDate(Date.now());
  startReview(today, today);
});
showDayButton.addEventListener('click', () => {
  leftOut = new Set([...leaveOutList.querySelectorAll(':checked')].map(({ value }) => value));
  // The address now opens the day as it is shown, without the boxes and the names on them: to record it, for one.
  history.replaceState(null, '', `?${new URLSearchParams({ day: review.first, to: review.last, 'leave-out': [...leftOut].join(',') })}`);
  showDay(review.whole);
});
liveButton.addEventListener('click', goLive);
dayField.addEventListener('change', () => {
  if (!dayField.value) return;
  lastDayField.value = lastFor(dayField.value, lastDayField.value || dayField.value);
  reviewDays(dayField.value, lastDayField.value);
});
lastDayField.addEventListener('change', () => {
  if (!lastDayField.value) return;
  dayField.value = firstFor(dayField.value || lastDayField.value, lastDayField.value);
  reviewDays(dayField.value, lastDayField.value);
});
pauseButton.addEventListener('click', () => {
  if (review.clock.isPlaying) review.clock.pause();
  else review.clock.play();
  renderPlayer();
});
exportButton.addEventListener('click', () => (video ? endVideo() : exportDay()));
speedField.addEventListener('change', () => {
  if (review?.clock) review.clock.speed = Number(speedField.value);
});
timeField.addEventListener('input', () => review.clock.seek(Number(timeField.value)));
document.addEventListener('visibilitychange', () => {
  // A hidden page acts nothing out, so the day waits until you are back.
  if (!document.hidden || !review?.clock?.isPlaying) return;
  review.clock.pause();
  renderPlayer();
});

try {
  openScene(document.getElementById('room'), floor, render);
} catch {
  // No WebGL: the desks become a plain list, and nothing is acted out.
  isFlat = true;
  floor.classList.add('flat');
  lookField.hidden = true;
}

walkField.checked = kept('walk') === 'yes';
renderPlayer();
if (address.has('day')) startReview(address.get('day'), address.get('to') ?? address.get('day'), true);
else listen();

lookField.value = styleName ?? 'loft';
lookField.addEventListener('change', () => {
  localStorage.setItem('look', lookField.value);
  location.reload();
});
walkField.addEventListener('change', () => localStorage.setItem('walk', walkField.checked ? 'yes' : 'no'));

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
