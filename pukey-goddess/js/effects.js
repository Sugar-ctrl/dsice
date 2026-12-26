/*
 * 画布粒子层 — 万魔殿里漂浮的香槟气泡、火星、金币、碎玻璃与飘字。
 */
(function () {
  'use strict';

  const W = 1600, H = 900;

  class Effects {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.parts = [];
      this.texts = [];
      this.rings = [];
      this.ambient = [];
      this.running = false;
      this.last = 0;
      this.t = 0;
      this.power = 0.4;
      this._frame = this._frame.bind(this);
      if (this.ctx) this._seedAmbient();
    }

    start() {
      if (!this.ctx || this.running) return;
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this._frame);
    }

    stop() { this.running = false; }

    _seedAmbient() {
      const colors = ['#83e6ff', '#ffd36b', '#6be1ff', '#ffe6d0', '#c7a7ff', '#8fe9ff'];
      for (let i = 0; i < 34; i++) {
        this.ambient.push({
          x: Math.random() * W, y: Math.random() * H,
          r: 1.4 + Math.random() * 3.6, speed: 8 + Math.random() * 22,
          sway: 6 + Math.random() * 22, phase: Math.random() * Math.PI * 2,
          alpha: 0.15 + Math.random() * 0.45, color: colors[i % colors.length],
          kind: i % 4 === 0 ? 'bubble' : i % 7 === 0 ? 'heart' : 'dust',
        });
      }
    }

    setPower(p) { this.power = Math.max(0, Math.min(1, p)); }

    shockwave(x, y, opts = {}) {
      const duration = opts.duration ?? 0.75;
      this.rings.push({
        x, y, color: opts.color ?? '#ffd36b', startRadius: opts.startRadius ?? 12,
        endRadius: opts.endRadius ?? 420, duration, life: duration,
        lineWidth: opts.lineWidth ?? 4, delay: opts.delay ?? 0, alpha: opts.alpha ?? 0.8,
      });
    }

    burst(x, y, opts = {}) {
      const count = opts.count ?? 18;
      const colors = opts.colors ?? ['#4ddaff', '#a6edff', '#ffd36b', '#fff4e7'];
      const kinds = opts.kinds ?? ['spark', 'heart', 'spark'];
      const speed = opts.speed ?? 300;
      for (let i = 0; i < count; i++) {
        const a = (opts.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (opts.spread ?? Math.PI * 1.7);
        const v = speed * (0.28 + Math.random() * 0.82);
        const life = (opts.life ?? 1.2) * (0.55 + Math.random() * 0.65);
        this.parts.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opts.lift ?? 40),
          life, max: life, size: (opts.size ?? 7) * (0.5 + Math.random() * 0.95),
          color: colors[Math.floor(Math.random() * colors.length)],
          kind: kinds[Math.floor(Math.random() * kinds.length)],
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 8,
          gravity: opts.gravity ?? 500, drag: opts.drag ?? 1.4, spin: 0,
        });
      }
    }

    heartBurst(x, y, count = 10) {
      this.burst(x, y, { count, speed: 210, size: 14, colors: ['#4ddaff', '#8ee8ff', '#c2f3ff', '#ffd36b'], kinds: ['heart'], gravity: 180, life: 1.5, spread: Math.PI * 1.5 });
    }

    coinBurst(x, y, count = 12) {
      this.burst(x, y, { count, speed: 390, size: 9, colors: ['#ffd75e', '#ffe797', '#ffbd3d'], kinds: ['coin'], gravity: 920, life: 1.5, spread: Math.PI * 1.15, angle: -Math.PI / 2, lift: 250 });
    }

    soulBurst(x, y) {
      this.burst(x, y, { count: 28, speed: 330, size: 9, colors: ['#c9f8ff', '#75e3ff', '#fff', '#b6e9ff'], kinds: ['spark', 'bubble', 'heart'], gravity: 120, life: 1.8, spread: Math.PI * 2 });
      this.burst(x, y, { count: 6, speed: 200, size: 18, colors: ['#86e7ff'], kinds: ['bubble'], gravity: -80, life: 2.2, spread: Math.PI * 1.4 });
    }

    shatter(x, y) {
      this.burst(x, y, { count: 30, speed: 490, size: 10, colors: ['#d9f6ff', '#6fe1ff', '#fff6ee', '#b8fbff'], kinds: ['shard', 'shard', 'spark'], gravity: 700, life: 1.2, spread: Math.PI * 2 });
    }

    spiritBurst(x, y) {
      this.burst(x, y, { count: 28, speed: 250, size: 7, colors: ['#f6d691', '#6ae1ff', '#fff', '#8fe7ff'], kinds: ['spark', 'star', 'heart'], gravity: 80, life: 2, spread: Math.PI * 2 });
    }

    confetti(x = W / 2, y = H * 0.42) {
      this.burst(x, y, { count: 46, speed: 650, size: 9, colors: ['#4ddaff', '#ffd36b', '#d7ff79', '#73e5ff', '#ff9f5c', '#fff5e8'], kinds: ['shard', 'spark', 'heart'], gravity: 760, life: 1.8, spread: Math.PI * 2, angle: -Math.PI / 2 });
    }

    text(x, y, text, opts = {}) {
      this.texts.push({
        x, y, text, life: opts.life ?? 1.65, max: opts.life ?? 1.65,
        size: opts.size ?? 38, color: opts.color ?? '#fff4e7', stroke: opts.stroke ?? '#0e2631',
        vy: opts.vy ?? -72, vx: opts.vx ?? 0, weight: opts.weight ?? 900, font: opts.font ?? '"Cinzel", "STKaiti", "KaiTi", serif',
        pop: opts.pop ?? 1.12, delay: opts.delay ?? 0,
      });
    }

    _drawSpark(ctx, p, alpha) {
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      const s = p.size;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? s : s * 0.28; const a = i * Math.PI / 4;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = alpha * 0.5; ctx.beginPath(); ctx.arc(0, 0, s * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    _drawHeart(ctx, p, alpha, scale = 1) {
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y); ctx.rotate((p.rot || 0) * 0.25); ctx.scale((p.size / 12) * scale, (p.size / 12) * scale);
      ctx.beginPath(); ctx.moveTo(0, 6);
      ctx.bezierCurveTo(-18, -7, -20, -19, -9, -19); ctx.bezierCurveTo(-3, -19, 0, -13, 0, -11);
      ctx.bezierCurveTo(0, -13, 3, -19, 9, -19); ctx.bezierCurveTo(20, -19, 18, -7, 0, 6);
      ctx.closePath(); ctx.fill(); ctx.restore();
    }

    _drawPart(ctx, p) {
      const prog = 1 - p.life / p.max;
      let alpha = Math.min(1, (1 - prog) * 2.2) * Math.min(1, prog * 14 + 0.35);
      switch (p.kind) {
        case 'spark': this._drawSpark(ctx, p, alpha); break;
        case 'heart': this._drawHeart(ctx, p, alpha); break;
        case 'coin': {
          ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillStyle = p.color; ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * (0.5 + Math.abs(Math.cos(p.rot)) * 0.5), 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#8d5518'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, 0, p.size * 0.6, p.size * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore(); break;
        }
        case 'shard': {
          ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.moveTo(p.size, 0); ctx.lineTo(-p.size * 0.6, p.size * 0.7); ctx.lineTo(-p.size * 0.25, -p.size * 0.68); ctx.closePath(); ctx.fill();
          ctx.restore(); break;
        }
        case 'star': {
          ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.rot * 0.4); ctx.fillStyle = p.color;
          ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? p.size : p.size * 0.44; const a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.restore(); break;
        }
        case 'bubble': {
          ctx.save(); ctx.globalAlpha = alpha * 0.75; ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(1.4, p.size * 0.2);
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = alpha * 0.48; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x - p.size * 0.28, p.y - p.size * 0.3, p.size * 0.24, 0, Math.PI * 2); ctx.fill();
          ctx.restore(); break;
        }
        default: {
          ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.38, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = alpha * 0.22; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      }
    }

    _frame(now) {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now; this.t += dt;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, W, H);
      // Ambient drift
      for (const p of this.ambient) {
        p.y -= p.speed * (0.6 + this.power * 0.65) * dt;
        p.phase += dt * 0.4;
        const x = p.x + Math.sin(p.phase) * p.sway;
        if (p.y < -20) { p.y = H + 20; p.x = Math.random() * W; }
        const a = p.alpha * (0.6 + Math.sin(this.t * 0.8 + p.phase) * 0.25);
        ctx.save(); ctx.globalAlpha = a;
        if (p.kind === 'heart') this._drawHeart(ctx, { x, y: p.y, size: p.r * 2.4, color: p.color, rot: Math.sin(p.phase) * 0.5 }, a);
        else if (p.kind === 'bubble') this._drawPart(ctx, { kind: 'bubble', x, y: p.y, size: p.r * 2, color: p.color });
        else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = a * 0.22; ctx.beginPath(); ctx.arc(x, p.y, p.r * 3.1, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      // Expanding shockwave rings (player drinking impacts).
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const ring = this.rings[i];
        if (ring.delay > 0) { ring.delay -= dt; continue; }
        ring.life -= dt;
        if (ring.life <= 0) { this.rings.splice(i, 1); continue; }
        const p = 1 - ring.life / ring.duration;
        const ease = 1 - Math.pow(1 - p, 3);
        const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * ease;
        const alpha = Math.pow(1 - p, 1.6) * ring.alpha;
        const width = Math.max(.8, ring.lineWidth * (1 - p * 0.65));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha; ctx.strokeStyle = ring.color; ctx.lineWidth = width;
        ctx.beginPath(); ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = alpha * .38; ctx.lineWidth = Math.max(.8, width * .4);
        ctx.beginPath(); ctx.arc(ring.x, ring.y, radius * .86, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Foreground particles
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        p.vy += p.gravity * dt; p.vx *= Math.max(0, 1 - p.drag * dt); p.vy *= Math.max(0, 1 - p.drag * 0.25 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        this._drawPart(ctx, p);
      }
      // Floating labels
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        if (t.delay > 0) { t.delay -= dt; continue; }
        t.life -= dt; if (t.life <= 0) { this.texts.splice(i, 1); continue; }
        const age = t.max - t.life; const inP = Math.min(1, age / 0.16); const pop = 1 + (1 - inP) * 0.4;
        const alpha = Math.min(1, inP * 1.3) * Math.min(1, t.life / 0.36);
        t.x += t.vx * dt; t.y += t.vy * dt; t.vy *= 0.965;
        ctx.save(); ctx.globalAlpha = alpha;
        ctx.translate(t.x, t.y); ctx.scale(pop, pop); ctx.rotate(-0.025);
        ctx.font = `${t.weight} ${t.size}px ${t.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, t.size * 0.17); ctx.strokeStyle = t.stroke; ctx.strokeText(t.text, 0, 0);
        ctx.fillStyle = t.color; ctx.fillText(t.text, 0, 0);
        ctx.restore();
      }
      requestAnimationFrame(this._frame);
    }
  }

  window.ShotEffects = { Effects };
})();
