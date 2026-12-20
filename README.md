# Corner Office

A 3D loft for the Claude Code sessions running on this machine. Each live session is a person at a desk, and you have
the corner office. Sessions walk over to each other to talk, letters carry your prompts and the answers, and robots are
the subagents at work. Click a desk to read its conversation.

![Ten sessions in a brick loft, four of them at work, with the latest mail beside it](docs/office.jpg)

Inspired by [openclaw-office](https://github.com/wickedapp/openclaw-office) by WickedApp, the virtual office for
OpenClaw agents.

```bash
npx github:voitta-ai/corner-office
```

Then open http://localhost:4200. To exit, press Ctrl+C in the terminal where it runs.

From a clone, run `npm install` once, then `npm start`. It needs Node 20.11 or later. Set `PORT` to use another port,
and `CLAUDE_CONFIG_DIR` if your Claude config is not in `~/.claude`.

## What you see

| At the desk | Session status |
|---|---|
| Typing, with a bubble naming the current step | `busy` |
| Hand up, red plate | `waiting`: it needs your answer or approval |
| Coffee | `idle` for less than 30 minutes |
| Asleep | `idle` for longer |

| In the room | What happened |
|---|---|
| A session walks over to another one and talks | It sent that session a message. The camera moves in, unless your pointer is on the floor. |
| A letter flies | Your prompt, the answer to it, or a message while one of the two is already in a conversation |
| A letter lies on a desk | A message that its session has not read yet |
| A robot works at a desk | A subagent. It hears its task, reports, and leaves. |

## Chains

The Chains tab lists the prompts that led to more than an answer: you asked one session, it asked another, that one sent
out a subagent, and the result came back to you. Open a chain to see its route through the room, play it to have the
people act it out, or click one step.

![A chain of six steps in play: one session stands at the desk of another and talks](docs/chain.jpg)

Transcripts do not record why a message was sent, so the links are a guess: a message answers the latest one from its
addressee, or else it serves your latest prompt.

With reduced motion turned on in your system, nobody walks and nothing flies. A browser without WebGL shows a plain list
of desks.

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
- [three.js](https://github.com/mrdoob/three.js) (MIT): used, it draws the room.
- [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) (MIT): the closest existing tool. Not
  used: it installs hooks, and it launches and manages agents, where this only watches.
- [KbWen/agent-virtual-office](https://github.com/KbWen/agent-virtual-office) (MIT): not used, needs hooks installed.
- [bugraskl/claude-code-office](https://github.com/bugraskl/claude-code-office) (MIT): not used, reads transcripts only,
  and those do not record permission prompts.

## License

[MIT](LICENSE)
