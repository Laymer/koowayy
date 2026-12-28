import { login } from '../../scripts/benchmark-client.mjs';
import { navigate } from '../../scripts/qa/navigation.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

// Warm independent sessions before sampling. Use one fixed navigation mix
// per second per viewer and let slow clients finish before issuing more work.
export async function startPeers(origin, fixture, count) {
  const sessions = [];
  let running = true;
  const cycles = Array(count).fill(0);
  let failure;
  try {
    for (let i = 0; i < count; i++) {
      const session = await login(new URL(origin));
      sessions.push(session);
      await navigate(session.request, fixture);
    }
  } catch (error) {
    await Promise.allSettled(sessions.map(s => s.logout()));
    throw error;
  }
  const workers = sessions.map(async ({ request }, i) => {
    await sleep(i * 50);
    try {
      while (running) {
        const start = performance.now();
        await navigate(request, fixture);
        cycles[i]++;
        await sleep(Math.max(0, 1000 - (performance.now() - start)));
      }
    } catch (error) {
      failure = error;
      running = false;
    }
  });
  return {
    snapshot() {
      if (failure) throw failure;
      return [...cycles];
    },
    async stop() {
      running = false;
      await Promise.all(workers);
      await Promise.all(sessions.map(s => s.logout()));
      if (failure) throw failure;
    },
  };
}
