// The opening screen's backdrop: the city's waterfront at dusk in the rain,
// drawn on a 2D canvas so it costs almost nothing before the 3D game loads.
import { rng } from '../../shared/noise.js';

export function startTitleScene(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  let raf = 0;
  let running = true;
  const r = rng(1729);

  // fixed layout in a 1000-wide unit space, scaled to the screen
  const far = [];
  for (let x = -20; x < 1040; ) {
    const w = r.range(18, 46);
    far.push({ x, w, h: r.range(40, 120) });
    x += w + r.range(-4, 3);
  }
  const near = [];
  for (let x = -20; x < 1040; ) {
    const w = r.range(26, 64);
    const h = r.range(50, 190) * (x > 380 && x < 620 ? 1.25 : 1);
    const wins = [];
    for (let wy = 10; wy < h - 8; wy += 13)
      for (let wx = 5; wx < w - 6; wx += 10) if (r.chance(0.42)) wins.push([wx, wy, r.chance(0.2)]);
    near.push({ x, w, h, wins, tank: r.chance(0.5), ant: r.chance(0.25) });
    x += w + r.range(2, 8);
  }
  const drops = [];
  for (let i = 0; i < 260; i++) drops.push({ x: r.range(0, 1), y: r.range(0, 1), s: r.range(0.6, 1.4) });
  const clouds = [];
  for (let i = 0; i < 9; i++) clouds.push({ x: r.range(-0.2, 1.1), y: r.range(0.02, 0.3), w: r.range(0.25, 0.5), h: r.range(0.06, 0.12), v: r.range(0.004, 0.012), c: r.pick(['#232c45', '#2b3450', '#1c2339']) });

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  let flash = 0;
  let nextFlash = 4;
  let last = performance.now();
  let t = 0;

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    draw(dt);
    raf = requestAnimationFrame(frame);
  }

  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hz = H * (H > W ? 0.86 : 0.7); // waterline
    const s = Math.max(W / 1000, (H * 1.25) / 1000); // unit scale
    const ox = (W - 1000 * s) / 2;

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#141a2e');
    sky.addColorStop(0.55, '#36405e');
    sky.addColorStop(0.85, '#9c6a63');
    sky.addColorStop(1, '#e09a63');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz + 2);
    const glow = ctx.createRadialGradient(W * 0.62, hz, 0, W * 0.62, hz, W * 0.45);
    glow.addColorStop(0, 'rgba(255,190,120,0.55)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, hz);

    // clouds drifting
    for (const c of clouds) {
      c.x += c.v * dt;
      if (c.x > 1.25) c.x = -0.5;
      ctx.fillStyle = c.c;
      ctx.beginPath();
      ctx.ellipse(c.x * W, c.y * H, c.w * W * 0.5, c.h * H, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x * W + c.w * W * 0.25, c.y * H + c.h * H * 0.4, c.w * W * 0.35, c.h * H * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // lightning
    nextFlash -= dt;
    if (nextFlash <= 0) {
      flash = 1;
      nextFlash = 5 + Math.random() * 7;
    }
    if (flash > 0) {
      ctx.fillStyle = `rgba(220,230,255,${flash * 0.35})`;
      ctx.fillRect(0, 0, W, hz);
      flash = Math.max(0, flash - dt * 3.5);
    }

    const X = (u) => ox + u * s;
    const Y = (u) => hz - u * s;

    // hills and far skyline
    ctx.fillStyle = '#2a3047';
    ctx.beginPath();
    ctx.moveTo(0, hz);
    ctx.bezierCurveTo(W * 0.15, hz - 120 * s, W * 0.3, hz - 60 * s, W * 0.42, hz - 90 * s);
    ctx.bezierCurveTo(W * 0.55, hz - 130 * s, W * 0.7, hz - 50 * s, W, hz - 80 * s);
    ctx.lineTo(W, hz);
    ctx.fill();
    ctx.fillStyle = '#262b40';
    for (const b of far) ctx.fillRect(X(b.x), Y(b.h + 20), b.w * s, (b.h + 20) * s);

    // clock tower
    const cx = 300;
    ctx.fillStyle = '#20253a';
    ctx.fillRect(X(cx - 12), Y(250), 24 * s, 250 * s);
    ctx.beginPath();
    ctx.moveTo(X(cx - 16), Y(250));
    ctx.lineTo(X(cx), Y(292));
    ctx.lineTo(X(cx + 16), Y(250));
    ctx.fill();
    ctx.fillStyle = '#f6dfa0';
    ctx.beginPath();
    ctx.arc(X(cx), Y(222), 8 * s, 0, Math.PI * 2);
    ctx.fill();

    // big wheel, turning slowly
    const wx = X(W > H ? 80 : 735), wy = Y(150), wr = 92 * s;
    ctx.strokeStyle = '#20253a';
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.beginPath();
    ctx.moveTo(wx - 30 * s, hz);
    ctx.lineTo(wx, wy);
    ctx.lineTo(wx + 30 * s, hz);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.stroke();
    const rot = t * 0.12;
    for (let i = 0; i < 12; i++) {
      const a = rot + (i / 12) * Math.PI * 2;
      const px = wx + Math.cos(a) * wr, py = wy + Math.sin(a) * wr;
      ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = i % 3 === 0 ? '#e8574a' : i % 3 === 1 ? '#ffcc33' : '#2ec4b6';
      ctx.fillRect(px - 5 * s, py, 10 * s, 9 * s);
    }

    // near skyline with lit windows
    for (const b of near) {
      const bx = X(b.x), by = Y(b.h), bw = b.w * s;
      ctx.fillStyle = '#141826';
      ctx.fillRect(bx, by, bw, b.h * s);
      if (b.tank) ctx.fillRect(bx + bw * 0.3, by - 9 * s, 10 * s, 9 * s);
      if (b.ant) {
        ctx.fillRect(bx + bw * 0.7, by - 26 * s, 1.5 * s, 26 * s);
      }
      for (const [wx2, wy2, warm] of b.wins) {
        ctx.fillStyle = warm ? '#ffd27a' : '#f2b85a';
        ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(wx2 * 3.1 + wy2 + b.x));
        ctx.fillRect(bx + wx2 * s, by + wy2 * s, 4 * s, 5 * s);
      }
      ctx.globalAlpha = 1;
    }

    // lighthouse on the rocks, beam sweeping
    const lx = X(930), ly = Y(170);
    ctx.fillStyle = '#121522';
    ctx.beginPath();
    ctx.ellipse(lx, hz, 60 * s, 18 * s, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(lx - 13 * s, hz - 8 * s);
    ctx.lineTo(lx - 8 * s, ly);
    ctx.lineTo(lx + 8 * s, ly);
    ctx.lineTo(lx + 13 * s, hz - 8 * s);
    ctx.fill();
    ctx.fillStyle = '#e8574a';
    ctx.fillRect(lx - 9 * s, Y(110), 18 * s, 14 * s);
    ctx.fillStyle = '#fff1b5';
    ctx.fillRect(lx - 6 * s, ly - 10 * s, 12 * s, 10 * s);
    const beam = Math.sin(t * 0.8);
    const len = W * 0.7;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bg = ctx.createLinearGradient(lx, ly, lx - len * beam, ly);
    bg.addColorStop(0, 'rgba(255,240,180,0.45)');
    bg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(lx, ly - 5 * s);
    ctx.lineTo(lx - len * beam, ly - 40 * s);
    ctx.lineTo(lx - len * beam, ly + 30 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // sea front road and the sea
    ctx.fillStyle = '#0c0f19';
    ctx.fillRect(0, hz, W, 6 * s + 2);
    const sea = ctx.createLinearGradient(0, hz, 0, H);
    sea.addColorStop(0, '#2b3350');
    sea.addColorStop(1, '#0b1020');
    ctx.fillStyle = sea;
    ctx.fillRect(0, hz + 6 * s, W, H - hz);
    // shimmering reflections
    for (let i = 0; i < 60; i++) {
      const rx = ((i * 97.3) % 1000) / 1000;
      const ry = hz + 10 * s + ((i * 37) % 100) / 100 * (H - hz) * 0.8;
      const a = 0.12 + 0.12 * Math.sin(t * 2 + i);
      ctx.fillStyle = `rgba(255,200,120,${a})`;
      ctx.fillRect(rx * W, ry, (14 + (i % 5) * 6) * s, 1.5);
    }

    // an auto rickshaw driving along the front
    const ax = ((t * 0.06) % 1.3 - 0.15) * W;
    const ay = hz + 1;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(ax, ay - 12 * s, 22 * s, 9 * s);
    ctx.fillStyle = '#ffcc33';
    ctx.fillRect(ax + 2 * s, ay - 16 * s, 18 * s, 5 * s);
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ax + 5 * s, ay - 2 * s, 3 * s, 0, Math.PI * 2);
    ctx.arc(ax + 18 * s, ay - 2 * s, 3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,236,170,0.5)';
    ctx.beginPath();
    ctx.moveTo(ax + 22 * s, ay - 9 * s);
    ctx.lineTo(ax + 80 * s, ay - 16 * s);
    ctx.lineTo(ax + 80 * s, ay);
    ctx.fill();

    // rain
    ctx.strokeStyle = 'rgba(200,215,240,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      d.y += dt * 0.9 * d.s;
      d.x -= dt * 0.12 * d.s;
      if (d.y > 1) {
        d.y -= 1;
        d.x = Math.random() * 1.1;
      }
      if (d.x < -0.05) d.x += 1.1;
      const x = d.x * W, y = d.y * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4 * d.s, y + 16 * d.s);
    }
    ctx.stroke();
  }

  raf = requestAnimationFrame(frame);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}
