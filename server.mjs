#!/usr/bin/env node
// Corner Office: streams the live Claude Code sessions on this machine, and their conversations, to one local page.
// It also reads a day gone by, for the page to play back. What you write on the page goes to the sessions.
// Once you have signed in, it can also go to a session as you, and you can answer what a session asks you.
// Nothing here writes under the Claude config directory. What the office keeps is in ~/.corner-office.
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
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
// A review is of a week at most. The day on which the clocks go back has 25 hours.
const MAX_SPAN = 7 * DAY_MS + HOUR_MS;
const HEAD_BYTES = 64 * 1024;
// Only lines with one of these can hold what a day is made of. The rest, most of a transcript, is not even parsed.
const DAY_MARKERS = ['"type":"user"', '"type":"assistant"', '"queued_command"', '"type":"custom-title"', '"type":"agent-name"',
  '"type":"derived-from"'];
const PEER_PREAMBLE = 'Another Claude session sent a message:';
// The sender of what you write. The session reads it, and the office has no inbox, so it says where to answer.
const OFFICE = 'Corner Office (answer in this conversation)';
const MAX_BODY = 200000;
const RENAME_MS = 3000;
// Harmless also if it is ever typed into a shell. cmux would turn a backslash and an n into Enter.
const SESSION_NAME = /^[\p{L}\p{M}\p{N} .,_:#/()+-]{1,100}$/u;
// Only you can open this folder. It holds the key to signing in, and the socket that the mod and the channel reach the
// office by, so they need no key.
const OFFICE_DIR = path.join(os.homedir(), '.corner-office');
const TOKEN_FILE = path.join(OFFICE_DIR, 'token');
const SOCKET = path.join(OFFICE_DIR, 'office.sock');
const MCP_CONFIG = path.join(OFFICE_DIR, 'mcp.json');
// The name of the mod, and of the channel's MCP server.
const BRIDGE = 'corner-office';
// A bridge asks every second. One that has not asked for longer than this has gone.
const BRIDGE_MS = 3000;
const PICKUP_MS = 3000;
const ASK_MS = 3000;
// The mod waits for your verdict on one ask, again and again. The office holds each wait for this long at most.
const HOLD_MS = 20000;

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
// By pid, as each session's bridge says: the bridge, { kind, seenAt }, what waits for it to take,
// { texts, verdicts, answers }, and what the session asks you: to allow a tool, { requestId, tool, description, preview,
// at }, or what Claude asks, { requestId, questions, at }.
const bridges = new Map();
const outbox = new Map();
const asks = new Map();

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

// What you wrote as you, which the mod or the channel of the office gave to Claude.
// shortcut: how such a prompt is kept in a transcript is read off the types of the mods API, not off a transcript. If
// what you send as you never shows as read, look at how one is kept.
function isAsYou(origin) {
  const retval = (origin?.kind === 'plugin' && origin.name?.split('@')[0] === BRIDGE)
    || (origin?.kind === 'channel' && origin.server === BRIDGE);
  return retval;
}

// It has no id of its own, so it is the one sent with the same text that has not been read yet.
function heardAsYou(desk, content, origin) {
  // A channel message reaches Claude inside a tag that names the channel.
  const text = origin.kind === 'channel' ? content.replace(/^<channel\b[^>]*>\s*([\s\S]*?)\s*<\/channel>$/, '$1') : content;
  const sent = desk.entries.find((entry) => entry.isAsYou && entry.text === text);
  // Taken out, so that the next one with the same text is matched with a message of its own.
  if (sent) desk.entries = desk.entries.filter((entry) => entry !== sent);
  const retval = { kind: 'prompt', text, msgId: sent?.msgId };
  return retval;
}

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
  } else if (isAsYou(origin)) {
    retval = [heardAsYou(desk, text, origin)];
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
    found = [{ kind: 'prompt', isAnswer: true, text: Object.values(record.toolUseResult.answers).join('\n') }];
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
    bridge: bridgeOf(session.pid)?.kind ?? null,
    asks: asks.get(session.pid) ?? [],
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
  const entries = sessions.flatMap(updateDesk);
  // No notice comes when the question is answered in the terminal. It is over once the session no longer waits.
  for (const [pid, items] of asks) {
    const open = items.filter(({ at }) => desks.get(pid)?.session.status === 'waiting' || Date.now() - at < ASK_MS);
    if (open.length) asks.set(pid, open);
    else asks.delete(pid);
  }
  publish(entries);
}

// --- A day gone by ---

// A transcript read from its first line: its records are not in time order, and what a call gives back can be on the
// other side of midnight from the call. Gives back null when nothing in it happened between from and to. Adds to links
// what it goes with, whether or not something happened: an empty transcript between two /clear still joins them.
async function readDayOf(file, from, to, links) {
  const desk = newDesk({}, file);
  const own = path.basename(file, '.jsonl');
  const entries = [];
  const names = [];
  const linked = new Set();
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
      } else if (record.type === 'derived-from') {
        // The transcripts that this one went on from, after /clear or a compaction.
        for (const { id } of record.sessions ?? []) if (typeof id === 'string' && id !== own) linked.add(id);
      } else {
        // A teammate has the name of its team on its records, and its lead has it in what starting the teammate gave back.
        const team = record.teamName ?? record.toolUseResult?.team_name;
        if (typeof team === 'string') linked.add(`team:${team}`);
        cwd ||= record.cwd ?? '';
        lastAt = Date.parse(record.timestamp) || lastAt;
        entries.push(...entriesOf(desk, record).filter(({ at }) => at >= from && at < to));
      }
    } catch (error) {
      // As in parseLine: lose one line, and do not quote it.
      console.error(`skipped a transcript line (${error.name})`);
    }
  }
  for (const id of linked) links.push([own, id]);
  let retval = null;
  if (entries.length) {
    const begun = names.filter(({ at }) => at < from).at(-1);
    retval = {
      sessionId: own,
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

// After /clear a session goes on in a new transcript, and each teammate of an agent team has a transcript of its own.
// Each desk gets the ids of all the transcripts that go with it, so that the page can leave them out together.
function groupDesks(desks, links, transcripts) {
  const parent = new Map();
  const rootOf = (id) => {
    let retval = id;
    while (parent.has(retval)) retval = parent.get(retval);
    return retval;
  };
  // An id that names no transcript here, such as that of whatever launched a session, would tie unrelated sessions.
  for (const [own, other] of links.filter(([, id]) => id.startsWith('team:') || transcripts.has(id))) {
    const [a, b] = [rootOf(own), rootOf(other)];
    if (a !== b) parent.set(a, b);
  }
  const groups = new Map();
  const ids = new Set([...links.flat(), ...desks.map(({ sessionId }) => sessionId)].filter((id) => transcripts.has(id)));
  for (const id of [...ids].sort()) groups.set(rootOf(id), [...groups.get(rootOf(id)) ?? [], id]);
  for (const desk of desks) desk.group = groups.get(rootOf(desk.sessionId));
}

// Every session that did something in the day, closed ones too: a desk for each transcript, with what it said then.
// Stops when isGone() says that nobody waits for it any more.
async function readDay(from, to, isGone) {
  const transcripts = listTranscripts();
  // A transcript that last changed before the day began has nothing in it.
  const files = transcripts.filter((file) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs >= from);
  const found = [];
  const links = [];
  for (const file of files) {
    if (isGone()) break;
    let day = null;
    try {
      day = await readDayOf(file, from, to, links);
    } catch (error) {
      // One that is removed while it is read is left out, and so is one that cannot be read. The log says so.
      console.error(`skipped a transcript (${error.code ?? error.name})`);
    }
    if (day) found.push(day);
  }
  // Numbers that no process has, so that a desk of the past is never taken for a session of now.
  const retval = found.sort((a, b) => a.startedAt - b.startedAt).map((day, i) => ({ pid: -1 - i, ...day }));
  joinEnds(retval);
  groupDesks(retval, links, new Set(transcripts.map((file) => path.basename(file, '.jsonl'))));
  return retval;
}

// When the first record of a transcript was made, or Infinity if its first lines do not say.
function begunAt(file) {
  let retval = Infinity;
  try {
    const handle = fs.openSync(file);
    const head = Buffer.alloc(HEAD_BYTES);
    const size = fs.readSync(handle, head, 0, HEAD_BYTES, 0);
    fs.closeSync(handle);
    for (const line of head.toString('utf8', 0, head.lastIndexOf(NEWLINE, size - 1) + 1).split('\n')) {
      const at = line.includes('"timestamp"') ? Date.parse(JSON.parse(line).timestamp) : NaN;
      if (!at) continue;
      retval = at;
      break;
    }
  } catch (error) {
    console.error(`skipped a transcript (${error.code ?? error.name})`);
  }
  return retval;
}

// How far back a review can go: Claude Code removes old transcripts, by default after 30 days.
function sendOldest(response) {
  let status = 200;
  let body = '';
  try {
    const oldest = listTranscripts().reduce((first, file) => Math.min(first, begunAt(file)), Date.now());
    body = JSON.stringify({ oldest });
  } catch (error) {
    [status, body] = [500, `The transcripts could not be read (${error.code ?? error.name}).`];
  }
  const type = status === 200 ? 'application/json' : 'text/plain; charset=utf-8';
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
}

// Takes from and to in milliseconds: the page says where its first day begins and its last one ends.
async function sendDay(query, response) {
  const [from, to] = ['from', 'to'].map((key) => Number(query.get(key)));
  let status = 200;
  let body = '';
  let isGone = false;
  response.on('close', () => { isGone = true; });
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from || to - from > MAX_SPAN) {
    [status, body] = [400, 'Ask for a week at most: from and to, in milliseconds.'];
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

// What you wrote, or why it cannot be sent.
function textOf(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error(`Write 1 to ${MAX_TEXT} characters.`);
  const retval = text.trim();
  return retval;
}

// Puts your text into the inbox of a session, the way sessions message each other. Such a message cannot approve a prompt
// or run a slash command. That there is an inbox is documented, the layout of its lines is not.
async function say(desk, input) {
  const text = textOf(input.text);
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
async function rename(desk, input) {
  const name = textOf(input.text);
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

function bridgeOf(pid) {
  const bridge = bridges.get(pid);
  const retval = bridge && Date.now() - bridge.seenAt < BRIDGE_MS ? bridge : undefined;
  return retval;
}

function outboxOf(pid) {
  if (!outbox.has(pid)) outbox.set(pid, { texts: [], verdicts: [], answers: [] });
  const retval = outbox.get(pid);
  return retval;
}

// Waits until the bridge has taken it. A bridge that has not taken it by then has stopped asking.
async function handOver(pid, box, item) {
  const items = outboxOf(pid)[box];
  items.push(item);
  const deadline = Date.now() + PICKUP_MS;
  while (items.includes(item) && Date.now() < deadline) await sleep(100);
  if (items.includes(item)) {
    items.splice(items.indexOf(item), 1);
    throw new Error('The session did not take it. Is it still running with the mod or the channel of the office?');
  }
}

// Hands your text to the mod or the channel in the session, which gives it to Claude as if you had typed it there.
async function asYou(desk, input) {
  const text = textOf(input.text);
  const { pid } = desk.session;
  if (!bridgeOf(pid)) throw new Error('This session runs neither the mod nor the channel of the office.');
  // Taken is not read: it counts as read when it turns up in the transcript. It is kept before it is handed over,
  // because the mod can say that it did not reach Claude before the hand-over is over.
  const entry = { kind: 'prompt', text, msgId: randomUUID(), at: Date.now(), isUnread: true, isAsYou: true };
  desk.entries = keepRecent([...desk.entries, entry]);
  try {
    await handOver(pid, 'texts', { id: entry.msgId, text });
  } catch (error) {
    desk.entries = desk.entries.filter((item) => item !== entry);
    throw error;
  }
  publish([{ pid, ...entry }]);
}

// Your picks, a list of labels for each question, as Claude Code gives them: one label, or several joined by commas.
function answersOf(questions, picks) {
  const isPicked = Array.isArray(picks) && picks.length === questions.length && questions.every(({ multiSelect, options }, i) =>
    Array.isArray(picks[i]) && picks[i].length > 0 && (multiSelect || picks[i].length === 1)
    && picks[i].every((label) => options.some((option) => option.label === label)));
  if (!isPicked) throw new Error('Pick an answer to each question.');
  const retval = picks.map((labels) => labels.join(', '));
  return retval;
}

// Your answer to what a session asks: to allow a tool, for its mod or channel to give, or to what Claude asks, for its
// mod to give. Its terminal asks too, and the first answer counts.
async function answer(desk, { requestId, behavior, answers }) {
  const { pid } = desk.session;
  const ask = asks.get(pid)?.find((item) => item.requestId === requestId);
  if (!ask) throw new Error('That question is no longer open.');
  if (ask.questions) {
    const picked = answersOf(ask.questions, answers);
    if (bridgeOf(pid)?.kind !== 'mod') throw new Error('The mod of this session is not answering.');
    await handOver(pid, 'answers', { requestId, answers: picked });
  } else {
    if (behavior !== 'allow' && behavior !== 'deny') throw new Error('Answer allow or deny.');
    if (!bridgeOf(pid)) throw new Error('Neither the mod nor the channel of this session is answering.');
    await handOver(pid, 'verdicts', { requestId, behavior });
  }
  // The terminal can have taken the answer while the page's was handed over, and then the question is gone.
  asks.set(pid, (asks.get(pid) ?? []).filter((item) => item !== ask));
  publish([]);
}

const COMMANDS = new Map([['/say', say], ['/rename', rename], ['/as-you', asYou], ['/verdict', answer]]);
// What only you can do, once you have signed in.
const PRIVILEGED = new Set(['/as-you', '/verdict']);

async function readJson(request) {
  let body = '';
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error('That is too long.');
  }
  const retval = JSON.parse(body);
  return retval;
}

// Takes { pid, ... }. The answer is empty, or the reason why it did not work.
async function obey(command, request, response) {
  let problem = '';
  try {
    const { pid, ...input } = await readJson(request);
    // What the last poll saw can be a second old, and a question can have opened since then.
    poll();
    const desk = desks.get(pid);
    if (!desk) throw new Error('This session has closed.');
    await command(desk, input);
  } catch (error) {
    problem = error.message;
  }
  response.writeHead(problem ? 400 : 204, { 'Content-Type': 'text/plain; charset=utf-8' }).end(problem);
}

// --- Signing in ---

// Made once, and kept, so that the link that the office prints stays the same.
function ownToken() {
  fs.mkdirSync(OFFICE_DIR, { recursive: true, mode: 0o700 });
  // A folder that was there already can have been made open to others.
  fs.chmodSync(OFFICE_DIR, 0o700);
  if (!fs.existsSync(TOKEN_FILE)) fs.writeFileSync(TOKEN_FILE, randomBytes(32).toString('hex'), { mode: 0o600 });
  const retval = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  return retval;
}

function isToken(text) {
  const [given, own] = [Buffer.from(text), Buffer.from(TOKEN)];
  const retval = given.length === own.length && timingSafeEqual(given, own);
  return retval;
}

function isSignedIn(request) {
  const retval = isToken(/(?:^|;\s*)office=([0-9a-f]+)/.exec(request.headers.cookie ?? '')?.[1] ?? '');
  return retval;
}

// The link that the office prints when it starts. Opening it once lets this browser do what only you can do.
function signIn(query, response) {
  if (isToken(query.get('token') ?? '')) {
    // shortcut: browsers send a cookie to every port of localhost, so another server there gets it once you open it.
    // Keep the key in the page's own storage instead if the office is ever to run where others have accounts.
    const cookie = `office=${TOKEN}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`;
    response.writeHead(303, { Location: '/', 'Set-Cookie': cookie, 'Cache-Control': 'no-store' }).end();
  } else {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('This is not the link that the office printed.');
  }
}

// --- The bridges: the mod and the channel of the office, in the sessions that run them ---
// Each asks the office every second for what you wrote as you, over the socket. Each says which session it is in.

// As AskUserQuestion takes them: each question with its text and its options, each option with its label.
function isQuestions(questions) {
  const retval = Array.isArray(questions) && questions.length > 0 && questions.every((item) => typeof item?.question === 'string'
    && Array.isArray(item.options) && item.options.length > 0
    && item.options.every((option) => typeof option?.label === 'string' && ['string', 'undefined'].includes(typeof option.description)));
  return retval;
}

// The channel tells what its session asks you to allow, with Claude Code's own words for it. The mod tells the call as
// Claude made it, which the office tells as it tells a step. The mod also tells what Claude asks you, with the options
// that it gives. Their labels are kept whole, because an answer has to be one of them.
function noteAsk(pid, { requestId, tool, description, preview, input, questions }) {
  let ask;
  if (input !== undefined) {
    if (typeof requestId !== 'string' || typeof tool !== 'string' || typeof input !== 'object' || input === null) {
      throw new Error('An ask has an id, a tool and its input.');
    }
    ask = { requestId, tool, description: toolDetail(input), preview: clip(JSON.stringify(input, null, 2), MAX_TEXT), at: Date.now() };
  } else if (questions === undefined) {
    if (![requestId, tool, description, preview].every((value) => typeof value === 'string')) throw new Error('An ask has four texts.');
    ask = { requestId, tool, description: clip(description, MAX_TEXT), preview: clip(preview, MAX_TEXT), at: Date.now() };
  } else {
    if (typeof requestId !== 'string' || !isQuestions(questions)) throw new Error('A question has an id, and questions with options.');
    ask = { requestId, at: Date.now(), questions: questions.map(({ question, multiSelect, options }) => ({ question: clip(question, MAX_TEXT),
      multiSelect: multiSelect === true, options: options.map(({ label, description: about }) => ({ label, description: clip(about ?? '', MAX_TEXT) })) })) };
  }
  asks.set(pid, [...(asks.get(pid) ?? []), ask]);
  publish([]);
}

// The mod waits here for your verdict on what it asked. The wait ends early once the ask is no longer open: the terminal
// has answered it, or the session has moved on. The engine does not tell the mod.
async function verdictFor(pid, requestId) {
  const { verdicts } = outboxOf(pid);
  const isOpen = () => (asks.get(pid) ?? []).some((ask) => ask.requestId === requestId);
  const deadline = Date.now() + HOLD_MS;
  let item = verdicts.find((each) => each.requestId === requestId);
  while (!item && isOpen() && Date.now() < deadline) {
    await sleep(100);
    item = verdicts.find((each) => each.requestId === requestId);
  }
  if (item) verdicts.splice(verdicts.indexOf(item), 1);
  const retval = item ? { behavior: item.behavior } : { isOpen: isOpen() };
  return retval;
}

// The mod could not give it to Claude: for one, after you stopped the session and have typed nothing in it since.
function noteDrop(pid, { id, reason }) {
  const desk = desks.get(pid);
  const sent = desk?.entries.find((entry) => entry.isAsYou && entry.msgId === id);
  if (!sent) return;
  const entry = { kind: 'prompt', text: sent.text, msgId: id, at: Date.now(), failed: clip(String(reason), MAX_DETAIL) };
  desk.entries = keepRecent([...desk.entries.filter((item) => item !== sent), entry]);
  publish([{ pid, ...entry }]);
}

async function bridgeRequest(request, response) {
  const { pathname, searchParams } = new URL(request.url, 'http://office');
  const pid = Number(searchParams.get('pid'));
  const kind = searchParams.get('kind');
  let [status, body] = [204, ''];
  try {
    if (!Number.isSafeInteger(pid)) {
      [status, body] = [400, 'Say which session: pid.'];
    } else if (pathname === '/next' && (kind === 'mod' || kind === 'channel')) {
      bridges.set(pid, { kind, seenAt: Date.now() });
      const box = outboxOf(pid);
      // The channel takes your verdicts here, and the mod your answers to what Claude asks. The mod takes a verdict at /wait.
      const [verdicts, answers] = [kind === 'channel' ? box.verdicts.splice(0) : [], kind === 'mod' ? box.answers.splice(0) : []];
      [status, body] = [200, JSON.stringify({ texts: box.texts.splice(0), verdicts, answers })];
    } else if (pathname === '/ask' && request.method === 'POST') {
      noteAsk(pid, await readJson(request));
    } else if (pathname === '/wait') {
      [status, body] = [200, JSON.stringify(await verdictFor(pid, searchParams.get('requestId')))];
    } else if (pathname === '/dropped' && request.method === 'POST') {
      noteDrop(pid, await readJson(request));
    } else {
      status = 404;
    }
  } catch (error) {
    [status, body] = [400, error.message];
  }
  response.writeHead(status, { 'Content-Type': status === 200 ? 'application/json' : 'text/plain; charset=utf-8' }).end(body);
}

// One office at a time can have the socket. One that is left from an office that has stopped is taken over.
function openBridges() {
  const server = http.createServer(bridgeRequest);
  server.on('error', (error) => {
    // The page does not need the socket, so the office goes on without it.
    if (error.code !== 'EADDRINUSE') {
      console.error(`The mod and the channel cannot reach this office: ${error.message}`);
      return;
    }
    const probe = net.connect(SOCKET);
    probe.on('connect', () => {
      probe.destroy();
      console.error('Another office has the socket for the mod and the channel. They reach that one, not this one.');
    });
    probe.on('error', () => {
      fs.rmSync(SOCKET, { force: true });
      server.listen(SOCKET);
    });
  });
  server.listen(SOCKET);
}

// --- HTTP ---

function openStream(request, response) {
  poll();
  recallClosed();
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  const snapshotOf = (items) => items.map((desk) => ({ ...publicDesk(desk), entries: desk.entries }));
  const recent = [...closed.values()].filter(({ entries }) => Date.now() - entries.at(-1)?.at < DAY_MS);
  const snapshot = { desks: snapshotOf([...desks.values()]), closed: snapshotOf(recent), isSignedIn: isSignedIn(request) };
  send(response, 'snapshot', snapshot);
  clients.add(response);
  response.on('close', () => clients.delete(response));
}

function handle(request, response) {
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  // By its path: the address of a review says which day to show.
  const asset = ASSETS.get(pathname);
  const command = COMMANDS.get(request.url);
  if (!ALLOWED_HOSTS.has(request.headers.host)) {
    // DNS rebinding: a web page that points its own domain at 127.0.0.1 could otherwise read every conversation.
    response.writeHead(403).end();
  } else if (command && !ALLOWED_ORIGINS.has(request.headers.origin)) {
    // Any website can send something to localhost without seeing the answer. The browser always says which one it was.
    response.writeHead(403).end();
  } else if (PRIVILEGED.has(request.url) && !isSignedIn(request)) {
    response.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end('Sign in first: open the link that the office printed when it started.');
  } else if (command) {
    obey(command, request, response);
  } else if (request.url === '/events') {
    openStream(request, response);
  } else if (pathname === '/login') {
    signIn(searchParams, response);
  } else if (pathname === '/day') {
    sendDay(searchParams, response);
  } else if (pathname === '/oldest') {
    sendOldest(response);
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

const TOKEN = ownToken();
// What `claude --mcp-config` reads, to start the channel of this office in a session.
const channel = { command: process.execPath, args: [path.join(import.meta.dirname, 'channel', 'channel.mjs')] };
fs.writeFileSync(MCP_CONFIG, `${JSON.stringify({ mcpServers: { [BRIDGE]: channel } }, null, 2)}\n`, { mode: 0o600 });
openBridges();
// A path as the shell reads it, quoted where it has to be.
function shellPath(file) {
  const retval = /^[\w@%+=:,./-]+$/.test(file) ? file : `'${file.replaceAll("'", "'\\''")}'`;
  return retval;
}

http.createServer(handle).listen(PORT, '127.0.0.1', () => {
  console.log(`Corner Office: http://localhost:${PORT}`);
  console.log(`To write as you, and to answer for you, open this once: http://localhost:${PORT}/login?token=${TOKEN}`);
  console.log(`Then start a session with the mod: claude --plugin-dir ${shellPath(path.join(import.meta.dirname, 'mod'))}`);
  console.log(`Or with the channel: claude --mcp-config ${shellPath(MCP_CONFIG)} --dangerously-load-development-channels server:${BRIDGE}`);
});
// An open ask needs it too, with no page open: it is over once its session no longer waits, and the mod waits till then.
setInterval(() => {
  if (clients.size || asks.size) poll();
}, POLL_MS);
