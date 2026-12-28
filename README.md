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

## Contents

- [What you see](#what-you-see)
- [Two looks](#two-looks)
- [Chains](#chains)
- [Writing to a session](#writing-to-a-session)
- [Writing as you, and answering for you](#writing-as-you-and-answering-for-you)
- [Renaming a session](#renaming-a-session)
- [Reviewing a day](#reviewing-a-day)
  - [Leaving sessions out](#leaving-sessions-out)
- [Where the data comes from](#where-the-data-comes-from)
- [Privacy](#privacy)
- [Prior art](#prior-art)
- [License](#license)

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
| You walk over to a session and talk | You wrote to it on the page, or answered what it asked. You do so once you tick "Boss walks" in the bar under the floor. Until then, that goes by letter too. |
| A letter lies on a desk | A message that its session has not read yet |
| A robot works at a desk | A subagent. It hears its task, reports, and leaves. |

## Two looks

The office has a second look, pixel art, in four styles. Choose one in the list at the right of the bar under the floor.
Your browser remembers it, and until you choose, you see the loft. Everything works the same in all of them.

![The same ten sessions in four pixel art offices: neon on dark walls, white walls over a light wooden floor, bricks and warm lamps, and a blue carpet with filing cabinets](docs/pixels.png)

From the top left: Cyberpunk, Minimalist, Cozy and Corporate.

The styles have their names from [openclaw-office](https://github.com/wickedapp/openclaw-office). Cozy follows the
picture in its README, and the others follow its descriptions. The people are its seven characters, and the one with the
horns is you. There are often more sessions than characters, so some have the face of one and the clothes of another.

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
too, and it answers in its own conversation. Once you have signed in, a session that runs the mod or the channel of the
office gets it as typed by you instead: see below.

- It counts as a message from a teammate, not as typed by you. So it cannot answer what Claude asks you, approve a
  permission prompt, or run a slash command.
- A session at work reads it between two steps. One that waits for you in its terminal reads it only after your answer
  there, and the page says so. Until then it is marked "not read yet".
- A session that skips permission prompts holds it, and asks in its own terminal whether to let it in.

## Writing as you, and answering for you

To have what you write reach Claude as if you had typed it, start the session with the mod or the channel of the
office, and sign in. The page then also shows when the session asks to run a tool, and you can answer. With the mod,
it shows what Claude asks you too.

**Sign in.** When the office starts, it prints a link, and the commands below with the paths filled in. Open the link
once in your browser. Until you do, what you write goes to the inbox, and the page has no Answer, Allow or Deny.

**The mod**, in `mod/`, is a [Claude Code mod](https://code.claude.com/docs/en/plugins/mods/overview). Start a session
with it:

```bash
claude --plugin-dir <the folder of the office>/mod
```

Or link it into the folder of your skills once, and every new session has it, in any project. The link needs the full
path, which the office prints when it starts. In a session that is already open, `/reload-plugins` loads it. Do this
from a clone: the copy that `npx` keeps can go away.

```bash
mkdir -p ~/.claude/skills
ln -s <the folder of the office>/mod ~/.claude/skills/corner-office
```

Your sessions then run the mod that the clone has checked out, so another branch there can change it, in open sessions
too. To undo this, remove the link: `rm ~/.claude/skills/corner-office`. With no office running, the mod does nothing.

**The channel**, in `channel/`, is an MCP server that is a [channel](https://code.claude.com/docs/en/channels). The
office writes its config to `~/.corner-office/mcp.json` when it starts. Start a session with it:

```bash
claude --mcp-config ~/.corner-office/mcp.json --dangerously-load-development-channels server:corner-office
```

Claude Code asks you to confirm that the channel is for local development.

Once a session runs one of them, its desk says "with the mod" or "with the channel", and its field says "Write to ...
as you": what you send goes to Claude as yours. A session that asks to run a tool shows what it would run on the page,
with Allow and Deny. A session with the mod also shows what Claude asks you, with its options and Answer. Its terminal
asks too, and the first answer counts: what the page answers first goes away from the terminal. An answer counts for
that call only.

| | The mod | The channel |
|---|---|---|
| What you send as you | Claude reads it as typed by you. | Claude reads it in a `<channel source="corner-office">` tag, with the channel's instructions to take it as yours. |
| Permission prompts | Tool approvals. Not plan approvals or trust dialogs. | Tool approvals. Not questions, plan approvals or trust dialogs. |
| Questions that Claude asks you | Answered by picking from their options, for one question or several. Not with an answer that you type. | Not answered from the page. |
| Needs | Your organization lets you load mods of your own (no `allowManagedModsOnly`), and allows WebFetch, whose policy also covers the requests of a mod. | Channels are a research preview, for interactive sessions signed in through claude.ai or a Console API key, not on Bedrock, Google Cloud or Foundry. On Team and Enterprise plans, the organization has to turn them on. |

- After you stop a turn with Esc, the mod can give Claude nothing until you type in its terminal. The page says that
  your message was not delivered, and why.
- What you send counts as read when it shows in the session's transcript. Until then it is marked "not read yet".
- With the mod, a PermissionRequest hook in your own settings still runs, and its answer counts if it comes first. An
  answer from the page cuts it off.
- The mod and the channel reach the office over a socket in `~/.corner-office`, a folder that only you can open, so
  they need no key.

## Renaming a session

Rename types `/rename` and the new name into the terminal of the session. That works in [cmux](https://cmux.com) only:

- The session runs in a cmux tab, where it was started with the `claude` command. Otherwise cmux does not know that
  there is a session in the tab.
- The session is idle, and nothing is typed at its prompt.
- The office itself runs in a cmux tab too, because cmux turns away programs from outside.

If one of these is missing, the page says so, and nothing is typed.

## Reviewing a day

Review past days, under the floor, plays back a day, or up to a week, from the transcripts. Every session that did
something then has a desk, closed ones too, and acts out what was said at the time it was said. Pick the first and the
last day, tick the sessions to leave out, and press Show. Play it at 1, 5 or 15 minutes a second, or drag the time to
any point. Long quiet stretches are skipped. Back to live returns to the sessions of now.

A day played back at 5 minutes a second, with two sessions left out (50 seconds, no sound):

https://github.com/user-attachments/assets/779f5ef5-f765-4b84-bc39-a1d5c718bc9a

Export to MP4 records the floor, with its bubbles and names, while the day plays on from the time and at the speed that
you have chosen. The browser asks you to share this tab. The file is saved at the end of the day, or when you press
Stop and save.

- The export needs Chrome or another browser built on Chromium that can write H.264. Elsewhere the button is not there.
- It takes as long as the day takes to play. Keep the tab in front. While the day is paused, so is the video.
- The browser makes the file itself, so nothing is uploaded and nothing has to be installed. ffmpeg would have to be
  installed, and WebCodecs would need a library to write the MP4 and the labels drawn a second time.
- Each transcript is one desk. After `/clear` a session goes on in a new transcript, so that day it has two desks.
- Transcripts do not record status. A desk counts as working from what it hears or does until it answers, or until
  nothing has happened for 30 minutes.
- Nothing can be sent and nothing renamed in a review.
- A day goes from midnight to midnight, local time.
- The calendar goes back to the oldest record in any transcript. Claude Code removes old transcripts, by default after 30
  days. A review is of 7 days at most: a date further off moves the other one along.
- The further back the day, the longer it takes to read: every transcript that changed since the day began is read
  from its first line.

### Leaving sessions out

A session that you leave out is not drawn at all: not its desk, its bubbles or its subagents, and no message that it
sent or read. A message between two sessions is in both transcripts, so it goes from the session that stays too.

- A session is all of its desks: those after each `/clear`, and in an agent team, the lead and every teammate. Leaving
  out one leaves out all. Older versions of Claude Code do not always record which transcript went on after `/clear`.
  Such a session has a box for each of its desks: tick them all.
- Once anything is left out, a message is shown only if the office finds both of its ends that day, at desks that stay.
  One sent before midnight, or by a program that keeps no transcript here, goes too.
- Show puts the days and the sessions left out into the address of the page, as ids of transcripts, not as
  names. That address opens the days as they are shown, without the list: choose first, then open it to record the day.
  Back to live takes them out of the address.
- This leaves out sessions, not words. A session that stays can still name one that is left out, or say in its own
  words what that one did.

## Where the data comes from

- `~/.claude/sessions/<pid>.json`: which sessions are live, their names and their status.
- `~/.claude/projects/*/<sessionId>.jsonl`: what was said. Live, only the recent part of each transcript is read.

Both formats are internal to Claude Code and
[can change in any release](https://code.claude.com/docs/en/sessions#where-transcripts-are-stored). So is the format of
the messages that the office puts into an inbox.

## Privacy

The page shows live conversations in full, including anything secret that was pasted into them. A review shows the
conversations of a whole day, those of closed sessions too, but not those of the sessions that you leave out. The server listens on 127.0.0.1 only, and refuses requests
made under any other host name. It takes messages and names from its own page only, so a website that you visit cannot
send any. It writes only to `~/.corner-office`, a folder that only you can open: the key that the sign-in link holds,
the config of the channel, and the socket of the mod and the channel.

Signing in guards only writing as you and answering what a session asks. Reading the page and writing to a session as a
teammate need no sign-in. So while the office runs, another account on the same machine could do both. And browsers
send a cookie to every port of a host, so a server of theirs on localhost would get your sign-in if you opened it. Do
not run the office on a machine that you share.

## Prior art

- [wickedapp/openclaw-office](https://github.com/wickedapp/openclaw-office) (MIT): the idea, and the styles and the
  characters of the pixel art look. They are built anew in code after its picture and its descriptions. None of its
  files are used. Its license is at the top of [public/pixels.js](public/pixels.js).
- [three.js](https://github.com/mrdoob/three.js) (MIT): used, it draws the room.
- [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) (MIT): the closest existing tool. Not
  used: it installs hooks, and it launches agents, where this joins the sessions that you already run.
- [KbWen/agent-virtual-office](https://github.com/KbWen/agent-virtual-office) (MIT): not used, needs hooks installed.
- [bugraskl/claude-code-office](https://github.com/bugraskl/claude-code-office) (MIT): not used, reads transcripts only,
  and those do not record permission prompts.
- [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) (MIT): the channel is
  checked against its clients, 1.x and 2.x. Its server is not used: 17 dependencies for the few messages that a channel
  needs.

## License

[MIT](LICENSE)
