#!/usr/bin/env node
// Corner Office: streams the live Claude Code sessions on this machine, and their conversations, to one local page.
// Read-only: it never writes under the Claude config directory.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PORT) || 4200;
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const REGISTRY_DIR = path.join(CLAUDE_DIR, 'sessions');
const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects');
const PUBLIC_DIR = path.join(import.meta.dirname, 'public');

const POLL_MS = 1000;
const FIRST_WINDOW = 2 * 1024 * 1024;
const MAX_WINDOW = 32 * 1024 * 1024;
const ENOUGH_MESSAGES = 30;
const MAX_ENTRIES = 400;
const MAX_TEXT = 20000;
const MAX_DETAIL = 200;
const NEWLINE = 10;
const PEER_PREAMBLE = 'Another Claude session sent a message:';

const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ASSETS = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/office.js', ['office.js', 'text/javascript; charset=utf-8']],
  ['/art.js', ['art.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);

const desks = new Map();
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

function findTranscript(sessionId) {
  const retval = fs.readdirSync(PROJECTS_DIR)
    .map((folder) => path.join(PROJECTS_DIR, folder, `${sessionId}.jsonl`))
    .find((file) => fs.existsSync(file));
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

// A session is addressed as uds:/tmp/cc-socks/<pid>.sock, or by name.
function peerAddress(address, name, verifiedPid) {
  const socketPid = /^uds:.*\/(\d+)\.sock$/.exec(address)?.[1];
  const retval = {
    pid: socketPid ? Number(socketPid) : verifiedPid ?? null,
    name: name ?? (socketPid ? null : address),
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

// Prompts and session-to-session messages arrive as user records, or as queued_command attachments when sent mid-turn.
function incoming(content, origin, isHidden) {
  const text = plainText(content);
  let retval = null;
  if (origin?.kind === 'peer') {
    retval = { kind: 'peer', text: origin.body ?? text, from: peerAddress(origin.from, origin.name, origin.verifiedPeerPid) };
  } else if (!origin && text.startsWith(PEER_PREAMBLE)) {
    // Older Claude Code versions did not record the sender. Without this it would pass for the user's own words.
    retval = { kind: 'peer', text: text.slice(PEER_PREAMBLE.length).trim(), from: { pid: null, name: 'another session' } };
  } else if (origin?.kind === 'human' || (!origin && !isHidden)) {
    const typed = typedByUser(text, Boolean(origin));
    if (typed) retval = { kind: 'prompt', text: typed };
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

function outgoing(block, message) {
  let retval = null;
  if (block.type === 'text' && block.text.trim()) {
    retval = { kind: 'reply', text: block.text.trim(), final: message.stop_reason === 'end_turn' };
  } else if (block.type === 'tool_use' && block.name === 'AskUserQuestion') {
    retval = { kind: 'reply', text: questionText(block.input), final: true };
  } else if (block.type === 'tool_use' && block.name === 'SendMessage' && typeof block.input.message === 'string') {
    retval = { kind: 'sent', text: block.input.message, to: peerAddress(String(block.input.to)) };
  } else if (block.type === 'tool_use') {
    retval = { kind: 'tool', tool: block.name, text: toolDetail(block.input) };
  }
  return retval;
}

function entriesOf(record) {
  let found = [];
  if (record.isSidechain) {
    found = [];
  } else if (record.type === 'assistant') {
    found = record.message.content.map((block) => outgoing(block, record.message));
  } else if (record.type === 'user' && record.toolUseResult?.answers) {
    found = [{ kind: 'prompt', text: Object.values(record.toolUseResult.answers).join('\n') }];
  } else if (record.type === 'user') {
    found = [incoming(record.message.content, record.origin, record.isMeta || record.isCompactSummary)];
  } else if (record.type === 'attachment' && record.attachment.type === 'queued_command') {
    const { prompt, origin, commandMode } = record.attachment;
    found = [incoming(prompt, origin, commandMode !== 'prompt')];
  }
  const at = Date.parse(record.timestamp);
  const retval = found.filter(Boolean).map((entry) => ({ ...entry, text: clip(entry.text, MAX_TEXT), at }));
  return retval;
}

function parseLine(line) {
  let retval = [];
  try {
    retval = entriesOf(JSON.parse(line));
  } catch (error) {
    // The transcript format is Claude Code's own and changes between versions: lose one line, not the office.
    // Not error.message: it quotes the line, which is private text.
    console.error(`skipped a transcript line (${error.name})`);
  }
  return retval;
}

function readEntries(file, start, size, startsMidLine = false) {
  const buffer = Buffer.alloc(size - start);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, buffer, 0, buffer.length, start);
  } finally {
    fs.closeSync(fd);
  }
  // A line still being written has no newline yet: stop before it, and read it whole next time.
  const end = buffer.lastIndexOf(NEWLINE) + 1;
  const begin = startsMidLine ? buffer.indexOf(NEWLINE) + 1 : 0;
  const entries = buffer.toString('utf8', begin, end).split('\n').filter(Boolean).flatMap(parseLine);
  const retval = { entries, offset: start + end };
  return retval;
}

// Most of a transcript is hook and request records, so widen the window until it holds a conversation.
function readTail(file, size) {
  let retval;
  let window = FIRST_WINDOW;
  for (;;) {
    const start = Math.max(0, size - window);
    retval = readEntries(file, start, size, start > 0);
    const messages = retval.entries.filter((entry) => entry.kind !== 'tool').length;
    if (start === 0 || messages >= ENOUGH_MESSAGES || window >= MAX_WINDOW) break;
    window *= 2;
  }
  return retval;
}

// --- Desks ---

function updateDesk(session) {
  let desk = desks.get(session.pid);
  // /clear gives a running process a new session id, and with it a new transcript.
  if (desk?.session.sessionId !== session.sessionId) {
    desk = { file: undefined, offset: 0, entries: [] };
    desks.set(session.pid, desk);
  }
  desk.session = session;
  desk.file ??= findTranscript(session.sessionId);
  const size = (desk.file && fs.statSync(desk.file, { throwIfNoEntry: false })?.size) ?? 0;
  let fresh = [];
  if (size > desk.offset) {
    const isFar = desk.offset === 0 || size - desk.offset > MAX_WINDOW;
    const read = isFar ? readTail(desk.file, size) : readEntries(desk.file, desk.offset, size);
    desk.offset = read.offset;
    fresh = read.entries.slice(-MAX_ENTRIES);
    desk.entries = desk.entries.concat(fresh).slice(-MAX_ENTRIES);
  }
  const retval = fresh.map((entry) => ({ pid: session.pid, ...entry }));
  return retval;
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

function poll() {
  const sessions = readRegistry();
  const live = new Set(sessions.map((session) => session.pid));
  for (const pid of desks.keys()) {
    if (!live.has(pid)) desks.delete(pid);
  }
  const entries = sessions.flatMap(updateDesk);
  const state = [...desks.values()].map(publicDesk);
  const stateJson = JSON.stringify(state);
  if (entries.length || stateJson !== lastState) {
    lastState = stateJson;
    for (const client of clients) send(client, 'update', { desks: state, entries });
  }
}

// --- HTTP ---

function openStream(response) {
  poll();
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  const snapshot = [...desks.values()].map((desk) => ({ ...publicDesk(desk), entries: desk.entries }));
  send(response, 'snapshot', { desks: snapshot });
  clients.add(response);
  response.on('close', () => clients.delete(response));
}

function handle(request, response) {
  const asset = ASSETS.get(request.url);
  if (!ALLOWED_HOSTS.has(request.headers.host)) {
    // DNS rebinding: a web page that points its own domain at 127.0.0.1 could otherwise read every conversation.
    response.writeHead(403).end();
  } else if (request.url === '/events') {
    openStream(response);
  } else if (asset) {
    const [file, type] = asset;
    response.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'",
    });
    response.end(fs.readFileSync(path.join(PUBLIC_DIR, file)));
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
