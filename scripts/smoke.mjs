import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

async function until(read, label, timeout = 4000) {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    const result = read();
    if (result) return result;
    await delay(20);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise((resolve) => probe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.env.VECTRUNE_BIN ?? 'vectrune', ['moon_garage.rune', '--port', port], {
  stdio: ['ignore', 'inherit', 'inherit'],
});
const clients = [];

async function join(code, mode = "quick") {
  const player = { socket: new WebSocket(`ws://127.0.0.1:${port}/ws`), buttons: {}, receivedCodes: new Set() };
  clients.push(player);
  player.socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'welcome') player.id = message.id;
    if (message.type === 'room') {
      player.receivedCodes.add(message.code);
      if (!player.room || message.seq > player.room.seq) player.room = message;
    }
    if (message.type === 'room_error') player.error = message.message;
  });
  await until(() => player.id, 'WebSocket welcome');
  player.socket.send(JSON.stringify(code ? { kind: 'join', code } : { kind: 'create', mode }));
  await until(() => {
    if (player.error) throw new Error(player.error);
    return player.room;
  }, 'room confirmation');
  player.pulse = setInterval(() => {
    if (player.socket.readyState !== WebSocket.OPEN) return;
    player.socket.send(JSON.stringify({
      kind: 'frame', round: player.room.round, launch: Boolean(player.launch), ...player.buttons,
    }));
  }, 56);
  return player;
}

function leave(player) {
  clearInterval(player.pulse);
  player.socket.close();
}

async function launch(player) {
  const next = player.room.round + 1;
  player.launch = true;
  await until(() => player.room.phase === 'flying' && player.room.round === next, 'next flight');
  player.launch = false;
}

try {
  let healthy = false;
  for (let attempt = 0; attempt < 80 && !healthy; attempt++) {
    try {
      healthy = (await fetch(`${base}/healthz`)).ok;
    } catch {
      // The runtime has not bound its port yet.
    }
    if (!healthy) await delay(50);
  }
  assert.ok(healthy, 'health endpoint responds');
  assert.match(await (await fetch(base)).text(), /<title>Moon Garage<\/title>/);
  assert.ok((await fetch(`${base}/garage.js`)).ok);

  const first = await join();
  await until(() => first.room.crew[0] === first.id, 'solo seat');
  const other = await join();
  await until(() => other.room.crew[0] === other.id, 'second room seat');
  assert.notEqual(first.room.code, other.room.code);
  await Promise.all([launch(first), launch(other)]);
  other.buttons = { right: true };
  await until(() => other.room.active.right === 1 && other.room.flight.y > 123, 'second room flight');
  assert.equal(first.room.active.right, 0);
  assert.equal(first.room.crew.includes(other.id), false);
  assert.equal(other.room.crew.includes(first.id), false);
  assert.deepEqual([...first.receivedCodes], [first.room.code]);
  assert.deepEqual([...other.receivedCodes], [other.room.code]);
  console.log('PASS independent room codes, rosters, input, and simultaneous flights');
  leave(other);
  first.buttons = { left: true, right: true, brake: true, pad: true };
  await until(() => Object.values(first.room.active).every((active) => active === 1), 'all solo controls');
  first.buttons = {};

  const second = await join(first.room.code.toUpperCase());
  await until(() => first.room.crew[1] === second.id, 'second seat');
  first.buttons = { right: true, pad: true };
  second.buttons = { left: true, brake: true };
  await until(() => Object.values(first.room.active).every((active) => active === 0), 'unassigned controls ignored');
  first.buttons = { left: true, brake: true };
  second.buttons = { right: true, pad: true };
  await until(() => Object.values(second.room.active).every((active) => active === 1), 'two-player split');
  first.buttons = {};
  second.buttons = {};

  const third = await join(first.room.code);
  await until(() => first.room.crew[2] === third.id, 'third seat');
  first.buttons = { pad: true };
  third.buttons = { brake: true };
  await until(() => second.room.active.pad === 1 && second.room.active.brake === 1, 'three-player split');
  first.buttons = {};
  third.buttons = {};

  const fourth = await join(first.room.code);
  await until(() => first.room.crew[3] === fourth.id, 'fourth seat');
  const spectator = await join(first.room.code);
  first.buttons = { left: true };
  second.buttons = { right: true };
  third.buttons = { brake: true };
  fourth.buttons = { pad: true };
  await until(() => Object.values(spectator.room.active).every((active) => active === 1), 'four-player split seen by spectator');
  assert.deepEqual(spectator.room.crew, [first.id, second.id, third.id, fourth.id]);
  for (const player of [first, second, third, fourth]) player.buttons = {};
  leave(third);
  await until(() => second.room.crew[2] === fourth.id && second.room.crew[3] === spectator.id, 'reassignment after disconnect');
  leave(fourth);
  leave(spectator);
  await until(() => first.room.crew[2] === null, 'return to two players');
  await until(() => first.room.phase === 'crashed', 'shared crash', 10000);
  await until(() => second.room.phase === 'crashed', 'crash seen by second player');

  assert.deepEqual(first.room.crew.slice(0, 2), [second.id, first.id], 'jobs rotate after a round');
  await launch(first);
  first.buttons = { pad: true };
  await until(() => first.room.pad <= 487, 'ground crew positions pad');
  first.buttons = {};
  await until(() => second.room.flight.y >= 301, 'approach to the pad');
  second.buttons = { brake: true };
  await until(() => first.room.phase !== 'flying', 'touchdown', 13000);
  assert.equal(first.room.phase, 'landed', first.room.reason);
  await until(() => second.room.phase === 'landed', 'landing seen by second player');
  console.log('PASS solo, two-, three- and four-player controls, spectating, reassigning, crash and co-op landing');
} finally {
  for (const client of clients) leave(client);
  server.kill();
}
