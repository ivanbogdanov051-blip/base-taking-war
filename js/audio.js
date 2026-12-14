'use strict';
// Every sound is synthesised, so there is nothing to download.
(() => {
  let ac, master, noise, amb, rainG, budget = 0;
  const S = G.snd = { vol: G.store.get('vol', .7) };
  S.unlock = () => {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C(); const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    master = ac.createGain(); master.gain.value = S.vol; master.connect(comp); comp.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // ambience: slow wind
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; amb = ac.createGain(); amb.gain.value = .035;
    const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .09; lg.gain.value = 130; l.connect(lg); lg.connect(f.frequency); l.start(); n.connect(f); f.connect(amb); amb.connect(master); n.start();
    const r = ac.createBufferSource(), h = ac.createBiquadFilter(), lo = ac.createBiquadFilter(); r.buffer = noise; r.loop = true; r.playbackRate.value = .83; h.type = 'highpass'; h.frequency.value = 900; lo.type = 'lowpass'; lo.frequency.value = 5200; rainG = ac.createGain(); rainG.gain.value = 0; r.connect(h); h.connect(lo); lo.connect(rainG); rainG.connect(master); r.start();
  };
  S.weather = (rain, wind) => { if (!ac) return; rainG.gain.value = rain * .075; amb.gain.value = .02 + wind * .045; };
  S.setVol = v => { S.vol = v; G.store.set('vol', v); if (master) master.gain.value = v; };
  const out = (v, pan, t, a, dur) => {
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    if (ac.createStereoPanner && pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master); return g;
  };
  // tone: frequency slides from f to g; nz: filtered noise sliding from f to g
  const tone = (c, type, f, g, dur, v, at = 0, a = .004) => { const t = ac.currentTime + at, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * c.p, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, g * c.p), t + dur); o.connect(out(v * c.v, c.pan, t, a, dur)); o.start(t); o.stop(t + dur + .02); };
  const nz = (c, type, f, g, dur, v, at = 0, a = .003, q = .8) => { const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f * c.p, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, g * c.p), t + dur); s.connect(b); b.connect(out(v * c.v, c.pan, t, a, dur)); s.start(t, Math.random()); s.stop(t + dur + .02); };
  const L = {
    pistol: c => { nz(c, 'lowpass', 5200, 500, .16, .6); tone(c, 'triangle', 320, 60, .12, .5); },
    smg: c => { nz(c, 'bandpass', 2600, 700, .09, .6); tone(c, 'triangle', 260, 70, .07, .35); },
    rifle: c => { nz(c, 'lowpass', 4200, 350, .2, .7); tone(c, 'sawtooth', 180, 45, .12, .35); },
    shotgun: c => { nz(c, 'lowpass', 3000, 180, .36, .95); tone(c, 'triangle', 150, 38, .25, .7); },
    sniper: c => { nz(c, 'lowpass', 7000, 160, .6, .9); tone(c, 'triangle', 220, 35, .35, .6); },
    quiet: c => { nz(c, 'bandpass', 1800, 900, .07, .18); tone(c, 'sine', 500, 200, .05, .08); },
    launch: c => { nz(c, 'bandpass', 500, 1600, .45, .6, 0, .03); tone(c, 'triangle', 130, 60, .2, .5); },
    boom: c => { nz(c, 'lowpass', 1500, 50, 1.1, 1.3); tone(c, 'sine', 95, 26, .75, 1.2); nz(c, 'bandpass', 900, 200, .5, .35, .08); },
    thunder: c => { nz(c, 'lowpass', 420, 45, 3.6, 1.5, 0, .06); nz(c, 'lowpass', 900, 60, 1.2, .8, .12, .02); tone(c, 'sine', 58, 24, 2.6, .9, .1, .1); nz(c, 'lowpass', 260, 40, 3, .9, .9, .5); },
    bigboom: c => { nz(c, 'lowpass', 1100, 34, 2.8, 1.8); tone(c, 'sine', 70, 20, 2, 1.6); nz(c, 'lowpass', 500, 60, 2.6, .8, .25, .2); },
    laser: c => { tone(c, 'sawtooth', 1400, 320, .12, .16); tone(c, 'sine', 2100, 600, .1, .16); },
    beam: c => { tone(c, 'sawtooth', 220, 230, .12, .1); tone(c, 'sine', 880, 900, .12, .07); },
    plasma: c => { tone(c, 'sine', 900, 180, .22, .4); tone(c, 'square', 450, 90, .12, .07); },
    rail: c => { tone(c, 'sawtooth', 3000, 90, .4, .3); nz(c, 'highpass', 3000, 800, .4, .4); },
    zap: c => { for (let i = 0; i < 4; i++) { nz(c, 'highpass', 2500 + Math.random() * 3000, 1500, .05, .4, i * .04); tone(c, 'sawtooth', 90 + Math.random() * 800, 60, .05, .18, i * .04); } },
    freeze: c => { nz(c, 'highpass', 5200, 7000, .2, .2); tone(c, 'sine', 1800, 2600, .16, .09); },
    flame: c => nz(c, 'lowpass', 900, 500, .22, .34, 0, .03),
    bow: c => { tone(c, 'triangle', 240, 110, .12, .4); nz(c, 'bandpass', 1500, 3000, .12, .2); },
    swing: c => nz(c, 'bandpass', 500, 1900, .18, .36, 0, .05, 1.4),
    hit: c => { nz(c, 'lowpass', 1300, 200, .1, .7); tone(c, 'sine', 170, 60, .1, .6); },
    metal: c => { tone(c, 'square', 1240, 1180, .16, .08); tone(c, 'sine', 2210, 2100, .28, .13); nz(c, 'highpass', 3000, 2000, .05, .22); },
    wood: c => { nz(c, 'bandpass', 750, 300, .1, .7, 0, .002, 2); tone(c, 'triangle', 190, 110, .08, .4); },
    stone: c => nz(c, 'lowpass', 1900, 300, .14, .6),
    glass: c => { for (let i = 0; i < 7; i++) tone(c, 'sine', 2200 + Math.random() * 3800, 1800, .25, .08, Math.random() * .2); nz(c, 'highpass', 4200, 6000, .3, .35); },
    crumble: c => { for (let i = 0; i < 6; i++) nz(c, 'lowpass', 900 + Math.random() * 900, 160, .2, .55, i * .06 + Math.random() * .04); },
    build: c => { tone(c, 'triangle', 210, 130, .09, .5); nz(c, 'bandpass', 1200, 500, .07, .4); tone(c, 'triangle', 320, 200, .09, .4, .09); },
    coin: c => { tone(c, 'sine', 1180, 1180, .09, .2); tone(c, 'sine', 1760, 1760, .24, .2, .07); },
    cash: c => { for (let i = 0; i < 4; i++) tone(c, 'sine', [880, 1108, 1318, 1760][i], [880, 1108, 1318, 1760][i], .18, .18, i * .055); },
    buy: c => { tone(c, 'triangle', 520, 520, .1, .25); tone(c, 'triangle', 780, 780, .2, .25, .08); },
    bad: c => { tone(c, 'square', 190, 140, .16, .1); tone(c, 'square', 140, 100, .2, .1, .1); },
    click: c => tone(c, 'sine', 700, 500, .04, .12),
    hitmark: c => tone(c, 'triangle', 1500, 900, .05, .2),
    kill: c => { tone(c, 'triangle', 660, 660, .1, .3); tone(c, 'triangle', 990, 990, .25, .3, .09); },
    hurt: c => { tone(c, 'sawtooth', 210, 90, .16, .16); nz(c, 'lowpass', 900, 200, .12, .4); },
    die: c => { tone(c, 'sawtooth', 330, 55, .6, .18); nz(c, 'lowpass', 600, 80, .5, .4); },
    jump: c => nz(c, 'bandpass', 420, 900, .12, .14, 0, .03),
    land: c => nz(c, 'lowpass', 480, 90, .14, .5),
    step: c => nz(c, 'lowpass', 620, 180, .07, .2),
    kick: c => { nz(c, 'bandpass', 600, 1700, .12, .4, 0, .03); tone(c, 'sine', 140, 50, .14, .6, .08); },
    reload: c => { nz(c, 'bandpass', 2200, 1800, .04, .25, 0, .002, 3); nz(c, 'bandpass', 1500, 1200, .05, .3, .16, .002, 3); },
    empty: c => nz(c, 'bandpass', 2600, 2600, .025, .2, 0, .002, 4),
    door: c => { tone(c, 'triangle', 130, 90, .16, .25); nz(c, 'bandpass', 600, 350, .18, .25); },
    lock: c => nz(c, 'bandpass', 2800, 2500, .025, .22, 0, .002, 6),
    alarm: c => { for (let i = 0; i < 3; i++) { tone(c, 'square', 880, 880, .12, .09, i * .28); tone(c, 'square', 620, 620, .12, .09, i * .28 + .14); } },
    splash: c => nz(c, 'bandpass', 800, 2400, .22, .4, 0, .02),
    spring: c => tone(c, 'sine', 180, 820, .25, .4),
    teleport: c => { tone(c, 'sine', 300, 1900, .4, .22); tone(c, 'sine', 1900, 400, .4, .16, .2); },
    heal: c => { tone(c, 'sine', 620, 930, .3, .18); tone(c, 'sine', 930, 1240, .3, .14, .12); },
    sonic: c => { tone(c, 'sine', 420, 60, .4, .7); nz(c, 'lowpass', 1600, 100, .4, .6); },
    chat: c => tone(c, 'sine', 940, 1180, .07, .12),
    throw: c => nz(c, 'bandpass', 700, 1500, .16, .25, 0, .04),
    beep: c => tone(c, 'square', 1500, 1500, .05, .07),
    ring: c => { tone(c, 'sine', 780, 780, .18, .22); tone(c, 'sine', 980, 980, .18, .22, .2); }
  };
  S.names = Object.keys(L);
  const last = {};
  // pos = where it happens (nothing = at the listener)
  S.play = (name, pos, vol = 1, pitch = 1) => {
    if (!ac || !L[name] || ac.state !== 'running' || S.vol <= 0) return; const t = ac.currentTime;
    if (last[name] > t - .025 || budget > 26) return; let v = vol, pan = 0;
    if (pos && G.cam) {
      const c = G.cam.position, dx = pos.x - c.x, dy = pos.y - c.y, dz = pos.z - c.z, d = Math.hypot(dx, dy, dz), far = /boom/.test(name) ? 170 : 75; if (d > far) return;
      v *= Math.pow(1 - d / far, 2); const e = G.cam.matrixWorld.elements; pan = d > 1 ? G.clamp((dx * e[0] + dz * e[2]) / d * .8, -1, 1) : 0; if ((c.y < -.5) !== (pos.y < -.5)) v *= .35;
    }
    if (v < .012) return; last[name] = t; budget++; setTimeout(() => budget--, 90);
    L[name]({ v: v * .5, pan, p: pitch * (.94 + Math.random() * .12) });
  };
})();
