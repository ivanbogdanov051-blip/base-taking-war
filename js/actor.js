'use strict';
// A person made of soft boxes (the one from Broken Flight, without the jetpack). Players, bots and remote players are all Actors.
// `sim` ones are simulated on this machine, the others are shown from what the network says.
(() => {
  const V = G.V, W = G.world, M = G.M, lerp = G.lerp, clamp = G.clamp;
  // part: size, parent, joint on the parent, offset from the joint to the centre
  const PARTS = [
    { s: [.5, .2, .33], p: -1 }, { s: [.6, .66, .37], p: 0, j: [0, .06, 0], o: [0, .32, 0] }, { s: [.53, .53, .53], p: 1, j: [0, .31, 0], o: [0, .275, 0] },
    { s: [.23, .43, .25], p: 1, j: [.415, .24, 0], o: [0, -.15, 0] }, { s: [.22, .42, .24], p: 3, j: [0, -.19, 0], o: [0, -.19, 0] }, { s: [.23, .43, .25], p: 1, j: [-.415, .24, 0], o: [0, -.15, 0] }, { s: [.22, .42, .24], p: 5, j: [0, -.19, 0], o: [0, -.19, 0] },
    { s: [.25, .5, .28], p: 0, j: [.132, -.06, 0], o: [0, -.23, 0] }, { s: [.24, .5, .27], p: 7, j: [0, -.21, 0], o: [0, -.23, 0] }, { s: [.25, .5, .28], p: 0, j: [-.132, -.06, 0], o: [0, -.23, 0] }, { s: [.24, .5, .27], p: 9, j: [0, -.21, 0], o: [0, -.23, 0] }
  ].map(p => ({ ...p, sv: V(...p.s), jv: V(...(p.j || [0, 0, 0])), ov: V(...(p.o || [0, 0, 0])) }));
  // hands and shoes a touch darker, then the two eyes. HS: clothes were drawn for a head of .36
  const DECO = [[4, [.235, .15, .255], [0, -.165, 0], 1], [6, [.235, .15, .255], [0, -.165, 0], 1], [8, [.255, .14, .34], [0, -.2, .02], 1], [10, [.255, .14, .34], [0, -.2, .02], 1], [2, [.1, .15, .03], [.125, .045, .263], 2], [2, [.1, .15, .03], [-.125, .045, .263], 2]].map(d => [d[0], V(...d[1]), V(...d[2]), d[3]]), HS = V(1.475, 1.475, 1.475), BS = V(1.25, 1.22, 1.27), SHADE = .8;
  const TALL = [2.2, 1.4, .62], RUN = 12; // heights standing, sneaking, crawling; running speed in metres per second
  const PER = 17, MAXA = 40, m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), a1 = V(), a2 = V(), a3 = V(), bx = V(), by = V(), bz = V(), col = new THREE.Color(), dark = new THREE.Color(), tmp = new THREE.Color(), ONE = V(1, 1, 1), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const ICE = new THREE.Color(0xa8e4ff), CHAR = new THREE.Color(0x3a2a20), TOX = new THREE.Color(0x8fd63a), EYE = new THREE.Color(0x121416);
  let mesh, used = 0; G.actors = new Map();
  const A = G.A = { PARTS };
  A.init = () => { mesh = new THREE.InstancedMesh(M.softBox(1, 1, 1, .075), new THREE.MeshStandardMaterial({ roughness: .5, metalness: .03 }), PER * MAXA); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.setColorAt(0, col); mesh.count = 0; G.R.scene.add(mesh); };

  // ---------- geometry of held things and clothes, shared between everybody who uses the same one ----------
  const gc = new Map(); const cached = (k, f) => { let g = gc.get(k); if (!g) { if (gc.size > 160) { const o = gc.keys().next().value; gc.get(o).dispose(); gc.delete(o); } gc.set(k, g = f()); } else { gc.delete(k); gc.set(k, g); } return g; };
  A.weaponGeo = w => cached('w' + w.id, () => M.build(w.arch.parts, w.color, w.glow));
  A.hatGeo = (k, c) => cached('h' + k + c, () => M.build(G.HATS[k].parts, c));

  // ---------- ragdoll: 15 joints joined by sticks ----------
  const REST = [[0, 1.965, .01], [0, 1.38, 0], [0, 1, 0], [.415, 1.28, 0], [.415, .89, .02], [-.415, 1.28, 0], [-.415, .89, .02], [.132, .5, .01], [.132, .07, 0], [-.132, .5, .01], [-.132, .07, 0], [.415, 1.62, 0], [-.415, 1.62, 0], [.132, .94, 0], [-.132, .94, 0]];
  const CONS = [[1, 0], [11, 3], [3, 4], [12, 5], [5, 6], [13, 7], [7, 8], [14, 9], [9, 10], [1, 11], [1, 12], [11, 12], [2, 13], [2, 14], [13, 14], [1, 2], [11, 13], [12, 14], [11, 14], [12, 13], [0, 11], [0, 12], [1, 13], [1, 14]].map(([a, b]) => [a, b, Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1], REST[a][2] - REST[b][2])]);
  const LIM = [[0, 2, .76], [11, 4, .3], [12, 6, .3], [13, 8, .4], [14, 10, .4], [4, 2, .36], [6, 2, .36], [7, 9, .24], [8, 10, .25], [7, 1, .6], [9, 1, .6], [3, 2, .4], [5, 2, .4], [4, 0, .4], [6, 0, .4]];
  const RAD = [.26, .24, .2, .11, .11, .11, .11, .13, .11, .13, .11, .12, .12, .13, .13];
  // which part ends define which joint: [part, local offset]
  const FROM = [[2, [0, 0, 0]], [1, [0, 0, 0]], [0, [0, 0, 0]], [3, [0, -.19, 0]], [4, [0, -.2, 0]], [5, [0, -.19, 0]], [6, [0, -.2, 0]], [7, [0, -.21, 0]], [8, [0, -.2, 0]], [9, [0, -.21, 0]], [10, [0, -.2, 0]], [1, [.415, .24, 0]], [1, [-.415, .24, 0]], [0, [.132, -.06, 0]], [0, [-.132, -.06, 0]]].map(f => [f[0], V(...f[1])]);
  class Rag {
    constructor(a, vx, vy, vz, spin = 1) {
      this.p = []; this.o = []; this.t = 0; this.calm = 0; const s = spin * .02;
      FROM.forEach(([i, l], k) => { const p = V().copy(l).applyQuaternion(a.wq[i]).add(a.wp[i]); if (p.y > -.3 && p.y < RAD[k]) p.y = RAD[k]; this.p.push(p); const top = p.y - a.pos.y - .9; this.o.push(V(p.x - vx / 60 - (vx * .004 * top) - G.rand(-s, s), p.y - vy / 60 - G.rand(-s, s), p.z - vz / 60 - (vz * .004 * top) - G.rand(-s, s))); });
      this.acc = 0;
    }
    push(x, y, z, k) { const s = 1 / 60; this.p.forEach((p, i) => { if (k === undefined || i === k) { this.o[i].x -= x * s; this.o[i].y -= y * s; this.o[i].z -= z * s; } }); }
    step(dt, a) {
      this.t += dt; this.acc = Math.min(this.acc + dt, .05); const h = 1 / 60; const P = this.p, O = this.o;
      while (this.acc >= h) {
        this.acc -= h; const lift = a.fx.lift > G.time ? 5 : 21, g = lift * h * h;
        for (let i = 0; i < 15; i++) { const p = P[i], o = O[i]; let vx = (p.x - o.x) * .992, vy = (p.y - o.y) * .992, vz = (p.z - o.z) * .992; const l = Math.hypot(vx, vy, vz); if (l > .75) { const k = .75 / l; vx *= k; vy *= k; vz *= k; } o.copy(p); p.x += vx; p.y += vy - g; p.z += vz; }
        if (a.fx.shock > G.time) for (let i = 3; i < 11; i++) P[i].add(a1.set(G.rand(-.03, .03), G.rand(-.02, .04), G.rand(-.03, .03)));
        const hb = a.heldBy && G.actors.get(a.heldBy); if (hb) { const s = Math.sin(hb.yaw), c = Math.cos(hb.yaw); a1.set(hb.pos.x + s * 1.05, hb.pos.y + 1.7, hb.pos.z + c * 1.05); P[1].lerp(a1, .5); O[1].lerp(P[1], .35); }
        if (!a.sim && a.net) { const d = a1.subVectors(a.net.p, P[2]); d.y += .4; if (d.length() > 5) { P.forEach(p => p.add(d)); O.forEach(p => p.add(d)); } else { d.multiplyScalar(.04); P[1].add(d); P[2].add(d); } }
        for (let n = 0; n < 7; n++) {
          for (const [i, j, r] of CONS) { const p = P[i], q = P[j], x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, d = Math.hypot(x, y, z) || .001, k = (d - r) / d * .5; p.x += x * k; p.y += y * k; p.z += z * k; q.x -= x * k; q.y -= y * k; q.z -= z * k; }
          for (const [i, j, r] of LIM) { const p = P[i], q = P[j], x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, d = Math.hypot(x, y, z) || .001; if (d < r) { const k = (d - r) / d * .5; p.x += x * k; p.y += y * k; p.z += z * k; q.x -= x * k; q.y -= y * k; q.z -= z * k; } }
          if (n % 3 === 2 || n === 6) for (let i = 0; i < 15; i++) { const vy = P[i].y - O[i].y; if (W.pushPoint(P[i], O[i], RAD[i]) && vy < -.13 && i < 3 && this.t - (this.th || 0) > .25) { this.th = this.t; G.snd.play('land', P[i], Math.min(1, -vy * 3)); G.fx.dust(P[i], 5, .5); } }
        }
      }
      const v = Math.hypot(P[2].x - O[2].x, P[2].y - O[2].y, P[2].z - O[2].z) * 60; this.calm = v < 1.3 ? this.calm + dt : 0; a.vel.set((P[2].x - O[2].x) * 60, (P[2].y - O[2].y) * 60, (P[2].z - O[2].z) * 60);
    }
    // joints -> body parts
    write(a) {
      const P = this.p, wp = a.wp, wq = a.wq, bas = (i, up, right) => { by.copy(up).normalize(); bx.copy(right).addScaledVector(by, -right.dot(by)); if (bx.lengthSq() < 1e-6) bx.set(1, 0, 0).addScaledVector(by, -by.x); bx.normalize(); bz.crossVectors(bx, by); wq[i].setFromRotationMatrix(m4.makeBasis(bx, by, bz)); };
      const hip = a1.subVectors(P[13], P[14]).clone(), sh = a2.subVectors(P[11], P[12]).clone(), up = a3.subVectors(P[1], P[2]).clone();
      bas(0, up, hip); wp[0].copy(P[2]); bas(1, up, sh); wp[1].copy(P[1]); bas(2, a1.subVectors(P[0], P[1]), sh); wp[2].copy(P[0]);
      for (const [i, s, e, r, half] of [[3, 11, 3, sh, .15], [4, 3, 4, sh, .19], [5, 12, 5, sh, .15], [6, 5, 6, sh, .19], [7, 13, 7, hip, .23], [8, 7, 8, hip, .23], [9, 14, 9, hip, .23], [10, 9, 10, hip, .23]]) { a1.subVectors(P[s], P[e]); bas(i, a1, r); wp[i].copy(P[s]).addScaledVector(a1.normalize(), -half); }
    }
  }

  // ---------- emotes: t = time, S(part, x, y, z) sets angles, o = { lean, roll, bob, spin } ----------
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI;
  G.EMOTES = {
    wave: ['Wave', (t, S) => { S(5, -.2, 0, -2.6 + sin(t * 9) * .3); S(6, -.3); S(3, 0, 0, .12); S(2, 0, 0, sin(t * 4) * .1); }],
    cheer: ['Cheer', (t, S, o) => { const k = abs(sin(t * 6)); S(3, -2.8, 0, .4); S(5, -2.8, 0, -.4); S(4, -.3 - k * .5); S(6, -.3 - k * .5); o.bob = k * .25; S(7, -k * .3); S(9, -k * .3); S(8, k * .5); S(10, k * .5); }],
    clap: ['Clap', (t, S) => { const k = abs(sin(t * 9)) * .35; S(3, -1.2, 0, -.35 + k); S(5, -1.2, 0, .35 - k); S(4, -.7); S(6, -.7); }],
    salute: ['Salute', (t, S) => { S(5, -1.35, 0, -.9); S(6, -2.2); S(1, -.05); S(3, 0, 0, .05); }],
    point: ['Point', (t, S) => { S(5, -1.55, 0, 0); S(6, 0); S(3, 0, 0, .7); S(4, -1.5); S(2, 0, -.1, 0); }],
    laugh: ['Laugh', (t, S, o) => { const k = sin(t * 14) * .07; o.lean = -.12 + k; S(1, -.15 + k); S(2, -.35 + k); S(3, -.5, 0, .1); S(4, -1.9); S(5, -.5, 0, -.1); S(6, -1.9); }],
    bow: ['Bow', (t, S, o) => { const k = clamp(sin(t * 1.6), 0, 1); o.lean = k * .5; S(1, k * .55); S(2, k * .3); S(3, k * .4, 0, .5 * k); S(5, -k * .7, 0, .4 * k); S(6, -1.4 * k); S(7, -k * .5); S(9, -k * .5); }],
    facepalm: ['Facepalm', (t, S) => { S(5, -1.75, 0, .35); S(6, -2); S(2, .35, 0, sin(t * 3) * .08); S(1, .12); }],
    shrug: ['Shrug', (t, S) => { const k = clamp(sin(t * 2.4) * 1.4, 0, 1); S(3, -.4, 0, .5 + k * .3); S(5, -.4, 0, -.5 - k * .3); S(4, -1.5, 0, .6); S(6, -1.5, 0, -.6); S(2, 0, 0, k * .25); }],
    sit: ['Sit down', (t, S, o) => { o.down = .29; S(7, -1.5, 0, .25); S(8, 1.3); S(9, -1.5, 0, -.25); S(10, 1.3); S(3, .5, 0, .25); S(5, .5, 0, -.25); S(1, -.1); }],
    sleep: ['Lie down', (t, S, o) => { o.lean = -1.5; o.down = .16; S(3, -2.6, 0, .6); S(4, -1.6); S(5, -2.6, 0, -.6); S(6, -1.6); S(7, -.1, 0, .08); S(9, -.4, 0, -.05); S(10, .7); S(1, sin(t * 1.5) * .03); }],
    flex: ['Flex', (t, S) => { const k = sin(t * 5) * .12; S(3, 0, 0, 1.6); S(5, 0, 0, -1.6); S(4, 0, 0, 1.9 + k); S(6, 0, 0, -1.9 - k); S(1, -.08, sin(t * 2) * .3); }],
    pushups: ['Push-ups', (t, S, o) => { const k = (sin(t * 4.5) + 1) / 2; o.lean = 1.38 - k * .12; o.down = .36 + k * .18; S(3, -1.45, 0, .35 + (1 - k) * .4); S(5, -1.45, 0, -.35 - (1 - k) * .4); S(4, -(1 - k) * 1.2); S(6, -(1 - k) * 1.2); S(2, -.4); }],
    jacks: ['Jumping Jacks', (t, S, o) => { const k = (sin(t * 8) + 1) / 2; S(3, 0, 0, .1 + k * 2.6); S(5, 0, 0, -.1 - k * 2.6); S(7, 0, 0, k * .5); S(9, 0, 0, -k * .5); o.bob = abs(cos(t * 8)) * .16; }],
    tpose: ['T-Pose', (t, S) => { S(3, 0, 0, 1.57); S(5, 0, 0, -1.57); }],
    groove: ['Dance: Groove', (t, S, o) => { const k = sin(t * 7), c = cos(t * 7); o.roll = k * .1; o.spin = k * .35; S(1, 0, -k * .4, -k * .12); S(3, -.9 - k * .6, 0, .5); S(4, -1.5); S(5, -.9 + k * .6, 0, -.5); S(6, -1.5); S(7, -.25 - abs(k) * .2, 0, .15); S(8, .5 + abs(k) * .3); S(9, -.25 - abs(c) * .2, 0, -.15); S(10, .5 + abs(c) * .3); S(2, abs(c) * .2); }],
    floss: ['Dance: Floss', (t, S, o) => { const k = sin(t * 9), b = sin(t * 4.5) > 0 ? .5 : -.5; o.roll = -k * .13; S(1, 0, 0, k * .12); S(3, b, 0, k * .95); S(5, b, 0, k * .95); S(7, 0, 0, .08 + k * .12); S(9, 0, 0, -.08 + k * .12); }],
    robot: ['Dance: Robot', (t, S, o) => { const s = Math.floor(t * 3.2) % 8, p = [[-1.57, 0], [-1.57, -1.57], [0, -1.57], [0, -1.57], [-1.57, 0], [-2.6, -.6], [0, 0], [-1.57, -1.57]][s], r = [[0, -1.57], [0, -1.57], [-1.57, 0], [-1.57, -1.57], [-1.57, 0], [0, 0], [-2.6, -.6], [-1.57, -1.57]][s]; S(3, p[0], 0, .12); S(4, p[1]); S(5, r[0], 0, -.12); S(6, r[1]); S(2, 0, [.6, 0, -.6, 0, .4, -.4, .6, 0][s]); S(1, 0, [.3, 0, -.3, 0][s % 4]); o.spin = [0, .4, 0, -.4][s >> 1]; }],
    disco: ['Dance: Disco', (t, S, o) => { const k = sin(t * 5) > 0 ? 1 : 0; S(5, lerp(.4, -2.7, k), 0, lerp(.6, -.6, k)); S(6, 0); S(3, 0, 0, .7); S(4, -1.7); o.roll = lerp(.12, -.1, k); S(7, 0, 0, .25); S(9, -.15, 0, -.2); S(10, .35); S(2, -.2 * k, lerp(.3, -.4, k)); o.bob = abs(sin(t * 10)) * .03; }],
    wiggle: ['Dance: Noodle', (t, S, o) => { const w = i => sin(t * 8 - i) * .8; S(3, 0, 0, 1.5 + w(1) * .5); S(4, 0, 0, w(2)); S(5, 0, 0, -1.5 + w(0) * .5); S(6, 0, 0, w(-1)); S(1, 0, 0, w(.5) * .2); S(2, 0, 0, -w(.5) * .25); o.roll = w(1) * .08; }],
    spin: ['Dance: Spinner', (t, S, o) => { o.spin = t * 9; S(3, -.3, 0, 1.5); S(5, -.3, 0, -1.5); S(7, -.9); S(8, 1.5); }],
    headbang: ['Headbang', (t, S, o) => { const k = sin(t * 13); S(2, .25 + k * .5); S(1, .2 + k * .18); S(5, -1.1, 0, .3); S(6, -1.3 + sin(t * 26) * .2); S(3, -.9, 0, .5); S(4, -1.2); S(7, -.3, 0, .25); S(8, .4); S(9, -.1, 0, -.25); }],
    flip: ['Backflip', (t, S, o) => { const k = t % 1.5 / .8; if (k < 1) { o.lean = -k * PI * 2; o.bob = sin(k * PI) * 1.15; S(7, -1.4); S(8, 1.8); S(9, -1.4); S(10, 1.8); S(3, -1.2); S(5, -1.2); } else { S(7, -.5); S(8, .9); S(9, -.5); S(10, .9); S(3, -1.4, 0, .3); S(5, -1.4, 0, -.3); } }],
    worm: ['The Worm', (t, S, o) => { const k = t * 7; o.lean = 1.5 + sin(k) * .22; o.down = .24 + abs(sin(k)) * .1; S(1, -sin(k - 1) * .4); S(2, -.5); S(3, -2.5, 0, .3); S(5, -2.5, 0, -.3); S(7, sin(k - 2) * .4); S(9, sin(k - 2) * .4); S(8, .3 + sin(k - 3) * .4); S(10, .3 + sin(k - 3) * .4); }],
    chicken: ['Chicken', (t, S, o) => { const k = abs(sin(t * 10)); S(3, 0, 0, .5 + k * .6); S(4, 0, 0, -2.2); S(5, 0, 0, -.5 - k * .6); S(6, 0, 0, 2.2); S(2, sin(t * 10) * .35); S(7, -.6); S(8, 1); S(9, -.6); S(10, 1); o.lean = .25; }]
  };

  // ---------- name above the head ----------
  const tagTex = (a, t) => { const c = t || document.createElement('canvas'); c.width = 256; c.height = 72; const g = c.getContext('2d'); g.font = '600 30px Bahnschrift, "Roboto Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = 'rgba(16,32,36,.75)'; g.strokeText(a.name, 128, 34, 240); g.fillStyle = a.bot ? '#f7e3b4' : '#fff'; g.fillText(a.name, 128, 34, 240); const k = clamp(a.hp / a.maxHp, 0, 1); g.fillStyle = 'rgba(16,32,36,.7)'; g.beginPath(); g.roundRect(66, 48, 124, 14, 7); g.fill(); g.fillStyle = k > .5 ? '#74d98c' : k > .25 ? '#ffc83d' : '#ff6b4a'; g.beginPath(); g.roundRect(69, 51, Math.max(8, 118 * k), 8, 4); g.fill(); return c; };

  let seq = 1;
  class Actor {
    constructor(o) {
      this.id = o.id || 'b' + (seq++) + G.uid(); this.name = o.name || 'Player'; this.color = o.color || '#3f8fe0'; this.look = o.look || {}; this.kind = o.kind || 'net'; this.bot = this.kind === 'bot'; this.sim = o.sim ?? this.kind !== 'net';
      this.pos = V(o.x || 0, o.y || 0, o.z || 0); this.vel = V(); this.yaw = o.yaw || 0; this.pitch = 0; this.ground = true; this.stance = 0; this.h = TALL[0]; this.up = o.up || {}; this.maxHp = 100 + (this.up.hp || 0) * 20; this.hp = this.maxHp; this.money = o.money || 0; this.inv = o.inv || []; this.sel = 0; this.wid = -1; this.fx = {}; this.im = {}; this.cd = [0, 0, 0]; this.lastHurt = -9; this.loud = -9; this.prot = 0;
      this.wp = PARTS.map(() => V()); this.wq = PARTS.map(() => new THREE.Quaternion()); this.op = PARTS.map(() => V()); this.oq = PARTS.map(() => new THREE.Quaternion()); this.ang = new Float32Array(33); this.av = new Float32Array(33); this.tg = new Float32Array(33); this.phase = Math.random() * 6; this.lean = 0; this.roll = 0; this.bob = 0; this.spin = 0; this.py = 1; this.lastV = V(); this.swing = 0; this.blend = 0; this.recoil = 0; this.hats = []; this.blink = G.rand(3); this.side = V();
      this.col = new THREE.Color(this.color); this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tagTex(this)), transparent: true, depthWrite: false, toneMapped: false, fog: false })); this.tag.material.map.colorSpace = THREE.SRGBColorSpace; this.tag.renderOrder = 20; this.tag.visible = false; G.R.scene.add(this.tag); this.held = new THREE.Mesh(new THREE.BufferGeometry(), G.R.prop); this.held.castShadow = true; this.held.matrixAutoUpdate = false; this.held.visible = false; this.held.frustumCulled = false; G.R.scene.add(this.held); this.dress(); this.pose(.016); G.actors.set(this.id, this);
    }
    free() { G.actors.delete(this.id); G.R.scene.remove(this.tag, this.held); this.tag.material.map.dispose(); this.tag.material.dispose(); for (const h of this.hats) G.R.scene.remove(h.m); this.gone = 1; }
    dress() {
      for (const h of this.hats) G.R.scene.remove(h.m); this.hats = []; this.col.set(this.color);
      for (const s of ['head', 'face', 'neck', 'back']) { const l = this.look[s]; if (!l || !G.HATS[l[0]]) continue; const m = new THREE.Mesh(A.hatGeo(l[0], l[1] ?? G.HATS[l[0]].color), G.R.prop); m.castShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; G.R.scene.add(m); this.hats.push({ m, part: s === 'back' ? 1 : 2 }); } this.tagHp = -1;
    }
    get weapon() { return this.sim ? (this.inv[this.sel] ? G.W[this.inv[this.sel].id] : null) : G.WEAPONS[this.wid] || null; }
    get busy() { return this.dead || !!this.rag || this.fx.freeze > G.time || (this.fx.shock > G.time); }
    center(out = V()) { return this.rag ? out.copy(this.rag.p[1]) : out.set(this.pos.x, this.pos.y + this.h * .62, this.pos.z); }
    headPos(out = V()) { return out.copy(this.wp[2]); }
    eye(out = V()) { return out.set(this.pos.x, this.pos.y + (this.stance === 2 ? .48 : this.stance === 1 ? 1.45 : 2), this.pos.z); }

    // ---------- getting hurt (only called on the machine that simulates this actor) ----------
    // o: d damage, by attacker id, k [x,y,z] push, fx [names], rag seconds, src what did it
    hurt(o) {
      if (this.dead || !this.sim) return 0; const t = G.time; if (this.prot > t) return 0; let d = o.d || 0; const k = o.k;
      if (this.bubble > t || (this.parry > t && o.shot)) { G.fx.impact(this.center(a1), null, 'metal'); G.snd.play('metal', this.pos); return 0; }
      d *= .94 ** (this.up.armor || 0); if (this.bot && o.by && G.actors.get(o.by)?.bot) d *= .5; this.hp -= d; if (d > .5) { this.lastHurt = t; this.lastBy = o.by || this.lastBy; this.lastByT = o.by ? t : this.lastByT; }
      if (this === G.me && d > 0) { G.R.hurt(clamp(d / 45, .12, .7)); G.fx.shake = Math.min(1, G.fx.shake + clamp(d / 70, .04, .5)); if (d > 4) G.snd.play('hurt', null, .6); G.ui?.hurtFrom(o.by); }
      if (d > 2) { G.fx.ouch(this.center(a1), this.col.getHex(), clamp(d / 3, 4, 16)); this.av[1 * 3] += G.rand(-5, 5); this.av[2 * 3] -= 7; this.av[2 * 3 + 2] += G.rand(-6, 6); }
      for (const f of o.fx || []) this.addFx(f);
      const kl = k ? Math.hypot(k[0], k[1], k[2]) : 0; if (this.hp <= 0) { this.die(o, k); return d; }
      if (o.rag || kl > 14) { if (this.rag) this.rag.push(k ? k[0] : 0, k ? k[1] : 0, k ? k[2] : 0); else if (!(this.im.rag > t)) this.ragdoll(o.rag || .9 + kl * .02, k); else if (k) this.vel.add(a1.set(k[0], k[1], k[2])); }
      else if (k) { if (this.rag) this.rag.push(k[0], k[1], k[2]); else { this.vel.x += k[0]; this.vel.y = Math.max(this.vel.y, k[1]); this.vel.z += k[2]; if (k[1] > 2) this.jumped = .2; } } return d;
    }
    addFx(f) {
      const t = G.time, L = { burn: 3, slow: 2.6, freeze: 1.7, poison: 5, shock: .55, glue: .6, dizzy: 3, blind: 2.6, lift: 1.1, sleep: 2.6 }[f]; if (!L) return; if (this.im[f] > t) return; if (f === 'freeze') this.im.freeze = t + 4.5; if (f === 'shock') this.im.shock = t + 1.7; if (f === 'lift') { this.im.lift = t + 2.4; this.vel.y = Math.max(this.vel.y, 7); this.jumped = .2; this.rag?.push(0, 8, 0); }
      if (f === 'sleep') { this.im.sleep = t + 8; this.ragdoll(L); } this.fx[f] = t + L; if (f === 'blind' && this === G.me) G.ui?.flash();
    }
    ragdoll(sec, k) { if (this.dead && this.rag) return; if (!this.rag) { this.rag = new Rag(this, this.vel.x + (k ? k[0] : 0), this.vel.y + (k ? k[1] : 0), this.vel.z + (k ? k[2] : 0)); this.emote = null; if (this.holding) G.combat.letGo(this, false); } this.ragT = Math.max(this.ragT || 0, G.time + sec); }
    getUp() { const p = this.rag.p[2]; for (let i = 0; i < 11; i++) { this.op[i].copy(this.wp[i]); this.oq[i].copy(this.wq[i]); } this.pos.set(p.x, W.floorUnder(p.x, p.y + .25, p.z), p.z); if (p.y - this.pos.y > 1) this.pos.y = p.y - .7; this.rag = null; this.blend = 1; this.vel.set(0, 0, 0); this.ground = true; this.im.rag = G.time + .7; this.ang.fill(0); this.av.fill(0); this.heldBy = null; }
    die(o, k) { this.hp = 0; this.dead = true; this.deadAt = G.time; this.fx = {}; this.heldBy = null; this.ragdoll(99, k ? k.map(v => v * 1.15) : [0, 2, 0]); if (o && !o.by && this.lastByT > G.time - 8) o = { ...o, by: this.lastBy }; G.snd.play('die', this.pos); G.fx.pop(this.center(a1), this.col.getHex()); G.game.onDeath(this, o || {}); }
    revive(x, y, z) { this.dead = false; this.rag = null; this.blend = 0; this.hp = this.maxHp = 100 + (this.up.hp || 0) * 20; this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.fx = {}; this.stance = 0; this.h = TALL[0]; this.tele = G.time; G.fx.tele(this.pos, this.col.getHex()); G.snd.play('teleport', this.pos, .6); this.pose(.016); }
    warp(x, y, z) { G.fx.tele(this.pos, this.col.getHex()); this.rag = null; this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.stepY = 0; this.tele = G.time; G.fx.tele(this.pos, this.col.getHex()); G.snd.play('teleport', this.pos); }

    // ---------- movement. I: { x, z: wish direction in the world, jump, sprint, stance } ----------
    step(dt, I) {
      const t = G.time, f = this.fx, v = this.vel; this.recoil = Math.max(0, this.recoil - dt * 7); this.jumped = Math.max(0, (this.jumped || 0) - dt);
      if (f.burn > t) this.tick('burn', dt, 6); if (f.poison > t) this.tick('poison', dt, 4.5);
      if (!this.dead && this.hp < this.maxHp && t - this.lastHurt > 5 && !(f.poison > t)) this.hp = Math.min(this.maxHp, this.hp + (2 + (this.up.regen || 0) * 1.6) * dt);
      if (this.dead && !this.rag) return;
      if (this.rag) { this.rag.step(dt, this); const p = this.rag.p[2]; this.pos.set(p.x, p.y - .3, p.z); this.ground = false; if (!this.dead && !this.heldBy && t > this.ragT && (this.rag.calm > .15 || t > this.ragT + 2)) this.getUp(); return; }
      const lock = f.freeze > t || f.shock > t || this.hold > t, st = lock ? this.stance : I.stance || 0;
      // standing up needs room above the head
      if (st !== this.stance) { const H = TALL; if (st > this.stance || W.headroom(this, H[st])) { this.stance = st; } else if (this.stance === 2 && st === 0 && W.headroom(this, TALL[1])) this.stance = 1; } this.h = lerp(this.h, TALL[this.stance], Math.min(1, dt * 14)); if (this.stance === 2) this.h = Math.min(this.h, .7);
      const w = this.weapon, sl = w && this.firing > t ? w.atk[0].slow || 1 : 1; let mx = I.x || 0, mz = I.z || 0; if (f.dizzy > t) { mx = -mx; mz = -mz; } if (lock) mx = mz = 0;
      const sp = (this.stance === 2 ? 2.8 : this.stance === 1 ? 4.6 : !this.bot ? RUN : I.sprint ? 10.5 : 6.5) * (1 + (this.up.speed || 0) * .04) * (f.slow > t ? .5 : 1) * (f.glue > t ? .18 : 1) * (this.holding ? .62 : 1) * sl * (this.slide > t ? 0 : 1); this.sprint = !!I.sprint && this.stance === 0 && mx * mx + mz * mz > .1;
      if (this.slide > t) { v.x *= 1 - 1.1 * dt; v.z *= 1 - 1.1 * dt; } else if (this.dash > t) { /* keeps its speed */ } else if (this.ground) { const k = 1 - Math.exp(-(mx || mz ? 11 : 13) * dt); v.x += (mx * sp - v.x) * k; v.z += (mz * sp - v.z) * k; } else { const k = 1 - Math.exp(-2.6 * dt); if (mx || mz) { v.x += (mx * sp - v.x) * k; v.z += (mz * sp - v.z) * k; } }
      if (I.jump && this.ground && !lock && this.stance < 2 && !(f.glue > t) && !this.jumped) { v.y = 8.3 * Math.sqrt(1 + (this.up.jump || 0) * .08 * 1.6); this.ground = false; this.jumped = .25; G.snd.play('jump', this.pos, .5); G.fx.dust(this.pos, 3); }
      v.y -= (f.lift > t ? 6 : v.y < 0 ? 25 : 21) * dt; v.y = Math.max(v.y, -42); this.bump = 0; const was = this.ground, land = W.move(this, dt);
      if (land < -7 && !was) { G.snd.play('land', this.pos, clamp(-land / 22, .2, 1)); G.fx.dust(this.pos, 6, .6); this.av[8 * 3] += 12; this.av[10 * 3] += 12; if (land < -19) { this.hurt({ d: (-land - 19) * 5, src: 'a long fall', k: [v.x * .4, 2, v.z * .4], rag: 1 }); } } if (this.bump > 25 && !this.rag) this.hurt({ d: (this.bump - 22) * 1.6, src: 'a wall', rag: 1.1, k: [0, 2, 0] });
      const hs = Math.hypot(v.x, v.z); if (this.sprint && hs > 6) this.loud = Math.max(this.loud, t - 2.4);
    }
    tick(k, dt, d) { this[k + 'A'] = (this[k + 'A'] || 0) + dt; if (this[k + 'A'] > .5) { this[k + 'A'] = 0; this.hurt({ d: d / 2, src: k === 'burn' ? 'fire' : 'poison' }); } }
    // how easy this one is to see: 1 is normal, 0 is invisible
    visible() { const t = G.time; if (this.cloak > t) return this.loud > t - .6 ? .5 : .03; let k = this.stance === 2 ? .3 : this.stance === 1 ? .5 : this.sprint ? 1.25 : 1; if (this.inBush()) k *= this.stance ? .14 : .5; k *= .9 ** (this.up.stealth || 0) * (.72 + G.R.day * .28); if (this.loud > t - 1.6) k = Math.max(k, 1.1); return k; }
    inBush() { if (G.time > (this.bt || 0)) { this.bt = G.time + .25; this.bu = W.bushes.some(b => (b.x - this.pos.x) ** 2 + (b.z - this.pos.z) ** 2 < b.r * b.r) && this.pos.y < .5; } return this.bu; }

    // ---------- network copies ----------
    pack() { const t = G.time, p = this.pos, v = this.vel, f = (this.ground ? 1 : 0) | this.stance << 1 | (this.rag ? 8 : 0) | (this.dead ? 16 : 0) | (this.cloak > t ? 32 : 0) | (this.visible() < .36 ? 64 : 0) | (this.sprint ? 128 : 0) | (this.bubble > t ? 256 : 0) | (this.fx.burn > t ? 512 : 0) | (this.fx.freeze > t ? 1024 : 0) | (this.fx.poison > t ? 2048 : 0) | (this.fx.shock > t ? 4096 : 0) | (this.loud > t - 3 ? 8192 : 0) | (this.slide > t ? 16384 : 0) | (this.fx.slow > t ? 32768 : 0); const r = G.r2; return [this.id, r(p.x), r(p.y), r(p.z), r(this.yaw), r(this.pitch), f, r(v.x), r(v.y), r(v.z), Math.ceil(this.hp), this.maxHp, this.weapon ? this.weapon.i : -1, this.emote || 0, this.heldBy || 0]; }
    unpack(s) {
      if (!this.net) { this.net = { p: V(s[1], s[2], s[3]), v: V() }; this.pos.copy(this.net.p); } const n = this.net, f = s[6] | 0, t = G.time; n.p.set(s[1], s[2], s[3]); n.v.set(s[7], s[8], s[9]); n.t = t; this.yawT = s[4]; this.pitchT = s[5]; this.hp = s[10]; this.maxHp = s[11] || 100; this.wid = s[12]; const em = G.EMOTES[s[13]] ? s[13] : null; if (em !== this.emote) { this.emote = em; this.emT = 0; } this.heldBy = s[14] || null;
      this.ground = !!(f & 1); this.stance = f >> 1 & 3; this.dead = !!(f & 16); this.cloak = f & 32 ? t + .4 : 0; this.hidden = !!(f & 64); this.sprint = !!(f & 128); this.bubble = f & 256 ? t + .4 : 0; this.fx.burn = f & 512 ? t + .4 : 0; this.fx.freeze = f & 1024 ? t + .4 : 0; this.fx.poison = f & 2048 ? t + .4 : 0; this.fx.shock = f & 4096 ? t + .4 : 0; if (f & 8192) this.loud = t - 1; this.slide = f & 16384 ? t + .3 : 0; this.fx.slow = f & 32768 ? t + .4 : 0;
      if (f & 8 && !this.rag) { this.vel.copy(n.v); this.rag = new Rag(this, n.v.x, n.v.y, n.v.z); } else if (!(f & 8) && this.rag) { this.getUp(); this.pos.copy(n.p); } if (this.pos.distanceToSquared(n.p) > 90) this.pos.copy(n.p);
    }
    follow(dt) { const n = this.net; if (!n) return; if (this.rag) { this.rag.step(dt, this); const p = this.rag.p[2]; this.pos.set(p.x, p.y - .3, p.z); return; } if (G.time - n.t < .4) n.p.addScaledVector(n.v, dt); const k = 1 - Math.exp(-13 * dt); this.vel.lerp(n.v, .3); this.pos.lerp(n.p, k); this.yaw += G.angDiff(this.yaw, this.yawT) * k; this.pitch = lerp(this.pitch, this.pitchT, k); this.h = TALL[this.stance]; this.recoil = Math.max(0, this.recoil - dt * 7); }

    // ---------- animation: target angles pulled by springs, so limbs lag and wobble ----------
    pose(dt) {
      if (this.rag) { this.rag.write(this); return; }
      const g = this.tg, v = this.vel, t = G.time, S = (i, x, y = 0, z = 0) => { g[i * 3] = x; g[i * 3 + 1] = y; g[i * 3 + 2] = z; }, fs = sin(this.yaw), fc = cos(this.yaw), fwd = v.x * fs + v.z * fc, side = v.x * fc - v.z * fs, h = Math.hypot(v.x, v.z), w = this.weapon, frz = this.fx.freeze > t;
      if (frz) { this.fk(); return; } g.fill(0); let lean = 0, roll = 0, bob = 0, K = 190, D = 19, down = 0, spin = 0; const pit = this.pitch, kt = this.kickT > t ? 1 - (this.kickT - t) / .42 : -1;
      if (this.emote && G.EMOTES[this.emote]) { this.emT = (this.emT || 0) + dt; const o = { lean: 0, roll: 0, bob: 0, spin: 0, down: 0 }; G.EMOTES[this.emote][1](this.emT, S, o); lean = o.lean; roll = o.roll; bob = o.bob; spin = o.spin; down = o.down; K = 320; D = 26; if (abs(lean) > 2) this.lean = lean; }
      else {
        if (this.stance === 2) {                                     // crawl
          this.phase += dt * h * 4.2; const s = sin(this.phase), c = cos(this.phase), k = clamp(h / 1.2, 0, 1); lean = 1.47; down = .2; S(2, -.95); S(1, -.12); S(3, -2.3 + s * .5 * k, 0, .45); S(4, -1.1 - c * .3 * k); S(5, -2.3 - s * .5 * k, 0, -.45); S(6, -1.1 + c * .3 * k); S(7, -.1 - Math.max(0, -s) * .9 * k, 0, .25); S(8, .15 + Math.max(0, -s) * 1.1 * k); S(9, -.1 - Math.max(0, s) * .9 * k, 0, -.25); S(10, .15 + Math.max(0, s) * 1.1 * k);
        } else if (this.slide > t) { lean = -.65; down = .25; S(7, -.75, 0, .1); S(8, .1); S(9, -1.2, 0, -.1); S(10, 1.9); S(3, .6, 0, .9); S(5, -1.2, 0, -.2); S(1, .25); S(2, .3); }
        else if (this.ground) {
          const cr = this.stance === 1 ? 1 : 0;
          if (h > .5) { const am = clamp(h / 8, .25, 1.2); this.phase += dt * clamp(4.6 + h * .82, 5, 16.5) * (fwd < -.5 ? -1 : 1); const s = sin(this.phase), c = cos(this.phase); this.strideSound(s, h); lean = clamp(fwd * .026, -.2, .4) + cr * .42; roll = clamp(-side * .014, -.16, .16); const b = cr * .85; S(7, -s * am - .15 - b, side * .03, .03); S(8, .18 + b * 1.5 + 1.35 * am * Math.max(0, c)); S(9, s * am - .15 - b, side * .03, -.03); S(10, .18 + b * 1.5 + 1.35 * am * Math.max(0, -c)); S(3, s * am * .95 - cr * .3, 0, .19); S(4, -.5 - am * .8); S(5, -s * am * .95 - cr * .3, 0, -.19); S(6, -.5 - am * .8); S(1, .05, s * .16 * am, 0); K = 420; D = 30; }
          else { const b = sin(t * 2 + this.phase); lean = cr * .4; S(1, .02 + b * .015 + cr * .1); S(3, -cr * .3, 0, .17 + b * .02); S(5, -cr * .3, 0, -.17 - b * .02); S(4, -.16 - cr * .6); S(6, -.16 - cr * .6); S(7, -.04 - cr * 1.25, 0, .05 + cr * .12); S(9, -.04 - cr * .85, 0, -.05 - cr * .12); S(8, .08 + cr * 1.75); S(10, .08 + cr * 1.75); this.phase += dt * .1; }
        } else { const fl = sin(t * 13 + this.phase), f2 = cos(t * 11 + this.phase), k = clamp(-v.y / 16, 0, 1); K = 120; D = 12; S(3, -.7 + fl * .5 * k, 0, .6 + k * .9); S(5, -.7 - fl * .5 * k, 0, -.6 - k * .9); S(4, -.6); S(6, -.6); S(7, -.75 + fl * .4 * k, 0, .1); S(8, 1.1); S(9, .05 - f2 * .4 * k, 0, -.1); S(10, .8); lean = clamp(fwd * .02, -.3, .35); }
        g[6] += clamp(-pit * .75 - lean * .85, -1, .9);
        if (this.holding) { S(3, -1.5 - lean, 0, -.2); S(4, -.25); S(5, -1.5 - lean, 0, .2); S(6, -.25); }
        else if (w && kt < 0) { const up = -1.5 - pit - lean, gun = w.cls !== 'Melee' && w.hold !== 'throw', tk = this.stance === 2 ? -.6 : 0; if (gun) { const rd = this.firing > t - 1.6 || this.aim ? 1 : .45; if (rd > .9 || w.hold === 'two') { S(5, lerp(-.95, up, rd) + tk + this.recoil * -.25, 0, w.hold === 'two' ? .06 : .02); S(6, -.12 - this.recoil * .3 - (1 - rd) * .9); if (w.hold === 'two') { S(3, lerp(-.95, up, rd) + .12 + tk, 0, -.62); S(4, -.4 - (1 - rd) * .5); } } else { S(5, -.6, 0, -.14); S(6, -.95); } } else if (w.hold === 'two') { S(5, -.8, 0, .05); S(6, -.8); S(3, -.95, 0, -.4); S(4, -.75); } else { S(5, -.62, 0, -.16); S(6, -.95); } }
        if (kt >= 0) { const k = kt < .35 ? kt / .35 : 1 - (kt - .35) / .65, e = sin(k * PI / 2); S(9, lerp(.3, -1.75, e), 0, -.05); S(10, lerp(1.6, .05, e)); lean = -.32 * e; S(3, .5 * e, 0, .9); S(5, -.6 * e, 0, -.8); K = 700; D = 34; }
        if (this.rollT > t) { const k = 1 - (this.rollT - t) / .5; this.lean = lean = k * PI * 2; down = .5; S(7, -1.9); S(8, 2.1); S(9, -1.9); S(10, 2.1); S(3, -1.2); S(4, -1.6); S(5, -1.2); S(6, -1.6); S(2, .8); S(1, .5); }
        if (this.swing > 0 && w !== undefined) {
          this.swing = Math.max(0, this.swing - dt * (this.swSp || 3.4)); const k = 1 - this.swing, bk = Math.min(1, k / .25), go = clamp((k - .25) / .25, 0, 1), m = this.swM, arm = (x, e, tw, z = -.1) => { S(5, x, 0, z); S(6, e); this.ang[15] = lerp(this.ang[15], x, .6); this.ang[18] = e; this.ang[4] = tw; this.av[15] = this.av[18] = this.av[4] = 0; if (w && w.hold === 'two') { S(3, x, 0, -.35); S(4, e - .2); } };
          if (m === 1) arm(-1.35 - pit, -.25, lerp(-1.25 * bk, 1.1, go) * (k > .7 ? (1 - k) / .3 : 1)); else if (m === 2) arm(lerp(.9 * bk, -1.2 - pit, go), lerp(-1.6 * bk, -.05, go), lerp(-.6 * bk, .7, go)); else if (m === 3) { this.spin = spin = -k * (2 - k) * PI * 2; arm(-1.3, 0, 0, -1.2); } else { const u = k < .3 ? lerp(-.8, -2.9, k / .3) : lerp(-2.9, -.2 - pit * .6, Math.min(1, (k - .3) / .28)); arm(u, k < .3 ? -1.1 : -.1, k < .3 ? -.5 * k / .3 : lerp(-.5, .6, Math.min(1, (k - .3) / .3))); }
        }
      }
      // limbs lag behind acceleration
      const ax = dt ? clamp((v.x - this.lastV.x) / dt, -160, 160) : 0, az = dt ? clamp((v.z - this.lastV.z) / dt, -160, 160) : 0, af = (ax * fs + az * fc) * .16, as = (ax * fc - az * fs) * .16; this.lastV.copy(v); const n = dt > .02 ? 3 : 2, h2 = Math.min(dt, .05) / n;
      for (let s = 0; s < n; s++) for (let i = 3; i < 33; i++) { const x = i % 3, kick = i > 8 ? (x === 0 ? af : x === 2 ? -as : 0) : 0; this.av[i] += ((g[i] - this.ang[i]) * K - this.av[i] * D + kick) * h2; this.ang[i] = clamp(this.ang[i] + this.av[i] * h2, -4, 4); }
      if (!(this.rollT > t) && abs(lean) <= 2) { if (abs(this.lean) > 3) this.lean = 0; this.lean = lerp(this.lean, lean, 1 - Math.exp(-11 * dt)); } this.roll = lerp(this.roll, roll, 1 - Math.exp(-8 * dt)); this.bob = bob; this.spin = this.emote || this.swM === 3 && this.swing > 0 ? spin : 0;
      // keep the lower foot on the floor, whatever the legs do
      const L = this.lean, q = this.ang, reach = (a, b) => .06 * cos(L) + .44 * cos(L + q[a * 3]) * cos(q[a * 3 + 2]) + .5 * cos(L + q[a * 3] + q[b * 3]); const py = down || (this.ground || this.emote ? clamp(Math.max(reach(7, 8), reach(9, 10)), .3, 1.04) : .92); this.py = lerp(this.py, py, 1 - Math.exp(-(this.ground ? 26 : 9) * dt)); this.stepY = lerp(this.stepY || 0, 0, 1 - Math.exp(-13 * dt)); this.fk();
      if (this.blend > 0) { this.blend = Math.max(0, this.blend - dt * 2.8); const k = this.blend * this.blend * (3 - 2 * this.blend); for (let i = 0; i < 11; i++) { this.wp[i].lerp(this.op[i], k); this.wq[i].slerp(this.oq[i], k); } }
    }
    strideSound(s, h) { const k = s > 0; if (k !== this.foot) { this.foot = k; if (h > 3.4) { G.snd.play('step', this.pos, this.stance ? .12 : h > 7 ? .55 : .35); if (h > 6.5 && this.pos.y < .1) G.fx.dust(this.pos, 2, .3); } } }
    fk() {
      this.wq[0].setFromEuler(e1.set(this.lean, this.yaw + (this.spin || 0), this.roll, 'YXZ')); this.wp[0].set(this.pos.x, this.pos.y + this.py + (this.bob || 0) + clamp(this.stepY || 0, -.5, .5), this.pos.z);
      for (let i = 1; i < 11; i++) { const p = PARTS[i], a = i * 3; this.wq[i].copy(this.wq[p.p]).multiply(q1.setFromEuler(e1.set(this.ang[a], this.ang[a + 1], this.ang[a + 2], 'XYZ'))); this.wp[i].copy(p.jv).applyQuaternion(this.wq[p.p]).add(this.wp[p.p]).add(a1.copy(p.ov).applyQuaternion(this.wq[i])); }
    }
    // where shots come out
    muzzle(d, out = V()) { if (this.rag) return out.copy(this.wp[6]); const w = this.weapon, l = w && w.cls !== 'Melee' && w.hold !== 'throw' ? .55 : .25; return out.copy(this.wp[6]).addScaledVector(a1.set(0, -.18, 0).applyQuaternion(this.wq[6]), 1).addScaledVector(d, l).addScaledVector(a1.set(0, 1, 0), .05); }

    draw(first) {
      const t = G.time, inv = this.cloak > t, mine = this === G.me, o = used++ * PER, c = col.copy(this.col); if (this.fx.freeze > t) c.lerp(ICE, .75); else if (this.fx.slow > t) c.lerp(ICE, .35); if (this.fx.burn > t) c.lerp(CHAR, .35 + sin(t * 20) * .15); if (this.fx.poison > t) c.lerp(TOX, .35); dark.copy(c).multiplyScalar(SHADE); const hideHead = first, bl = t % 3.4 < .1 + this.blink * .02 ? .12 : 1;
      for (let i = 0; i < 11; i++) { const hid = inv || (hideHead && (i < 5 && i !== 0)); mesh.setMatrixAt(o + i, hid ? ZERO : m4.compose(this.wp[i], this.wq[i], PARTS[i].sv)); mesh.setColorAt(o + i, c); }
      DECO.forEach((d, i) => { const eye = d[3] === 2, hid = (inv && !(eye && mine)) || (hideHead && (d[0] < 5)); if (hid) mesh.setMatrixAt(o + 11 + i, ZERO); else { a1.copy(d[2]).applyQuaternion(this.wq[d[0]]).add(this.wp[d[0]]); a2.copy(d[1]); if (eye) a2.y *= this.dead ? .2 : bl; mesh.setMatrixAt(o + 11 + i, m4.compose(a1, this.wq[d[0]], a2)); } mesh.setColorAt(o + 11 + i, eye ? EYE : dark); });
      for (const h of this.hats) { h.m.visible = !inv && !first; h.m.matrix.compose(this.wp[h.part], this.wq[h.part], h.part === 1 ? BS : HS); h.m.matrixWorldNeedsUpdate = true; }
      const w = this.weapon, H = this.held; H.visible = !!w && !inv && !this.dead && !(this.holding) && !(this.emote) && !(w.hold === 'throw' && this.cd[0] > t + .15 && w.arch.k !== 'medkit'); if (H.visible) {
        if (this.heldG !== w.id) { this.heldG = w.id; H.geometry = A.weaponGeo(w); } const gun = w.cls !== 'Melee' && w.hold !== 'throw'; a1.set(0, -.19, 0).applyQuaternion(this.wq[6]).add(this.wp[6]);
        if (gun && !this.rag) { const rd = this.firing > t - 1.6 || this.aim; q1.setFromEuler(e1.set(-this.pitch * (rd ? 1 : .3) - this.recoil * .3 + (rd ? 0 : .25), this.yaw + (rd ? 0 : -.1), 0, 'YXZ')); H.quaternion.slerp(q1, .5); q1.copy(H.quaternion); a1.addScaledVector(a2.set(0, 0, 1).applyQuaternion(q1), -.07 * this.recoil); } else q1.copy(this.wq[6]).multiply(q2.setFromEuler(e1.set(w.hold === 'throw' ? 0 : -.35, 0, 0, 'XYZ')));
        H.matrix.compose(a1, q1, a2.setScalar(w.size * 1.12)); H.matrixWorldNeedsUpdate = true;
      }
      for (const k of ['burn', 'freeze', 'slow', 'poison', 'shock', 'dizzy', 'lift']) if (this.fx[k] > t && Math.random() < .35) G.fx.status(this.rag ? this.wp[0] : this.pos, k); if (this.rag && this.ragT > t + .5 && !this.dead && Math.random() < .15) G.fx.status(a2.set(this.wp[2].x, this.wp[2].y - 1.8, this.wp[2].z), 'dizzy');
      if (this.bubble > t || this.prot > t) { const p = this.center(a2), r = 1.15; for (let i = 0; i < 2; i++) { const u = G.rand(-1, 1), f = G.rand(6.28), s = Math.sqrt(1 - u * u); G.fx.p(p.x + s * cos(f) * r, p.y + u * r, p.z + s * sin(f) * r, 0, .2, 0, .4, .12, .05, 0x8fe4ff, .8, 1, 0); } } if (inv && Math.random() < .12) G.fx.p(this.pos.x + G.rand(-.2, .2), this.pos.y + G.rand(1.7), this.pos.z + G.rand(-.2, .2), 0, .2, 0, .5, .05, .01, 0xbfe8ff, .5, 1, 0);
      // name tag: hidden for sneaking, hidden or far away people
      const T = this.tag, dx = this.pos.distanceTo(G.cam.position); T.visible = !mine && !this.dead && !inv && !(this.sim ? this.visible() < .36 : this.hidden) && dx < 55; if (T.visible) { if (abs(this.hp - this.tagHp) > 1 || this.tagN !== this.name) { this.tagHp = this.hp; this.tagN = this.name; tagTex(this, T.material.map.image); T.material.map.needsUpdate = true; } const s = clamp(dx * .11, 1.15, 4.2); T.scale.set(s, s * .281, 1); T.position.set(this.wp[2].x, this.wp[2].y + .5 + (this.look.head ? .35 : 0) + s * .12, this.wp[2].z); T.material.opacity = clamp((55 - dx) / 12, 0, 1); }
    }
  }
  G.Actor = Actor;
  A.begin = () => { used = 0; }; A.end = () => { mesh.count = used * PER; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  // a still person for the menu
  A.statue = (color, look) => { const g = new THREE.Group(), mk = (geo, mat, p, q, s) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.quaternion.copy(q); if (s) m.scale.copy(s); g.add(m); return m; }, c = new THREE.Color(color), bm = new THREE.MeshStandardMaterial({ color: c, roughness: .5 }), dm = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(SHADE), roughness: .5 }), em = new THREE.MeshStandardMaterial({ color: 0x121416 }), box = M.softBox(1, 1, 1, .075), P = [V(0, 1, 0)], Z = new THREE.Quaternion(); PARTS.forEach((p, i) => { if (i) P[i] = P[p.p].clone().add(p.jv).add(p.ov); if (i > 2 && i < 7) P[i].x += (i < 5 ? 1 : -1) * (i % 2 ? .015 : .04); mk(box, bm, P[i], Z, p.sv); }); DECO.forEach(d => mk(box, d[3] === 2 ? em : dm, P[d[0]].clone().add(d[2]), Z, d[1])); for (const s in look) { const l = look[s]; if (l && G.HATS[l[0]]) mk(M.build(G.HATS[l[0]].parts, l[1] ?? G.HATS[l[0]].color), G.R.prop, P[s === 'back' ? 1 : 2], Z, s === 'back' ? BS : HS); } return g; };
})();
