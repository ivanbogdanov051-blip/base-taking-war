'use strict';
// Multiplayer over PeerJS. Nobody types a code: whoever comes first hosts room 1, everybody else finds it by its fixed name.
// You can play straight away; the connection is made in the background. If the host leaves, the others carry on and one of them takes over.
(() => {
  const VER = 'btw-war-v1-', MAXP = 12, N = G.net = { host: true, online: false, state: 'off', text: 'Starting', id: 'p' + G.uid() + G.uid(), links: new Map(), room: 0 };
  const base = VER + (G.params.get('room') || 'world').replace(/[^\w-]/g, '').slice(0, 24) + '-', rid = n => base + n;
  let peer = null, hostConn = null, tries = 0, timer = 0, gen = 0, lastIn = 0, frag = new Map(), fid = 1, wait = null;
  const set = (s, t) => { N.state = s; N.text = t; G.ui?.net(); };

  // ---------- sending: long messages are cut up, because a WebRTC message must stay small ----------
  const raw = (c, s) => { try { if (c && c.open) { if (s.length < 12000) c.send(s); else { const n = Math.ceil(s.length / 12000), id = fid++; for (let i = 0; i < n; i++) c.send(`~${id}|${i}|${n}|` + s.slice(i * 12000, (i + 1) * 12000)); } } } catch { /* closing */ } };
  const read = (c, d, f) => { if (typeof d !== 'string') return; if (d[0] === '~') { const a = d.indexOf('|'), b = d.indexOf('|', a + 1), e = d.indexOf('|', b + 1), k = c.peer + d.slice(1, a), i = +d.slice(a + 1, b), n = +d.slice(b + 1, e); if (!(n > 0 && n < 400)) return; let o = frag.get(k); if (!o) frag.set(k, o = { n: 0, p: [] }); if (o.p[i] === undefined) { o.p[i] = d.slice(e + 1); o.n++; } if (o.n < n) return; frag.delete(k); d = o.p.join(''); } let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return; try { f(m); } catch (e) { console.warn('message', m.k, e); } };
  const all = (s, skip) => { for (const l of N.links.values()) if (l.id && l !== skip) raw(l.c, s); };

  // a request for the host
  N.ask = m => { if (N.host) G.game.ask(m, G.me); else raw(hostConn, JSON.stringify(m)); };
  // host only: a decision, applied everywhere
  N.cast = m => { G.game.apply(m); if (N.links.size) all(JSON.stringify(m)); };
  // something to see or hear, for everybody else
  N.show = m => { if (N.host) { if (N.links.size) all(JSON.stringify({ k: 'r', m })); } else raw(hostConn, JSON.stringify({ k: 'r', m })); };
  // straight to the machine that controls one actor
  N.to = (id, m) => { const a = G.actors.get(id); if (a && a.sim) return G.game.recv(a, m); if (N.host) { for (const l of N.links.values()) if (l.id === id) return raw(l.c, JSON.stringify({ k: 'to', id, m })); } else raw(hostConn, JSON.stringify({ k: 'to', id, m })); };
  N.count = () => { let n = 0; for (const a of G.actors.values()) if (!a.bot) n++; return n; };

  // ---------- connecting ----------
  const retry = (ms, f) => { clearTimeout(timer); const g = gen; timer = setTimeout(() => g === gen && f(), ms); };
  const kill = () => { gen++; clearTimeout(timer); clearTimeout(wait); const p = peer; peer = null; hostConn = null; N.links.clear(); frag.clear(); try { p?.destroy(); } catch { /* already gone */ } };
  N.start = () => { if (G.params.has('solo') || typeof Peer === 'undefined') { set('solo', 'Playing offline with bots'); return; } claim(0); };
  function claim(n) {
    kill(); const g = gen; N.room = n; set(N.online ? 'search' : 'search', 'Looking for players'); let ok = 0;
    try { peer = new Peer(rid(n), { debug: 0 }); } catch { return set('solo', 'Offline, playing with bots'); }
    const p = peer; p.on('open', () => { if (g !== gen) return; ok = 1; tries = 0; N.online = true; N.host = true; set('host', 'Online. Friends join by themselves'); });
    p.on('connection', c => { if (g === gen) welcome(c); });
    p.on('error', e => { if (g !== gen) return; if (e.type === 'unavailable-id') return join(n); if (!ok && /network|server|socket|browser|ssl/.test(e.type || '')) { N.online = false; set('solo', 'No internet, playing with bots'); retry(15000, () => claim(n)); } });
    p.on('disconnected', () => { if (g === gen && ok) retry(2500, () => { try { if (peer && !peer.destroyed) peer.reconnect(); } catch { /* try later */ } }); });
  }
  function join(n) {
    kill(); const g = gen; N.room = n; set('join', 'Joining the others'); const p = peer = new Peer({ debug: 0 }); const fail = () => { if (g !== gen) return; tries++; retry(800 + Math.random() * 2600 + Math.min(tries, 6) * 600, () => claim(tries % 5 === 4 ? n + 1 : n)); };
    wait = setTimeout(() => g === gen && !N.joined && fail(), 13000);
    p.on('error', e => { if (g === gen && !N.joined) { void e; fail(); } });
    p.on('open', () => {
      if (g !== gen) return; const c = p.connect(rid(n), { reliable: true, serialization: 'raw' }); c.on('open', () => { if (g !== gen) return; hostConn = c; lastIn = performance.now(); raw(c, JSON.stringify({ k: 'hello', v: 1, id: N.id, ...G.game.hello() })); });
      c.on('data', d => { if (g !== gen) return; lastIn = performance.now(); read(c, d, m => {
        if (m.k === 'full') return claim(n + 1); if (m.k === 'snap') { clearTimeout(wait); tries = 0; N.joined = true; N.host = false; N.online = true; G.game.load(m); set('client', 'Online'); return; } if (!N.joined) return;
        if (m.k === 'S') { for (const s of m.l) { const a = G.actors.get(s[0]); if (a && !a.sim) a.unpack(s); } } else if (m.k === 'r') G.game.show(m.m); else if (m.k === 'to') { const a = G.actors.get(m.id); if (a && a.sim) G.game.recv(a, m.m); } else G.game.apply(m);
      }); }); c.on('close', () => g === gen && lost()); c.on('error', () => g === gen && lost());
    });
  }
  // the host is gone: go on alone with my copy of the world, then look for the others again
  function lost() { if (!N.joined) return; N.joined = false; N.host = true; const n = N.room; kill(); G.game.takeOver(); set('search', 'The host left, looking for the others'); G.ui.toast('The host left. Reconnecting…'); retry(300 + Math.random() * 2600, () => claim(n)); }

  // ---------- host side ----------
  function welcome(c) {
    const l = { c, id: null, t: performance.now() }; const bye = () => { if (N.links.get(c.connectionId) === l) { N.links.delete(c.connectionId); if (l.id) G.game.leave(l.id); G.ui?.net(); } };
    c.on('open', () => { if (N.links.size >= MAXP + 4) return c.close(); N.links.set(c.connectionId, l); }); c.on('close', bye); c.on('error', bye); l.bye = bye;
    c.on('data', d => { if (!N.links.has(c.connectionId)) N.links.set(c.connectionId, l); l.t = performance.now(); read(c, d, m => {
      if (m.k === 'hello') { if (l.id) return; if (typeof m.id !== 'string' || !/^p[a-z0-9]{8,30}$/.test(m.id) || G.actors.has(m.id)) return c.close(); const s = G.game.welcome(m); if (!s) { raw(c, '{"k":"full"}'); return setTimeout(() => c.close(), 500); } l.id = m.id; raw(c, JSON.stringify(s)); G.ui.net(); return; }
      if (!l.id) return; const a = G.actors.get(l.id); if (!a) return;
      if (m.k === 'st') { if (Array.isArray(m.s) && m.s.length > 12 && m.s.slice(1, 10).every(G.num)) { m.s[0] = l.id; a.unpack(m.s); } } else if (m.k === 'r') { if (m.m && typeof m.m === 'object') { G.game.show(m.m); all(JSON.stringify(m), l); } } else if (m.k === 'to') { if (typeof m.id === 'string') N.to(m.id, m.m); } else G.game.ask(m, a);
    }); });
  }
  // ---------- 15 times a second: where everybody is ----------
  let acc = 0; N.frame = dt => {
    acc += dt; if (acc < 1 / 15) return; acc = 0; const now = performance.now();
    if (N.host) { if (!N.links.size) return; for (const l of [...N.links.values()]) if (now - l.t > 12000) { try { l.c.close(); } catch { /* gone */ } l.bye(); } const L = []; for (const a of G.actors.values()) if (a.sim) L.push(a.pack()); else if (a.net) { const s = a.pack(); s[1] = G.r2(a.net.p.x); s[2] = G.r2(a.net.p.y); s[3] = G.r2(a.net.p.z); s[7] = G.r2(a.net.v.x); s[8] = G.r2(a.net.v.y); s[9] = G.r2(a.net.v.z); s[6] = s[6] & ~64 | (a.hidden ? 64 : 0); L.push(s); } all(JSON.stringify({ k: 'S', l: L })); }
    else if (hostConn) { if (now - lastIn > 9000) return lost(); if (G.me) raw(hostConn, JSON.stringify({ k: 'st', s: G.me.pack() })); }
  };
  addEventListener('pagehide', () => { try { peer?.destroy(); } catch { /* closing anyway */ } });
})();
