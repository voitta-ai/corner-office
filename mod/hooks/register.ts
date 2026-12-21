// The mod of Corner Office. What you write on the office's page as you reaches Claude as if you had typed it here, and
// what Claude asks you here, or asks you to allow, you can answer on the page too.
// It reaches the office over the socket in ~/.corner-office, which only you can open.
import type { Register } from 'claude-code';

const EVERY_MS = 1000;
const TIMEOUT_MS = 2000;
// Longer than the office holds a wait for your verdict.
const WAIT_MS = 30000;
// The page shows the start of a long text only, and the office takes 200000 characters at most.
const MAX_FIELD = 20000;
// What Allow or Deny does not answer: what Claude asks you, which the tool.call hook of the mod takes, and a plan.
const OWN_DIALOGS = new Set(['AskUserQuestion', 'ExitPlanMode']);

// Your verdict, as the engine takes it from a hook. Claude reads why it was denied.
function decisionOf(behavior: 'allow' | 'deny') {
  const retval = behavior === 'allow' ? { behavior } : { behavior, message: 'Denied on the Corner Office page.' };
  return retval;
}

export const register: Register = (on) => {
  // Where the office is, once the session has started.
  let office: { pid: string | undefined; socketPath: string } | undefined;
  // What Claude asks that the page can still answer, by the id of the call that asks it. It takes the label, or the
  // labels joined by commas, that you picked for each question.
  const open = new Map<string, (picked: string[]) => void>();

  on('session.start', async ($, e, next) => {
    const result = await next(e);
    const { CLAUDE_PID: pid } = await $.process.hookEnv();
    const socketPath = `${await $.env.get('HOME')}/.corner-office/office.sock`;
    office = { pid, socketPath };

    // It resolves when its turn starts, which in a busy session is once the turn under way is done.
    const submit = async (id: string, text: string) => {
      let reason: string | undefined;
      try {
        ({ drop: reason } = await $.prompt.submit({ text, asUser: true }));
      } catch (error) {
        reason = error instanceof Error ? error.message : String(error);
      }
      // The page shows why it did not reach Claude. An office that has gone has no page to show it on.
      if (reason !== undefined) {
        const body = JSON.stringify({ id, reason });
        await $.http.fetch(`http://office/dropped?pid=${pid}`, { method: 'POST', body, socketPath, timeoutMs: TIMEOUT_MS })
          .catch(() => undefined);
      }
    };

    let isAsking = false;
    $.clock.every(EVERY_MS, async () => {
      if (isAsking) return;
      isAsking = true;
      try {
        const { ok, text } = await $.http.fetch(`http://office/next?pid=${pid}&kind=mod`, { socketPath, timeoutMs: TIMEOUT_MS });
        if (ok) {
          // An office that is older than the answers on the page sends none.
          const { texts, answers = [] } = JSON.parse(text);
          for (const item of texts) void submit(item.id, item.text);
          for (const item of answers) open.get(item.requestId)?.(item.answers);
        }
      } catch {
        // No office is running. It is asked again in a second.
      } finally {
        isAsking = false;
      }
    });
    return result;
  });

  // Claude asks you something. Its terminal asks, and so does the page, and the first answer counts: an answer from the
  // page is the call's result, and the engine takes the question away from the terminal.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const asked = next(e);
    // Once the page has answered, nothing waits for the terminal, and the engine ends what it asks there.
    asked.catch(() => undefined);
    let retval;
    if (office) {
      const { pid, socketPath } = office;
      const fromPage = new Promise<string[]>((resolve) => open.set(e.tool_use_id, resolve));
      const body = JSON.stringify({ requestId: e.tool_use_id, questions: e.questions });
      // With no office running, only the terminal can answer.
      await $.http.fetch(`http://office/ask?pid=${pid}`, { method: 'POST', body, socketPath, timeoutMs: TIMEOUT_MS })
        .catch(() => undefined);
      const answered = fromPage.then((picked) => {
        const answers = Object.fromEntries(e.questions.map(({ question }, i) => [question, picked[i] ?? '']));
        const result = { result: { questions: e.questions, answers } };
        return result;
      });
      try {
        retval = await Promise.race([asked, answered]);
      } finally {
        open.delete(e.tool_use_id);
      }
    } else {
      retval = await asked;
    }
    return retval;
  });

  // Claude Code asks you to allow a tool. Its terminal asks, and so does the page, and the first answer counts. The
  // page's answer is this hook's decision, and the engine takes the dialog away from the terminal. A hook beneath, such
  // as one in your settings, can answer first too.
  let toolAsks = 0;
  on('classic.PermissionRequest', async ($, e, next) => {
    // A hook beneath can take minutes, so the page is asked at once.
    const beneath = next(e);
    beneath.catch(() => undefined);
    let retval;
    if (office && !OWN_DIALOGS.has(e.tool_name)) {
      const { pid, socketPath } = office;
      toolAsks += 1;
      const requestId = `${Date.now()}-${toolAsks}`;
      // Your verdict on the page, or none: no office is running, or the ask is no longer open. The office ends the wait
      // when the terminal has answered, which the engine does not tell this hook.
      const fromPage = (async () => {
        const body = JSON.stringify({ requestId, tool: e.tool_name, input: e.tool_input },
          (key, value) => (typeof value === 'string' ? value.slice(0, MAX_FIELD) : value));
        const isTold = await $.http.fetch(`http://office/ask?pid=${pid}`, { method: 'POST', body, socketPath, timeoutMs: TIMEOUT_MS })
          .then(({ ok }) => ok, () => false);
        let reply: { behavior?: 'allow' | 'deny'; isOpen?: boolean } = { isOpen: isTold };
        while (reply.isOpen && !reply.behavior) {
          reply = await $.http.fetch(`http://office/wait?pid=${pid}&requestId=${requestId}`, { socketPath, timeoutMs: WAIT_MS })
            .then(({ ok, text }) => (ok ? JSON.parse(text) : {}))
            .catch(() => ({}));
        }
        const verdict = reply.behavior;
        return verdict;
      })();
      const first = await Promise.race([beneath.then((result) => ({ result })), fromPage.then((behavior) => ({ behavior }))]);
      if ('behavior' in first) {
        retval = first.behavior ? { decision: decisionOf(first.behavior) } : await beneath;
      } else if (first.result?.decision) {
        retval = first.result;
      } else {
        // The hooks beneath left it to you.
        const behavior = await fromPage;
        retval = behavior ? { ...first.result, decision: decisionOf(behavior) } : first.result;
      }
    } else {
      retval = await beneath;
    }
    return retval;
  });
};
