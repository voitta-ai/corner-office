# Corner Office

A pixel-art office for the Claude Code sessions running on this machine. Each live session is a person at a desk, and
you have the corner office. Envelopes carry your prompts, Claude's replies, and messages between sessions. Click a desk
to read its conversation.

Inspired by [openclaw-office](https://github.com/wickedapp/openclaw-office) by WickedApp, the virtual office for
OpenClaw agents.

```bash
npx github:voitta-ai/corner-office
```

Then open http://localhost:4200. From a clone, run `npm start`. It needs Node 20.11 or later. Set `PORT` to use another
port, and `CLAUDE_CONFIG_DIR` if your Claude config is not in `~/.claude`.

## What you see

| At the desk | Session status |
|---|---|
| Typing, with a bubble naming the current step | `busy` |
| Hand up, red plate | `waiting`: it needs your answer or approval |
| Coffee | `idle` for less than 30 minutes |
| Asleep | `idle` for longer |

## Where the data comes from

- `~/.claude/sessions/<pid>.json`: which sessions are live, their names and their status.
- `~/.claude/projects/*/<sessionId>.jsonl`: what was said. Only the recent part of each transcript is read.

Both formats are internal to Claude Code and
[can change in any release](https://code.claude.com/docs/en/sessions#where-transcripts-are-stored).

## Privacy

The page shows live conversations in full, including anything secret that was pasted into them. The server only reads,
listens on 127.0.0.1 only, and refuses requests made under any other host name. It has no login, so another account on
the same machine could open it while it runs.

## Prior art

- [wickedapp/openclaw-office](https://github.com/wickedapp/openclaw-office) (MIT): the idea. No code or art taken.
- [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) (MIT): the closest existing tool. Not
  used: it installs hooks, and it launches and manages agents, where this only watches.
- [KbWen/agent-virtual-office](https://github.com/KbWen/agent-virtual-office) (MIT): not used, needs hooks installed.
- [bugraskl/claude-code-office](https://github.com/bugraskl/claude-code-office) (MIT): not used, reads transcripts only,
  and those do not record permission prompts.

## License

[MIT](LICENSE)
