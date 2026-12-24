// Draws one delivery as a broadcast-style scene, viewed from behind the bowler. Pure: (ctx, ball, seconds).
export const W = 640;
export const H = 400;
export const DURATION = 1.9; // must finish before the next ball (at least 2 s apart)
const HIT = 0.8; // seconds at which the ball reaches the batter

const clamp = (v) => Math.max(0, Math.min(1, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const at = (from, to, p) => [lerp(from[0], to[0], p), lerp(from[1], to[1], p)];
const depth = (y) => 1.4 * (0.62 + Math.max(0, y - 150) / 460); // nearer is bigger
const STRIKER = [300, 204];
const RUNNER = [378, 338];

export function outcomeOf(b) {
  if (!b) return { kind: 'idle', big: '', small: '', color: '#fff' };
  if (b.wicket) return { kind: 'wicket', big: 'OUT!', small: String(b.wicketKind).toUpperCase(), color: '#ff5252' };
  if (b.extraType === 'wide') return { kind: 'wide', big: `+${b.totalRuns}`, small: 'WIDE', color: '#c9a3ff' };
  if (b.extraType === 'noball') return { kind: 'noball', big: `+${b.totalRuns}`, small: 'NO BALL', color: '#ff8a65' };
  if (b.extraType === 'bye') return { kind: 'bye', big: `+${b.totalRuns}`, small: b.totalRuns > 1 ? 'BYES' : 'BYE', color: '#80deea' };
  if (b.runs === 6) return { kind: 'six', big: '+6', small: 'SIX!', color: '#ffd54f' };
  if (b.runs === 4) return { kind: 'four', big: '+4', small: 'FOUR!', color: '#69f0ae' };
  if (b.runs > 0) return { kind: 'run', big: `+${b.runs}`, small: b.runs === 1 ? '1 RUN' : `${b.runs} RUNS`, color: '#fff' };
  return { kind: 'dot', big: '0', small: 'DOT BALL', color: '#cfd8dc' };
}

function line(c, pts, width, color) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(...pts[0]); pts.slice(1).forEach((p) => c.lineTo(...p)); c.stroke();
}
function dot(c, x, y, r, color) { c.fillStyle = color; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); c.fill(); }
function oval(c, x, y, rx, ry, color) { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }

/** A player standing with feet at (x, y). arms: list of hand positions relative to the shoulders. */
function player(c, x, y, { shirt, pants = '#f4f4f0', cap = shirt, stride = 0, arms = [[-9, 16], [9, 16]], bat = null, pads = false, lean = 0 }) {
  const k = depth(y);
  oval(c, x, y + 1, 15 * k, 4 * k, 'rgba(0,0,0,.28)');
  c.save(); c.translate(x, y); c.scale(k, k);
  const swing = Math.sin(stride) * 10;
  line(c, [[lean, -26], [-6 + swing, -1 - Math.max(0, swing) / 2]], 7, pants);
  line(c, [[lean, -26], [6 - swing, -1 - Math.max(0, -swing) / 2]], 7, pants);
  if (pads) { line(c, [[-4 + swing * 0.6, -13], [-6 + swing, -2]], 9, '#fff'); line(c, [[4 - swing * 0.6, -13], [6 - swing, -2]], 9, '#fff'); }
  line(c, [[lean, -28], [lean * 1.6, -46]], 15, shirt);
  const sx = lean * 1.6; const sy = -44;
  arms.forEach(([hx, hy], i) => line(c, [[sx + (i ? 5 : -5), sy], [sx + hx, sy + hy]], 4.5, '#c98b5f'));
  if (bat !== null) {
    const hand = [sx + arms[0][0], sy + arms[0][1]];
    line(c, [hand, [hand[0] + Math.cos(bat) * 28, hand[1] + Math.sin(bat) * 28]], 6, '#e3b673');
  }
  dot(c, sx, -55, 7.5, '#c98b5f');
  c.fillStyle = cap; c.beginPath(); c.arc(sx, -57, 8, Math.PI, 0); c.fill();
  c.restore();
}

function stumps(c, x, y, scatter = 0) {
  const k = depth(y);
  for (let i = -1; i <= 1; i++) {
    const lean = scatter * (i === 0 ? 1.1 : i * 0.9);
    line(c, [[x + i * 6 * k, y], [x + i * 6 * k + Math.sin(lean) * 24 * k, y - Math.cos(lean) * 24 * k]], 3 * k, '#ffe0a3');
  }
  [-1, 1].forEach((i) => {
    const bx = x + i * (3 + scatter * 26) * k; const by = y - (24 + Math.sin(scatter * Math.PI * 0.8) * 34) * k;
    line(c, [[bx - 3 * k, by], [bx + 3 * k, by - scatter * 5 * i]], 2.5 * k, scatter ? '#ff5252' : '#fff3d0');
  });
}

function stadium(c, t, o) {
  const sky = c.createLinearGradient(0, 0, 0, 140);
  sky.addColorStop(0, '#07101f'); sky.addColorStop(1, '#1b3350');
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  c.fillStyle = '#152536'; c.fillRect(0, 48, W, 92);
  const cheering = (o.kind === 'six' || o.kind === 'four' || o.kind === 'wicket') && t > HIT + 0.45;
  const colors = ['#e8b04b', '#5fa8d3', '#e76f51', '#d9d9d9', '#81b29a'];
  for (let row = 0; row < 6; row++) {
    for (let i = 0; i < 58; i++) {
      const x = i * 11.4 + (row % 2) * 5;
      const jump = cheering ? Math.abs(Math.sin(t * 14 + i * 1.7 + row)) * 6 : 0;
      dot(c, x, 62 + row * 13 - jump, 3.2, colors[(i * 7 + row * 3) % 5]);
      if (cheering && (i + row) % 5 === 0) line(c, [[x - 4, 58 + row * 13 - jump], [x, 62 + row * 13 - jump], [x + 4, 58 + row * 13 - jump]], 1.2, '#fff');
    }
  }
  [70, 570].forEach((x) => {
    line(c, [[x, 140], [x, 26]], 4, '#56687a');
    const glow = c.createRadialGradient(x, 22, 0, x, 22, 55);
    glow.addColorStop(0, 'rgba(255,250,220,.85)'); glow.addColorStop(1, 'rgba(255,250,220,0)');
    dot(c, x, 22, 55, glow); c.fillStyle = '#fffbe6'; c.fillRect(x - 17, 15, 34, 13);
  });
  oval(c, 320, 350, 470, 225, o.kind === 'four' && t > HIT + 0.65 && Math.sin(t * 25) > -0.3 ? '#ffe45c' : '#f2f2f2');
  oval(c, 320, 353, 462, 219, '#2f8a3f');
  c.save(); c.beginPath(); c.ellipse(320, 353, 462, 219, 0, 0, Math.PI * 2); c.clip();
  c.fillStyle = 'rgba(255,255,255,.06)';
  for (let y = 134; y < H; y += 44) c.fillRect(0, y, W, 22);
  c.restore();
  c.fillStyle = '#d7b27a'; c.beginPath(); c.moveTo(282, 172); c.lineTo(358, 172); c.lineTo(436, 400); c.lineTo(204, 400); c.fill();
  line(c, [[274, 207], [366, 207]], 2.5, '#fff'); line(c, [[228, 340], [412, 340]], 3.5, o.kind === 'noball' && t > 0.45 && Math.sin(t * 22) > -0.2 ? '#ff3d3d' : '#fff');
  const wideOn = o.kind === 'wide' && t > HIT - 0.1;
  c.setLineDash([6, 5]);
  line(c, [[262, 207], [252, 178]], wideOn ? 5 : 2, wideOn ? '#c9a3ff' : 'rgba(255,255,255,.55)');
  line(c, [[378, 207], [386, 178]], 2, 'rgba(255,255,255,.55)');
  c.setLineDash([]);
}

function umpire(c, t, o) {
  const on = t > HIT + 0.45;
  let arms = [[-9, 16], [9, 16]];
  if (on && o.kind === 'six') arms = [[-9, -28], [9, -28]];
  if (on && o.kind === 'four') arms = [[-24 + Math.sin(t * 16) * 10, 2], [20 + Math.sin(t * 16) * 10, 2]];
  if (on && o.kind === 'wide') arms = [[-30, -2], [30, -2]];
  if (on && o.kind === 'noball') arms = [[-9, 16], [32, -2]];
  if (on && o.kind === 'wicket') arms = [[-9, 16], [10, -27]];
  if (on && o.kind === 'bye') arms = [[-9, 16], [7, -29]];
  player(c, 206, 318, { shirt: '#232323', pants: '#111', cap: '#fff', arms });
}

/** Where the two batters are, and how many lengths they have completed. */
function running(t, b, o) {
  let n = 0;
  if (o.kind === 'run' || o.kind === 'noball') n = b.runs >= 4 ? 0 : b.runs;
  if (o.kind === 'bye') n = b.extras;
  if (o.kind === 'wide') n = Math.max(0, b.extras - 1);
  if (o.kind === 'wicket' && b.wicketKind === 'run out') n = 1;
  if (!n) return { a: STRIKER, b: RUNNER, done: 0, moving: false };
  const p = span(t, HIT + 0.08, HIT + 1.0) * n;
  const leg = Math.min(n - 1, Math.floor(p)); const f = p - leg;
  const top = [300, 210]; const bottom = [360, 334];
  const [from, to] = leg % 2 === 0 ? [top, bottom] : [bottom, top];
  const [from2, to2] = leg % 2 === 0 ? [[378, 338], [342, 214]] : [[342, 214], [378, 338]];
  return { a: at(from, to, f), b: at(from2, to2, f), done: Math.floor(p + 0.001), moving: p > 0 && p < n };
}

/** Ball position [x, ground y, height]. */
function ballAt(t, b, o) {
  const release = [346, 322];
  if (t < 0.45) return null;
  const wide = o.kind === 'wide';
  const pitchOn = wide ? [272, 242] : [318, 244];
  const arrive = wide ? [248, 204] : [308, 204];
  if (t < 0.64) { const p = span(t, 0.45, 0.64); return [...at(release, pitchOn, p), lerp(62, 0, p * p)]; }
  if (t < HIT) { const p = span(t, 0.64, HIT); return [...at(pitchOn, arrive, p), Math.sin(p * Math.PI * 0.6) * 24]; }
  const fly = (to, secs, high) => { const p = span(t, HIT, HIT + secs); return [...at(arrive, to, p), Math.sin(p * Math.PI) * high + 22 * (1 - p)]; };
  const roll = (to, secs) => { const p = 1 - (1 - span(t, HIT, HIT + secs)) ** 2; return [...at(arrive, to, p), Math.abs(Math.sin(p * 9)) * 9 * (1 - p)]; };
  const side = b.seq % 2 ? 1 : -1;
  if (o.kind === 'six') return fly([320 + side * 185, 122], 0.85, 115);
  if (o.kind === 'four') return roll([320 + side * 268, 190], 0.75);
  if (o.kind === 'run') return roll([320 + side * (120 + b.runs * 35), 215 + (b.seq % 3) * 22], 0.55);
  if (o.kind === 'noball') return b.runs === 6 ? fly([320 + side * 185, 122], 0.85, 115) : b.runs ? roll([320 + side * (b.runs === 4 ? 268 : 150), 195], 0.7) : roll([322, 176], 0.3);
  if (o.kind === 'wide' || o.kind === 'bye') return roll([wide ? 244 : 322, 170], 0.3);
  if (o.kind === 'dot') return roll([side > 0 ? 328 : 272, 226], 0.4);
  if (b.wicketKind === 'bowled') return roll([320, 180], 0.25);
  if (b.wicketKind === 'caught') return fly([478, 206], 0.75, 135);
  if (b.wicketKind === 'lbw') return roll([296, 208], 0.2);
  return t < HIT + 0.45 ? roll([150, 230], 0.45) : [...at([150, 230], [360, 334], span(t, HIT + 0.45, HIT + 0.8)), 20]; // run out throw
}

export function drawScene(c, ball, time) {
  const o = outcomeOf(ball);
  const t = ball ? Math.min(time, DURATION) : 0;
  c.save();
  const jolt = (o.kind === 'six' || o.kind === 'wicket') ? span(t, HIT, HIT + 0.05) * (1 - span(t, HIT + 0.05, HIT + 0.35)) : 0;
  c.translate(Math.sin(t * 95) * 6 * jolt, Math.cos(t * 80) * 4 * jolt);
  stadium(c, t, o);
  const swingsAt = ball && !['wide', 'bye'].includes(o.kind) && !(o.kind === 'wicket' && ['bowled', 'lbw'].includes(ball.wicketKind));
  const big = o.kind === 'six' || o.kind === 'four' || (o.kind === 'wicket' && ball.wicketKind === 'caught');

  // fielders; the catcher jumps with hands up
  const caught = o.kind === 'wicket' && ball.wicketKind === 'caught';
  const up = caught && t > HIT + 0.55;
  player(c, 478, 232 - (up ? Math.sin(span(t, HIT + 0.55, HIT + 0.95) * Math.PI) * 14 : 0), { shirt: '#1565c0', arms: up ? [[-5, -24], [5, -24]] : undefined });
  player(c, 118, 222, { shirt: '#1565c0' });
  player(c, 552, 300, { shirt: '#1565c0' });
  player(c, 320, 172, { shirt: '#1565c0', arms: [[-10, 10], [10, 10]] }); // keeper

  const hitStumps = o.kind === 'wicket' && (ball.wicketKind === 'bowled' ? span(t, HIT + 0.04, HIT + 0.4) : ball.wicketKind === 'run out' ? span(t, HIT + 0.8, HIT + 1.05) : 0);
  stumps(c, 320, 196, ball?.wicketKind === 'bowled' ? hitStumps || 0 : 0);
  umpire(c, t, o);

  const run = ball ? running(t, ball, o) : { a: STRIKER, b: RUNNER, done: 0, moving: false };
  const swing = swingsAt ? span(t, HIT - 0.1, HIT + 0.14) : 0;
  const batArms = run.moving ? [[10, 12], [-8, 14]] : swing > 0 ? [[lerp(-14, 16, swing), lerp(10, big ? -16 : 8, swing)], [lerp(-10, 12, swing), lerp(12, big ? -12 : 12, swing)]] : [[-12, 14], [-6, 16]];
  const batAngle = run.moving ? 1.1 : swing > 0 ? lerp(2.4, o.kind === 'dot' ? 1.4 : big ? -1.9 : -0.3, swing) : 2.0;
  player(c, ...run.a, { shirt: '#e8a21a', cap: '#9a3412', pads: true, bat: batAngle, arms: batArms, stride: run.moving ? t * 24 : 0, lean: swing && !run.moving ? 3 : 0 });

  stumps(c, 320, 342, ball?.wicketKind === 'run out' ? hitStumps || 0 : 0);
  player(c, ...run.b, { shirt: '#e8a21a', cap: '#9a3412', pads: true, bat: 1.3, arms: [[10, 12], [-8, 14]], stride: run.moving ? t * 24 + 2 : 0 });

  // bowler: run-up, leap and follow-through
  const runUp = span(t, 0, 0.45); const follow = span(t, 0.45, 0.8);
  const bx = lerp(lerp(392, 352, runUp), 404, follow);
  const by = lerp(lerp(402, 344, runUp), 372, follow);
  const armAngle = lerp(1.6, -1.7, span(t, 0.22, 0.45)) - follow * 2.4;
  player(c, bx, by, { shirt: '#0d47a1', stride: t < 0.8 ? t * 22 : 0, arms: [[-12, 8], [Math.cos(armAngle) * 20, Math.sin(armAngle) * 22]] });

  if (ball) {
    const pos = ballAt(t, ball, o);
    const held = caught && t > HIT + 0.75;
    if (pos && !held) {
      if (t > HIT && (o.kind === 'six' || o.kind === 'four' || caught)) {
        for (let i = 7; i > 0; i--) {
          const p = ballAt(t - i * 0.035, ball, o);
          if (p && t - i * 0.035 > HIT) dot(c, p[0], p[1] - p[2], 6 - i * 0.6, `rgba(255,235,150,${0.6 - i * 0.07})`);
        }
      }
      oval(c, pos[0], pos[1], 5, 2, 'rgba(0,0,0,.35)');
      const r = 4.5 * depth(pos[1]) + pos[2] / 45;
      dot(c, pos[0], pos[1] - pos[2], r + 1.5, '#fff'); dot(c, pos[0], pos[1] - pos[2], r, '#d32f2f');
    }
    if (swingsAt && t > HIT && t < HIT + 0.1) dot(c, 308, 182, 20, 'rgba(255,255,255,.75)');
    if (o.kind === 'six' && t > HIT + 0.8) {
      for (let k = 0; k < 3; k++) {
        const p = span(t, HIT + 0.8 + k * 0.08, DURATION);
        for (let i = 0; i < 14; i++) dot(c, [150, 320, 500][k] + Math.cos(i * 0.449) * p * 55, 55 + (k % 2) * 18 + Math.sin(i * 0.449) * p * 45, 3 * (1 - p * 0.8), ['#ffd54f', '#ff6e9c', '#64d8ff'][k]);
      }
    }
  }
  c.restore();
  overlay(c, ball, o, t, run);
}

function pill(c, x, y, w, h, color) { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill(); }

function overlay(c, ball, o, t, run) {
  c.textBaseline = 'middle'; c.textAlign = 'left';
  const score = ball?.score ? `${ball.score.team}  ${ball.score.runs}/${ball.score.wickets}  (${ball.score.overs})` : 'Waiting for first ball';
  c.font = '700 22px system-ui, sans-serif';
  pill(c, 10, 8, c.measureText(score).width + 90, 34, 'rgba(0,0,0,.72)');
  pill(c, 16, 13, 58, 24, '#d98a00');
  c.fillStyle = '#111'; c.font = '800 14px system-ui, sans-serif'; c.fillText('DEMO', 25, 26);
  c.fillStyle = '#fff'; c.font = '700 22px system-ui, sans-serif'; c.fillText(score, 84, 26);
  if (!ball) return;
  c.textAlign = 'center';
  // running between the wickets: count each completed run as it happens
  if (run.moving && run.done > 0) {
    pill(c, 74, 232, 84, 60, 'rgba(0,0,0,.6)');
    c.fillStyle = '#fff'; c.font = '900 42px system-ui, sans-serif'; c.fillText(String(run.done), 116, 264);
  }
  const delay = ['run', 'bye'].includes(o.kind) ? HIT + 1.0 : o.kind === 'wicket' ? HIT + 0.8 : HIT + 0.35;
  const p = span(t, delay, delay + 0.2);
  if (!p) return;
  const pop = 1 + Math.sin(p * Math.PI) * 0.35;
  const major = ['six', 'four', 'wicket'].includes(o.kind);
  c.save(); c.translate(major ? 492 : 100, major ? 292 : 262); // clear of the umpire and the ball
  c.scale(p * pop, p * pop);
  const size = major ? 112 : 84;
  c.font = `900 ${size}px system-ui, sans-serif`; c.lineJoin = 'round';
  c.lineWidth = 12; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(o.big, 0, 0);
  c.fillStyle = o.color; c.fillText(o.big, 0, 0);
  c.font = '900 28px system-ui, sans-serif'; c.lineWidth = 8;
  c.strokeText(o.small, 0, size * 0.62); c.fillStyle = '#fff'; c.fillText(o.small, 0, size * 0.62);
  c.restore();
}
