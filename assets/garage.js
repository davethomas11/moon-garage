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
let conditionsSignature = '';
let conditionsDirty = false;
let conditionsPending = false;
const terrainNames = { flat: 'Flat runway', ridge: 'Ridges', crater: 'Crater' };
const weatherNames = { off: 'Calm', crosswind: 'Crosswind', gusts: 'Gusts' };
const meters = (distance) => `${Math.round(distance).toLocaleString()} m`;
let inviteCode = new URL(location.href).searchParams.get('room') ?? '';
let roomPending = false;
let directorySignature = '';
let directoryTime = 0;
let scoreboardMode = 'quick';
let latestScores;
let profilePending = false;
let chatPending = false;
let chatSeq = -1;
const chatRows = new Map();
const nameStorage = 'moon-garage-display-name';
function rememberName(name) {
  try {
    localStorage.setItem(nameStorage, name);
  } catch {
    // The name still applies to this connection.
  }
}
try {
  element('display-name').value = localStorage.getItem(nameStorage) ?? '';
} catch {
  // The room still works when the browser disables local storage.
}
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

function crewName(id) {
  return id ? room?.names?.[id] || `Pilot ${id.slice(0, 4)}` : '';
}

function renderNamedRoster(crew) {
  const roster = element('room-roster');
  roster.replaceChildren();
  crew.forEach((id, index) => {
    const item = document.createElement('li');
    const name = document.createElement('bdi');
    const seat = document.createElement('small');
    name.textContent = crewName(id);
    const leader = id === room.leader;
    item.dataset.leader = leader;
    seat.textContent = `#${index + 1}${leader ? ' · lead' : ''}`;
    item.append(name, seat);
    roster.append(item);
  });
}

function renderRoster() {
  const crew = room?.crew ?? [];
  const seatIndex = playerId ? crew.indexOf(playerId) : -1;
  const count = crew.length;
  const capacity = room?.capacity ?? 4;
  const mode = room?.mode ?? 'quick';
  const signature = JSON.stringify([playerId, crew, mode, room?.leader, room?.names]);
  if (signature !== rosterSignature) {
    rosterSignature = signature;
    const nextOwned = new Set();
    element('flight-mode').textContent = mode === 'crew' ? 'Full Crew' : 'Quick Flight';
    buttons.forEach((button) => {
      const owner = room?.owners[button.dataset.control];
      button.hidden = button.dataset.mode !== undefined && button.dataset.mode !== mode;
      const mine = owner !== undefined && owner === seatIndex;
      if (mine) nextOwned.add(button.dataset.control);
      button.dataset.owned = mine;
      const name = owner === undefined ? '' : crewName(crew[owner]);
      const label = owner === undefined ? '' : mine ? 'Yours' : `${name} · #${owner + 1}`;
      const ownerLabel = button.querySelector('.owner');
      ownerLabel.textContent = label;
      ownerLabel.title = label;
    });
    if ([...held.values()].some((control) => !nextOwned.has(control))) releaseAll();
    owned = nextOwned;
    renderNamedRoster(crew);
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
    const leader = leaderIndex >= 0 ? leaderIndex === seatIndex ? ' · You lead' : ` · ${crewName(crew[leaderIndex])} leads` : '';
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
  element('launch').disabled = !canStart || !isLeader || flightRequested || conditionsDirty || conditionsPending || socket?.readyState !== WebSocket.OPEN;
  element('leader-wait').hidden = !canStart || isLeader;
}

function syncRoomUrl(code) {
  const url = new URL(location.href);
  if (code) {
    url.searchParams.set('room', code);
    url.hash = '';
  } else {
    url.searchParams.delete('room');
  }
  history.replaceState(null, '', url);
}

function requestRoom(kind, code, mode, name, listed) {
  if (socket?.readyState !== WebSocket.OPEN || !playerId || roomPending) return;
  roomPending = true;
  element('lobby-status').textContent = kind === 'create' ? 'Creating room…' : 'Joining room…';
  socket.send(JSON.stringify({ kind, code, mode, name, listed, username: element('display-name').value }));
  renderRoom();
}

function draftConditions() {
  return {
    height: Number(element('drop-height').value),
    terrain: element('terrain').value,
    weather: element('weather').value,
  };
}

function renderConditions() {
  const available = ['ready', 'landed', 'crashed'].includes(room?.phase);
  element('conditions').hidden = !available;
  if (!available) return;
  const settings = room.settings;
  const signature = JSON.stringify([room.code, playerId, room.leader, settings]);
  if (signature !== conditionsSignature) {
    conditionsSignature = signature;
    conditionsDirty = false;
    conditionsPending = false;
    element('drop-height').value = settings.height;
    element('terrain').value = settings.terrain;
    element('weather').value = settings.weather;
    element('conditions-note').textContent = room.leader === playerId ? '' : 'The room leader sets the conditions.';
  }
  const draft = draftConditions();
  const editable = room.leader === playerId && !conditionsPending && !flightRequested;
  for (const id of ['drop-height', 'terrain', 'weather']) element(id).disabled = !editable;
  element('apply-conditions').disabled = !editable || !conditionsDirty;
  element('height-value').textContent = meters(draft.height);
  const terrainBonus = Number(element('terrain').selectedOptions[0].dataset.bonus);
  const weatherBonus = Number(element('weather').selectedOptions[0].dataset.bonus);
  const bonus = (draft.height - 360) * 0.5 + terrainBonus + weatherBonus;
  element('condition-bonus').textContent = `+${Math.round(bonus)} points`;
}

function renderComms() {
  const connected = Boolean(room && socket?.readyState === WebSocket.OPEN);
  element('comms').hidden = !room;
  element('flight-layout').dataset.room = Boolean(room);
  element('room-display-name').disabled = !connected || profilePending;
  element('save-display-name').disabled = !connected || profilePending;
  element('chat-input').disabled = !connected;
  element('chat-input').readOnly = chatPending;
  element('chat-send').disabled = !connected || chatPending || !element('chat-input').value.trim();
}

function resetChat() {
  chatSeq = -1;
  chatPending = false;
  profilePending = false;
  chatRows.clear();
  element('chat-messages').replaceChildren();
  element('chat-empty').hidden = false;
  element('chat-status').textContent = '';
}

function pollChat() {
  if (room && socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 2048) {
    socket.send(JSON.stringify({ kind: 'chat_history', since: chatSeq }));
  }
}

function showChat(packet) {
  if (!room || packet.seq === chatSeq) return;
  if (packet.seq < chatSeq) {
    chatRows.clear();
    element('chat-messages').replaceChildren();
  }
  chatSeq = packet.seq;
  const log = element('chat-log');
  const follow = log.scrollHeight - log.scrollTop - log.clientHeight < 28;
  const messages = element('chat-messages');
  const ids = new Set(packet.messages.map((entry) => entry.seq));
  const people = new Map();
  for (const entry of packet.messages) {
    if (!people.has(entry.name)) people.set(entry.name, new Set());
    people.get(entry.name).add(entry.sender);
  }
  for (const [id, row] of chatRows) {
    if (!ids.has(id)) {
      row.remove();
      chatRows.delete(id);
    }
  }
  for (const entry of packet.messages) {
    let row = chatRows.get(entry.seq);
    if (!row) {
      row = document.createElement('li');
      row.dataset.you = entry.sender === playerId;
      const name = document.createElement('bdi');
      const body = document.createElement('p');
      body.dir = 'auto';
      body.textContent = entry.text;
      row.append(name, body);
      messages.append(row);
      chatRows.set(entry.seq, row);
    }
    const label = people.get(entry.name).size > 1 ? `${entry.name} · ${entry.sender.slice(0, 4)}` : entry.name;
    if (row.firstChild.textContent !== label) row.firstChild.textContent = label;
  }
  element('chat-empty').hidden = packet.messages.length > 0;
  if (follow) log.scrollTop = log.scrollHeight;
}

function renderRoom() {
  element('title-view').hidden = Boolean(room);
  element('flight-deck').dataset.preview = !room;
  element('title-hero').hidden = Boolean(room);
  for (const id of ['telemetry', 'cockpit', 'help', 'invite', 'leave']) element(id).hidden = !room;
  element('create').disabled = !playerId || roomPending;
  element('join').disabled = !playerId || roomPending;
  if (room && !copyTimer) element('invite').textContent = `Copy invite · ${room.code.toUpperCase()}`;
  renderConditions();
  renderComms();
  renderRoster();
  const phase = room?.phase ?? 'ready';
  const mission = element('mission');
  mission.hidden = !room || phase === 'flying' || phase === 'touchdown';
  mission.dataset.phase = phase;
  audio.setMusic(['countdown', 'flying', 'touchdown'].includes(phase) ? 'flight' : 'title');
  const fullCrew = room?.mode === 'crew';
  element('gear-readout').hidden = !fullCrew;
  const gearDown = Boolean(room?.active.gear || phase === 'touchdown' || phase === 'landed');
  element('gear-status').textContent = gearDown ? 'Down' : 'Up';
  element('gear-status').dataset.danger = phase === 'flying' && !gearDown && room.ground - room.flight.y <= 95;
  const [title, description] = phase === 'landed' ? ['Touchdown!', room.reason]
    : phase === 'crashed' ? ['Well, that happened.', room.reason]
    : phase === 'countdown' ? [String(room.countdown), 'Flight starts on go.']
    : ['Ready for descent?', fullCrew ? 'Line up, brake, and hold the gear down at touchdown.'
      : 'Line up over the pad. Brake before touchdown.'];
  const result = phase === 'landed' ? room.result : null;
  const score = element('flight-score');
  const bonus = element('flight-bonus');
  const pilots = element('flight-crew');
  element('flight-record').hidden = !result?.record;
  score.hidden = !result;
  bonus.hidden = !result || !(result.bonus || result.crew_bonus);
  pilots.hidden = !result?.crew?.length;
  if (result) {
    score.textContent = `${Math.round(result.score).toLocaleString()} points · Room best ${Math.round(room.best).toLocaleString()}`;
    bonus.textContent = [
      result.crew_bonus ? `Crew +${result.crew_bonus}` : '',
      result.bonus ? `Conditions +${Math.round(result.bonus)}` : '',
    ].filter(Boolean).join(' · ');
    pilots.textContent = result.crew?.join(' · ') ?? '';
  }
  element('mission-title').textContent = title;
  element('mission-copy').textContent = description;
  element('round').textContent = `Flight ${String(room?.round || 1).padStart(2, '0')}`;
  element('launch').textContent = phase === 'ready' ? 'Launch flight' : 'Fly again';
  const flight = room?.flight;
  if (!flight) return;
  element('altitude').textContent = meters(Math.max(0, room.ground - flight.y));
  const wind = Math.round(room.wind);
  element('wind').textContent = wind === 0 ? 'Calm' : `${wind < 0 ? '←' : '→'} ${Math.abs(wind)}`;
  element('wind').title = weatherNames[room.settings.weather];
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
    if (message.type === 'profile') {
      profilePending = false;
      const custom = message.custom ? message.name : '';
      element('display-name').value = custom;
      element('room-display-name').value = custom;
      element('room-display-name').placeholder = message.name;
      rememberName(custom);
      renderComms();
      return;
    }
    if (message.type === 'chat') {
      showChat(message);
      return;
    }
    if (message.type === 'chat_ack' || message.type === 'chat_error') {
      chatPending = false;
      if (message.type === 'chat_ack') element('chat-input').value = '';
      element('chat-status').textContent = message.message ?? '';
      renderComms();
      return;
    }
    if (message.type === 'settings_error') {
      conditionsPending = false;
      element('conditions-note').textContent = message.message;
      renderRoom();
      return;
    }
    if (message.type === 'room_error') {
      roomPending = false;
      room = undefined;
      resetChat();
      conditionsSignature = '';
      conditionsDirty = false;
      conditionsPending = false;
      inviteCode = '';
      flightRequested = false;
      releaseAll();
      audio.engines(silent);
      syncRoomUrl('');
      element('lobby-status').textContent = message.message;
      renderRoom();
      fetchRooms();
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
      pollChat();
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
    resetChat();
    conditionsSignature = '';
    conditionsDirty = false;
    conditionsPending = false;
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
const editsText = (node) => node instanceof Element && node.closest('input, textarea, select, [contenteditable]');
window.addEventListener('focusin', (event) => {
  if (editsText(event.target)) releaseAll();
});
window.addEventListener('keydown', (event) => {
  if (editsText(event.target)) return;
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

element('display-name').addEventListener('input', (event) => rememberName(event.target.value));
element('create').addEventListener('click', () => {
  const mode = document.querySelector('input[name="mode"]:checked').value;
  requestRoom('create', undefined, mode, element('crew-name').value, element('list-room').checked);
});
element('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  requestRoom('join', element('room-code').value.trim());
});
element('profile-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (element('save-display-name').disabled) return;
  profilePending = true;
  socket.send(JSON.stringify({ kind: 'profile', username: element('room-display-name').value }));
  renderComms();
});
element('chat-input').addEventListener('input', renderComms);
element('chat-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (element('chat-send').disabled) return;
  chatPending = true;
  element('chat-status').textContent = '';
  socket.send(JSON.stringify({ kind: 'chat', text: element('chat-input').value }));
  renderComms();
});
element('conditions').addEventListener('input', () => {
  const draft = draftConditions();
  conditionsDirty = Object.keys(draft).some((key) => draft[key] !== room.settings[key]);
  element('conditions-note').textContent = conditionsDirty ? 'Apply changes before launch.' : '';
  renderRoom();
});
element('conditions').addEventListener('submit', (event) => {
  event.preventDefault();
  if (element('apply-conditions').disabled || socket?.readyState !== WebSocket.OPEN) return;
  conditionsPending = true;
  element('conditions-note').textContent = 'Applying conditions…';
  socket.send(JSON.stringify({ kind: 'settings', ...draftConditions() }));
  renderRoom();
});
element('launch').addEventListener('click', () => {
  unlockAudio();
  flightRequested = true;
  renderRoom();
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

function pilotChips(names) {
  const row = document.createElement('span');
  row.className = 'pilot-chips';
  for (const pilot of names) {
    const chip = document.createElement('bdi');
    chip.textContent = pilot;
    row.append(chip);
  }
  return row;
}

function renderDirectory(board) {
  if (board.now < directoryTime) return;
  directoryTime = board.now;
  const list = element('rooms-list');
  const status = element('rooms-status');
  const rooms = board.rooms.filter((entry) => entry.expires > board.now).map((entry) => {
    const inactive = board.now - entry.seen > 9000;
    return {
      code: entry.code,
      name: entry.name,
      mode: entry.mode === 'crew' ? 'Full Crew' : 'Quick Flight',
      players: inactive ? 0 : entry.players,
      crew: inactive ? [] : (entry.crew ?? []),
      capacity: entry.capacity,
      flying: !inactive && ['countdown', 'flying', 'touchdown'].includes(entry.phase),
    };
  });
  rooms.sort((a, b) => Number(Boolean(b.players)) - Number(Boolean(a.players))
    || a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
  const signature = JSON.stringify(rooms);
  if (signature === directorySignature && status.textContent !== 'Rooms unavailable.') return;
  directorySignature = signature;
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.code : undefined;
  list.replaceChildren();
  status.hidden = rooms.length > 0;
  status.textContent = 'No listed rooms yet.';
  for (const { code, name: roomName, mode, players, crew, capacity, flying } of rooms) {
    const item = document.createElement('li');
    const info = document.createElement('div');
    const name = document.createElement('bdi');
    const details = document.createElement('small');
    const join = document.createElement('a');
    const invite = new URL(location.href);
    invite.searchParams.set('room', code);
    invite.hash = '';
    name.textContent = roomName;
    details.textContent = `${mode} · ${players}/${capacity} · ${flying ? 'In flight' : 'Ready'}`;
    join.className = 'utility';
    join.href = invite.href;
    join.textContent = players >= capacity ? 'Spectate' : 'Join';
    join.dataset.code = code;
    join.setAttribute('aria-label', `${join.textContent} ${roomName}`);
    info.append(name, details);
    if (crew.length) info.append(pilotChips(crew));
    item.append(info, join);
    list.append(item);
    if (code === focused) join.focus({ preventScroll: true });
  }
}

async function fetchRooms() {
  if (room || document.hidden) return;
  try {
    const response = await fetch(new URL('rooms', location.href), { cache: 'no-store' });
    if (!response.ok) throw new Error('Rooms are unavailable');
    const board = await response.json();
    if (!room) renderDirectory(board);
  } catch {
    if (!element('rooms-list').children.length) element('rooms-status').textContent = 'Rooms unavailable.';
  }
}

function showScoreMode(mode) {
  scoreboardMode = mode;
  for (const name of ['quick', 'crew']) {
    element(`score-tab-${name}`).setAttribute('aria-pressed', name === mode);
    element(`scores-${name}`).hidden = name !== mode;
  }
  const best = latestScores?.[mode]?.[0];
  const target = element('score-target');
  if (best) {
    const modeLabel = mode === 'crew' ? 'Full Crew' : 'Quick Flight';
    target.textContent = `Beat ${Math.round(best.score).toLocaleString()} in ${modeLabel}`;
  } else {
    target.textContent = latestScores ? 'Claim the first landing' : 'See the leaderboard';
  }
}

function renderRankedScores(mode, scores) {
  const list = element(`scores-${mode}`);
  list.replaceChildren();
  scores.slice(0, 5).forEach((score, rank) => {
    const item = document.createElement('li');
    item.className = 'score-entry';
    const medal = document.createElement('span');
    medal.className = 'score-rank';
    medal.textContent = rank + 1;
    medal.setAttribute('aria-label', `Rank ${rank + 1}`);
    const info = document.createElement('div');
    const crewName = document.createElement('bdi');
    crewName.className = 'score-name';
    crewName.textContent = score.name;
    const details = document.createElement('small');
    details.textContent = [
      `${score.players} ${score.players === 1 ? 'pilot' : 'pilots'}`,
      score.height ? meters(score.height) : '',
      terrainNames[score.terrain],
      weatherNames[score.weather],
    ].filter(Boolean).join(' · ');
    info.append(crewName, details);
    if (score.crew?.length) info.append(pilotChips(score.crew));
    const points = document.createElement('strong');
    points.className = 'score-points';
    points.textContent = Math.round(score.score).toLocaleString();
    item.append(medal, info, points);
    list.append(item);
  });
  if (list.children.length) return;
  const empty = document.createElement('li');
  empty.className = 'empty-score';
  empty.textContent = 'The first touchdown takes the lead.';
  list.append(empty);
}

async function fetchScores() {
  if (room || document.hidden) return;
  try {
    const response = await fetch(new URL('scores', location.href), { cache: 'no-store' });
    if (!response.ok) throw new Error('Scores are unavailable');
    const board = await response.json();
    if (room) return;
    latestScores = board;
    for (const mode of ['quick', 'crew']) renderRankedScores(mode, board[mode]);
    showScoreMode(scoreboardMode);
  } catch {
    if (latestScores) return;
    for (const mode of ['quick', 'crew']) {
      const unavailable = document.createElement('li');
      unavailable.className = 'empty-score';
      unavailable.textContent = 'Scores unavailable.';
      element(`scores-${mode}`).replaceChildren(unavailable);
    }
  }
}

for (const mode of ['quick', 'crew']) {
  element(`score-tab-${mode}`).addEventListener('click', () => showScoreMode(mode));
}
setInterval(sendFrame, 56);
setInterval(pollChat, 800);
setInterval(fetchScores, 12000);
setInterval(fetchRooms, 5000);
fetchScores();
fetchRooms();
connect();
requestAnimationFrame(function animate(time) {
  draw(room, time - roomAt, time - phaseAt, time);
  requestAnimationFrame(animate);
});
