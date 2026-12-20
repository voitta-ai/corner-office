# Corner Office

A 3D loft for the Claude Code sessions running on this machine. Each live session is a person at a desk, and you have
the corner office. Sessions walk over to each other to talk, letters carry your prompts and the answers, and robots are
the subagents at work. Click a desk to read its conversation, write to the session, or rename it. Or play back a day
gone by.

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

## Writing to a session

Open a desk, write in the field below its conversation and press Enter. Shift+Enter starts a new line. The session gets
it in its [inbox](https://code.claude.com/docs/en/cross-session-messaging), where messages from other sessions arrive
too, and it answers in its own conversation.

- It counts as a message from a teammate, not as typed by you. So it cannot approve a permission prompt or run a slash
  command.
- A session at work reads it between two steps. Until then it is marked "not read yet".
- A session that skips permission prompts holds it, and asks in its own terminal whether to let it in.

## Renaming a session

Rename types `/rename` and the new name into the terminal of the session. That works in [cmux](https://cmux.com) only:

- The session runs in a cmux tab, where it was started with the `claude` command. Otherwise cmux does not know that
  there is a session in the tab.
- The session is idle, and nothing is typed at its prompt.
- The office itself runs in a cmux tab too, because cmux turns away programs from outside.

If one of these is missing, the page says so, and nothing is typed.

## Reviewing a day

Review a day, under the floor, plays back a day from the transcripts. Every session that did something that day has a
desk, closed ones too, and acts out what was said at the time it was said. Pick the day, play it at 1, 5 or 15 minutes a
second, or drag the time to any point of the day. Long quiet stretches are skipped. Back to live returns to the sessions
of now.

- Each transcript is one desk. After `/clear` a session goes on in a new transcript, so that day it has two desks.
- Transcripts do not record status. A desk counts as working from what it hears or does until it answers, or until
  nothing has happened for 30 minutes.
- Nothing can be sent and nothing renamed in a review.
- A day goes from midnight to midnight, local time.
- The further back the day, the longer it takes to read: every transcript that changed since the day began is read
  from its first line.

## Where the data comes from

- `~/.claude/sessions/<pid>.json`: which sessions are live, their names and their status.
- `~/.claude/projects/*/<sessionId>.jsonl`: what was said. Live, only the recent part of each transcript is read.

Both formats are internal to Claude Code and
[can change in any release](https://code.claude.com/docs/en/sessions#where-transcripts-are-stored). So is the format of
the messages that the office puts into an inbox.

## Privacy

The page shows live conversations in full, including anything secret that was pasted into them. A review shows the
conversations of a whole day, those of closed sessions too. The server writes no files, listens on 127.0.0.1 only, and
refuses requests made under any other host name. It takes messages and names from its own page only, so a website that
you visit cannot send any.

It has no login. While it runs, another account on the same machine could read your conversations and write to your
sessions, so do not run it on a machine that you share.

## Prior art

- [wickedapp/openclaw-office](https://github.com/wickedapp/openclaw-office) (MIT): the idea. No code or art taken.
- [three.js](https://github.com/mrdoob/three.js) (MIT): used, it draws the room.
- [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) (MIT): the closest existing tool. Not
  used: it installs hooks, and it launches agents, where this joins the sessions that you already run.
- [KbWen/agent-virtual-office](https://github.com/KbWen/agent-virtual-office) (MIT): not used, needs hooks installed.
- [bugraskl/claude-code-office](https://github.com/bugraskl/claude-code-office) (MIT): not used, reads transcripts only,
  and those do not record permission prompts.

## License

[MIT](LICENSE)
