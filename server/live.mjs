// Live updates and presence. Each open stream gets the whole swarm on connect and after every change.
export function createLive({ store, heartbeatMs, presenceGraceMs }) {
  const rooms = new Map(); // code -> Map(memberId -> { streams: Set(res), timer })
  const isOnline = (code, id) => rooms.get(code)?.has(id) ?? false;
  const snapshot = (code) => store.snapshot(code, isOnline);
  const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

  function forget(code, id) {
    const room = rooms.get(code);
    const seat = room?.get(id);
    if (!seat) return;
    clearTimeout(seat.timer);
    room.delete(id);
    if (!room.size) rooms.delete(code);
    for (const res of seat.streams) res.end(frame('gone', {}));
  }

  function broadcast(code) {
    const room = rooms.get(code);
    const swarm = room && snapshot(code);
    if (!swarm) return;
    const text = frame('swarm', swarm);
    for (const { streams } of room.values()) {
      for (const res of streams) {
        if (res.writableLength > 1_000_000) res.destroy(); // stuck reader; it will reconnect
        else res.write(text);
      }
    }
  }

  function open(req, res, code, id) {
    const room = rooms.get(code) ?? rooms.set(code, new Map()).get(code);
    const seat = room.get(id) ?? room.set(id, { streams: new Set(), timer: undefined }).get(id);
    const arrived = seat.streams.size === 0 && !seat.timer;
    clearTimeout(seat.timer);
    seat.timer = undefined;
    if (seat.streams.size >= 4) seat.streams.values().next().value.destroy();
    seat.streams.add(res);

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write(frame('swarm', snapshot(code)));
    const heartbeat = setInterval(() => res.write(': still here\n\n'), heartbeatMs);
    res.on('error', () => {});
    res.on('close', () => {
      clearInterval(heartbeat);
      seat.streams.delete(res);
      if (seat.streams.size || rooms.get(code)?.get(id) !== seat) return;
      // A short grace period, so a phone changing networks does not flicker for everyone else.
      seat.timer = setTimeout(() => { forget(code, id); broadcast(code); }, presenceGraceMs);
    });
    if (arrived) broadcast(code);
  }

  return {
    open, broadcast, snapshot, forget,
    closeRoom(code) { for (const id of [...(rooms.get(code)?.keys() ?? [])]) forget(code, id); },
    /** Server is stopping: drop the connections without saying "gone", so clients reconnect. */
    stop() {
      for (const room of rooms.values()) for (const seat of room.values()) {
        clearTimeout(seat.timer);
        for (const res of [...seat.streams]) res.destroy();
      }
      rooms.clear();
    },
  };
}
