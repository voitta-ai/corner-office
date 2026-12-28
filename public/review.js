// A day gone by, or up to a week of them, played back: the server reads it from the transcripts, and this keeps its time.

const TICK_MS = 250;
// Once nothing would happen for this many seconds, the clock goes on to a second before something does.
const QUIET_S = 3;
const LEAD_S = 1;
// shortcut: a turn with nothing in it for 30 minutes counts as over, so a tool step that runs longer shows as idle.
// Transcripts record neither a session closed mid-turn nor one waiting for an approval. Use a real status if one turns up.
const STALE_MS = 30 * 60000;

const MAX_DAYS = 7;

// The midnight at which a yyyy-mm-dd date begins, in the time zone of this computer, or one some days later.
function midnightOf(date, later = 0) {
  const [year, month, day] = date.split('-').map(Number);
  const retval = new Date(year, month - 1, day + later).getTime();
  return retval;
}

export function localDate(at) {
  const date = new Date(at);
  const retval = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  return retval;
}

// The other end of a review, moved if it has to be: not on the wrong side of the date just chosen, nor over a week off.
export function lastFor(first, last) {
  const furthest = localDate(midnightOf(first, MAX_DAYS - 1));
  const retval = [first, [last, furthest].sort()[0]].sort()[1];
  return retval;
}

export function firstFor(first, last) {
  const furthest = localDate(midnightOf(last, 1 - MAX_DAYS));
  const retval = [last, [first, furthest].sort()[1]].sort()[0];
  return retval;
}

// The date of the oldest thing that any transcript holds, or nothing if the server does not say.
export async function oldestDate() {
  const response = await fetch('/oldest').catch(() => null);
  const retval = response?.ok ? localDate((await response.json()).oldest) : '';
  return retval;
}

// Gives back { from, to, until, desks } from the first date to the last, or throws with what went wrong. A day that is not
// over ends now.
export async function loadDay(first, last, signal) {
  const [from, to] = [midnightOf(first), midnightOf(last, 1)];
  if (from > Date.now()) throw new Error('That day has not begun yet.');
  const response = await fetch(`/day?from=${from}&to=${to}`, { signal }).catch(() => {
    throw new Error('The office server is not answering.');
  });
  if (!response.ok) throw new Error(await response.text() || `The office server refused it (${response.status}).`);
  const retval = { ...await response.json(), until: Math.min(to, Date.now()) };
  return retval;
}

// Transcripts do not say when a session was at work. Here it works from whatever it hears or does until it answers.
function statusOf(entries, at) {
  const retval = { status: 'idle', since: null };
  for (const { kind, final, asks, at: when } of entries) {
    const isEnd = kind === 'stop' || (kind === 'reply' && final);
    let status = isEnd ? 'idle' : 'busy';
    if (isEnd && asks) status = 'waiting';
    if (status !== retval.status) Object.assign(retval, { status, since: when });
  }
  const last = entries.at(-1);
  if (retval.status === 'busy' && at - last.at > STALE_MS) Object.assign(retval, { status: 'idle', since: last.at });
  return retval;
}

// A desk as it was at a time of the day: what had been said by then, under the name that it had then.
export function deskAt({ entries, names, ...desk }, at, from) {
  const said = entries.filter((entry) => entry.at <= at);
  const { status, since } = statusOf(said, at);
  const name = names.findLast((item) => item.at <= at)?.name ?? desk.name;
  const retval = { ...desk, name, status, since: since ?? from, entries: said };
  return retval;
}

// The day without the sessions left out, named by the id of any transcript of theirs: without their desks, and without
// a message from or to them. The end of a message names a desk only when the office found its other end too. A message
// with an end that it did not find, such as one sent before midnight, may be theirs, so it goes as well.
export function leaveOut(day, left) {
  const isLeft = ({ group }) => group.some((id) => left.has(id));
  let retval = day;
  if (day.desks.some(isLeft)) {
    const desks = day.desks.filter((desk) => !isLeft(desk));
    const shown = new Set(desks.map(({ pid }) => pid));
    const otherEnd = { sent: 'to', peer: 'from' };
    const isShown = (entry) => !otherEnd[entry.kind] || shown.has(entry[otherEnd[entry.kind]]?.pid);
    retval = { ...day, desks: desks.map((desk) => ({ ...desk, entries: desk.entries.filter(isShown) })) };
  }
  return retval;
}

// Keeps the time of a day, and calls onTime(isJump) when it moves: as it plays, or by a jump.
export function newClock({ from, until, desks }, onTime) {
  const times = desks.flatMap(({ entries }) => entries.map(({ at }) => at)).sort((a, b) => a - b);
  // The time of the first thing that happens after t, if anything does.
  const nextAfter = (t) => {
    let [low, high] = [0, times.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (times[middle] <= t) low = middle + 1;
      else high = middle;
    }
    const retval = times[low];
    return retval;
  };
  let timer = null;
  let last = 0;
  const clock = {
    t: Math.max(from, (times[0] ?? from) - 60000),
    speed: 60,
    isPlaying: false,
  };
  const tick = () => {
    const real = performance.now();
    let t = clock.t + (real - last) * clock.speed;
    last = real;
    const next = nextAfter(clock.t);
    if (next === undefined) t = until;
    else if (next - clock.t > QUIET_S * 1000 * clock.speed) t = Math.max(t, next - LEAD_S * 1000 * clock.speed);
    clock.t = Math.min(t, until);
    if (clock.t === until) clock.pause();
    onTime(false);
  };
  clock.pause = () => {
    clearInterval(timer);
    clock.isPlaying = false;
  };
  clock.seek = (t) => {
    clock.t = Math.max(from, Math.min(until, t));
    onTime(true);
  };
  clock.play = () => {
    if (clock.t >= until) clock.seek(from);
    clearInterval(timer);
    last = performance.now();
    timer = setInterval(tick, TICK_MS);
    clock.isPlaying = true;
  };
  return clock;
}
