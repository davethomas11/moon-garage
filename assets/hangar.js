const W = 960;
const H = 540;
const DEFAULT_GROUND = 454;
const FLAT = { left: 0, right: W, rise: 0, rail_left: 110, rail_right: 850 };

function polygon(ctx, points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function paintBackground(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#11152f');
  sky.addColorStop(0.75, '#303055');
  sky.addColorStop(1, '#5b486b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  let seed = 277;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 125; i++) {
    const x = random() * W;
    const y = random() * 405;
    const r = 0.5 + random() * 1.4;
    ctx.fillStyle = i % 5 ? '#d8d9fb84' : '#fff2cbca';
    ctx.fillRect(x, y, r, r);
  }
  const halo = ctx.createRadialGradient(743, 136, 49, 743, 136, 139);
  halo.addColorStop(0, '#ccabff55');
  halo.addColorStop(1, '#ccabff00');
  ctx.fillStyle = halo;
  ctx.fillRect(600, 0, 290, 282);
  ctx.beginPath();
  ctx.arc(743, 136, 59, 0, Math.PI * 2);
  const moon = ctx.createLinearGradient(705, 86, 791, 187);
  moon.addColorStop(0, '#f8d8c9');
  moon.addColorStop(1, '#9174b6');
  ctx.fillStyle = moon;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (const [x, y, width, height] of [[714, 111, 19, 8], [750, 153, 25, 9], [778, 124, 15, 7], [729, 173, 13, 5]]) {
    ctx.fillStyle = '#523d7950';
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, -0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

}

function drawGround(ctx, ground, terrain) {
  ctx.save();
  ctx.translate(0, ground - 451);
  const deck = 475;
  polygon(ctx, [[0, 445], [98, 344], [153, 386], [219, 323], [336, 424], [437, 377], [549, 445], [632, 386], [715, 433], [856, 314], [960, 408], [960, H], [0, H]], '#333451');
  polygon(ctx, [[0, 435], [91, 414], [166, 449], [280, 417], [425, 458], [567, 423], [712, 443], [824, 394], [960, 432], [960, H], [0, H]], '#202942');
  ctx.fillStyle = '#151e32';
  ctx.fillRect(0, deck, W, H - deck);
  ctx.fillStyle = '#59637b';
  ctx.fillRect(0, deck, W, 3);
  ctx.fillStyle = '#28374d';
  ctx.fillRect(0, deck + 8, W, 18);
  for (let x = 10; x < W; x += 24) {
    polygon(ctx, [[x, 483], [x + 8, 483], [x + 17, 498], [x + 9, 498]], '#51617a');
  }
  for (const x of [14, 927]) {
    ctx.fillStyle = '#303a50';
    ctx.fillRect(x, 299, 19, deck - 299);
    ctx.fillStyle = '#73839b';
    ctx.fillRect(x, 299, 19, 5);
    ctx.fillStyle = '#fb8e83';
    ctx.fillRect(x + 5, 310, 9, 5);
  }
  ctx.fillStyle = '#6b7a99';
  ctx.font = '11px monospace';
  ctx.fillText('LANDING BAY', 34, 522);
  ctx.fillText('SURFACE LEVEL', 829, 522);
  if (terrain.rise) {
    const surface = 464;
    const leftTop = [0, surface - terrain.rise];
    const rightTop = [W, surface - terrain.rise];
    polygon(ctx, [leftTop, [terrain.left, surface], [terrain.left, H], [0, H]], '#544760', '#8e7892');
    polygon(ctx, [rightTop, [terrain.right, surface], [terrain.right, H], [W, H]], '#544760', '#8e7892');
    polygon(ctx, [[0, surface - terrain.rise * 0.74], [terrain.left * 0.76, surface], [terrain.left, H], [0, H]], '#3a384f');
    polygon(ctx, [[W, surface - terrain.rise * 0.74], [W - (W - terrain.right) * 0.76, surface],
      [terrain.right, H], [W, H]], '#3a384f');
  }
  ctx.fillStyle = '#7795a7';
  ctx.fillRect(terrain.rail_left, 477, terrain.rail_right - terrain.rail_left, 2);
  ctx.fillRect(terrain.rail_left, 471, 2, 10);
  ctx.fillRect(terrain.rail_right, 471, 2, 10);
  ctx.restore();
}

function drawAltitudeMarks(ctx, camera, ground) {
  ctx.font = '11px monospace';
  ctx.fillStyle = '#9fb3d18f';
  for (let y = ground - Math.floor((ground - camera) / 100) * 100; y < ground; y += 100) {
    const altitude = Math.round(ground - y);
    if (y > camera + H) break;
    ctx.fillRect(44, y, 16, 1);
    ctx.fillRect(W - 60, y, 16, 1);
    ctx.fillText(`${altitude} m`, 66, y + 3);
  }
}

function drawWind(ctx, wind, time) {
  if (Math.abs(wind) < 1) return;
  const direction = Math.sign(wind);
  const intensity = Math.min(1, Math.abs(wind) / 17);
  const travel = direction * (time * (0.23 + intensity * 0.15));
  ctx.strokeStyle = `rgba(160, 206, 232, ${0.08 + intensity * 0.22})`;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 32; i++) {
    const x = ((i * 337 + travel) % (W + 80) + W + 80) % (W + 80) - 40;
    const y = (i * 137 + 41) % H;
    const length = (9 + i % 25) * (0.7 + intensity);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length * direction, y + 2);
    ctx.stroke();
  }
}

function drawPad(ctx, position, direction, linedUp, moving, time) {
  ctx.save();
  ctx.translate(position, 0);
  const color = linedUp ? '#e0fa9b' : '#89c9f0';
  ctx.strokeStyle = linedUp ? '#e0fa9b77' : '#89c9f050';
  ctx.setLineDash([5, 11]);
  ctx.beginPath();
  ctx.moveTo(-46, 458);
  ctx.lineTo(-46, 259);
  ctx.moveTo(46, 458);
  ctx.lineTo(46, 259);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#2a4253';
  ctx.fillRect(-57, 465, 114, 11);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.fillRect(-55, 462, 110, 4);
  ctx.fillRect(-52, 452, 4, 7);
  ctx.fillRect(48, 452, 4, 7);
  const sign = direction > 0 ? 1 : -1;
  polygon(ctx, [[sign * 68, 464], [sign * 60, 459], [sign * 60, 469]], color);
  if (moving) {
    ctx.globalAlpha = 0.6 + Math.sin(time / 45) * 0.3;
    ctx.fillRect(-30, 470, 7, 3);
    ctx.fillRect(23, 470, 7, 3);
  }
  ctx.restore();
}

function drawShip(ctx, x, y, angle, active, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle * Math.PI / 180);
  ctx.lineWidth = 2;
  const flicker = 4 * Math.sin(time / 29) + 3 * Math.cos(time / 13);
  for (const [engine, mount] of [['left', -24], ['right', 24]]) {
    if (!active[engine]) continue;
    polygon(ctx, [[mount - 7, 13], [mount + 7, 13], [mount, 43 + flicker]], '#ffac74');
    polygon(ctx, [[mount - 4, 14], [mount + 4, 14], [mount, 31 + flicker]], '#fff2bb');
  }
  if (active.boost) {
    polygon(ctx, [[-9, 14], [9, 14], [0, 59 + flicker]], '#daabfc');
    polygon(ctx, [[-4, 15], [4, 15], [0, 42 + flicker]], '#f9e2ff');
  }
  if (active.brake) {
    ctx.strokeStyle = '#8fe3ef';
    ctx.beginPath();
    ctx.ellipse(0, 10, 44 + flicker / 2, 27, 0, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  if (active.gear) {
    polygon(ctx, [[-15, 10], [-11, 10], [-18, 22], [-23, 22]], '#c0cedf', '#8298b5');
    polygon(ctx, [[15, 10], [11, 10], [18, 22], [23, 22]], '#c0cedf', '#8298b5');
  }
  polygon(ctx, [[-15, 1], [-33, 5], [-31, 17], [-20, 17], [-13, 11]], '#555b81', '#9ea6c6');
  polygon(ctx, [[15, 1], [33, 5], [31, 17], [20, 17], [13, 11]], '#555b81', '#9ea6c6');
  polygon(ctx, [[-20, 9], [-17, -7], [-10, -20], [10, -20], [17, -7], [20, 9], [12, 15], [-12, 15]], '#d9b097', '#ffe5c7');
  polygon(ctx, [[-13, -3], [-7, -13], [7, -13], [13, -3], [8, 0], [-9, 0]], '#354e79', '#b8d8ee');
  ctx.fillStyle = '#edf4a1';
  ctx.fillRect(-3, 7, 6, 3);
  ctx.restore();
}

function glow(ctx, x, y, radius, hot, warm) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, hot);
  gradient.addColorStop(0.32, warm);
  gradient.addColorStop(1, '#ff462a00');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function crashExplosion(ctx, x, y, elapsed, deck) {
  const seconds = elapsed / 1000;
  if (seconds < 0 || seconds > 3.7) return;
  ctx.save();
  for (let i = 0; i < 12; i++) {
    const t = Math.max(0, seconds - i * 0.035);
    const rise = (30 + (i % 5) * 16) * t;
    const drift = Math.sin(i * 7.8) * (34 + 40 * t);
    const radius = 22 + i * 2 + t * 23;
    ctx.globalAlpha = Math.max(0, 0.54 - t * 0.15);
    glow(ctx, x + drift, y - rise, radius, '#5f415e', '#392f51cc');
  }
  if (seconds < 0.85) {
    ctx.globalAlpha = (1 - seconds / 0.85) * 0.94;
    glow(ctx, x, y, 55 + 135 * seconds, '#fff7c8', '#ff7c36');
  }
  if (seconds < 0.95) {
    ctx.strokeStyle = '#ffd79d';
    ctx.globalAlpha = (1 - seconds / 0.95) * 0.8;
    ctx.lineWidth = 4 - seconds * 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + seconds * 218, 7 + seconds * 89, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const angle = i * 2.39996;
    const speed = 80 + ((i * 73) % 220);
    const dx = Math.cos(angle) * speed;
    const dy = -Math.abs(Math.sin(angle) * speed) - 30;
    const burn = 0.65 + (i % 7) * 0.23;
    const trail = Math.max(0, seconds - 0.072);
    const py = y + dy * seconds + 117 * seconds * seconds;
    if (seconds > burn || py > deck) continue;
    const px = x + dx * seconds;
    ctx.globalAlpha = 1 - seconds / burn;
    ctx.strokeStyle = ['#fff1ad', '#ff793e', '#f25351'][i % 3];
    ctx.lineWidth = 1.3 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(x + dx * trail, y + dy * trail + 117 * trail * trail);
    ctx.lineTo(px, py);
    ctx.stroke();
    if (i % 5 === 0) {
      ctx.fillStyle = '#e8bead';
      ctx.fillRect(px, py, 5 + i % 3, 4);
    }
  }
  ctx.restore();
}

function touchdownDust(ctx, x, y, elapsed) {
  ctx.save();
  for (const offset of [0, 540]) {
    const seconds = (elapsed - offset) / 1000;
    if (seconds < 0 || seconds > 0.54) continue;
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? -1 : 1;
      const radius = 1.4 + (i % 3) * 0.9;
      ctx.fillStyle = i % 4 ? '#b4b6c4' : '#fff2b3';
      ctx.globalAlpha = (1 - seconds / 0.54) * (offset ? 0.55 : 0.82);
      ctx.beginPath();
      ctx.arc(x + side * (15 + (28 + i * 6) * seconds),
        y - (13 + i * 3) * seconds + 38 * seconds * seconds, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function fireworks(ctx, elapsed) {
  const colors = ['#d8fa8e', '#f8acfa', '#8eddfc', '#ffc681', '#f989ad'];
  const bursts = [[160, 183, 0], [778, 198, .29], [312, 118, .61], [650, 105, 1.05], [474, 202, 1.4]];
  ctx.save();
  ctx.lineCap = 'round';
  bursts.forEach(([x, y, delay], index) => {
    const t = elapsed / 1000 - delay;
    if (t < 0 || t > 1.8) return;
    ctx.fillStyle = colors[index];
    ctx.strokeStyle = colors[index];
    if (t < 0.42) {
      const position = 460 + (y - 460) * t / 0.42;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(x, position, 4, 23);
      return;
    }
    const age = t - 0.42;
    const distance = 7 + 106 * (1 - Math.exp(-age * 3));
    ctx.globalAlpha = Math.max(0, 1 - age / 1.38);
    for (let i = 0; i < 33; i++) {
      const angle = i * 2.39996;
      const radius = distance * (0.4 + (i % 7) * 0.12);
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius;
      const fall = 36 * age * age;
      ctx.lineWidth = 1 + i % 3;
      ctx.beginPath();
      ctx.moveTo(x + dx * 0.85, y + dy * 0.85 + fall - 4);
      ctx.lineTo(x + dx, y + dy + fall);
      ctx.stroke();
    }
  });
  ctx.restore();
}

export function hangar(canvas) {
  const ctx = canvas.getContext('2d');
  const scenery = document.createElement('canvas');
  scenery.width = W;
  scenery.height = H;
  paintBackground(scenery.getContext('2d'));
  const parked = { x: 385, y: 169, vx: 0, vy: 0, angle: 10, spin: 0 };
  const idle = {};
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let camera = 0;
  let lastTime = 0;
  let flightKey = '';

  return (room, age, phaseAge, time) => {
    const flight = room?.flight ?? parked;
    const ground = room?.ground ?? DEFAULT_GROUND;
    const terrain = room?.terrain ?? FLAT;
    const flying = room?.phase === 'flying';
    const touchdown = room?.phase === 'touchdown';
    const pad = room?.pad ?? 600;
    const motion = flying || touchdown ? Math.min(age / 1000, 0.08) : 0;
    const x = flight.x + flight.vx * motion;
    const y = Math.min(ground, flight.y + flight.vy * motion) - 11;
    const active = flying ? room.active : idle;
    const key = room ? `${room.code}/${room.round}/${ground}` : '';
    const target = room ? Math.min(Math.max(0, ground - 408), Math.max(0, y - 218)) : 0;
    if (flightKey !== key || reducedMotion.matches) {
      camera = target;
      flightKey = key;
    } else {
      camera += (target - camera) * (1 - Math.exp(-Math.min(80, time - lastTime) / 105));
    }
    lastTime = time;

    ctx.drawImage(scenery, 0, 0);
    if (!reducedMotion.matches && flying) drawWind(ctx, room.wind, time);
    ctx.save();
    ctx.translate(0, -camera);
    drawGround(ctx, ground, terrain);
    if (room) drawAltitudeMarks(ctx, camera, ground);
    ctx.save();
    ctx.translate(0, ground - 451);
    const moving = active.pad || active.pad_left !== active.pad_right;
    drawPad(ctx, pad, room?.pad_dir ?? -1, Math.abs(x - pad) <= 46, moving, time);
    ctx.restore();

    if (room?.phase === 'crashed') {
      if (!reducedMotion.matches) crashExplosion(ctx, x, y, phaseAge, ground + 24);
    } else {
      if (touchdown && !reducedMotion.matches) touchdownDust(ctx, x, ground + 13, phaseAge);
      const gearDown = touchdown || room?.phase === 'landed' || (flying && room.mode === 'quick' && ground - flight.y < 60);
      drawShip(ctx, x, y, flight.angle + (flying ? flight.spin * motion : 0),
        gearDown ? { ...active, gear: 1 } : active, time);
    }
    ctx.restore();
    if (flying && ground - camera > H - 26) {
      polygon(ctx, [[pad - 7, H - 25], [pad + 7, H - 25], [pad, H - 16]], '#89c9f0');
      ctx.fillStyle = '#b4d9ed';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('LANDING PAD', pad, H - 31);
      ctx.textAlign = 'start';
    }
    if (room?.phase === 'landed' && !reducedMotion.matches) fireworks(ctx, phaseAge);
  };
}
