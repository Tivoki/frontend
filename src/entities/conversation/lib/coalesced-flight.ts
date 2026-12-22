/** A burst during a running sync requests one trailing pass, not N requests. */
export function createCoalescedFlight() {
  const flights = new Map<string, { dirty: boolean; promise: Promise<void> }>();
  return (key: string, sync: () => Promise<void>): Promise<void> => {
    const running = flights.get(key);
    if (running) {
      running.dirty = true;
      return running.promise;
    }
    const flight = { dirty: false, promise: Promise.resolve() };
    // Defer work until the entry exists, including for synchronous failures.
    flight.promise = Promise.resolve()
      .then(async () => {
        do {
          flight.dirty = false;
          await sync();
        } while (flight.dirty);
      })
      .finally(() => flights.delete(key));
    flights.set(key, flight);
    return flight.promise;
  };
}
