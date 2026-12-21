// The mod of Corner Office. What you write on the office's page as you reaches Claude as if you had typed it here, and
// what Claude asks you here, you can answer on the page too.
// It asks the office for that every second, over the socket in ~/.corner-office, which only you can open.
import type { Register } from 'claude-code';

const EVERY_MS = 1000;
const TIMEOUT_MS = 2000;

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
};
