import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCoalescedFlight } from './coalesced-flight.ts';

test('a burst while syncing produces one trailing pass and shares completion', async () => {
  const run = createCoalescedFlight();
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const sync = async () => {
    calls++;
    if (calls === 1) await blocked;
  };
  const first = run('chat', sync);
  await Promise.resolve();
  const burst = Array.from({ length: 100 }, () => run('chat', sync));
  assert.ok(burst.every((p) => p === first));
  release();
  await Promise.all([first, ...burst]);
  assert.equal(calls, 2);
  await run('chat', sync);
  assert.equal(calls, 3);
});

test('a failure releases the flight; other conversations sync independently', async () => {
  const run = createCoalescedFlight();
  let calls = 0;
  await assert.rejects(
    run('a', async () => {
      throw new Error('offline');
    }),
  );
  await Promise.all(
    ['a', 'b'].map((key) =>
      run(key, async () => {
        calls++;
      }),
    ),
  );
  assert.equal(calls, 2);
});
