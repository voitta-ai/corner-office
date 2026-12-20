// Links what was said into chains: a prompt, the messages it led to, the replies, and the answer that came back.
// Plain data in and out, because the server and the page both use this file.

export const YOU = 'you';
const MAX_MESSAGES = 300;
const MAX_STEPS = 150;

// Tool steps outnumber messages ten to one. They are counted apart, so that a long turn keeps the prompt that began it.
// What you write on the page comes twice: when you send it, and when it was read. The second one replaces the first.
export function keepRecent(entries) {
  const room = { tool: MAX_STEPS, message: MAX_MESSAGES };
  const read = new Set(entries.filter(({ isUnread }) => !isUnread).map(({ msgId }) => msgId));
  const retval = entries
    .filter(({ isUnread, msgId }) => !isUnread || !read.has(msgId))
    .toReversed()
    .filter(({ kind }) => room[kind === 'tool' ? 'tool' : 'message']-- > 0)
    .toReversed();
  return retval;
}

// Who speaks or listens: YOU, a session (desk:<pid>), its subagent (helper:<id>), or someone known only by name.
export const deskId = (pid) => `desk:${pid}`;
export const helperId = (id) => `helper:${id}`;

// Takes desks as { pid, name, entries } and gives back every step from one party to another, the chains that they form,
// latest first, and the names of all parties by id.
export function linkChains(desks) {
  const names = new Map([[YOU, 'You'], ...desks.map((desk) => [deskId(desk.pid), desk.name])]);
  const pids = new Map(desks.map((desk) => [desk.name, desk.pid]));
  const steps = [];
  const messages = new Map();
  const tasks = new Map();

  const idOf = ({ pid, name }) => {
    const known = pid ?? pids.get(name);
    const retval = known ? deskId(known) : `away:${name}`;
    if (!names.has(retval)) names.set(retval, name ?? 'a closed session');
    return retval;
  };
  // A cause is always older than its effect. Insisting on it here means that no chain can loop.
  const link = (step, cause) => {
    if (cause && cause.at < step.at) step.cause = cause;
  };
  const add = (step, cause) => {
    link(step, cause);
    steps.push(step);
    return step;
  };

  for (const desk of desks) {
    const me = deskId(desk.pid);
    // What this session has heard since it last finished a turn.
    let heard = [];
    let isDone = false;
    const hear = (step) => {
      heard = isDone ? [step] : [...heard, step];
      isDone = false;
    };
    // Transcripts do not record why a message was sent, so this is a guess: it answers the one it goes to,
    // or else it serves your latest prompt, or else whatever began the turn.
    const causeOf = (to) => {
      const retval = heard.findLast(({ from }) => from === to) ?? heard.findLast(({ from }) => from === YOU) ?? heard[0];
      return retval;
    };

    for (const entry of desk.entries) {
      const { kind, at, text, msgId } = entry;
      if (kind === 'stop') {
        isDone = true;
      } else if (kind === 'prompt' && !entry.failed) {
        const step = add({ from: YOU, to: me, at, text, msgId, readAt: entry.isUnread ? null : at, entry }, isDone ? null : heard.at(-1));
        if (step.readAt) hear(step);
      } else if (kind === 'peer') {
        const step = messages.get(msgId) ?? add({ from: idOf(entry.from), at, text, msgId, entry });
        Object.assign(step, { to: me, readAt: at });
        if (msgId) messages.set(msgId, step);
        hear(step);
      } else if (kind === 'sent' && !entry.failed) {
        const step = messages.get(msgId) ?? add({ to: idOf(entry.to), text, msgId, entry });
        Object.assign(step, { from: me, at });
        link(step, causeOf(step.to));
        if (msgId) messages.set(msgId, step);
      } else if (kind === 'task') {
        names.set(helperId(entry.id), entry.helper);
        tasks.set(entry.id, add({ from: me, to: helperId(entry.id), at, text, entry }, causeOf()));
      } else if (kind === 'report' && text) {
        names.set(helperId(entry.id), entry.helper);
        hear(add({ from: helperId(entry.id), to: me, at, text, entry }, tasks.get(entry.id)));
      } else if (kind === 'reply' && entry.final) {
        add({ from: me, to: YOU, at, text, entry }, causeOf());
        isDone = !entry.asks;
      }
    }
  }

  const groups = new Map();
  for (const step of steps.sort((a, b) => a.at - b.at)) {
    let root = step;
    while (root.cause) root = root.cause;
    groups.set(root, [...groups.get(root) ?? [], step]);
  }
  // You and one session talking is a plain conversation. A chain has someone else in it.
  const chains = [...groups.values()]
    .filter((group) => group.length > 1 && group.some(({ from, to }) => from !== YOU && to !== YOU))
    .map((group) => ({ id: `${group[0].from} ${group[0].at}`, steps: group, names }))
    .sort((a, b) => b.steps.at(-1).at - a.steps.at(-1).at);
  const retval = { steps, chains, names };
  return retval;
}
