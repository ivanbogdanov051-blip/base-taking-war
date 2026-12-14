'use strict';
// Shared helpers and constants. Everything hangs off the global G.
const G = window.G = {
  CELL: 4, LH: 3.4, HALF: 140, NC: 70,           // build cell size, storey height, half the map, cells per side
  time: 0, me: null, params: new URLSearchParams(location.search),
  touch: matchMedia('(pointer:coarse)').matches || /[?&]touch/.test(location.search)
};
G.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
G.lerp = (a, b, t) => a + (b - a) * t;
G.rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
G.ri = n => Math.floor(Math.random() * n);
G.pick = a => a[Math.floor(Math.random() * a.length)];
G.angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
G.rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
G.hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
G.uid = () => Math.random().toString(36).slice(2, 10);
G.r2 = v => Math.round(v * 100) / 100;
G.money = n => { n = Math.floor(n); const a = Math.abs(n); return '$' + (a < 1e4 ? n.toLocaleString('en-US') : a < 999500 ? (n / 1e3).toFixed(a < 1e5 ? 1 : 0) + 'K' : a < 1e9 ? (n / 1e6).toFixed(2) + 'M' : (n / 1e9).toFixed(2) + 'B'); };
G.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
G.V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
G.num = v => typeof v === 'number' && isFinite(v);
G.store = {
  get(k, d) { try { const v = localStorage.getItem('btw.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('btw.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('btw.' + k); } catch { /* private mode */ } }
};
// world clock in seconds, shared by everyone in a room (the host's clock)
G.clockOff = 0;
G.now = () => Date.now() / 1000 + G.clockOff;
G.cleanName = s => (typeof s === 'string' ? s : '').replace(/[^\p{L}\p{N} _.\-!?']/gu, '').trim().slice(0, 16) || 'Player';
G.cleanCol = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#3f8fe0';
