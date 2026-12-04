import { GarageAudio } from './audio.js';
import { hangar } from './hangar.js';

const element = (id) => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-control]')];
const inputByKey = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'brake', KeyS: 'pad', ArrowDown: 'pad', KeyW: 'boost',
  KeyJ: 'pad_left', KeyL: 'pad_right', KeyT: 'trim', KeyG: 'gear',
};
const seats = Array.from({ length: 8 }, (_, index) => {
  const seat = document.createElement('span');
  seat.className = 'seat';
  seat.textContent = index + 1;
  element('crew').append(seat);
  return seat;
});
const silent = {};
const audio = new GarageAudio();
const draw = hangar(element('hangar'));
const held = new Map();
let socket;
let playerId;
let room;
let roomAt = 0;
let phaseAt = 0;
let owned = new Set();
let flightRequested = false;
let retry;
let copyTimer;
let rosterSignature = '';
let inviteCode = new URL(location.href).searchParams.get('room') ?? '';
let roomPending = false;
element('room-code').value = inviteCode;

function sendFrame() {
  if (socket?.readyState !== WebSocket.OPEN || !room || socket.bufferedAmount > 2048) return;
  const pressed = Object.fromEntries([...held.values()].map((control) => [control, true]));
  socket.send(JSON.stringify({
    kind: 'frame',
    round: room?.round ?? 0,
    launch: flightRequested,
    ...pressed,
  }));
}

function renderHeld() {
  for (const button of buttons) {
    button.dataset.held = [...held.values()].includes(button.dataset.control);
  }
}

function releaseAll() {
  if (!held.size) return;
  held.clear();
  renderHeld();
  sendFrame();
}

function unlockAudio() {
  audio.unlock();
  if (!audio.context) return;
  element('sound').textContent = audio.enabled ? 'Sound on' : 'Sound off';
  element('sound').setAttribute('aria-pressed', audio.enabled);
}

function changeInput(source, control, down) {
  if (down) {
    if (!owned.has(control) || room?.phase !== 'flying' || held.has(source)) return;
    unlockAudio();
    held.set(source, control);
  } else if (!held.delete(source)) {
    return;
  }
  renderHeld();
  sendFrame();
}

function renderRoster() {
  const crew = room?.crew ?? [];
  const seatIndex = playerId ? crew.indexOf(playerId) : -1;
  const count = crew.length;
  const capacity = room?.capacity ?? 4;
  const mode = room?.mode ?? 'quick';
  const signature = JSON.stringify([playerId, crew, mode, room?.leader]);
  if (signature !== rosterSignature) {
    rosterSignature = signature;
    releaseAll();
    owned = new Set();
    element('flight-mode').textContent = mode === 'crew' ? 'Full Crew' : 'Quick Flight';
    buttons.forEach((button) => {
      const owner = room?.owners[button.dataset.control];
      button.hidden = button.dataset.mode !== undefined && button.dataset.mode !== mode;
      const mine = owner !== undefined && owner === seatIndex;
      if (mine) owned.add(button.dataset.control);
      button.dataset.owned = mine;
      button.querySelector('.owner').textContent = mine ? 'Yours' : owner === undefined ? '' : `Seat ${owner + 1}`;
    });
    seats.forEach((seat, index) => {
      seat.hidden = index >= capacity;
      seat.dataset.filled = Boolean(crew[index]);
      seat.dataset.you = index === seatIndex;
      const leads = Boolean(crew[index] && crew[index] === room?.leader);
      seat.dataset.leader = leads;
      seat.title = leads ? `Seat ${index + 1}, room leader` : index === seatIndex
        ? 'Your seat' : crew[index] ? `Seat ${index + 1} occupied` : `Seat ${index + 1} open`;
    });
    const connected = socket?.readyState === WebSocket.OPEN && Boolean(playerId);
    const leaderIndex = crew.indexOf(room?.leader);
    const leader = leaderIndex >= 0 ? leaderIndex === seatIndex ? ' · You lead' : ` · Seat ${leaderIndex + 1} leads` : '';
    element('crew-status').textContent = !connected ? 'Waiting for a connection…'
      : seatIndex >= 0 ? `Seat ${seatIndex + 1} · ${count}/${capacity} players${leader}`
      : count === capacity ? `Spectating · ${count}/${capacity} players${leader}` : 'Claiming a seat…';
  }
  const flying = room?.phase === 'flying';
  for (const button of buttons) {
    const control = button.dataset.control;
    button.disabled = !flying || !owned.has(control);
    button.dataset.active = Boolean(flying && room.active[control]);
  }
  const canStart = ['ready', 'landed', 'crashed'].includes(room?.phase);
  const isLeader = Boolean(playerId && room?.leader === playerId && seatIndex >= 0);
  element('launch').hidden = !canStart || !isLeader;
  element('launch').disabled = !canStart || !isLeader || flightRequested || socket?.readyState !== WebSocket.OPEN;
  element('leader-wait').hidden = !canStart || isLeader;
}

function syncRoomUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

function requestRoom(kind, code, mode, name) {
  if (socket?.readyState !== WebSocket.OPEN || !playerId || roomPending) return;
  roomPending = true;
  element('lobby-status').textContent = kind === 'create' ? 'Creating room…' : 'Joining room…';
  socket.send(JSON.stringify({ kind, code, mode, name }));
  renderRoom();
}

function renderRoom() {
  element('title-view').hidden = Boolean(room);
  element('flight-deck').dataset.preview = !room;
  for (const id of ['telemetry', 'cockpit', 'help', 'invite', 'leave']) element(id).hidden = !room;
  element('create').disabled = !playerId || roomPending;
  element('join').disabled = !playerId || roomPending;
  if (room && !copyTimer) element('invite').textContent = `Copy invite · ${room.code.toUpperCase()}`;
  renderRoster();
  const phase = room?.phase ?? 'ready';
  const mission = element('mission');
  mission.hidden = !room || phase === 'flying' || phase === 'touchdown';
  mission.dataset.phase = phase;
  const fullCrew = room?.mode === 'crew';
  element('gear-readout').hidden = !fullCrew;
  const gearDown = Boolean(room?.active.gear || phase === 'touchdown' || phase === 'landed');
  element('gear-status').textContent = gearDown ? 'Down' : 'Up';
  element('gear-status').dataset.danger = phase === 'flying' && !gearDown && room.flight.y >= 360;
  const [title, description] = phase === 'landed' ? ['Touchdown!', room.reason]
    : phase === 'crashed' ? ['Well, that happened.', room.reason]
    : phase === 'countdown' ? [String(room.countdown), 'Flight starts on go.']
    : ['Ready for descent?', fullCrew ? 'Line up, brake, and hold the gear down at touchdown.'
      : 'Line up over the pad. Brake before touchdown.'];
  const score = element('flight-score');
  score.hidden = phase !== 'landed' || !room.result;
  if (!score.hidden) {
    score.textContent = `${Math.round(room.result.score)} points · Room best ${Math.round(room.best)}`;
  }
  element('mission-title').textContent = title;
  element('mission-copy').textContent = description;
  element('round').textContent = `Flight ${String(room?.round || 1).padStart(2, '0')}`;
  element('launch').textContent = phase === 'ready' ? 'Launch flight' : 'Fly again';
  const flight = room?.flight;
  if (!flight) return;
  element('fuel').textContent = `${Math.ceil(flight.fuel)}%`;
  element('fuel').dataset.danger = flight.fuel < 20;
  element('fuel-meter').value = flight.fuel;
  element('descent').firstChild.nodeValue = `${Math.round(flight.vy)} `;
  element('descent').dataset.danger = flight.vy > 58;
  element('tilt').textContent = `${Math.round(flight.angle)}°`;
  element('tilt').dataset.danger = Math.abs(flight.angle) > 19;
  const seconds = phase === 'ready' || phase === 'countdown' ? 90 : Math.max(0, Math.ceil((room.deadline - room.clock) / 1000));
  element('clock').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function setConnection(online, label) {
  element('connection').dataset.online = online;
  element('connection').textContent = label;
}

function connect() {
  const url = new URL('ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const connection = new WebSocket(url);
  socket = connection;
  connection.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'welcome') {
      playerId = message.id;
      setConnection(true, 'Live');
      if (inviteCode) requestRoom('join', inviteCode);
      else renderRoom();
      return;
    }
    if (message.type === 'room_error') {
      roomPending = false;
      room = undefined;
      inviteCode = '';
      flightRequested = false;
      releaseAll();
      audio.engines(silent);
      syncRoomUrl('');
      element('lobby-status').textContent = message.message;
      renderRoom();
      return;
    }
    if (message.type !== 'room' || (room && message.seq <= room.seq)) return;
    const previous = room;
    room = message;
    if (!previous) {
      roomPending = false;
      inviteCode = room.code;
      element('room-code').value = room.code;
      element('lobby-status').textContent = '';
      syncRoomUrl(room.code);
      sendFrame();
    }
    roomAt = performance.now();
    if (room.phase !== previous?.phase) phaseAt = previous ? roomAt : roomAt - 10000;
    if (room.round !== previous?.round || room.leader !== previous?.leader || room.phase === 'flying') flightRequested = false;
    if (previous && room.phase === 'countdown' &&
        (previous.phase !== room.phase || previous.countdown !== room.countdown)) audio.cue('countdown');
    if (previous && room.phase !== previous.phase) {
      audio.cue(room.phase);
      if (room.phase !== 'flying') releaseAll();
    }
    if (previous?.flight.fuel >= 20 && room.flight.fuel < 20) audio.cue('fuel');
    if (room.phase === 'flying' && room.active.gear && !previous?.active.gear) audio.cue('gear');
    audio.engines(room.phase === 'flying' ? room.active : silent);
    renderRoom();
  });
  connection.addEventListener('close', () => {
    releaseAll();
    audio.engines(silent);
    playerId = undefined;
    room = undefined;
    roomPending = false;
    flightRequested = false;
    element('lobby-status').textContent = '';
    setConnection(false, 'Reconnecting');
    renderRoom();
    retry = setTimeout(connect, 1300);
  });
}

for (const button of buttons) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    changeInput(event.pointerId, button.dataset.control, true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(end, (event) => changeInput(event.pointerId, button.dataset.control, false));
  }
}
window.addEventListener('keydown', (event) => {
  const control = inputByKey[event.code];
  if (!control || event.ctrlKey || event.metaKey || event.altKey || !owned.has(control) || room?.phase !== 'flying') return;
  if (event.code === 'Space' && event.target.closest?.('.utility')) return;
  event.preventDefault();
  changeInput(event.code, control, true);
});
window.addEventListener('keyup', (event) => {
  if (held.has(event.code)) event.preventDefault();
  changeInput(event.code, inputByKey[event.code], false);
});
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseAll();
});
window.addEventListener('pagehide', () => {
  clearTimeout(retry);
  releaseAll();
});

element('create').addEventListener('click', () => {
  const mode = document.querySelector('input[name="mode"]:checked').value;
  requestRoom('create', undefined, mode, element('crew-name').value);
});
element('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  requestRoom('join', element('room-code').value.trim());
});
element('launch').addEventListener('click', () => {
  unlockAudio();
  flightRequested = true;
  renderRoster();
  sendFrame();
});
element('sound').addEventListener('click', () => {
  if (audio.context) audio.setEnabled(!audio.enabled);
  unlockAudio();
});
element('invite').addEventListener('click', async () => {
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText(location.href);
    element('invite').textContent = 'Invite copied';
  } catch {
    element('invite').textContent = 'Share this page URL';
  }
  copyTimer = setTimeout(() => {
    copyTimer = null;
    if (room) element('invite').textContent = `Copy invite · ${room.code.toUpperCase()}`;
  }, 1700);
});

async function fetchScores() {
  if (room || document.hidden) return;
  try {
    const response = await fetch(new URL('scores', location.href), { cache: 'no-store' });
    if (!response.ok) throw new Error('Scores are unavailable');
    const board = await response.json();
    for (const mode of ['quick', 'crew']) {
      const list = element(`scores-${mode}`);
      list.replaceChildren();
      for (const score of board[mode].slice(0, 5)) {
        const item = document.createElement('li');
        const row = document.createElement('div');
        row.className = 'score-entry';
        const crewName = document.createElement('span');
        const points = document.createElement('strong');
        crewName.textContent = score.name;
        crewName.title = `${score.players} aboard`;
        points.textContent = Math.round(score.score);
        row.append(crewName, points);
        item.append(row);
        list.append(item);
      }
      if (!list.children.length) {
        const empty = document.createElement('li');
        empty.className = 'empty-score';
        empty.textContent = 'No landings yet.';
        list.append(empty);
      }
    }
  } catch {
    for (const mode of ['quick', 'crew']) {
      const list = element(`scores-${mode}`);
      if (list.querySelector('.score-entry')) continue;
      const unavailable = document.createElement('li');
      unavailable.className = 'empty-score';
      unavailable.textContent = 'Scores unavailable.';
      list.replaceChildren(unavailable);
    }
  }
}

setInterval(sendFrame, 56);
setInterval(fetchScores, 12000);
fetchScores();
connect();
requestAnimationFrame(function animate(time) {
  draw(room, time - roomAt, time - phaseAt, time);
  requestAnimationFrame(animate);
});
