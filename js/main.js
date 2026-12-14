'use strict';
// Starts everything and runs the loop.
(() => {
  const $ = id => document.getElementById(id), P = G.player;
  const start = async () => {
    await G.A.load();
    G.ui.init(); G.R.init(); G.world.init(); G.A.init(); G.game.init(); G.ui.bar(); G.ui.quest(); G.ui.net(); if (G.touch) P.touchInit(); G.net.start();
    $('load').hidden = true; $('form').hidden = false; const p = G.game.profile; $('name').value = p.name;
    const cols = ['#3f8fe0', '#2fb5ad', '#45b36b', '#ffc83d', '#f08a3a', '#e0564a', '#e56aa4', '#9a62d8', '#f2efe6', '#4a525a']; const draw = () => { $('scol').innerHTML = cols.map(c => `<button type="button" style="background:${c}" data-c="${c}" class="${c === p.color ? 'on' : ''}" aria-label="${c}"></button>`).join('') + `<label class="pick" aria-label="Any colour"><input type="color" value="${p.color}"></label>`; }; draw();
    const pick = c => { p.color = c; G.game.saveLook(); draw(); }; $('scol').addEventListener('click', e => { const c = e.target.dataset?.c; if (c) pick(c); }); $('scol').addEventListener('change', e => pick(e.target.value));
    const play = () => { if (P.on) return; p.name = G.cleanName($('name').value); G.game.saveLook(); G.snd.unlock(); P.on = true; G.me.emote = null; G.me.prot = G.time + 5; P.faceBase(); G.me.yaw = P.yaw; $('hud').hidden = false; $('start').classList.add('off'); setTimeout(() => $('start').remove(), 600); document.activeElement?.blur?.(); P.lock(); if (G.touch) { try { document.documentElement.requestFullscreen?.().catch(() => {}); } catch { /* not allowed */ } } G.ui.bar(); G.ui.net(); };
    $('play').addEventListener('click', play); $('name').addEventListener('keydown', e => { if (e.key === 'Enter') play(); }); requestAnimationFrame(loop);
  };
  const sim = dt => {
    G.time += dt; const me = G.me; if (P.on) P.frame(dt); else { me.emote = me.emote || 'wave'; me.step(dt, {}); if (me.dead) G.game.respawn(me); } G.bots.frame(dt); for (const a of G.actors.values()) if (!a.sim) a.follow(dt); G.combat.frame(dt); G.game.frame(dt); G.net.frame(dt);
  };
  let last = 0, bad = 0; const loop = now => {
    requestAnimationFrame(loop); const raw = Math.min(.25, (now - last) / 1000 || .016); last = now; if (raw < .0035) return; const dt = Math.min(raw, .05);
    try {
      sim(dt); const cam = G.cam; G.A.begin(); for (const a of G.actors.values()) { a.pose(dt); const near = a === G.me || a.pos.distanceToSquared(cam.position) < 130 * 130; if (near) a.draw(a === G.me && P.on && P.fp); else { a.tag.visible = a.held.visible = false; for (const h of a.hats) h.m.visible = false; } } G.A.end();
      if (P.on) P.camera(dt); else { const p = G.me.pos, t = G.time * .12 + 2.6, tall = innerWidth < innerHeight, d = tall ? 5.4 : 5; G.me.yaw = t + .5; cam.position.set(p.x + Math.sin(t) * d, p.y + 1.9, p.z + Math.cos(t) * d); cam.lookAt(p.x, p.y + (tall ? .2 : 1.1), p.z); if (!tall) cam.rotateY(.42); }
      G.weather.frame(dt); G.world.frame(dt); G.fx.update(dt); G.ui.frame(dt); cam.updateMatrixWorld(); G.R.frame(dt); G.R.watch(raw); bad = 0;
    } catch (e) { console.error(e); G.lastError = e; if (++bad > 120) throw e; }
  };
  // keeps the world alive for the others while the host looks at another tab
  try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); w.onmessage = () => { if (document.hidden && G.me && G.net.online) { try { G.hiddenRun = true; sim(.05); } catch (e) { console.error(e); } } }; } catch { /* no workers on this page */ }
  // let the first picture (the title) appear before the heavy work starts
  requestAnimationFrame(() => setTimeout(async () => { try { await start(); } catch (e) { console.error(e); $('load').textContent = 'This game needs WebGL 2. Please try a newer browser, or turn on hardware acceleration.'; } }, 30));
})();
