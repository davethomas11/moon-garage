const W = 960;
const H = 540;
const DECK = 475;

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

  polygon(ctx, [[0, 445], [98, 344], [153, 386], [219, 323], [336, 424], [437, 377], [549, 445], [632, 386], [715, 433], [856, 314], [960, 408], [960, H], [0, H]], '#333451');
  polygon(ctx, [[0, 435], [91, 414], [166, 449], [280, 417], [425, 458], [567, 423], [712, 443], [824, 394], [960, 432], [960, H], [0, H]], '#202942');
  ctx.fillStyle = '#151e32';
  ctx.fillRect(0, DECK, W, H - DECK);
  ctx.fillStyle = '#59637b';
  ctx.fillRect(0, DECK, W, 3);
  ctx.fillStyle = '#28374d';
  ctx.fillRect(0, DECK + 8, W, 18);
  for (let x = 10; x < W; x += 24) {
    polygon(ctx, [[x, 483], [x + 8, 483], [x + 17, 498], [x + 9, 498]], '#51617a');
  }
  for (const x of [14, 927]) {
    ctx.fillStyle = '#303a50';
    ctx.fillRect(x, 299, 19, DECK - 299);
    ctx.fillStyle = '#73839b';
    ctx.fillRect(x, 299, 19, 5);
    ctx.fillStyle = '#fb8e83';
    ctx.fillRect(x + 5, 310, 9, 5);
  }
  ctx.fillStyle = '#6b7a99';
  ctx.font = '11px monospace';
  ctx.fillText('LANDING BAY', 34, 522);
  ctx.fillText('SURFACE LEVEL', 829, 522);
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

export function hangar(canvas) {
  const ctx = canvas.getContext('2d');
  const scenery = document.createElement('canvas');
  scenery.width = W;
  scenery.height = H;
  paintBackground(scenery.getContext('2d'));
  const parked = { x: 385, y: 122, vx: 0, vy: 0, angle: 10, spin: 0 };
  const idle = {};

  return (room, age, time) => {
    const flight = room?.flight ?? parked;
    const flying = room?.phase === 'flying';
    const pad = room?.pad ?? 600;
    const motion = flying ? Math.min(age / 1000, 0.08) : 0;
    const x = flight.x + flight.vx * motion;
    const y = Math.min(451, flight.y + flight.vy * motion);
    const active = flying ? room.active : idle;
    ctx.drawImage(scenery, 0, 0);
    const moving = active.pad || active.pad_left !== active.pad_right;
    drawPad(ctx, pad, room?.pad_dir ?? -1, Math.abs(x - pad) <= 46, moving, time);
    if (room?.phase === 'crashed') {
      const fade = Math.max(0, 1 - age / 900);
      for (let i = 0; i < 13; i++) {
        const direction = i * 2.4;
        const distance = 12 + (1 - fade) * (22 + i * 4);
        ctx.fillStyle = i % 2 ? '#ffd798' : '#ff7668';
        ctx.globalAlpha = fade;
        ctx.fillRect(x + Math.cos(direction) * distance, y + Math.sin(direction) * distance, 5, 5);
      }
      ctx.globalAlpha = 1;
    } else {
      const shipControls = room?.phase === 'landed' && room.mode === 'crew' ? { gear: 1 } : active;
      drawShip(ctx, x, y, flight.angle + flight.spin * motion, shipControls, time);
    }
  };
}
