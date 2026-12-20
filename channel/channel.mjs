#!/usr/bin/env node
// The channel of Corner Office: an MCP server that Claude Code starts in a session, when you start the session with it.
// What you write on the page as you comes into the session as a channel message, and what the session asks you to
// allow shows on the page, where you can answer it.
// It asks the office every second, over the socket in ~/.corner-office, which only you can open.
// The JSON-RPC is written out here: the few messages that a channel needs did not seem worth the MCP SDK's 17
// dependencies.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

const NAME = 'corner-office';
const SOCKET = path.join(os.homedir(), '.corner-office', 'office.sock');
const EVERY_MS = 1000;
// Revisions before 2026-07-28 only: Claude Code does not take a channel that connects on that one.
const REVISIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const METHOD_NOT_FOUND = -32601;
const INSTRUCTIONS = [
  `Messages from the ${NAME} channel are what the user wrote on Corner Office, the page that shows the sessions on`,
  'this machine, after signing in to it. Each one is the user\'s own words: take it as if they had typed it at your',
  'prompt, and answer in this conversation. The user reads your answer there or on the page.',
].join(' ');

// Claude Code started this process, so the session is its parent.
const SESSION = process.ppid;

// Nothing but JSON-RPC may go to standard output.
function write(message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
}

function office(method, route, body) {
  const retval = new Promise((resolve, reject) => {
    const request = http.request({ socketPath: SOCKET, path: route, method }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, text }));
    });
    request.on('error', reject);
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
  return retval;
}

async function bridge() {
  for (;;) {
    try {
      const { status, text } = await office('GET', `/next?pid=${SESSION}&kind=channel`);
      if (status === 200) {
        const { texts, verdicts } = JSON.parse(text);
        for (const item of texts) write({ method: 'notifications/claude/channel', params: { content: item.text, meta: {} } });
        for (const { requestId, behavior } of verdicts) {
          write({ method: 'notifications/claude/channel/permission', params: { request_id: requestId, behavior } });
        }
      }
    } catch {
      // No office is running. It is asked again in a second.
    }
    await sleep(EVERY_MS);
  }
}

function initialize({ protocolVersion } = {}) {
  const retval = {
    protocolVersion: REVISIONS.includes(protocolVersion) ? protocolVersion : REVISIONS[0],
    capabilities: { experimental: { 'claude/channel': {}, 'claude/channel/permission': {} } },
    serverInfo: { name: NAME, version: '0.1.0' },
    instructions: INSTRUCTIONS,
  };
  return retval;
}

let isBridging = false;

function onMessage({ id, method, params }) {
  if (method === 'initialize') {
    write({ id, result: initialize(params) });
  } else if (method === 'ping') {
    write({ id, result: {} });
  } else if (method === 'notifications/initialized' && !isBridging) {
    // Not before: Claude Code can start a copy of this server only to ask which revision it speaks, and then stop it.
    // That copy must not take what you wrote.
    isBridging = true;
    bridge();
  } else if (method === 'notifications/claude/channel/permission_request') {
    const ask = { requestId: params.request_id, tool: params.tool_name, description: params.description, preview: params.input_preview };
    // The terminal asks too, so a question that does not reach the office is not lost.
    office('POST', `/ask?pid=${SESSION}`, ask).catch(() => {});
  } else if (id !== undefined) {
    // server/discover among them. The answer tells the client to use the earlier handshake.
    write({ id, error: { code: METHOD_NOT_FOUND, message: `${method} is not supported` } });
  }
}

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  try {
    onMessage(JSON.parse(line));
  } catch (error) {
    console.error(`${NAME}: skipped a message (${error.name})`);
  }
});
// Claude Code has closed the session, or stopped the copy that it only asked.
lines.on('close', () => process.exit(0));
