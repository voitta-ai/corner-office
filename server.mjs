#!/usr/bin/env node
// Corner Office: streams the live Claude Code sessions on this machine, and their conversations, to one local page.
// It also reads a day gone by, for the page to play back. What you write on the page goes to the sessions.
// Nothing here writes under the Claude config directory.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { keepRecent } from './public/chains.js';

const PORT = Number(process.env.PORT) || 4200;
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const REGISTRY_DIR = path.join(CLAUDE_DIR, 'sessions');
const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects');
const PUBLIC_DIR = path.join(import.meta.dirname, 'public');
const THREE_DIR = path.dirname(fileURLToPath(import.meta.resolve('three')));

const POLL_MS = 1000;
const FIRST_WINDOW = 2 * 1024 * 1024;
const MAX_WINDOW = 32 * 1024 * 1024;
const ENOUGH_MESSAGES = 30;
const MAX_TEXT = 20000;
const MAX_DETAIL = 200;
const NEWLINE = 10;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// The day on which the clocks go back has 25 hours.
const MAX_DAY = DAY_MS + HOUR_MS;
// Only lines with one of these can hold what a day is made of. The rest, most of a transcript, is not even parsed.
const DAY_MARKERS = ['"type":"user"', '"type":"assistant"', '"queued_command"', '"type":"custom-title"', '"type":"agent-name"'];
const PEER_PREAMBLE = 'Another Claude session sent a message:';
// The sender of what you write. The session reads it, and the office has no inbox, so it says where to answer.
const OFFICE = 'Corner Office (answer in this conversation)';
const MAX_BODY = 200000;
const RENAME_MS = 3000;
// Harmless also if it is ever typed into a shell. cmux would turn a backslash and an n into Enter.
const SESSION_NAME = /^[\p{L}\p{M}\p{N} .,_:#/()+-]{1,100}$/u;

const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ALLOWED_ORIGINS = new Set([...ALLOWED_HOSTS].map((host) => `http://${host}`));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const ASSETS = new Map([
  ['/', path.join(PUBLIC_DIR, 'index.html')],
  ...fs.readdirSync(PUBLIC_DIR).filter((file) => path.extname(file) in TYPES).map((file) => [`/${file}`, path.join(PUBLIC_DIR, file)]),
  ...['three.module.js', 'three.core.js'].map((file) => [`/${file}`, path.join(THREE_DIR, file)]),
]);

const desks = new Map();
const closed = new Map();
const clients = new Set();
let lastState = '';

// --- Session registry: ~/.claude/sessions/<pid>.json ---
// Its layout is undocumented. The documented `claude agents --json` takes 0.2 s a call and does not say since when.

function isAlive(pid) {
  let retval = true;
  try {
    process.kill(pid, 0);
  } catch (error) {
    retval = error.code === 'EPERM';
  }
  return retval;
}

// shortcut: a crashed session whose pid was reused shows as a ghost desk; compare procStart with ps if that happens.
function readRegistry() {
  const retval = [];
  for (const file of fs.readdirSync(REGISTRY_DIR)) {
    const pid = Number.parseInt(file, 10);
    if (!file.endsWith('.json') || !isAlive(pid)) continue;
    let session;
    try {
      session = JSON.parse(fs.readFileSync(path.join(REGISTRY_DIR, file), 'utf8'));
    } catch {
      // Caught while Claude Code was rewriting or removing it: keep the last good copy until the next poll.
      session = desks.get(pid)?.session;
    }
    if (session) retval.push(session);
  }
  return retval;
}

// --- Transcripts: ~/.claude/projects/<folder>/<sessionId>.jsonl ---

function listTranscripts() {
  const retval = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((folder) => folder.isDirectory())
    .flatMap(({ name }) => fs.readdirSync(path.join(PROJECTS_DIR, name)).map((file) => path.join(PROJECTS_DIR, name, file)))
    .filter((file) => file.endsWith('.jsonl'));
  return retval;
}

function findTranscript(sessionId) {
  const retval = listTranscripts().find((file) => path.basename(file) === `${sessionId}.jsonl`);
  return retval;
}

function clip(text, limit) {
  const retval = text.length > limit ? `${text.slice(0, limit)} [...]` : text;
  return retval;
}

function plainText(content) {
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content ?? [];
  const retval = blocks
    .map((block) => (block.type === 'text' ? block.text : block.type === 'image' ? '[image]' : ''))
    .filter(Boolean)
    .join('\n')
    .trim();
  return retval;
}

// A session is addressed as uds:/tmp/cc-socks/<pid>.sock, or by name, with a [ref] if two share the name.
function peerAddress(address, name, verifiedPid) {
  const socketPid = /^uds:.*\/(\d+)\.sock$/.exec(address)?.[1];
  const retval = {
    pid: socketPid ? Number(socketPid) : verifiedPid ?? null,
    name: name ?? (socketPid ? null : address.replace(/ \[[0-9a-f]+\]$/, '')),
  };
  return retval;
}

// A slash command is stored as tags. Without an origin, any other leading tag marks harness text, not typing.
function typedByUser(text, hasOrigin) {
  let retval = text;
  if (/^<command-(name|message)>/.test(text)) {
    const command = /<command-name>(.*?)<\/command-name>/s.exec(text)?.[1] ?? '';
    const args = /<command-args>(.*?)<\/command-args>/s.exec(text)?.[1] ?? '';
    retval = `${command} ${args}`.trim();
  } else if (!hasOrigin && text.startsWith('<')) {
    retval = '';
  }
  return retval;
}

// --- Helpers: the subagents that a session hands work to ---
// desk.calls holds each call by its tool_use id. desk.helpers finds a helper's call by its agent id or given name.

function startTask(desk, id, helper, text) {
  desk.calls.set(id, { helper, hasReported: false, isDone: false });
  const retval = { kind: 'task', id, helper, text };
  return retval;
}

function reportTask(desk, id, text) {
  const call = desk.calls.get(id);
  call.hasReported = true;
  const retval = { kind: 'report', id, helper: call.helper, text };
  return retval;
}

function endTask(desk, id, text) {
  const call = desk.calls.get(id);
  const retval = [];
  if (call && !call.isDone) {
    // The last report of a background helper comes just before the notice that it is done, and has the same text.
    if (text && !call.hasReported) retval.push(reportTask(desk, id, text));
    retval.push({ kind: 'done', id });
    call.isDone = true;
  }
  return retval;
}

// The result of a call says whether a message was really sent, and what a helper came back with.
function settle(desk, block, result) {
  const id = block.tool_use_id;
  const call = desk.calls.get(id);
  let retval = [];
  if (call?.to) {
    retval = [{ kind: 'sent', text: call.text, to: call.to, msgId: result?.msg_id, failed: !result?.success }];
    desk.calls.delete(id);
  } else if (call) {
    if (result?.agentId) desk.helpers.set(result.agentId, id);
    const report = result?.inlineHandback ?? result;
    const text = report?.handbackReport?.text ?? plainText(report?.content ?? (block.is_error ? block.content : ''));
    // A teammate gets a session of its own, and with it a desk.
    if (result?.status !== 'async_launched') retval = endTask(desk, id, text);
  }
  return retval;
}

// --- What was said ---

// Prompts and session-to-session messages arrive as user records, or as queued_command attachments when sent mid-turn.
function incoming(desk, content, origin, isHidden) {
  const text = plainText(content);
  let retval = [];
  if (origin?.kind === 'task-notification') {
    const agentId = /<task-id>(.*?)<\/task-id>/.exec(text)?.[1];
    retval = endTask(desk, desk.helpers.get(agentId), /<result>(.*?)<\/result>/s.exec(text)?.[1] ?? '');
  } else if (origin?.kind === 'peer' && origin.senderTaskId) {
    const id = desk.helpers.get(origin.senderTaskId) ?? origin.senderTaskId;
    // Its start may be further back than the part of the transcript that was read.
    if (!desk.calls.has(id)) startTask(desk, id, origin.name ?? 'helper', '');
    retval = [reportTask(desk, id, origin.body ?? text)];
  } else if (origin?.kind === 'peer' && origin.name === OFFICE) {
    retval = [{ kind: 'prompt', text: origin.body, msgId: origin.msg_id }];
  } else if (origin?.kind === 'peer') {
    const from = peerAddress(origin.from, origin.name, origin.verifiedPeerPid);
    retval = [{ kind: 'peer', text: origin.body ?? text.replace(PEER_PREAMBLE, '').trim(), from, msgId: origin.msg_id }];
  } else if (!origin && text.startsWith(PEER_PREAMBLE)) {
    // Older Claude Code versions did not record the sender. Without this it would pass for the user's own words.
    retval = [{ kind: 'peer', text: text.slice(PEER_PREAMBLE.length).trim(), from: { pid: null, name: 'another session' } }];
  } else if (text.startsWith('[Request interrupted')) {
    retval = [{ kind: 'stop' }];
  } else if (origin?.kind === 'human' || (!origin && !isHidden)) {
    const typed = typedByUser(text, Boolean(origin));
    if (typed) retval = [{ kind: 'prompt', text: typed }];
  }
  return retval;
}

function toolDetail(input) {
  const file = input.file_path ?? input.notebook_path;
  const detail = input.description ?? (file && path.basename(file))
    ?? input.query ?? input.pattern ?? input.url ?? input.skill ?? input.command ?? input.prompt ?? '';
  const retval = clip(String(detail).split('\n')[0], MAX_DETAIL);
  return retval;
}

function questionText({ questions }) {
  const retval = questions
    .map(({ question, options = [] }) => [question, ...options.map(({ label }) => `- ${label}`)].join('\n'))
    .join('\n\n');
  return retval;
}

function outgoing(desk, block, message) {
  const { id, name, input } = block;
  let retval = null;
  if (block.type === 'text' && block.text.trim()) {
    retval = { kind: 'reply', text: block.text.trim(), final: message.stop_reason === 'end_turn' };
  } else if (block.type !== 'tool_use') {
    retval = null;
  } else if (name === 'AskUserQuestion') {
    retval = { kind: 'reply', text: questionText(input), final: true, asks: true };
  } else if (name === 'Agent') {
    retval = startTask(desk, id, input.name ?? input.subagent_type ?? 'helper', `${input.description ?? ''}\n\n${input.prompt ?? ''}`.trim());
    if (input.name) desk.helpers.set(input.name, id);
  } else if (name === 'SendMessage' && typeof input.message === 'string') {
    const helper = desk.calls.get(desk.helpers.get(input.to))?.helper;
    if (helper) retval = startTask(desk, id, helper, input.message);
    else desk.calls.set(id, { text: input.message, to: peerAddress(String(input.to)) });
  } else {
    retval = { kind: 'tool', tool: name, text: toolDetail(input) };
  }
  return retval;
}

function entriesOf(desk, record) {
  let found = [];
  if (record.isSidechain) {
    found = [];
  } else if (record.type === 'assistant') {
    found = record.message.content.map((block) => outgoing(desk, block, record.message));
  } else if (record.type === 'user' && record.toolUseResult?.answers) {
    found = [{ kind: 'prompt', text: Object.values(record.toolUseResult.answers).join('\n') }];
  } else if (record.type === 'user') {
    const { content } = record.message;
    const results = Array.isArray(content) ? content.filter((block) => block.type === 'tool_result') : [];
    found = [
      ...results.flatMap((block) => settle(desk, block, record.toolUseResult)),
      ...incoming(desk, content, record.origin, record.isMeta || record.isCompactSummary),
    ];
  } else if (record.type === 'attachment' && record.attachment.type === 'queued_command') {
    const { prompt, origin, commandMode } = record.attachment;
    found = incoming(desk, prompt, origin, commandMode !== 'prompt');
  }
  const at = Date.parse(record.timestamp);
  const retval = found.filter(Boolean).map((entry) => ({ ...entry, text: clip(entry.text ?? '', MAX_TEXT), at }));
  return retval;
}

function parseLine(desk, line) {
  let retval = [];
  try {
    retval = entriesOf(desk, JSON.parse(line));
  } catch (error) {
    // The transcript format is Claude Code's own and changes between versions: lose one line, not the office.
    // Not error.message: it quotes the line, which is private text.
    console.error(`skipped a transcript line (${error.name})`);
  }
  return retval;
}

function readEntries(desk, start, size, startsMidLine = false) {
  const buffer = Buffer.alloc(size - start);
  const fd = fs.openSync(desk.file, 'r');
  try {
    fs.readSync(fd, buffer, 0, buffer.length, start);
  } finally {
    fs.closeSync(fd);
  }
  // A line still being written has no newline yet: stop before it, and read it whole next time.
  const end = buffer.lastIndexOf(NEWLINE) + 1;
  const begin = startsMidLine ? buffer.indexOf(NEWLINE) + 1 : 0;
  const entries = buffer.toString('utf8', begin, end).split('\n').filter(Boolean).flatMap((line) => parseLine(desk, line));
  const retval = { entries, offset: start + end };
  return retval;
}

// Most of a transcript is hook and request records, so widen the window until it holds a conversation.
function readTail(desk, size) {
  let retval;
  let window = FIRST_WINDOW;
  for (;;) {
    const start = Math.max(0, size - window);
    desk.calls.clear();
    desk.helpers.clear();
    retval = readEntries(desk, start, size, start > 0);
    const messages = retval.entries.filter((entry) => entry.kind !== 'tool').length;
    if (start === 0 || messages >= ENOUGH_MESSAGES || window >= MAX_WINDOW) break;
    window *= 2;
  }
  return retval;
}

// --- Desks ---

function newDesk(session, file) {
  const retval = { session, file, offset: 0, entries: [], calls: new Map(), helpers: new Map() };
  return retval;
}

function updateDesk(session) {
  let desk = desks.get(session.pid);
  // /clear gives a running process a new session id, and with it a new transcript.
  if (desk?.session.sessionId !== session.sessionId) {
    desk = newDesk(session);
    desks.set(session.pid, desk);
    closed.delete(session.pid);
  }
  desk.session = session;
  desk.file ??= findTranscript(session.sessionId);
  const size = (desk.file && fs.statSync(desk.file, { throwIfNoEntry: false })?.size) ?? 0;
  let fresh = [];
  if (size > desk.offset) {
    const isFar = desk.offset === 0 || size - desk.offset > MAX_WINDOW;
    const read = isFar ? readTail(desk, size) : readEntries(desk, desk.offset, size);
    desk.offset = read.offset;
    fresh = keepRecent(read.entries);
    desk.entries = keepRecent([...desk.entries, ...fresh]);
  }
  const retval = fresh.map((entry) => ({ pid: session.pid, ...entry }));
  return retval;
}

// Half of a chain is often in a session that has closed since, and closing removes it from the registry.
// Its transcript is then the one that holds the id of a message that a live session got from it.
function recallClosed() {
  const senders = new Map([...desks.values()]
    .flatMap(({ entries }) => entries)
    .filter(({ msgId, from, at }) => msgId && from?.pid && Date.now() - at < DAY_MS)
    .filter(({ from }) => !desks.has(from.pid) && !closed.has(from.pid))
    .map((entry) => [entry.from.pid, entry]));
  if (senders.size === 0) return;
  const live = new Set([...desks.values()].map(({ file }) => file));
  const files = listTranscripts().filter((file) => !live.has(file));
  for (const [pid, { from, msgId, at }] of senders) {
    // The reader can be late, so the sender may have closed a while before the message was read.
    const file = files.find((item) => fs.statSync(item).mtimeMs > at - HOUR_MS && fs.readFileSync(item).includes(msgId));
    const desk = newDesk({ pid, name: from.name }, file);
    if (file) desk.entries = keepRecent(readTail(desk, fs.statSync(file).size).entries);
    closed.set(pid, desk);
  }
}

function publicDesk({ session }) {
  const cwd = session.cwd ?? '';
  const retval = {
    pid: session.pid,
    sessionId: session.sessionId,
    name: session.name || path.basename(cwd),
    cwd: cwd.replace(os.homedir(), '~'),
    status: session.status,
    since: session.statusUpdatedAt,
    startedAt: session.startedAt,
  };
  return retval;
}

function send(client, event, data) {
  client.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function publish(entries) {
  const state = [...desks.values()].map(publicDesk);
  const stateJson = JSON.stringify(state);
  if (entries.length || stateJson !== lastState) {
    lastState = stateJson;
    for (const client of clients) send(client, 'update', { desks: state, entries });
  }
}

function poll() {
  const sessions = readRegistry();
  const live = new Set(sessions.map((session) => session.pid));
  for (const [pid, desk] of desks) {
    if (!live.has(pid)) {
      desks.delete(pid);
      closed.set(pid, desk);
    }
  }
  publish(sessions.flatMap(updateDesk));
}

// --- A day gone by ---

// A transcript read from its first line: its records are not in time order, and what a call gives back can be on the
// other side of midnight from the call. Gives back null when nothing in it happened between from and to.
async function readDayOf(file, from, to) {
  const desk = newDesk({}, file);
  const entries = [];
  const names = [];
  let cwd = '';
  let lastAt = -Infinity;
  for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
    if (!DAY_MARKERS.some((marker) => line.includes(marker))) continue;
    try {
      const record = JSON.parse(line);
      if (record.type === 'custom-title' || record.type === 'agent-name') {
        // A name has no time of its own. It holds from the record before it.
        const name = record.customTitle ?? record.agentName;
        if (name && names.at(-1)?.name !== name) names.push({ at: lastAt, name });
      } else {
        cwd ||= record.cwd ?? '';
        lastAt = Date.parse(record.timestamp) || lastAt;
        entries.push(...entriesOf(desk, record).filter(({ at }) => at >= from && at < to));
      }
    } catch (error) {
      // As in parseLine: lose one line, and do not quote it.
      console.error(`skipped a transcript line (${error.name})`);
    }
  }
  let retval = null;
  if (entries.length) {
    const begun = names.filter(({ at }) => at < from).at(-1);
    retval = {
      sessionId: path.basename(file, '.jsonl'),
      name: path.basename(cwd),
      cwd: cwd.replace(os.homedir(), '~'),
      startedAt: entries.reduce((first, { at }) => Math.min(first, at), Infinity),
      // The name it had when the day began, and each one that it got in the day.
      names: [...(begun ? [{ ...begun, at: from }] : []), ...names.filter(({ at }) => at >= from && at < to)],
      entries,
    };
  }
  return retval;
}

// A message names the other session by its process, which no desk of the past has. Its id tells which desk sent it and
// which one read it, so each end is made to name the desk at the other end.
function joinEnds(desks) {
  const party = { sent: 'to', peer: 'from' };
  const other = { sent: 'peer', peer: 'sent' };
  const ends = new Map();
  for (const { pid, entries } of desks) {
    for (const { kind, msgId } of entries) if (party[kind] && msgId) ends.set(`${kind} ${msgId}`, pid);
  }
  for (const entry of desks.flatMap(({ entries }) => entries)) {
    const pid = party[entry.kind] && ends.get(`${other[entry.kind]} ${entry.msgId}`);
    if (pid) entry[party[entry.kind]] = { ...entry[party[entry.kind]], pid };
  }
}

// Every session that did something in the day, closed ones too: a desk for each transcript, with what it said then.
// Stops when isGone() says that nobody waits for it any more.
async function readDay(from, to, isGone) {
  // A transcript that last changed before the day began has nothing in it.
  const files = listTranscripts().filter((file) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs >= from);
  const found = [];
  for (const file of files) {
    if (isGone()) break;
    let day = null;
    try {
      day = await readDayOf(file, from, to);
    } catch (error) {
      // One that is removed while it is read is left out, and so is one that cannot be read. The log says so.
      console.error(`skipped a transcript (${error.code ?? error.name})`);
    }
    if (day) found.push(day);
  }
  // Numbers that no process has, so that a desk of the past is never taken for a session of now.
  const retval = found.sort((a, b) => a.startedAt - b.startedAt).map((day, i) => ({ pid: -1 - i, ...day }));
  joinEnds(retval);
  return retval;
}

// Takes from and to in milliseconds: the page says where its day begins and ends.
async function sendDay(query, response) {
  const [from, to] = ['from', 'to'].map((key) => Number(query.get(key)));
  let status = 200;
  let body = '';
  let isGone = false;
  response.on('close', () => { isGone = true; });
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from || to - from > MAX_DAY) {
    [status, body] = [400, 'Ask for one day: from and to, in milliseconds.'];
  } else {
    try {
      body = JSON.stringify({ from, to, desks: await readDay(from, to, () => isGone) });
    } catch (error) {
      [status, body] = [500, `The transcripts could not be read (${error.code ?? error.name}).`];
    }
  }
  const type = status === 200 ? 'application/json' : 'text/plain; charset=utf-8';
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
}

// --- What you do on the page ---

// Puts your text into the inbox of a session, the way sessions message each other. Such a message cannot approve a prompt
// or run a slash command. That there is an inbox is documented, the layout of its lines is not.
async function say(desk, text) {
  const { pid, messagingSocketPath } = desk.session;
  if (!messagingSocketPath) throw new Error('This session has no inbox.');
  const msgId = randomUUID();
  // With its own tag inside the text, Claude Code would not say who the message is from.
  const body = text.replaceAll('cross-session-message', 'cross-session message');
  const content = `<cross-session-message from-name="${OFFICE}">\n${body}\n</cross-session-message>`;
  const inbox = net.connect(messagingSocketPath);
  await once(inbox, 'connect').catch(() => { throw new Error('The inbox of this session does not answer.'); });
  inbox.on('error', () => {});
  inbox.end(`${JSON.stringify({ msgV: 1, msg_id: msgId, type: 'user', priority: 'next', message: { role: 'user', content } })}\n`);
  // An inbox gives no receipt. The message counts as read when it turns up in the transcript.
  const entry = { kind: 'prompt', text: body, msgId, at: Date.now(), isUnread: true };
  desk.entries = keepRecent([...desk.entries, entry]);
  publish([{ pid, ...entry }]);
}

async function cmux(...args) {
  const { stdout: retval } = await promisify(execFile)('cmux', args).catch(({ code, stderr }) => {
    throw new Error(code === 'ENOENT' ? 'Renaming needs cmux, and the office has to run in a cmux tab.' : `cmux says: ${stderr.trim()}`);
  });
  return retval;
}

// A running session takes a new name at its own prompt, so this types /rename into its cmux tab.
async function rename(desk, name) {
  const { pid, status, name: oldName } = desk.session;
  if (name === oldName) return;
  if (!SESSION_NAME.test(name)) throw new Error('A name can have up to 100 letters, numbers, spaces and . , _ : # / ( ) + - in it.');
  // A session at work can ask for an approval at any moment, and then the Enter of /rename could give it.
  if (status !== 'idle') throw new Error('Only an idle session can be renamed. Try again when it has finished.');
  const { stdout: tty } = await promisify(execFile)('ps', ['-o', 'tty=', '-p', String(pid)]);
  const { windows } = JSON.parse(await cmux('--json', '--id-format', 'both', 'tree', '--all'));
  const tab = windows.flatMap(({ workspaces }) => workspaces).flatMap(({ panes }) => panes).flatMap(({ surfaces }) => surfaces)
    .find((surface) => surface.tty === tty.trim());
  if (!tab) throw new Error('This session is not in a cmux tab, so it cannot be renamed from here.');
  // cmux types over a draft and into a dialog if it does not know of an agent in the tab.
  // And about a tab that has just been closed, it gives the state of the tab that asks.
  const prompt = JSON.parse(await cmux('rpc', 'surface.input_state', JSON.stringify({ surface_id: tab.id })));
  if (!prompt.agent || prompt.surface_id !== tab.id) throw new Error('cmux cannot tell whether the prompt of this session is free.');
  if (prompt.state !== 'empty') throw new Error('There is unsent text or an open dialog in its tab. Finish that first.');
  await cmux('send', '--surface', tab.id, '--', `/rename ${name}\\n`);
  const deadline = Date.now() + RENAME_MS;
  while (desk.session.name === oldName && Date.now() < deadline) {
    await sleep(100);
    poll();
  }
  if (desk.session.name === oldName) throw new Error('/rename was typed, but the name is still the same. Look at its tab.');
}

const COMMANDS = new Map([['/say', say], ['/rename', rename]]);

// Takes { pid, text }. The answer is empty, or the reason why it did not work.
async function obey(command, request, response) {
  let problem = '';
  try {
    let body = '';
    for await (const chunk of request.setEncoding('utf8')) {
      body += chunk;
      if (body.length > MAX_BODY) throw new Error('That is too long.');
    }
    const { pid, text } = JSON.parse(body);
    // What the last poll saw can be a second old, and a question can have opened since then.
    poll();
    const desk = desks.get(pid);
    if (!desk) throw new Error('This session has closed.');
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error(`Write 1 to ${MAX_TEXT} characters.`);
    await command(desk, text.trim());
  } catch (error) {
    problem = error.message;
  }
  response.writeHead(problem ? 400 : 204, { 'Content-Type': 'text/plain; charset=utf-8' }).end(problem);
}

// --- HTTP ---

function openStream(response) {
  poll();
  recallClosed();
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  const snapshotOf = (items) => items.map((desk) => ({ ...publicDesk(desk), entries: desk.entries }));
  const recent = [...closed.values()].filter(({ entries }) => Date.now() - entries.at(-1)?.at < DAY_MS);
  send(response, 'snapshot', { desks: snapshotOf([...desks.values()]), closed: snapshotOf(recent) });
  clients.add(response);
  response.on('close', () => clients.delete(response));
}

function handle(request, response) {
  const asset = ASSETS.get(request.url);
  const command = COMMANDS.get(request.url);
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  if (!ALLOWED_HOSTS.has(request.headers.host)) {
    // DNS rebinding: a web page that points its own domain at 127.0.0.1 could otherwise read every conversation.
    response.writeHead(403).end();
  } else if (command && !ALLOWED_ORIGINS.has(request.headers.origin)) {
    // Any website can send something to localhost without seeing the answer. The browser always says which one it was.
    response.writeHead(403).end();
  } else if (command) {
    obey(command, request, response);
  } else if (request.url === '/events') {
    openStream(response);
  } else if (pathname === '/day') {
    sendDay(searchParams, response);
  } else if (asset) {
    response.writeHead(200, {
      'Content-Type': `${TYPES[path.extname(asset)]}; charset=utf-8`,
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'",
    });
    response.end(fs.readFileSync(asset));
  } else {
    response.writeHead(404).end();
  }
}

if (!fs.existsSync(REGISTRY_DIR)) {
  console.error(`No session registry at ${REGISTRY_DIR}. Start Claude Code once, or set CLAUDE_CONFIG_DIR.`);
  process.exit(1);
}

http.createServer(handle).listen(PORT, '127.0.0.1', () => console.log(`Corner Office: http://localhost:${PORT}`));
setInterval(() => {
  if (clients.size) poll();
}, POLL_MS);
