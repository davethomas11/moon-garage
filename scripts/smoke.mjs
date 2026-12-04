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

function controlsAre(room, value) {
  return Object.keys(room.owners).every((control) => room.active[control] === value);
}

async function join(code, mode = 'quick', name, username, listed) {
  const player = { socket: new WebSocket(`ws://127.0.0.1:${port}/ws`), buttons: {}, receivedCodes: new Set(), countdown: [] };
  clients.push(player);
  player.socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'welcome') player.id = message.id;
    if (message.type === 'room') {
      player.receivedCodes.add(message.code);
      if (!player.room || message.seq > player.room.seq) {
        if (message.phase === 'countdown' && message.countdown !== player.countdown.at(-1)) {
          player.countdown.push(message.countdown);
        }
        player.room = message;
      }
    }
    if (message.type === 'room_error') player.error = message.message;
    if (message.type === 'settings_error') player.settingsError = message.message;
    if (message.type === 'profile') player.profile = message;
    if (message.type === 'chat') player.chat = message;
    if (message.type === 'chat_error') player.chatError = message.message;
    if (message.type === 'chat_ack') player.ack = (player.ack ?? 0) + 1;
  });
  await until(() => player.id, 'WebSocket welcome');
  player.socket.send(JSON.stringify(code ? { kind: 'join', code, username } : { kind: 'create', mode, name, username, listed }));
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

async function setConditions(player, height, terrain, weather) {
  player.settingsError = undefined;
  player.socket.send(JSON.stringify({ kind: 'settings', height, terrain, weather }));
  await until(() => {
    if (player.settingsError) throw new Error(player.settingsError);
    const settings = player.room.settings;
    return settings.height === height && settings.terrain === terrain && settings.weather === weather;
  }, 'server accepts flight conditions');
}

async function launch(player) {
  const next = player.room.round + 1;
  player.countdown = [];
  player.launch = true;
  await until(() => player.room.phase === 'flying' && player.room.round === next, 'next flight', 5000);
  player.launch = false;
  assert.deepEqual(player.countdown, [3, 2, 1], 'the leader starts a shared three-second countdown');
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
  const page = await (await fetch(base)).text();
  assert.match(page, /<title>Moon Garage<\/title>/);
  assert.match(page, /No persistent storage is attached\. Scores reset when the server restarts\./);
  assert.match(page, /href="https:\/\/vectrune\.com\/"[^>]*>Built with Vectrune<\/a>/);
  assert.ok((await fetch(`${base}/garage.js`)).ok);
  const invitePage = await (await fetch(`${base}/?room=012345ab`)).text();
  assert.match(invitePage, /property="og:title" content="Moon Garage · Co-op Lunar Lander"/);
  const previewImage = invitePage.match(/property="og:image" content="([^"]+)"/);
  assert.ok(previewImage, 'the initial invite HTML includes a share image');
  const preview = await fetch(new URL(previewImage[1], base));
  assert.ok(preview.ok, 'the share image is served');
  assert.match(preview.headers.get('content-type'), /^image\/jpeg\b/);

  const first = await join(undefined, 'quick', 'Lunar Mechanics');
  await until(() => first.room.crew[0] === first.id, 'solo seat');
  assert.match(first.profile.name, /^Pilot [a-f0-9]{4}$/);
  const other = await join(undefined, 'quick', undefined, '  Taylor  ', false);
  await until(() => other.room.crew[0] === other.id, 'second room seat');
  const otherWing = await join(other.room.code, undefined, undefined, 'Casey');
  await until(() => other.room.crew[1] === otherWing.id, 'wingmate in the second room');
  assert.notEqual(first.room.code, other.room.code);
  const directory = await (await fetch(`${base}/rooms`)).json();
  const listing = directory.rooms.find((entry) => entry.code === first.room.code);
  assert.equal(listing.name, 'Lunar Mechanics');
  assert.equal(listing.mode, 'quick');
  assert.equal(listing.phase, 'ready');
  assert.equal(listing.players, 1);
  assert.equal(listing.capacity, 4);
  assert.equal(listing.expires - listing.seen, 300_000);
  assert.ok(!directory.rooms.some((entry) => entry.code === other.room.code), 'invite-only room stays off the directory');
  assert.deepEqual(listing.crew, [first.profile.name]);
  assert.ok(!('names' in listing) && !('chat_id' in listing), 'directory only gives public room details');
  console.log('PASS title-page room metadata, five-minute idle timer, and invite-only choice');
  await until(() => otherWing.room.names[other.id] === 'Taylor' &&
    other.room.names[otherWing.id] === 'Casey', 'both crew names reach the roster');
  other.socket.send(JSON.stringify({
    kind: 'chat', code: first.room.code, sender: otherWing.id, name: 'Fake',
    text: '  <b>Slide pad left</b>  ',
  }));
  await until(() => other.ack === 1, 'chat acknowledgment');
  otherWing.socket.send(JSON.stringify({ kind: 'chat_history', since: -1 }));
  await until(() => otherWing.chat?.messages.length === 1, 'peer receives room chat');
  assert.deepEqual(otherWing.chat.messages[0], {
    seq: 1, sender: other.id, name: 'Taylor', text: '<b>Slide pad left</b>',
  });
  first.socket.send(JSON.stringify({ kind: 'chat_history', code: other.room.code, since: -1 }));
  await until(() => first.chat, 'separate room chat response');
  assert.deepEqual(first.chat.messages, []);
  otherWing.socket.send(JSON.stringify({ kind: 'profile', username: '  Casey T.  ' }));
  await until(() => other.room.names[otherWing.id] === 'Casey T.', 'updated display name');
  otherWing.socket.send(JSON.stringify({ kind: 'chat', text: 'x'.repeat(190) }));
  await until(() => otherWing.ack === 1, 'renamed pilot posts');
  assert.equal(otherWing.chat.messages[1].text.length, 160);
  assert.equal(otherWing.chat.messages[1].name, 'Casey T.');
  otherWing.socket.send(JSON.stringify({ kind: 'chat', text: 'again' }));
  await until(() => otherWing.chatError, 'chat post rate limit');
  const late = await join(other.room.code, undefined, undefined, 'Jordan');
  late.socket.send(JSON.stringify({ kind: 'chat_history', since: -1 }));
  await until(() => late.chat?.messages.length === 2, 'late joiner receives history');
  leave(late);
  await until(() => other.room.crew.length === 2, 'late joiner leaves');
  console.log('PASS named crew, renaming, bounded plain-text chat, late join, and room isolation');
  assert.equal(otherWing.room.leader, other.id);
  otherWing.launch = true;
  await delay(500);
  assert.equal(other.room.phase, 'ready', 'non-leader cannot start the flight');
  otherWing.launch = false;
  otherWing.socket.send(JSON.stringify({ kind: 'settings', height: 990, terrain: 'ridge', weather: 'gusts' }));
  await until(() => otherWing.settingsError, 'only the leader can change flight conditions');
  assert.equal(other.room.settings.height, 360);
  await setConditions(other, 990, 'ridge', 'gusts');
  assert.deepEqual(other.room.settings, { height: 990, terrain: 'ridge', weather: 'gusts', bonus: 575 });
  assert.equal(other.room.ground - other.room.flight.y, 990);
  assert.equal(first.room.settings.height, 360);
  await Promise.all([launch(first), launch(other)]);
  await until(() => first.room.flight.vx - other.room.flight.vx > 2, 'wind alters horizontal flight');
  await until(() => other.room.wind > -12, 'gust strength changes during flight');
  otherWing.buttons = { right: true };
  await until(() => other.room.active.right === 1 && other.room.flight.x > 386, 'second room flight');
  assert.equal(first.room.active.right, 0);
  assert.equal(first.room.crew.includes(other.id), false);
  assert.equal(other.room.crew.includes(first.id), false);
  assert.deepEqual([...first.receivedCodes], [first.room.code]);
  assert.deepEqual([...other.receivedCodes], [other.room.code]);
  assert.deepEqual([...otherWing.receivedCodes], [other.room.code]);
  otherWing.buttons = { pad: true };
  await until(() => other.room.pad_dir === 1, 'pad reverses at the ridge rail boundary');
  assert.ok(other.room.pad >= other.room.terrain.rail_left);
  other.socket.send(JSON.stringify({ kind: 'settings', height: 360, terrain: 'flat', weather: 'off' }));
  await until(() => other.settingsError, 'flight conditions cannot change mid-round');
  assert.equal(other.room.settings.height, 990);
  console.log('PASS simultaneous rooms, leader-only conditions, wind force, and uneven-terrain rail');
  leave(other);
  await until(() => otherWing.room.leader === otherWing.id, 'leader handoff on disconnect');
  leave(otherWing);
  first.buttons = { left: true, right: true, brake: true, pad: true };
  await until(() => controlsAre(first.room, 1), 'all solo controls');
  first.buttons = {};

  const second = await join(first.room.code.toUpperCase(), undefined, undefined, 'Morgan');
  await until(() => first.room.crew[1] === second.id, 'second seat');
  first.buttons = { right: true, pad: true };
  second.buttons = { left: true, brake: true };
  await until(() => controlsAre(first.room, 0), 'unassigned controls ignored');
  first.buttons = { left: true, brake: true };
  second.buttons = { right: true, pad: true };
  await until(() => controlsAre(second.room, 1), 'two-player split');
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
  await until(() => controlsAre(spectator.room, 1), 'four-player split seen by spectator');
  assert.deepEqual(spectator.room.crew, [first.id, second.id, third.id, fourth.id]);
  for (const player of [first, second, third, fourth]) player.buttons = {};
  leave(third);
  await until(() => second.room.crew[2] === fourth.id && second.room.crew[3] === spectator.id, 'reassignment after disconnect');
  leave(fourth);
  leave(spectator);
  await until(() => first.room.crew.length === 2, 'return to two players');
  await until(() => first.room.phase === 'crashed', 'shared crash', 17000);
  await until(() => second.room.phase === 'crashed', 'crash seen by second player');

  assert.deepEqual(first.room.crew.slice(0, 2), [second.id, first.id], 'jobs rotate after a round');
  assert.equal(first.room.leader, first.id, 'flight control rotation does not transfer room leadership');
  assert.equal(first.room.result, null, 'a crash has no score');
  await launch(first);
  first.buttons = { pad: true };
  await until(() => first.room.pad <= 487, 'ground crew positions pad');
  first.buttons = {};
  await until(() => second.room.flight.y >= 395, 'approach to the pad', 14000);
  second.buttons = { brake: true };
  await until(() => first.room.flight.y >= first.room.ground - 14 && first.room.flight.vy < 32, 'late approach');
  const lateCrew = await join(first.room.code, undefined, undefined, 'Late pilot');
  await until(() => first.room.crew.includes(lateCrew.id), 'late pilot gets a seat in flight');
  await until(() => first.room.phase === 'touchdown' || first.room.phase === 'crashed', 'touchdown', 15000);
  assert.equal(first.room.phase, 'touchdown', first.room.reason);
  assert.ok(first.room.clock - first.room.start_at >= 8000, 'longer descent before touchdown');
  await until(() => first.room.phase === 'touchdown' && first.room.flight.y < first.room.ground - 2, 'visible gear bounce');
  await until(() => second.room.phase === 'landed', 'landing seen by second player');
  const quickResult = second.room.result;
  const quickScore = quickResult.score;
  const quickCrew = ['Morgan', first.profile.name];
  assert.equal(quickResult.crew_bonus, 100);
  assert.deepEqual(quickResult.crew, quickCrew);
  assert.equal(quickResult.record, true);
  assert.ok(quickScore >= 600 && quickScore <= 1100);
  leave(lateCrew);
  const afterQuick = await (await fetch(`${base}/scores`)).json();
  assert.deepEqual(afterQuick, { quick: [{ name: 'Lunar Mechanics', players: 2, crew: quickCrew, crew_bonus: 100, score: quickScore, height: 360, terrain: 'flat', weather: 'off' }], crew: [] });
  console.log('PASS solo, two-, three- and four-player controls, spectating, reassigning, crash and co-op landing');
  leave(first);
  leave(second);

  const captain = await join(undefined, 'crew', 'Night Shift');
  assert.equal(captain.room.mode, 'crew');
  assert.equal(captain.room.capacity, 8);
  await until(() => Object.values(captain.room.owners).length === 8, 'full-crew controls in solo');
  assert.ok(Object.values(captain.room.owners).every((seat) => seat === 0));
  const fullCrew = [captain];
  for (let seat = 1; seat < 8; seat++) {
    const player = await join(captain.room.code);
    fullCrew.push(player);
    await until(() => captain.room.crew[seat] === player.id, `full-crew seat ${seat + 1}`);
    const assignments = Object.values(captain.room.owners);
    const loads = fullCrew.map((_, index) => assignments.filter((owner) => owner === index).length);
    assert.equal(assignments.length, 8);
    assert.ok(Math.max(...loads) - Math.min(...loads) <= 1, 'controls split evenly across occupied seats');
  }
  const visitor = await join(captain.room.code);
  assert.equal(visitor.room.crew.length, 8);
  assert.equal(visitor.room.crew.includes(visitor.id), false);

  const pilotFor = (control) =>
    fullCrew.find((player) => player.id === captain.room.crew[captain.room.owners[control]]);
  const press = (control) => { pilotFor(control).buttons[control] = true; };
  const release = (control) => { delete pilotFor(control).buttons[control]; };
  const allControls = Object.keys(captain.room.owners);

  await launch(captain);
  for (const control of allControls) press(control);
  await until(() => controlsAre(visitor.room, 1), 'distinct inputs from eight seats');
  for (const control of allControls) release(control);
  await until(() => controlsAre(captain.room, 0), 'all controls released');
  const startPad = captain.room.pad;
  press('pad_right');
  await until(() => captain.room.pad > startPad + 8, 'pad moves right');
  release('pad_right');

  async function approach() {
    press('pad_left');
    await until(() => captain.room.pad <= 487, 'crew moves pad left');
    release('pad_left');
    const brakeAltitude = captain.room.settings.height > 360 ? 88 : 59;
    await until(() => captain.room.ground - captain.room.flight.y <= brakeAltitude, 'full crew approaches the pad', 17000);
    press('brake');
  }

  await approach();
  await until(() => captain.room.phase === 'crashed', 'attempt without landing gear', 15000);
  assert.equal(captain.room.reason, 'The landing gear was up.');
  for (const player of fullCrew) player.buttons = {};
  assert.deepEqual(captain.room.crew, [...fullCrew.slice(1), captain].map((player) => player.id));

  await setConditions(captain, 600, 'ridge', 'off');
  assert.equal(captain.room.settings.bonus, 220);
  await launch(captain);
  await approach();
  press('gear');
  await until(() => captain.room.phase === 'landed' || captain.room.phase === 'crashed', 'full-crew touchdown', 15000);
  assert.equal(captain.room.phase, 'landed', captain.room.reason);
  await until(() => visitor.room.phase === 'landed', 'landing seen by ninth player');
  const crewScore = visitor.room.result.score;
  assert.equal(visitor.room.result.bonus, 220);
  assert.equal(visitor.room.result.crew_bonus, 700);
  assert.ok(crewScore >= 1420 && crewScore <= 1920);
  assert.ok(crewScore - visitor.room.result.bonus - visitor.room.result.crew_bonus <= 1000);
  const landingCrew = [...fullCrew.slice(1), captain].map((pilot) => pilot.profile.name);
  assert.deepEqual(visitor.room.result.crew, landingCrew);
  const finalScores = await (await fetch(`${base}/scores`)).json();
  assert.deepEqual(finalScores, {
    quick: afterQuick.quick,
    crew: [{ name: 'Night Shift', players: 8, crew: landingCrew, crew_bonus: 700, score: crewScore, height: 600, terrain: 'ridge', weather: 'off' }],
  });
  console.log('PASS leader-only starts and handoff, countdown, longer descent, gear bounce, and scores');
  console.log('PASS 1–8 balanced seats, eight simultaneous controls, directional pad, gear check, and full-crew landing');

} finally {
  for (const client of clients) leave(client);
  server.kill();
}
