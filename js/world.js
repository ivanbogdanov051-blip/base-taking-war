'use strict';
// The world: 12 base plots, every placed piece, underground rooms, loot, outposts, collisions and raycasts.
(() => {
  const W = G.world = { pieces: new Map(), drops: new Map(), plots: [], out: [], lamps: new Set(), edge: new Map(), cell: new Map(), anim: new Set(), turrets: new Set(), zones: new Set(), gen: 0 };
  const M = G.M, V = G.V, LH = G.LH, HF = G.HALF, NC = G.NC, T = G.T, ORD = G.TORDER, FT = .06;
  const grid = Array.from({ length: NC * NC }, () => []), dug = W.dug = new Uint8Array(NC * NC), digs = new Map();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = V(), s3 = V(1, 1, 1), UP = V(0, 1, 0), col = new THREE.Color();
  const ci = W.ci = x => G.clamp(Math.floor((x + HF) / 4), 0, NC - 1), cx = W.cx = i => i * 4 - HF;
  const ek = W.ek = (i, j, L, r) => (((L + 1) * 2 + r) * 100 + j) * 100 + i, fk = W.fk = (i, j, L) => ((L + 1) * 100 + j) * 100 + i;
  let B = {}, geos = {}, stamp = 0;

  // ---------- plots ----------
  [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [3, 1], [0, 2], [3, 2], [0, 3], [1, 3], [2, 3], [3, 3]].forEach(([a, b], i) => { const o = [7, 22, 38, 53]; W.plots.push({ i, ci: o[a], cj: o[b], x0: cx(o[a]), z0: cx(o[b]), x: cx(o[a]) + 20, z: cx(o[b]) + 20, owner: null, name: '', color: '#888888', u: {}, shield: 0, taken: 0 }); });
  W.plotAt = (x, z, m = 0) => W.plots.find(p => x >= p.x0 - m && x < p.x0 + 40 + m && z >= p.z0 - m && z < p.z0 + 40 + m);
  W.plotOf = id => W.plots.find(p => p.owner === id);
  W.count = pl => { let n = 0; for (const p of W.pieces.values()) if (p.o === pl.i && !p.t.core) n++; return n; };
  W.cap = u => 140 + (u.size || 0) * 45;
  W.maxHp = p => p.t.hp * (p.o >= 0 ? 1 + (W.plots[p.o].u.wall || 0) * .25 + (p.t.core ? (W.plots[p.o].u.core || 0) * .4 : 0) : 1);
  // defences are off for a while after a base was taken
  W.down = pl => pl.taken - 60 - (pl.u?.power || 0) * 12 > G.now();
  W.storeCap = p => Math.round(p.t.store.cap * (1 + (p.o >= 0 ? W.plots[p.o].u.vault || 0 : 0) * .25)); W.storeSlots = p => p.t.store.slots + (p.o >= 0 ? W.plots[p.o].u.rack || 0 : 0);
  for (const [x, z] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) W.out.push({ i: W.out.length, x, z, owner: null, name: '', color: '#ffffff', by: null, k: 0 });

  // ---------- drawing ----------
  const batch = (key, geo, mat, struct, cap) => B[key] || (B[key] = new M.Batch(G.R.scene, geo(), mat, struct, cap));
  const boxes = (l, z0 = 0) => M.join(l.map(([a, b, c, d, t]) => { const g = M.softBox(b - a, d - c, t, .035); g.translate((a + b) / 2, (c + d) / 2, z0); return g; }));
  const geoOf = (k, f) => geos[k] || (geos[k] = f());
  W.wallGeo = s => geoOf('w.' + s.k, () => s.b.length ? boxes(s.b) : boxes(s.leaf));
  const leafGeo = s => geoOf('l.' + s.k, () => s.k === 'gate' ? boxes([[-1.72, 1.72, .02, .22, .16], [-1.72, 1.72, 2.8, 3, .16], [-1.72, 1.72, 1.4, 1.55, .16], ...Array.from({ length: 8 }, (_, i) => [-1.68 + i * .46, -1.54 + i * .46, .02, 3, .1])]) : M.join([boxes(s.leaf), ...(s.hinge ? s.leaf.map(l => { const g = M.softBox(.06, .2, .26, .02); g.translate(l[0] < -1 ? l[1] - .14 : l[0] > 0 ? l[0] + .14 : l[1] - .16, 1.2, 0); return g; }) : [])]));
  const floorGeo = W.floorGeo = k => geoOf('f.' + k, () => k === 'stairs' ? M.join(Array.from({ length: 8 }, (_, i) => { const h = (i + 1) * .425, g = M.softBox(3.9, h, .52, .03); g.translate(0, h / 2, -1.75 + i * .5); return g; })) : k === 'roof' ? M.join([M.softBox(4.3, .34, 4.3, .05).translate(0, -.11, 0), ...[0, 1, 2, 3].map(r => M.softBox(4.3, .16, .18, .03).translate(0, .12, 2.06).rotateY(r * Math.PI / 2))]) : M.softBox(4.02, .34, 4.02, .03).translate(0, -.11, 0));
  const spikeGeo = () => geoOf('spikes', () => M.join([-1, 1].flatMap(s => Array.from({ length: 15 }, (_, i) => new THREE.ConeGeometry(.07, .34, 6).rotateX(s * Math.PI / 2).translate(-1.7 + (i % 5) * .85, .7 + Math.floor(i / 5) * .95, s * .3)))));
  const unit = () => geoOf('unit', () => M.softBox(1, 1, 1, .01));
  const partGeo = t => geoOf('d.' + (t.arch || t.id), () => M.build(t.parts)), headGeo = t => geoOf('h.' + t.arch, () => M.build(t.trap.head));
  const sm = a => [a.l, a.r, a.m, a.gl];
  W.sm = sm;
  const matFor = a => a.al ? G.R.glass : G.R.struct, bk = (k, a) => k + (a.al ? '.g' : '');
  const isFoe = p => p.o >= 0 && W.plots[p.o].owner !== (G.me && G.me.id);

  W.level = y => Math.round((y - .02) / LH);
  W.yaw = r => r * Math.PI / 2;
  const place = (x, y, z, yaw, sx = 1, sy = 1, sz = 1) => m4.compose(p3.set(x, y, z), q.setFromAxisAngle(UP, yaw), s3.set(sx, sy, sz));

  function draw(p) {
    const t = p.t, a = t.mat; p.vis = [];
    if (t.cat === 'wall') {
      const yaw = p.r ? Math.PI / 2 : 0, k = p.r ? .998 : 1; place(p.x, p.y, p.z, yaw, 1, p.L < 0 ? k * .955 : k, k);
      if (t.st.b.length) p.vis.push(batch(bk('w.' + t.st.k, a), () => W.wallGeo(t.st), matFor(a), 1).add(m4, a.c, sm(a)));
      if (t.st.leaf) { p.leaf = batch(bk('l.' + t.st.k, a), () => leafGeo(t.st), matFor(a), 1).add(m4, t.st.k === 'secret' ? a.c : col.set(a.c).multiplyScalar(.72).getHex(), sm(a)); p.vis.push(p.leaf); p.ok = p.op ? 1 : 0; leafAt(p); }
      if (t.st.spikes) p.vis.push(batch('spikes', spikeGeo, G.R.struct, 1).add(m4, 0xaab4bc, [M.layer('metal'), .5, .9, 0]));
    } else if (t.cat === 'floor' || t.cat === 'stairs') { const k = t.cat === 'stairs' ? 'stairs' : t.rim ? 'roof' : 'floor'; place(p.x, p.y, p.z, W.yaw(p.r)); p.vis.push(batch(bk('f.' + k, a), () => floorGeo(k), matFor(a), 1).add(m4, a.c, sm(a))); }
    else if (t.dep) {
      const hid = t.trap?.hide && isFoe(p); place(p.x, p.y, p.z, W.yaw(p.r), 1, hid ? .3 : 1, 1); p.vis.push(batch('d.' + (t.arch || t.id), () => partGeo(t), G.R.prop, 0, 16).add(m4, hid ? 0x6b6a4e : t.color, 0));
      if (t.trap?.head) { p.head = batch('h.' + t.arch, () => headGeo(t), G.R.prop, 0, 16).add(m4, hid ? 0x6b6a4e : t.color, 0); p.vis.push(p.head); p.ha = W.yaw(p.r); p.hp2 = 0; W.headAt(p); }
    }
  }
  W.headAt = p => { m4.makeRotationFromEuler(new THREE.Euler(-p.hp2, p.ha, 0, 'YXZ')); m4.setPosition(p.x, p.y + .68, p.z); p.head.b.set(p.head, m4); };
  const leafAt = p => {
    const s = p.t.st, k = p.ok, yaw = p.r ? Math.PI / 2 : 0, e = k * k * (3 - 2 * k);
    if (s.hinge) { const w = s.k === 'double' ? 0 : -.66; if (w) { m4.makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeTranslation(w, 0, 0)).multiply(new THREE.Matrix4().makeRotationY(e * 1.75)).multiply(new THREE.Matrix4().makeTranslation(-w, 0, 0)); } else place(p.x, p.y, p.z, yaw, 1, 1 - e * .96, 1); }
    else if (s.k === 'secret') place(p.x, p.y, p.z, yaw, 1, 1 - e * .97, 1); else place(p.x, p.y + e * 2.85, p.z, yaw, 1, 1 - e * .93, 1);
    p.leaf.b.set(p.leaf, m4);
  };

  // ---------- colliders ----------
  const eachCell = (c, f) => { const a = ci(c.x0), b = ci(c.x1), d = ci(c.z0), e = ci(c.z1); for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) f(grid[j * NC + i]); };
  const addC = W.addC = c => { c.s = 0; eachCell(c, l => l.push(c)); return c; };
  const delC = W.delC = c => eachCell(c, l => { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); });
  const wallC = (p, [a, b, y0, y1, t], o) => addC(p.r ? { x0: p.x - t / 2, x1: p.x + t / 2, z0: p.z - b, z1: p.z - a, y0: p.y + y0, y1: p.y + y1, p, ...o } : { x0: p.x + a, x1: p.x + b, z0: p.z - t / 2, z1: p.z + t / 2, y0: p.y + y0, y1: p.y + y1, p, ...o });
  const stairC = (x, y, z, r, p) => Array.from({ length: 8 }, (_, i) => { const a = -2 + i * .5, b = a + .5, h = (i + 1) * .425, c = r === 0 ? [x - 1.95, x + 1.95, z + a, z + b] : r === 2 ? [x - 1.95, x + 1.95, z - b, z - a] : r === 1 ? [x + a, x + b, z - 1.95, z + 1.95] : [x - b, x - a, z - 1.95, z + 1.95]; return addC({ x0: c[0], x1: c[1], z0: c[2], z1: c[3], y0: y + Math.max(0, h - .9), y1: y + h, p, st: 1 }); });
  function solid(p) {
    const t = p.t; p.col = [];
    if (t.cat === 'wall') { const o = { ph: t.mat.sp === 'phase' }; for (const b of t.st.solid || t.st.b) p.col.push(wallC(p, b, { ...o, nb: t.st.nb })); if (t.st.leaf && !p.op) for (const b of t.st.leaf) p.col.push(wallC(p, b, { ...o, door: 1 })); }
    else if (t.cat === 'floor') p.col.push(addC({ x0: p.x - 2, x1: p.x + 2, z0: p.z - 2, z1: p.z + 2, y0: p.y - .28, y1: p.y + FT, p })); else if (t.cat === 'stairs') p.col.push(...stairC(p.x, p.y, p.z, p.r, p));
    else if (t.dep && !t.flat && t.id !== 't.glue') { const r = t.r * .85; p.col.push(addC({ x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r, y0: p.y, y1: p.y + t.h * (t.arch === 't.log' ? .3 : 1), p, dep: 1 })); }
    else if (t.dep) p.col.push(addC({ x0: p.x - t.r * .8, x1: p.x + t.r * .8, z0: p.z - t.r * .8, z1: p.z + t.r * .8, y0: p.y - .02, y1: p.y + .1, p, flat: 1 }));
  }

  // ---------- underground cells ----------
  const DM = [M.layer('concrete'), .95, 0, 0], EM = [M.layer('dirt'), 1, 0, 0];
  function undig(k) { const d = digs.get(k); if (!d) return; d.vis.forEach(h => h.b.del(h)); d.col.forEach(delC); digs.delete(k); }
  function redig(i, j) {
    if (i < 0 || j < 0 || i >= NC || j >= NC) return; const k = j * NC + i; undig(k); const s = dug[k]; if (!s) return; const d = { vis: [], col: [] }, x = cx(i) + 2, z = cx(j) + 2, U = batch('unit', unit, G.R.struct, 1, 128);
    const box = (x, y, z, w, h, l, c, mt) => { place(x, y, z, 0, w, h, l); d.vis.push(U.add(m4, c, mt)); };
    box(x, -LH - .15, z, 4.1, .3, 4.1, 0x9d968a, DM); d.col.push(addC({ x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2, y0: -LH - .8, y1: -LH }));
    if (s === 1) { box(x, -.17, z, 4.1, .3, 4.1, 0x8f8a80, DM); d.col.push(addC({ x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2, y0: -.32, y1: 0 })); }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (dug[(j + b) * NC + i + a]) continue; box(x + a * 2.1, -LH / 2 - .01, z + b * 2.1, a ? .2 : 4.4, LH - .02, b ? .2 : 4.4, 0x8a6f52, EM); d.col.push(addC({ x0: a ? x + (a > 0 ? 2 : -2.7) : x - 2.3, x1: a ? x + (a > 0 ? 2.7 : -2) : x + 2.3, z0: b ? z + (b > 0 ? 2 : -2.7) : z - 2.3, z1: b ? z + (b > 0 ? 2.7 : -2) : z + 2.3, y0: -LH - .5, y1: -.02 })); }
    if (s > 1) { const r = s - 2; place(x, -LH, z, W.yaw(r)); d.vis.push(batch('f.stairs', () => floorGeo('stairs'), G.R.struct, 1).add(m4, 0xa09a90, DM)); d.col.push(...stairC(x, -LH, z, r, null)); }
    digs.set(k, d);
  }
  function setDug(i, j, v) { dug[j * NC + i] = v; G.R.setCell(i, j, v > 1); for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) redig(i + a, j + b); }
  W.isDug = (x, z) => dug[ci(z) * NC + ci(x)];

  // ---------- pieces ----------
  W.pack = p => [p.id, p.t.i, p.i, p.j, p.L, p.r, G.r2(p.hp), p.o, p.d || 0, G.r2(p.x), G.r2(p.z), p.op ? 1 : 0];
  W.add = (a, fx) => {
    const [id, ti, i, j, L, r, hp, o, d, x, z, op] = a, t = T[ORD[ti]]; if (!t || W.pieces.has(id)) return null;
    const p = { id, t, i, j, L, r, hp, o, d: d || null, op: !!op, y: L * LH };
    if (t.cat === 'wall') { p.x = cx(i) + (r ? 0 : 2); p.z = cx(j) + (r ? 2 : 0); p.k = ek(i, j, L, r); if (W.edge.has(p.k)) return null; W.edge.set(p.k, p); }
    else if (t.cat === 'floor' || t.cat === 'stairs') { p.x = cx(i) + 2; p.z = cx(j) + 2; p.k = fk(i, j, L) + (t.cat === 'stairs' ? 1e6 : 0); if (W.cell.has(p.k)) return null; W.cell.set(p.k, p); }
    else if (t.cat === 'dig') { p.x = cx(i) + 2; p.z = cx(j) + 2; p.k = fk(i, j, -1) + 2e6; if (W.cell.has(p.k)) return null; W.cell.set(p.k, p); setDug(i, j, t.stairs ? 2 + (r & 3) : 1); }
    else { p.x = x; p.z = z; p.y = L * LH + (L !== 0 || W.cell.has(fk(i, j, 0)) ? FT : 0); if (L === -1) p.y = -LH; }
    W.pieces.set(id, p); if (t.cat !== 'dig') { draw(p); solid(p); if (p.hp < 1) W.dmgLook(p); } if (t.lamp) W.lamps.add(p); if (t.trap) (t.trap.k === 'turret' ? W.turrets : W.zones).add(p); if (t.heal || t.fix) W.zones.add(p);
    if (L === 0 && t.cat !== 'wall') G.R.setCell(i, j, undefined, true); if (t.core && o >= 0) W.plots[o].core = p; W.gen++; if (fx) { G.fx.build(p.x, Math.max(p.y, -LH), p.z, t.dep ? .7 : 1.8); } return p;
  };
  W.rem = (id, how, dir) => {
    const p = W.pieces.get(id); if (!p) return; W.pieces.delete(id); const t = p.t; if (p.k !== undefined) (t.cat === 'wall' ? W.edge : W.cell).delete(p.k);
    p.vis?.forEach(h => h.b.del(h)); p.col?.forEach(delC); W.lamps.delete(p); W.turrets.delete(p); W.zones.delete(p); W.anim.delete(p); if (t.cat === 'dig') setDug(p.i, p.j, 0); if (p.L === 0 && t.cat !== 'wall' && ![...W.pieces.values()].some(o => o.L === 0 && o.i === p.i && o.j === p.j && o.t.cat !== 'wall')) G.R.setCell(p.i, p.j, undefined, false);
    if (t.core && p.o >= 0 && W.plots[p.o].core === p) W.plots[p.o].core = null; W.gen++;
    if (how === 1) { const c = t.mat ? t.mat.c : t.color, sn = t.mat ? t.mat.snd : t.gen || t.trap || t.store?.safe ? 'metal' : 'wood'; if (t.cat === 'wall') G.fx.crumble(p, 4, t.st.k === 'half' ? 1.1 : 3.2, .3, p.r ? Math.PI / 2 : 0, c, sn, dir); else if (t.mat) G.fx.crumble(p, 4, .4, 4, 0, c, sn, dir); else G.fx.crumble(p, t.r * 1.6, t.h, t.r * 1.6, 0, c, sn, dir); G.snd.play(sn === 'glass' ? 'glass' : 'crumble', p); if (t.boom) G.fx.boom(V(p.x, p.y + .5, p.z), 5); if (t.gen || t.store) G.fx.coins(V(p.x, p.y + .6, p.z), 24); }
    return p;
  };
  W.dmgLook = p => { for (const h of p.vis || []) h.b.damage(h, G.clamp((1 - p.hp) * 1.15, 0, 1)); };
  W.setHp = (id, h) => { const p = W.pieces.get(id); if (!p) return; p.hp = h; W.dmgLook(p); };
  W.door = (id, op) => { const p = W.pieces.get(id); if (!p || !p.t.st?.leaf || p.op === !!op) return; p.op = !!op; p.col.forEach(delC); solid(p); W.anim.add(p); W.gen++; G.snd.play('door', p, .8); };
  W.clear = () => { for (const id of [...W.pieces.keys()]) W.rem(id); for (const id of [...W.drops.keys()]) W.delDrop(id); for (const p of W.plots) { p.owner = null; p.name = ''; p.u = {}; p.core = null; p.shield = 0; } for (const o of W.out) { o.owner = null; o.k = 0; o.by = null; } W.looks(); };
  W.blueprint = pl => { const out = []; for (const p of W.pieces.values()) if (p.o === pl.i) out.push([p.t.id, p.i - pl.ci, p.j - pl.cj, p.L, p.r, p.t.dep ? G.r2(p.x - pl.x0) : 0, p.t.dep ? G.r2(p.z - pl.z0) : 0, p.hp > .99 ? 1 : G.r2(p.hp), p.d || 0]); return out.sort((a, b) => (a[0][0] === 'd' ? 0 : 1) - (b[0][0] === 'd' ? 0 : 1)); };

  // money in a generator right now (nothing has to be sent: everybody can work it out)
  W.genRate = p => p.t.gen.rate * (p.o >= 0 ? 1 + (W.plots[p.o].u.gen || 0) * .15 : 1);
  W.genCap = p => p.t.gen.cap * (p.o >= 0 ? (1 + (W.plots[p.o].u.cap || 0) * .25) * (1 + (W.plots[p.o].u.gen || 0) * .15) : 1);
  W.genMoney = p => { const d = p.d || {}; return Math.min(W.genCap(p), (d.m || 0) + Math.max(0, G.now() - (d.t || G.now())) * W.genRate(p)); };
  W.worth = pl => { let s = 0; for (const p of W.pieces.values()) if (p.o === pl.i) s += p.t.gen ? W.genMoney(p) : p.t.store && p.d ? (p.d.m || 0) + (p.d.w ? p.d.w.length * 300 : 0) : 0; return s; };

  // ---------- may this be placed here? ----------
  W.fits = (t, i, j, L, r, x, z, pl) => {
    const c = t.cat, I = i - pl.ci, J = j - pl.cj;
    if (c === 'wall') { if (I < 0 || J < 0 || I > (r ? 10 : 9) || J > (r ? 9 : 10) || L < -1 || L > 3) return 0; if (W.edge.has(ek(i, j, L, r))) return 0; if (L === -1) { const a = dug[j * NC + i], b = r ? dug[j * NC + i - 1] : dug[(j - 1) * NC + i]; return a && b ? 1 : 0; } return 1; }
    if (I < 0 || J < 0 || I > 9 || J > 9 || L > 4 || L < -1) return 0; const dg = dug[j * NC + i];
    if (c === 'dig') return dg || L !== -1 ? 0 : t.stairs && (W.cell.has(fk(i, j, 0)) || W.cell.has(fk(i, j, 0) + 1e6)) ? 0 : 1;
    if (c === 'floor') return W.cell.has(fk(i, j, L)) || L === -1 || (L === 0 && dg > 1) || W.cell.has(fk(i, j, L - 1) + 1e6) ? 0 : 1;
    if (c === 'stairs') return L < 0 || W.cell.has(fk(i, j, L) + 1e6) || W.cell.has(fk(i, j, L + 1)) || (L === 0 && dg > 1) ? 0 : 1;
    if (L === -1 && dg !== 1) return 0; if (L === 0 && dg > 1) return 0; if (L > 0 && !W.cell.has(fk(i, j, L))) return 0; if (W.cell.has(fk(i, j, L) + 1e6)) return 0;
    for (const p of W.pieces.values()) if (p.t.dep && p.L === L && p.o === pl.i) { const d = Math.hypot(p.x - x, p.z - z), f = p.t.id === 'u.rug' || t.id === 'u.rug'; if (!f && d < (p.t.r + t.r) * .82) return 0; }
    return 1;
  };
  // what hangs in the air after something broke? Pieces hold each other up through shared corners. Returns ids that must fall.
  W.unsupported = pl => {
    const node = new Map(), L0 = [], seen = new Set(), N = (i, j, L) => (L * 100 + j) * 100 + i, link = (n, p) => { const l = node.get(n); l ? l.push(p) : node.set(n, [p]); };
    const all = []; for (const p of W.pieces.values()) if (p.o === pl && p.L >= 0 && p.t.mat) { const { i, j, L } = p, c = p.t.cat; p.nd = c === 'wall' ? (p.r ? [N(i, j, L), N(i, j + 1, L), N(i, j, L + 1), N(i, j + 1, L + 1)] : [N(i, j, L), N(i + 1, j, L), N(i, j, L + 1), N(i + 1, j, L + 1)]) : c === 'floor' ? [N(i, j, L), N(i + 1, j, L), N(i, j + 1, L), N(i + 1, j + 1, L)] : [N(i, j, L), N(i + 1, j, L), N(i, j + 1, L), N(i + 1, j + 1, L), N(i, j, L + 1), N(i + 1, j, L + 1), N(i, j + 1, L + 1), N(i + 1, j + 1, L + 1)]; all.push(p); for (const n of p.nd) link(n, p); if (L === 0) { L0.push(p); seen.add(p); } }
    while (L0.length) { const p = L0.pop(); for (const n of p.nd) for (const o of node.get(n)) if (!seen.has(o)) { seen.add(o); L0.push(o); } }
    const out = all.filter(p => !seen.has(p)), gone = new Set(out); for (const p of W.pieces.values()) if (p.o === pl && p.t.dep && p.L > 0) { const f = W.cell.get(fk(p.i, p.j, p.L)); if (!f || gone.has(f)) out.push(p); } return out.map(p => p.id);
  };

  // ---------- raycast ----------
  // o: { bul: bullets pass bars, who: id whose phase walls do not count, flat: also hit flat things, skip: piece }
  W.ray = (ox, oy, oz, dx, dy, dz, max, o = {}) => {
    let best = max, hit = null, nx = 0, ny = 0, nz = 0; const st = ++stamp, own = o.who ? W.plotOf(o.who) : null;
    const test = c => {
      if (c.s === st) return; c.s = st; if ((o.bul && c.nb) || (c.flat && !o.flat) || (o.skip && c.p === o.skip) || (c.ph && own && c.p.o === own.i)) return; let a = 0, b = best, ax = 0, sg = 0;
      for (let k = 0; k < 3; k++) { const O = k === 0 ? ox : k === 1 ? oy : oz, D = k === 0 ? dx : k === 1 ? dy : dz, lo = k === 0 ? c.x0 : k === 1 ? c.y0 : c.z0, hi = k === 0 ? c.x1 : k === 1 ? c.y1 : c.z1; if (Math.abs(D) < 1e-8) { if (O < lo || O > hi) return; continue; } let t1 = (lo - O) / D, t2 = (hi - O) / D, s = -1; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; } if (t1 > a) { a = t1; ax = k; sg = s; } if (t2 < b) b = t2; if (a > b) return; }
      if (a < best && (a > 0 || sg)) { best = a; hit = c; nx = ax === 0 ? sg : 0; ny = ax === 1 ? sg : 0; nz = ax === 2 ? sg : 0; }
    };
    let i = Math.floor((ox + HF) / 4), j = Math.floor((oz + HF) / 4), t = 0; const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, di = Math.abs(dx) > 1e-9 ? 4 / Math.abs(dx) : 1e9, dj = Math.abs(dz) > 1e-9 ? 4 / Math.abs(dz) : 1e9; let ti = Math.abs(dx) > 1e-9 ? ((i + (si > 0 ? 1 : 0)) * 4 - HF - ox) / dx : 1e9, tj = Math.abs(dz) > 1e-9 ? ((j + (sj > 0 ? 1 : 0)) * 4 - HF - oz) / dz : 1e9;
    for (let n = 0; n < 160 && t <= best; n++) {
      const inn = i >= 0 && j >= 0 && i < NC && j < NC; if (inn) for (const c of grid[j * NC + i]) test(c); const tn = Math.min(ti, tj);
      if (dy < 0 && oy > 0) { const g = -oy / dy; if (g < best && g >= t - .001 && g <= tn + .001 && !(inn && dug[j * NC + i])) { best = g; hit = { ground: 1 }; nx = nz = 0; ny = 1; break; } } if (ti < tj) { t = ti; ti += di; i += si; } else { t = tj; tj += dj; j += sj; }
    }
    return hit ? { t: best, c: hit, p: hit.p || null, n: { x: nx, y: ny, z: nz }, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best } : null;
  };
  W.los = (a, b, o) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1; return !W.ray(a.x, a.y, a.z, dx / d, dy / d, dz / d, d - .05, o); };
  // highest surface at or below y
  W.floorUnder = (x, y, z, r = 0) => { let g = dug[ci(z) * NC + ci(x)] ? -LH : y > -1.6 ? 0 : -LH; for (const c of grid[ci(z) * NC + ci(x)]) if (c.y1 <= y && c.y1 > g && x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) g = c.y1; return g; };

  // ---------- moving a body: an upright cylinder against boxes ----------
  const near = []; const gather = (x, z, r) => { near.length = 0; const st = ++stamp, a = ci(x - r), b = ci(x + r), c = ci(z - r), d = ci(z + r); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (const o of grid[j * NC + i]) if (o.s !== st) { o.s = st; near.push(o); } return near; };
  W.gather = gather;
  W.headroom = (a, h) => { const l = gather(a.pos.x, a.pos.z, .4), own = W.plotOf(a.id); for (const c of l) if (c.y0 < a.pos.y + h && c.y1 > a.pos.y + .55 && !(c.ph && own && c.p.o === own.i) && a.pos.x > c.x0 - .24 && a.pos.x < c.x1 + .24 && a.pos.z > c.z0 - .24 && a.pos.z < c.z1 + .24) return false; return true; };
  W.move = (a, dt) => {
    const p = a.pos, v = a.vel, r = .3, h = a.h, n = Math.max(1, Math.ceil(Math.max(Math.hypot(v.x, v.z) * dt / .22, Math.abs(v.y) * dt / .5))), s = dt / n, own = W.plotOf(a.id); const was = a.ground; a.touch = null; a.ground = false; let land = 0;
    for (let k = 0; k < n; k++) {
      p.x = G.clamp(p.x + v.x * s, -HF + .5, HF - .5); p.z = G.clamp(p.z + v.z * s, -HF + .5, HF - .5); const l = gather(p.x, p.z, .5), step = was || v.y <= 0 ? .48 : .3;
      for (const c of l) {
        if (c.flat || c.y1 <= p.y + (c.st && was ? .92 : step) || c.y0 >= p.y + h || (c.ph && own && c.p.o === own.i)) continue; const qx = G.clamp(p.x, c.x0, c.x1), qz = G.clamp(p.z, c.z0, c.z1); let dx = p.x - qx, dz = p.z - qz, d = dx * dx + dz * dz; if (d >= r * r) continue;
        if (d > 1e-8) { d = Math.sqrt(d); dx /= d; dz /= d; p.x = qx + dx * r; p.z = qz + dz * r; } else { const e = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], m = e.indexOf(Math.min(...e)); dx = m === 0 ? -1 : m === 1 ? 1 : 0; dz = m === 2 ? -1 : m === 3 ? 1 : 0; if (m === 0) p.x = c.x0 - r; else if (m === 1) p.x = c.x1 + r; else if (m === 2) p.z = c.z0 - r; else p.z = c.z1 + r; }
        const vn = v.x * dx + v.z * dz; if (vn < 0) { a.bump = Math.max(a.bump || 0, -vn); v.x -= dx * vn; v.z -= dz * vn; } if (c.p) a.touch = c.p;
      }
      const y0 = p.y; p.y += v.y * s; const dg = dug[ci(p.z) * NC + ci(p.x)]; let g = dg ? -LH - .5 : -0, top = 1e9; if (!dg && y0 < -1.2) g = -LH;
      for (const c of l) { if (p.x < c.x0 - r * .75 || p.x > c.x1 + r * .75 || p.z < c.z0 - r * .75 || p.z > c.z1 + r * .75 || c.flat || (c.ph && own && c.p.o === own.i)) continue; if (c.y1 <= y0 + (c.st && was ? .92 : step) && c.y1 > g) g = c.y1; else if (c.y0 >= y0 + h - .25 && c.y0 < top) top = c.y0; }
      if (v.y > 0 && p.y + h > top) { p.y = Math.max(g, top - h); v.y = 0; }
      if (p.y <= g + .001 || (was && v.y <= 0 && p.y - g < .5 && !a.jumped)) { if (v.y < land) land = v.y; if (g > y0 + .02 || (g < y0 - .02 && was)) a.stepY = (a.stepY || 0) + y0 - g; p.y = g; v.y = 0; a.ground = true; }
    }
    return land;
  };
  // one ragdoll joint against the world
  W.pushPoint = (p, o, r) => {
    const i = ci(p.x), j = ci(p.z), dg = dug[j * NC + i], under = p.y < -.6 || dg; let hit = 0; if (!dg && p.y < r && p.y > -1.4) { p.y = r; hit = 1; }
    if (under && p.y < -LH + r) { p.y = -LH + r; hit = 1; }
    for (const c of grid[j * NC + i]) {
      if (c.flat || p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r || p.y < c.y0 - r || p.y > c.y1 + r) continue;
      const e = [p.x - c.x0 + r, c.x1 + r - p.x, p.y - c.y0 + r, c.y1 + r - p.y, p.z - c.z0 + r, c.z1 + r - p.z]; if (o.y >= c.y1 - .1) e[3] *= .25; let m = 0; for (let k = 1; k < 6; k++) if (e[k] < e[m]) m = k; if (m === 0) p.x = c.x0 - r; else if (m === 1) p.x = c.x1 + r; else if (m === 2) p.y = c.y0 - r; else if (m === 3) p.y = c.y1 + r; else if (m === 4) p.z = c.z0 - r; else p.z = c.z1 + r; hit = 1;
    }
    if (hit) { o.x += (p.x - o.x) * .4; o.z += (p.z - o.z) * .4; } p.x = G.clamp(p.x, -HF + .3, HF - .3); p.z = G.clamp(p.z, -HF + .3, HF - .3); return hit;
  };

  // ---------- loot on the ground ----------
  let bagG;
  W.addDrop = a => { const [id, x, y, z, m, w] = a; if (W.drops.has(id)) return; bagG = bagG || M.build([M.P.S(.24, 0, .22, 0, 0xb98a55, { r: 1 }), M.P.C(.1, .14, .14, 0, .46, 0, 0xb98a55, { r: 1 }), M.P.T(.11, .025, 0, .42, 0, 0xd8452e), M.P.C(.1, .1, .02, 0, .24, .235, 0xffc83d, { rx: 1.57, m: 1 })]); const me = new THREE.Mesh(bagG, G.R.prop); me.castShadow = true; const s = G.clamp(.8 + Math.log10(1 + m + (w?.length || 0) * 300) * .13, .8, 1.7); me.scale.setScalar(s); me.position.set(x, y, z); G.R.scene.add(me); W.drops.set(id, { id, x, y, z, m, w: w || [], me, b: G.time }); };
  W.delDrop = id => { const d = W.drops.get(id); if (!d) return; G.R.scene.remove(d.me); W.drops.delete(id); return d; };

  // ---------- fixed scenery ----------
  W.bushes = []; W.trees = [];
  W.init = () => {
    const r = G.rng(2024), sc = G.R.scene, free = (x, z, m) => !W.plots.some(p => x > p.x0 - m && x < p.x0 + 40 + m && z > p.z0 - m && z < p.z0 + 40 + m) && !G.R.onRoad(x, z) && !G.R.onRoad(x + m, z) && !G.R.onRoad(x - m, z) && !G.R.onRoad(x, z + m) && !G.R.onRoad(x, z - m) && Math.hypot(x, z) > 18 && !W.out.some(o => Math.hypot(o.x - x, o.z - z) < 8 + m) && !G.R.onPath(x, z) && !NEU.some(n => { const X = cx(n[1]), Z = cx(n[2]); return x > X - m && x < X + 12 + m && z > Z - m && z < Z + 16 + m; });
    const tr = [], bu = []; for (let k = 0; k < 4000 && tr.length < (G.touch ? 70 : 120); k++) { const x = (r() - .5) * 274, z = (r() - .5) * 274; if (free(x, z, 1.6) && !tr.some(t => Math.hypot(t[0] - x, t[1] - z) < 5)) tr.push([x, z, .8 + r() * .7, r() * 6.3, Math.floor(r() * 3)]); }
    for (let k = 0; k < 6000 && bu.length < 90; k++) { const x = (r() - .5) * 270, z = (r() - .5) * 270; if (free(x, z, .8) && !bu.some(t => Math.hypot(t[0] - x, t[1] - z) < 4.5) && !tr.some(t => Math.hypot(t[0] - x, t[1] - z) < 2)) bu.push([x, z, .9 + r() * .5, r() * 6.3]); }
    const lm = G.R.leafMat(), k = G.touch ? .5 : 1, crown = [[[0, 4.6, 0, 1.5], [1, 3.9, .4, 1.1], [-.9, 4, -.5, 1.15], [.2, 3.7, -1, 1], [0, 5.5, .2, 1]], [[0, 3.4, 0, 1.25], [0, 4.5, 0, 1], [0, 5.5, 0, .75], [.4, 2.8, .5, .9], [-.5, 2.8, -.3, .9]], [[0, 4.1, 0, 1.7], [1.2, 4.4, -.6, 1.1], [-1.1, 4.5, .7, 1.1], [.3, 5.2, .8, .9]]];
    const mk = (l, geo, mat, cols, y = 0) => { if (!l.length) return; const g = geo, C = new Float32Array(l.length * 3), im = new THREE.InstancedMesh(g, mat, l.length); l.forEach((t, i) => { place(t[0], y, t[1], t[3], t[2], t[2], t[2]); im.setMatrixAt(i, m4); col.set(cols[i % cols.length]); C.set([col.r, col.g, col.b], i * 3); }); g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 3)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; sc.add(im); return im; };
    const trunk = M.build([M.P.C(.13, .26, 3.4, 0, 1.6, 0, 0x6b4a30, { r: 1 }), M.P.C(.05, .1, 1.6, .5, 3.1, .1, 0x6b4a30, { rz: -.8, r: 1 }), M.P.C(.05, .1, 1.5, -.45, 3.2, -.2, 0x6b4a30, { rz: .75, r: 1 }), M.P.C(.1, .36, .4, 0, .12, 0, 0x5d4029, { r: 1 })]); mk(tr, trunk, G.R.prop, [0xffffff]);
    crown.forEach((b, i) => mk(tr.filter(t => t[4] === i), G.R.leafGeo(b, Math.round(800 * k), .31, 11 + i), lm, [[0x6f9a3a, 0x7fa845, 0x5d8a36], [0x4f7f3a, 0x5d8c40, 0x46733a], [0x8aa843, 0xa8a844, 0x789a3c]][i])); mk(bu, G.R.leafGeo([[0, .55, 0, .95], [.6, .45, .3, .7], [-.6, .45, -.2, .75], [.1, .4, -.65, .7], [-.1, .4, .7, .65]], Math.round(680 * k), .175, 31), lm, [0x6a9440, 0x7aa348, 0x5b8438]);
    for (const t of tr) { addC({ x0: t[0] - .2 * t[2], x1: t[0] + .2 * t[2], z0: t[1] - .2 * t[2], z1: t[1] + .2 * t[2], y0: 0, y1: 4, tree: 1 }); W.trees.push({ x: t[0], z: t[1] }); } for (const b of bu) W.bushes.push({ x: b[0], z: b[1], r: 1.25 * b[2] });
    // plot borders, name boards, outpost masts, market fountain
    for (const p of W.plots) { p.mat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0x888888, emissiveIntensity: .35, roughness: .6 }); const gs = []; for (const [x, z, w, d] of [[20, -.4, 40.8, .16], [20, 40.4, 40.8, .16], [-.4, 20, .16, 40.8], [40.4, 20, .16, 40.8]]) gs.push(M.softBox(w, .12, d, .04).translate(p.x0 + x, .06, p.z0 + z)); for (const [x, z] of [[-.4, -.4], [40.4, -.4], [-.4, 40.4], [40.4, 40.4]]) gs.push(M.softBox(.34, 1, .34, .06).translate(p.x0 + x, .5, p.z0 + z)); p.line = new THREE.Mesh(M.join(gs), p.mat); p.line.receiveShadow = true; sc.add(p.line); }
    for (const o of W.out) { o.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: .4, roughness: .7, side: THREE.DoubleSide }); const base = new THREE.Mesh(M.build([M.P.C(1.1, 1.3, .3, 0, .15, 0, 0x8d8c86), M.P.C(.06, .09, 7, 0, 3.6, 0, 0x9aa4ad, { m: 1 }), M.P.S(.14, 0, 7.15, 0, 0xffc83d, { m: 1 })]), G.R.prop); base.position.set(o.x, 0, o.z); base.castShadow = true; sc.add(base); o.flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3, 10, 4).translate(1.1, 0, 0), o.mat); o.flag.position.set(o.x, 2, o.z); o.flag.castShadow = true; sc.add(o.flag); o.disc = new THREE.Mesh(new THREE.RingGeometry(4.75, 5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6, depthWrite: false })); o.disc.position.set(o.x, .05, o.z); sc.add(o.disc); addC({ x0: o.x - .9, x1: o.x + .9, z0: o.z - .9, z1: o.z + .9, y0: 0, y1: .3 }); addC({ x0: o.x - .1, x1: o.x + .1, z0: o.z - .1, z1: o.z + .1, y0: 0, y1: 7 }); }
    const f = new THREE.Mesh(M.build([M.P.C(3.4, 3.6, .7, 0, .35, 0, 0xb5aa96), M.P.C(3, 3, .08, 0, .68, 0, 0x4fa8c8, { r: .08, e: .12 }), M.P.C(.5, .7, 1.6, 0, 1.3, 0, 0xb5aa96), M.P.C(1.4, .6, .3, 0, 2.1, 0, 0xc4b9a4), M.P.C(1.2, 1.2, .06, 0, 2.25, 0, 0x4fa8c8, { r: .08, e: .12 }), M.P.S(.35, 0, 2.6, 0, 0xffc83d, { m: 1 })]), G.R.prop); f.castShadow = f.receiveShadow = true; sc.add(f); addC({ x0: -3, x1: 3, z0: -3, z1: 3, y0: 0, y1: .7 }); addC({ x0: -.7, x1: .7, z0: -.7, z1: .7, y0: 0, y1: 2.9 }); W.looks();
  };
  W.looks = () => { for (const p of W.plots) if (p.mat) { const c = p.owner ? p.color : '#77736a'; p.mat.color.set(c); p.mat.emissive.set(c); p.mat.emissiveIntensity = p.owner ? .45 : .05; } for (const o of W.out) if (o.mat) { const c = o.owner ? o.color : '#f2efe6'; o.mat.color.set(c); o.mat.emissive.set(c); o.disc.material.color.set(c); } };
  // [prefab name, cell, cell, quarter turns, material]
  const NEU = W.NEU = [['Two-Storey House', 22, 30, 0, 'brick'], ['Garage', 31, 22, 0, 'corr'], ['Open Pavilion', 45, 31, 0, 'marble'], ['Long Hall', 31, 44, 0, 'log'], ['Family House', 36, 22, 0, 'white'], ['Watchtower', 22, 37, 0, 'stone'], ['L-Shaped Villa', 45, 35, 0, 'plaster'], ['Gatehouse', 36, 45, 0, 'sand']];

  W.frame = dt => {
    for (const p of W.anim) { const g = p.op ? 1 : 0; p.ok = p.ok < g ? Math.min(g, p.ok + dt * 4.5) : Math.max(g, p.ok - dt * 4.5); leafAt(p); if (p.ok === g) W.anim.delete(p); }
    for (const d of W.drops.values()) { d.me.rotation.y = G.time * 1.4; d.me.position.y = d.y + .08 + Math.sin(G.time * 2.6 + d.x) * .07; if (Math.random() < dt * 2.5) G.fx.p(d.x + G.rand(-.4, .4), d.y + .2, d.z + G.rand(-.4, .4), 0, 1.1, 0, .9, .07, .01, 0xffdc6a, 1, 1, 4); }
    for (const o of W.out) if (o.flag) { o.flag.position.y = G.lerp(o.flag.position.y, o.owner ? 6.2 : 2.2, .03); const a = o.flag.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i); a.setZ(i, Math.sin(x * 2.6 - G.time * 6) * .13 * x); } a.needsUpdate = true; o.flag.geometry.computeVertexNormals(); }
    if (Math.hypot(G.cam.position.x, G.cam.position.z) < 45) for (let i = 0; i < (G.R.q ? 3 : 1); i++) { const a = G.rand(6.28); G.fx.p(Math.cos(a) * 1.2, 2.2, Math.sin(a) * 1.2, Math.cos(a) * 1.1, .6, Math.sin(a) * 1.1, .85, .05, .07, 0xbfe8f5, .7, .3, 0, 8); }
  };
})();
