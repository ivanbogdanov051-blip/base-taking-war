'use strict';
// What the stranger weapons, traps and walls do: things that stay in the world for a while (tornadoes, web, drones...), special trap effects and walls that answer back.
// Same rule as in combat.js: every machine shows everything, `real` = this one decides who gets hurt.
(() => {
  const C = G.combat, W = G.world, V = G.V, FX = G.fx, rand = G.rand, clamp = G.clamp, a1 = V(), a2 = V(), sg = new Map();
  const mesh = (k, color) => { const id = k + color; let g = sg.get(id); if (!g) sg.set(id, g = G.M.build(G.SHOTS[k][0], color || 0xffffff)); const m = new THREE.Mesh(g, G.R.prop); m.castShadow = true; G.R.scene.add(m); return m; };
  const foes = function* (a) { for (const b of G.actors.values()) if (b !== a && !b.dead && !(b.prot > G.time)) yield b; };
  const flat = (b, p) => Math.hypot(b.pos.x - p.x, b.pos.z - p.z);
  const dust = (p, r, n, c, up = 1, size = .3) => { for (let i = 0; i < n; i++) { const a = rand(6.28), l = Math.sqrt(Math.random()) * r; FX.p(p.x + Math.cos(a) * l, p.y + rand(.1, .5), p.z + Math.sin(a) * l, 0, rand(.4, 1.4) * up, 0, rand(.4, .9), size, size * .3, c, .7, .6, 1); } };

  // ---------- what a special hit does to the one who was hit (runs where that person is simulated) ----------
  C.extra = (b, x) => {
    const t = G.time, n = v => +v || 0;
    if (x.hold) b.holdT = Math.max(b.holdT || 0, t + clamp(n(x.hold), 0, 5));
    if (x.dis) C.disarm(b);
    if (x.dance && !(b.im.dance > t)) { b.im.dance = t + 7; b.danceT = t + clamp(n(x.dance), 0, 4); b.danceK = G.pick(Object.keys(G.EMOTES).filter(k => /disco|floss|chicken|robot|groove|worm|wiggle/.test(k))); }
    if (Array.isArray(x.to) && x.to.length === 3 && x.to.every(Number.isFinite)) b.warp(clamp(x.to[0], -139, 139), clamp(x.to[1], -G.LH, 40), clamp(x.to[2], -139, 139));
  };
  C.disarm = b => {
    const t = G.time, q = b.inv[b.sel]; if (!q || b.im.dis > t || b.dead || (b.bot && b.inv.length < 2)) return; b.im.dis = t + 6; b.inv.splice(b.sel, 1); b.sel = 0; b.relW = null;
    const a = rand(6.28), x = clamp(b.pos.x + Math.cos(a) * 3.2, -138, 138), z = clamp(b.pos.z + Math.sin(a) * 3.2, -138, 138); G.net.ask({ k: 'drop', x, y: W.floorUnder(x, b.pos.y + .6, z), z, m: 0, w: [q] }); G.snd.play('metal', b.pos);
    if (b === G.me) { G.ui.toast(`Your ${G.W[q.id].name} was knocked out of your hands!`, 'bad'); G.ui.bar(); }
  };
  C.healTo = (id, v) => { const o = G.actors.get(id); if (!o || o.dead) return; if (o.sim) { o.hp = Math.min(o.maxHp, o.hp + v); FX.heal(o.pos); } else G.net.to(id, { k: 'heal', v }); };
  C.snitch = a => { a.spot = G.time + 12; G.snd.play('alarm', a.pos, .8); FX.ring(a.center(V()), 4, 0xff4a3a, .7); };

  const pool = (k, p, r, a, t, q) => C.pool(k, V(p.x, p.y, p.z), r, a, t, q);
  // ---------- things you do to yourself ----------
  C.SELF = {
    glide: (a, w, s) => { FX.ring(a.pos, 2, 0xffffff, .4); FX.dust(a.pos, 10, .8); if (a.sim && !a.rag) { a.vel.y = 9; a.ground = false; a.jumped = .3; a.fx.lift = G.time + s.t; } },
    halo: (a, w, s, real) => pool('halo', a.pos, 2, a, s.t, { w, s, real }),
    drone: (a, w, s, real) => pool('drone', a.pos, 17, a, s.t, { w, s, real }),
    tramp: (a, w, s, real) => pool('tramp', a.pos, 1.5, a, 14, { w, s, real })
  };
  // a thin energy wall that stands for a few seconds. r = 1: along z
  const block = (x, y, z, r, a, t, w, k = 1) => pool('wall', { x, y, z }, r, a, t, { w, len: 2 * k });
  C.wallShot = (a, w, s, o, d) => {
    const p = a.pos; if (s.ring) { for (const [x, z, r] of [[0, 1.6, 0], [0, -1.6, 0], [1.6, 0, 1], [-1.6, 0, 1]]) block(p.x + x, p.y, p.z + z, r, a, s.t, w, .85); return; }
    const l = Math.hypot(d.x, d.z) || 1, x = d.x / l, z = d.z / l, r = Math.abs(x) > Math.abs(z) ? 1 : 0, h = W.ray(p.x, p.y + 1, p.z, x, 0, z, 4, { who: a.id }), L = h ? Math.max(1.2, h.t - .4) : 3.2; block(p.x + x * L, p.y, p.z + z * L, r, a, s.t, w);
  };
  C.suck = (p, d, rng, c) => { for (let i = 0; i < 5; i++) { const l = rand(rng * .4, rng), s = .16 * l, x = p.x + d.x * l + rand(-s, s), y = p.y + d.y * l + rand(-s, s), z = p.z + d.z * l + rand(-s, s), t = rand(.25, .4); FX.p(x, y, z, (p.x - x) / t, (p.y - y) / t, (p.z - z) / t, t, .2, .03, G.pick([0xffffff, 0xd8e4ea, c || 0xbfd0d8]), .7, .4, 1); } };

  // shots crawl inside somebody else's time bubble
  const bubbles = new Set(); C.slowShot = q => { for (const b of bubbles) if (b.a !== q.a && q.p.distanceToSquared(b.p) < b.r * b.r) return true; return false; };

  const aimAt = (q, from, rng) => { let best = null, bd = rng; for (const b of foes(q.a)) { b.center(a1); const d = a1.distanceTo(from); if (d > bd || b.cloak > G.time || (b.sim ? b.visible() < .3 : b.hidden) && d > 5) continue; if (!W.los(from, a1, { bul: 1, who: q.a.id }) || C.smokeAt(from, a1.clone())) continue; bd = d; best = b; } return best; };
  const shootAt = (q, from, b, cd) => { if (q.fire > G.time) return; q.fire = G.time + cd; const d = b.center(V()).sub(from).normalize(); d.x += rand(-.02, .02); d.y += rand(-.02, .02); d.z += rand(-.02, .02); d.normalize(); const o = from.clone().addScaledVector(d, .35); FX.muzzle(o, d, q.w, .7); G.snd.play('smg', o, .5); C.shot(q.a, q.w, { k: 'ray', d: q.s.d, rng: 30, kb: 1, fx2: q.s.fx2 }, o, d, q.real, 0); };

  // ---------- things that stay for a while. start / tick(every frame, go = three times a second) / end ----------
  C.POOL = {
    tornado: {
      start: (q, s) => { const v = s.v; q.d = v && Math.hypot(v.x, v.z) > .5 ? V(v.x, 0, v.z).normalize() : V(.3, 0, 0); },
      tick: (q, dt, go) => {
        const p = q.p, h = W.ray(p.x, p.y + .8, p.z, q.d.x, 0, q.d.z, 1.2, {}); if (h) { if (h.n.x) q.d.x *= -1; if (h.n.z) q.d.z *= -1; } else p.addScaledVector(q.d, 4.5 * dt); p.x = clamp(p.x, -136, 136); p.z = clamp(p.z, -136, 136);
        const t = G.time * 9; for (let i = 0; i < 7; i++) { const y = Math.random() * 6, r = .4 + y * .34, a = t + y * 1.4 + i * .9; FX.p(p.x + Math.cos(a) * r, p.y + y, p.z + Math.sin(a) * r, -Math.sin(a) * 7, 1.6, Math.cos(a) * 7, .35, .35 + y * .09, .7, G.pick([0xc9ccc8, 0xa8a89e, 0xe8e6da]), .42, .05, 1); }
        if (go) { G.snd.play('flame', p, .5, .5); FX.dust(p, 4, 1); }
        for (const b of foes(q.a)) {
          const l = flat(b, p); if (l > q.r || Math.abs(b.pos.y - p.y) > 7) continue;
          if (b.sim) { const x = (p.x - b.pos.x) / (l || 1), z = (p.z - b.pos.z) / (l || 1), f = 55 * dt, X = x * f - z * f * 1.1, Z = z * f + x * f * 1.1, y = b.pos.y - p.y; if (b.rag) b.rag.push(X, (y < 5 ? 34 : 8) * dt, Z); else { b.vel.x += X; b.vel.z += Z; if (y < 4) { b.vel.y = Math.max(b.vel.y, 4.5); b.jumped = .2; } } }
          if (go && q.real) C.hit(q.a, b, { ...q.s, pool: 0, kb: 0, up: 0, rag: l < 2 ? 1 : 0 }, q.w, q.s.d, null);
        }
      }
    },
    time: {
      start: q => { bubbles.add(q); q.p.y += 1; FX.ring(q.p, q.r, 0xffe0a0, .6); }, end: q => bubbles.delete(q),
      tick: (q, dt, go) => {
        const p = q.p; for (let i = 0; i < 4; i++) { const u = rand(-.3, 1), f = rand(6.28), s = Math.sqrt(Math.max(0, 1 - u * u)); FX.p(p.x + s * Math.cos(f) * q.r, p.y + u * q.r, p.z + s * Math.sin(f) * q.r, 0, .05, 0, .9, .14, .05, G.pick([0xffe0a0, 0xffffff, 0x8fe4ff]), .8, 1); }
        if (go) { if (Math.random() < .5) G.snd.play('beep', p, .25, .5); for (const b of foes(q.a)) if (b.sim && b.center(a1).distanceTo(p) < q.r) { b.addFx('slow'); b.addFx('glue'); } }
      }
    },
    wall: {
      start: (q, s) => { const p = q.p, L = s.len, t = .17; q.m = mesh('block', q.w?.color || 0x55d6ff); q.m.position.copy(p); q.m.rotation.y = q.r ? Math.PI / 2 : 0; q.m.scale.x = L / 2; q.cols = [W.addC({ x0: p.x - (q.r ? t : L), x1: p.x + (q.r ? t : L), z0: p.z - (q.r ? L : t), z1: p.z + (q.r ? L : t), y0: p.y, y1: p.y + 2.9 })]; FX.build(p.x, p.y, p.z, 1.6); },
      tick: q => { q.m.scale.y = Math.max(.02, Math.min(1, (q.T - q.t) * 6, q.t * 4)); }
    },
    tramp: {
      start: q => { q.m = mesh('tramp', q.w?.color || 0xff8fc8); q.m.position.copy(q.p); },
      tick: q => { q.m.scale.y = G.lerp(q.m.scale.y, 1, .2); for (const b of G.actors.values()) { if (b.dead || flat(b, q.p) > q.r || Math.abs(b.pos.y - q.p.y) > .7 || b.trT > G.time) continue; b.trT = G.time + .45; q.m.scale.y = .4; G.snd.play('spring', q.p); FX.ring(q.p, 1.8, 0xffffff, .3); if (!b.sim) continue; if (b.rag) b.rag.push(0, 15, 0); else { b.vel.y = 17.5; b.ground = false; b.jumped = .3; } } }
    },
    web: { start: q => { q.m = mesh('webnet', 0xf2efe6); q.m.position.copy(q.p); q.m.position.y += .02; q.m.scale.setScalar(q.r / 2.2); }, tick: (q, dt, go) => { if (go) for (const b of foes(q.a)) if (b.sim && flat(b, q.p) < q.r && Math.abs(b.pos.y - q.p.y) < 1.2) b.addFx('glue'); } },
    mine: {
      start: q => { q.m = mesh('minelet', 0); q.m.position.copy(q.p); q.m.position.y += .04; },
      tick: (q, dt) => { if (q.T - q.t < .8) return; if (Math.random() < dt * 2) FX.p(q.p.x, q.p.y + .14, q.p.z, 0, 0, 0, .2, .1, .02, 0xff4a3a, 1, 1); for (const b of foes(q.a)) if (flat(b, q.p) < 1.9 && Math.abs(b.pos.y - q.p.y) < 1.8) { q.t = 0; C.boom(q.a, q.p.clone().setY(q.p.y + .3), { ...q.s, pool: 0, nself: 1 }, q.w, q.real); break; } }
    },
    rod: {
      start: q => { q.m = mesh('totem', 0); q.m.position.copy(q.p); },
      tick: (q, dt) => {
        if (Math.random() < dt * 8) FX.p(q.p.x + rand(-.3, .3), q.p.y + rand(.3, 1.1), q.p.z + rand(-.3, .3), 0, .5, 0, .3, .06, .01, 0xffe14a, 1, 1); if (q.fire > G.time) return; q.fire = G.time + .75; let best = null, bd = q.r; for (const b of foes(q.a)) { const d = flat(b, q.p); if (d < bd && Math.abs(b.pos.y - q.p.y) < 5) { bd = d; best = b; } }
        if (best) { const c = best.center(V()); FX.arc(V(q.p.x, q.p.y + 1, q.p.z), c, 0xffe86a, .04, .2); C.bolt(c); if (q.real) C.hit(q.a, best, { ...q.s, pool: 0 }, q.w, q.s.d, null); }
      }
    },
    sentry: {
      start: q => { q.m = mesh('sentry', q.w?.color || 0x6d7a86); q.m.position.copy(q.p); },
      tick: (q, dt) => { const o = V(q.p.x, q.p.y + .5, q.p.z), m = q.m; if (!(q.look > G.time)) { q.look = G.time + .2; q.tg = aimAt(q, o, q.r); } const b = q.tg; if (b && !b.dead) { const w = Math.atan2(b.pos.x - o.x, b.pos.z - o.z), k = G.angDiff(m.rotation.y, w); m.rotation.y += clamp(k, -dt * 7, dt * 7); if (Math.abs(k) < .3) shootAt(q, o, b, .24); } else m.rotation.y += dt * .8; if (q.t < 1 && Math.random() < .3) FX.trail('smoke', o); }
    },
    drone: {
      start: q => { q.m = mesh('buddy', q.w?.color || 0xffb52e); q.m.position.copy(q.p).y += 2; },
      tick: (q, dt) => { const a = q.a, m = q.m, y = a.yaw; if (a.gone || a.dead) { q.t = 0; return; } a1.set(a.pos.x - Math.cos(y) * .95, a.pos.y + 2.5 + Math.sin(G.time * 3) * .12, a.pos.z + Math.sin(y) * .95); m.position.lerp(a1, 1 - Math.exp(-7 * dt)); if (!(q.look > G.time)) { q.look = G.time + .2; q.tg = aimAt(q, m.position, q.r); } const b = q.tg, on = b && !b.dead, w = on ? Math.atan2(b.pos.x - m.position.x, b.pos.z - m.position.z) : y; m.rotation.y += G.angDiff(m.rotation.y, w) * Math.min(1, dt * 10); if (on) shootAt(q, m.position.clone(), b, .3); }
    },
    halo: {
      start: q => { q.m = mesh('halo', q.w?.color || 0xb07cff); },
      tick: (q, dt, go) => { const a = q.a; if (a.gone || a.dead) { q.t = 0; return; } const c = a.center(V()); q.p.copy(c); q.m.position.copy(c); q.m.rotation.y -= dt * 7; if (!go) return; G.snd.play('swing', c, .3); for (const b of foes(a)) if (b.center(a2).distanceTo(c) < 2.9 && W.los(c, a2, { who: a.id })) { FX.burst(a2, 6, 4, .3, .04, .01, 0xffffff, 1, 1, 2); if (q.real) C.hit(a, b, { ...q.s, kb: 6 }, q.w, q.s.d, V(a2.x - c.x, .1, a2.z - c.z).normalize()); } }
    },
    heal: { start: q => FX.ring(q.p, q.r, 0x7dffa0, .5), tick: (q, dt, go) => { dust(q.p, q.r * .9, 1, G.pick([0x7dffa0, 0xc8ffd8]), 1, .14); const a = q.a; if (go && a.sim && !a.dead && flat(a, q.p) < q.r && Math.abs(a.pos.y - q.p.y) < 2) { a.hp = Math.min(a.maxHp, a.hp + 4.5); FX.heal(a.pos); } } },
    flip: {
      start: q => { FX.ring(q.p, q.r, 0xb07cff, .6); G.snd.play('sonic', q.p, .6); },
      tick: (q, dt, go) => { dust(q.p, q.r * .9, 2, G.pick([0xb07cff, 0xe0d0ff, 0xffffff]), 4, .12); for (const b of foes(q.a)) { const y = b.pos.y - q.p.y; if (flat(b, q.p) > q.r || y > 6 || y < -1) continue; if (b.sim) { b.fx.lift = Math.max(b.fx.lift || 0, G.time + .35); if (b.rag) b.rag.push(0, 26 * dt, 0); else if (y < 3.6) { b.vel.y = Math.max(b.vel.y, 2.6); b.jumped = .2; } } if (go && q.real) C.hit(q.a, b, { ...q.s, pool: 0, kb: 0, up: 0 }, q.w, q.s.d / 2, null); } }
    },
    cage: { start: q => { q.m = mesh('bars', 0x9aa4ad); q.m.position.copy(q.p).y += 3; G.snd.play('metal', q.p); }, tick: (q, dt) => { q.m.position.y = Math.max(q.p.y, q.m.position.y - 26 * dt); } }
  };
  C.bolt = c => { FX.line(V(c.x + rand(-2, 2), c.y + 34, c.z + rand(-2, 2)), c, 0xfff6c0, .07, .2); FX.arc(V(c.x, c.y + 14, c.z), c, 0xffe86a, .05, .2); FX.light(c, 0xdfe8ff, 120, .25); FX.burst(c, 12, 6, .4, .05, .01, 0xffe86a, 1, 1, 2, 8); G.snd.play('zap', c, .9); };

  // ---------- traps. (piece, who set it off, plot, owner, hurt that one, hurt anyone). Return true when the normal damage should not happen ----------
  const gun = p => p.fw || (p.fw = { id: p.t.id, i: -1, name: p.t.name, cls: 'Trap', hold: 'one', mods: {}, color: p.t.color, size: 1, arch: { k: 'trap' }, atk: [] });
  const base = (p, pl, o) => { const T = p.t.trap; return { k: 'proj', d: T.dmg * (1 + (pl.u.trap || 0) * .15), cd: 1, g: 0, v: 20, kb: T.kb || 2, fx: T.fx, fx2: T.fx2, dis: T.dis && Math.random() < T.dis, hold: T.hold2, nself: 1, ...o }; };
  C.trapShot = (p, pl, o, d, s, real) => { const a = G.actors.get(pl.owner); if (a) C.launch(a, gun(p), base(p, pl, s), o, d, real, (Math.random() * 1e9) | 0); };
  C.TRAP = {
    cage: (p, b, pl, a) => { if (a) pool('cage', b.pos, 1, a, 3.5, { w: gun(p) }); },
    meteor: (p, b, pl) => { const e = b.pos.clone(); for (let i = 0; i < 6; i++) C.later(i * .18, () => { FX.ring(e, 3.5, 0xff4a3a, .3); G.snd.play('beep', e, .7); }); C.later(1.1, () => C.trapShot(p, pl, V(e.x + 10, e.y + 45, e.z), V(-10, -45, 0).normalize(), { v: 46, r: 4.5, pr: 'meteor', fx: 'burn', kb: 16 }, b.sim)); return true; },
    bees: (p, b, pl) => { for (let i = 0; i < 7; i++) C.trapShot(p, pl, V(p.x, p.y + 1.45, p.z), V(rand(-1, 1), .6, rand(-1, 1)).normalize(), { v: 13, pr: 'bee', hm: 6, fx: 'poison', life: 5, bn: 40, kb: 1 }, b.sim); return true; },
    fling: (p, b, pl, a, hurt) => { const y = W.yaw(p.r); hurt([Math.sin(y) * 27, 15, Math.cos(y) * 27]); FX.dust(b.pos, 12, 1); return true; },
    crush: (p, b, pl, a, hurt) => { G.snd.play('beep', p, .8); C.later(.4, () => { FX.dust(V(p.x, p.y, p.z), 16, 1.2); FX.ring(V(p.x, p.y + .1, p.z), 1.8, 0xffc83d, .3); G.snd.play('boom', p, .6, 1.5); if (!b.dead && flat(b, p) < 1.35 && Math.abs(b.pos.y - p.y) < 2) hurt([0, 1, 0]); }); return true; },
    wire: (p, b, pl) => { FX.burst(b.center(V()), 14, 4, .4, .05, .01, 0xff4a3a, 1, 1, 2); if (pl.owner === G.me?.id) { b.spot = G.time + 15; G.ui.toast(`${b.name} walked through your tripwire!`, 'bad'); } },
    time: (p, b, pl, a) => { if (a) pool('time', p, 5, a, 6, { w: gun(p) }); return true; },
    twister: (p, b, pl, a) => { if (a) pool('tornado', p, 4, a, 6.5, { w: gun(p), s: base(p, pl), real: b.sim, v: V(b.pos.x - p.x, 0, b.pos.z - p.z) }); return true; },
    bolt: (p, b) => { C.bolt(b.center(V())); },
    sink: (p, b) => { b.sinkN = G.time - (b.sinkT || -9) < 1.2 ? (b.sinkN || 0) + 1 : 0; b.sinkT = G.time; p.mul = 1 + b.sinkN * .8; if (Math.random() < .6) FX.burst(b.pos, 5, 1.5, .5, .12, .04, 0xd8b070, .9, 0, 1, 6, 1, 1); },
    box: (p, b, pl, a) => { if (a) for (const [x, z, r] of [[0, 1.5, 0], [0, -1.5, 0], [1.5, 0, 1], [-1.5, 0, 1]]) block(p.x + x, p.y, p.z + z, r, a, 5, gun(p), .8); return true; },
    ghosts: (p, b, pl) => { for (let i = 0; i < 3; i++) C.trapShot(p, pl, V(p.x, p.y + 1.3, p.z), V(rand(-1, 1), .5, rand(-1, 1)).normalize(), { v: 10, pr: 'ghost', hr: .35, hm: 6, wall: 1, life: 6, kb: 3 }, b.sim); return true; },
    scream: (p, b, pl, a, hurt, all) => { const c = V(p.x, p.y + .9, p.z), R = p.t.trap.rng + 1; for (let i = 0; i < 3; i++) C.later(i * .12, () => FX.ring(c, R, 0xff8fc8, .35)); for (const q of foes(a)) { const x = q.pos.x - p.x, z = q.pos.z - p.z, l = Math.hypot(x, z) || 1; if (l < R && Math.abs(q.pos.y - p.y) < 2.5) all(q, [x / l * 24, 6, z / l * 24]); } return true; },
    drain: (p, b, pl) => { FX.line(V(p.x, p.y + (p.t.h > 1 ? 2.2 : .2), p.z), b.center(V()), 0xff3355, .03, .3); if (b.sim && !(b.prot > G.time)) C.healTo(pl.owner, p.t.trap.dmg); },
    dance: (p, b) => { FX.confetti(V(p.x, p.y + 1, p.z)); if (b.sim && !(b.prot > G.time)) C.extra(b, { dance: 3 }); },
    peels: (p, b, pl, a) => { if (a) for (let i = 0; i < 3; i++) { const f = Math.atan2(b.pos.x - p.x, b.pos.z - p.z) + (i - 1) * .7, l = rand(1.6, 3.6); pool('slip', { x: p.x + Math.sin(f) * l, y: p.y + .3, z: p.z + Math.cos(f) * l }, 1.1, a, 12, { w: gun(p), m: mesh('peel', 0), own: 1 }); } return true; },
    hole: (p, b, pl, a) => { if (a) pool('hole', { x: p.x, y: p.y + .6, z: p.z }, 7, a, 3.2, { w: gun(p), s: { k: 'boom', d: 60, kb: 18, nself: 1 }, real: b.sim, own: 1 }); return true; },
    skyfall: (p, b) => { if (b.sim && !(b.prot > G.time)) { b.warp(b.pos.x, b.pos.y + 14, b.pos.z); b.vel.y = 1; } return true; },
    cluster: (p, b, pl) => { for (let i = 0; i < 6; i++) C.trapShot(p, pl, V(p.x, p.y + .5, p.z), V(Math.cos(i * 1.05), 1.4, Math.sin(i * 1.05)).normalize(), { v: 8, g: 14, pr: 'gren', r: 3, fuse: 1 + i * .12, bn: 3, kb: 9 }, b.sim); },
    piano: (p, b, pl) => { const h = W.ray(p.x, p.y + .5, p.z, 0, 1, 0, 14, {}), y = h ? Math.max(1.6, h.t - 1.2) : 13; C.trapShot(p, pl, V(b.pos.x, p.y + y, b.pos.z), V(.001, -1, 0).normalize(), { v: 3, g: 26, pr: 'piano', r: 2.6, hr: .7, kb: 9, rag: 1.5 }, b.sim); return true; },
    web: (p, b, pl, a) => { if (a) pool('web', b.pos, 2.4, a, 7, { w: gun(p) }); }
  };

  // ---------- walls that answer back. [damage, effects, push, special] ----------
  C.TOUCH = { shock: [8, ['shock']], thorn: [9], burn: [8, ['burn']], cold: [3, ['freeze']], toxic: [5, ['poison']], daze: [3, ['dizzy']], glare: [2, ['blind']], sleepy: [2, ['sleep']], sticky: [2, ['glue']], float: [2, ['lift']], spring: [2, [], 13], grabby: [2, [], 5, { dis: 1 }], dance: [0, [], 1, { dance: 2.5 }], leech: [9] };
  // an attack lands on a special wall: how much of it counts
  C.resist = (a, p, s, q, kind) => {
    const sp = p.t.mat?.sp, t = G.time; if (!sp) return q;
    if (sp === 'fireproof') return kind === 'cone' || s.fx === 'burn' || s.fx2 === 'burn' ? q * .2 : q;
    if (sp === 'soft') return kind === 'proj' ? q * .33 : q; if (sp === 'dull') return kind === 'melee' ? q * .3 : q; if (sp === 'ablate') return Math.min(q, 25); if (sp === 'reflect') return s.en ? q * .3 : q;
    if (sp === 'dodge' && Math.random() < .35) { const c = a.center(V()); FX.p(clamp(c.x, p.x - 1.8, p.x + 1.8), c.y, clamp(c.z, p.z - 1.8, p.z + 1.8), 0, .6, 0, .4, .5, .9, 0xffffff, .5, 1); return 0; }
    if (sp === 'spite' && q > 1 && p.o >= 0 && a.sim && !(a.spT > t)) { a.spT = t + .3; a.hurt({ d: Math.min(18, q * .22), by: W.plots[p.o].owner, src: p.t.name }); }
    if (sp === 'snitch' && p.o >= 0 && !(a.snT > t)) { a.snT = t + 9; C.snitch(a); G.net.show({ k: 'snitch', a: a.id }); } return q;
  };
  C.bounces = sp => sp === 'bounce' || sp === 'reflect';
})();
