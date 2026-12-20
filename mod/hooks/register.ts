// The mod of Corner Office. What you write on the office's page as you reaches Claude as if you had typed it here.
// It asks the office for that every second, over the socket in ~/.corner-office, which only you can open.
import type { Register } from 'claude-code';

const EVERY_MS = 1000;
const TIMEOUT_MS = 2000;

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const result = await next(e);
    const { CLAUDE_PID: pid } = await $.process.hookEnv();
    const socketPath = `${await $.env.get('HOME')}/.corner-office/office.sock`;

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
        if (ok) for (const item of JSON.parse(text).texts) void submit(item.id, item.text);
      } catch {
        // No office is running. It is asked again in a second.
      } finally {
        isAsking = false;
      }
    });
    return result;
  });
};
