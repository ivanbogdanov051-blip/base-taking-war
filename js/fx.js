'use strict';
// Particles, debris, tracers, shock rings, scorch marks and a fixed pool of lights.
// Particles are born on the CPU and live on the GPU: the shader works out where each one is, so thousands cost almost nothing.
(() => {
  const FX = G.fx = { shake: 0 }, V = G.V, rand = G.rand, MAX = G.touch ? 5000 : 18000, ST = 20;
  let scene, buf, arr, head = 0, from = 0, count = 0, pm, deb, tra, rings = [], dec, flashes = [], lamps = [];
  const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), a1 = V(), a2 = V(), a3 = V(), ZF = V(0, 0, 1);
  const DOT = 0, SMOKE = 1, SPARK = 2, FLAKE = 3, STAR = 4, BUB = 5, COIN = 6;
  Object.assign(FX, { DOT, SMOKE, SPARK, FLAKE, STAR, BUB, COIN });

  FX.init = sc => {
    scene = sc; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    arr = new Float32Array(MAX * ST); buf = new THREE.InstancedInterleavedBuffer(arr, ST, 1); buf.setUsage(THREE.DynamicDrawUsage); const at = (n, s, o) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, s, o)); at('aP', 4, 0); at('aVl', 4, 4); at('aSz', 4, 8); at('aCl', 4, 12); at('aK', 4, 16); g.instanceCount = MAX;
    pm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: G.M.U.uT, uL: { value: 1 }, uFog: { value: new THREE.Color() } },
      // aP: position, birth. aVl: velocity, life. aSz: size at birth, size at death, gravity, drag. aCl: colour, alpha. aK: glow, type, seed, floor height
      vertexShader: `attribute vec4 aP,aVl,aSz,aCl,aK; uniform float uT; varying vec2 vU; varying vec4 vC; varying vec4 vK; varying float vA;
        void main(){ float t=uT-aP.w, k=t/aVl.w; if(k<0.||k>=1.){ gl_Position=vec4(0.,0.,-9.,1.); return; }
          float dr=aSz.w, f=dr>.01?(1.-exp(-dr*t))/dr:t; vec3 p=aP.xyz+aVl.xyz*f; p.y-=.5*aSz.z*t*t; vec3 v=aVl.xyz*exp(-dr*t); v.y-=aSz.z*t; float ty=aK.y, s=mix(aSz.x,aSz.y,ty==1.?sqrt(k):k);
          if(p.y<aK.w+s*.25&&aSz.z>0.){ p.y=aK.w+s*.25; v=vec3(0.); }
          vec4 mv=viewMatrix*vec4(p,1.); vec2 c=position.xy; if(ty==2.){ vec3 d=(viewMatrix*vec4(v,0.)).xyz; float l=length(d.xy); vec2 u=l>.01?d.xy/l:vec2(0.,1.); c=vec2(-u.y,u.x)*position.x+u*position.y*(1.+min(l*.22,7.)); } else { float a=aK.z*6.28+(ty==1.?t*(aK.z-.5)*1.4:ty==3.||ty==6.?t*(aK.z-.5)*16.:0.); c=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy; if(ty==3.||ty==6.) c.x*=abs(cos(t*(6.+aK.z*8.)+aK.z*9.))*.9+.1; }
          mv.xy+=c*s; gl_Position=projectionMatrix*mv; vU=position.xy; vC=aCl; vK=vec4(aK.xyz,k); vA=min(1.,min(k*12.,(1.-k)*(ty==1.?1.2:2.5)))*clamp((-mv.z-.15)*1.6,0.,1.); }`,
      fragmentShader: `uniform float uL; varying vec2 vU; varying vec4 vC; varying vec4 vK; varying float vA; float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){ float r=length(vU), ty=vK.y, a; vec3 c=vC.rgb; if(r>1.&&ty!=3.) discard;
          if(ty==1.){ float q=n(vU*2.2+vK.z*40.+vK.w)*.65+n(vU*5.+vK.z*90.)*.35; a=smoothstep(1.,.15,r+(q-.5)*.95); c*=.72+q*.55+vU.y*.12; } else if(ty==2.){ a=smoothstep(1.,.1,abs(vU.x))*smoothstep(1.,.3,abs(vU.y)); } else if(ty==3.){ a=1.-smoothstep(.75,1.,max(abs(vU.x),abs(vU.y))); } else if(ty==4.){ a=smoothstep(.5,.0,abs(vU.x*vU.y)*9.)*smoothstep(1.,.2,r); } else if(ty==5.){ a=smoothstep(1.,.92,r)*(smoothstep(.62,.95,r)*.8+.1+smoothstep(.25,.1,length(vU-vec2(-.35,.4)))*.8); } else if(ty==6.){ a=smoothstep(1.,.9,r); c*=.75+.4*step(r,.72)+.25*vU.y; } else { a=pow(max(0.,1.-r),1.7); }
          a*=vA*vC.a; if(a<.004) discard; c*=mix(uL,1.,vK.x); gl_FragColor=vec4(c*a*(1.+vK.x*1.3),a*(1.-vK.x));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const m = new THREE.Mesh(g, pm); m.frustumCulled = false; m.renderOrder = 10; scene.add(m); for (let i = 0; i < MAX; i++) arr[i * ST + 3] = -99;
    // debris
    deb = { n: G.touch ? 120 : 380, l: [], i: 0 }; deb.m = new THREE.InstancedMesh(G.M.softBox(1, 1, 1, .12), new THREE.MeshStandardMaterial({ roughness: .85 }), deb.n); deb.m.frustumCulled = false; deb.m.castShadow = deb.m.receiveShadow = true; m4.makeScale(0, 0, 0); for (let i = 0; i < deb.n; i++) { deb.m.setMatrixAt(i, m4); deb.m.setColorAt(i, col.set(0xffffff)); deb.l.push({ t: 0, p: V(), v: V(), r: V(), w: V(), s: V() }); } scene.add(deb.m);
    // tracers, beams and lightning
    tra = { n: 160, l: [], i: 0 }; tra.m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), tra.n); tra.m.frustumCulled = false; for (let i = 0; i < tra.n; i++) { tra.m.setMatrixAt(i, m4); tra.m.setColorAt(i, col); tra.l.push({ t: 0, a: V(), b: V(), T: 1, w: .02, c: new THREE.Color() }); } tra.m.renderOrder = 9; scene.add(tra.m);
    const rg = new THREE.RingGeometry(.7, 1, 40).rotateX(-Math.PI / 2); for (let i = 0; i < 14; i++) { const r = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); r.visible = false; r.renderOrder = 8; scene.add(r); rings.push({ m: r, t: 0, T: 1, r: 1 }); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(14,11,9,.9)'); gr.addColorStop(.55, 'rgba(24,19,15,.55)'); gr.addColorStop(1, 'rgba(30,24,18,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
    dec = { n: 70, i: 0 }; dec.m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), dec.n); dec.m.frustumCulled = false; m4.makeScale(0, 0, 0); for (let i = 0; i < dec.n; i++) dec.m.setMatrixAt(i, m4); scene.add(dec.m);
    // the number of lights never changes, so shaders never have to be rebuilt
    for (let i = 0; i < (G.touch ? 1 : 3); i++) { const l = new THREE.PointLight(0xffffff, 0, 22, 1.6); l.position.y = -50; scene.add(l); flashes.push({ l, t: 0, T: 1, p: 0 }); }
    for (let i = 0; i < (G.touch ? 2 : 4); i++) { const l = new THREE.PointLight(0xffffff, 0, 13, 1.5); l.position.y = -50; scene.add(l); lamps.push(l); }
  };

  // x,y,z, velocity, life, size from-to, colour, alpha, glow 0..1, type, gravity, drag
  const P = FX.p = (x, y, z, vx, vy, vz, life, s0, s1, c, a = 1, add = 0, type = 0, g = 0, drag = 0) => {
    const i = head * ST; col.set(c); arr[i] = x; arr[i + 1] = y; arr[i + 2] = z; arr[i + 3] = G.time; arr[i + 4] = vx; arr[i + 5] = vy; arr[i + 6] = vz; arr[i + 7] = life; arr[i + 8] = s0; arr[i + 9] = s1; arr[i + 10] = g; arr[i + 11] = drag; arr[i + 12] = col.r; arr[i + 13] = col.g; arr[i + 14] = col.b; arr[i + 15] = a; arr[i + 16] = add; arr[i + 17] = type; arr[i + 18] = Math.random(); arr[i + 19] = y < -.2 ? -G.LH + .06 : .02;
    head = (head + 1) % MAX; count++;
  };
  const far = (p, d = 95) => { const c = G.cam.position; return (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 > d * d; };
  const N = n => Math.max(1, Math.round(n * (G.R.q === 0 ? .4 : G.R.q === 1 ? .7 : 1)));
  // a burst in all directions
  const burst = FX.burst = (p, n, sp, life, s0, s1, c, a, add, type, g = 0, drag = 0, up = 0) => { for (let i = N(n); i--;) { const u = rand(-1, 1), f = rand(6.283), s = Math.sqrt(1 - u * u), v = sp * rand(.3, 1); P(p.x, p.y, p.z, s * Math.cos(f) * v, u * v + up, s * Math.sin(f) * v, life * rand(.5, 1.1), s0 * rand(.7, 1.3), s1, Array.isArray(c) ? G.pick(c) : c, a, add, type, g, drag); } };

  FX.light = (p, c, power, t) => { if (far(p, 70)) return; const f = flashes.reduce((a, b) => a.t < b.t ? a : b); f.l.position.copy(p); f.l.color.set(c); f.p = power; f.t = f.T = t; };
  FX.ring = (p, r, c = 0xffd9a8, t = .45, tilt) => { if (far(p)) return; const o = rings.reduce((a, b) => a.t < b.t ? a : b); o.m.position.copy(p); o.m.material.color.set(c); o.r = r; o.t = o.T = t; o.m.visible = true; o.m.rotation.set(tilt || 0, 0, 0); };
  FX.line = (a, b, c, w = .02, t = .08) => { const o = tra.l[tra.i]; tra.i = (tra.i + 1) % tra.n; o.a.copy(a); o.b.copy(b); o.c.set(c); o.w = w; o.t = o.T = t; };
  FX.arc = (a, b, c = 0xa8d8ff, w = .022, t = .13) => { const d = a.distanceTo(b), n = G.clamp(Math.round(d * 1.4), 2, 9); a1.copy(a); for (let i = 1; i <= n; i++) { a2.lerpVectors(a, b, i / n); if (i < n) a2.add(a3.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(d * .06 + .07)); FX.line(a1, a2, c, w, t); a1.copy(a2); } };
  FX.scorch = (x, y, z, r) => { m4.compose(a1.set(x, y + .015 + Math.random() * .01, z), q.setFromAxisAngle(a2.set(0, 1, 0), rand(6)), a3.set(r * 2, 1, r * 2)); dec.m.setMatrixAt(dec.i, m4); dec.i = (dec.i + 1) % dec.n; dec.m.instanceMatrix.needsUpdate = true; };
  FX.chunk = (x, y, z, vx, vy, vz, sx, sy, sz, c, t = 4) => { const i = deb.i, o = deb.l[i]; deb.i = (deb.i + 1) % deb.n; o.p.set(x, y, z); o.v.set(vx, vy, vz); o.s.set(sx, sy, sz); o.r.set(rand(6), rand(6), rand(6)); o.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); o.t = t * rand(.7, 1.2); o.f = y < -.2 ? -G.LH + .06 : 0; deb.m.setColorAt(i, col.set(c).multiplyScalar(rand(.7, 1.1))); deb.m.instanceColor.needsUpdate = true; };

  // ---------- recipes ----------
  FX.boom = (p, r, o = {}) => {
    const k = r / 5; if (far(p, 230)) return; const c = o.c || [0xffc45a, 0xff8a2a, 0xff5a1c, 0xffe9a8];
    FX.light(p, o.lc || 0xffa040, 160 * k + 50, .42); P(p.x, p.y, p.z, 0, 0, 0, .16, r * .95, r * 1.35, o.lc || 0xfff0c8, 1, 1, DOT);
    burst(p, 22 * Math.min(2.2, k), r * 1.9, .55, r * .13, r * .34, c, .95, .75, SMOKE, -3, 3.4, 1.2); burst(p, 20 * Math.min(2.4, k), r * 1.5, 2.3, r * .16, r * .5, [0x4a4541, 0x5d5751, 0x38342f, 0x77706a], .62, 0, SMOKE, -1, 2.2, 1.6);
    burst(p, 34 * Math.min(2, k), r * 5.2, .75, .045, .012, c, 1, 1, SPARK, 16, 1.2, 3); if (p.y < 1.6 && p.y > -.3) for (let i = N(18 * Math.min(2, k)); i--;) { const a = rand(6.283), v = r * rand(1.5, 2.6); P(p.x, .25, p.z, Math.cos(a) * v, rand(.2, 1), Math.sin(a) * v, rand(.8, 1.7), r * .1, r * .36, 0xa8997f, .42, 0, SMOKE, 0, 2.8); }
    FX.ring(p, r * 1.5, o.lc || 0xffdcae, .4); if (o.party) burst(p, 70, r * 3.4, 2, .07, .04, [0xff5fa0, 0xffc83d, 0x4ac3ff, 0x7dff8a, 0xb07cff], 1, .5, FLAKE, 5, 2.2, 3);
    const fl = G.world ? G.world.floorUnder(p.x, p.y + .3, p.z) : 0; if (p.y - fl < 1.8) FX.scorch(p.x, fl, p.z, r * .62); const d = G.cam.position.distanceTo(p); FX.shake = Math.min(1.5, FX.shake + G.clamp(1 - d / (r * 7), 0, 1) * .9 * Math.min(1.8, k)); for (let i = N(7 * k); i--;) FX.chunk(p.x, p.y + .2, p.z, rand(-r, r) * 1.4, rand(3, 9), rand(-r, r) * 1.4, rand(.06, .16), rand(.06, .16), rand(.06, .16), 0x6a6258, 2.5);
  };
  FX.nuke = p => { FX.boom(p, 16); FX.light(p, 0xfff0c0, 900, 1.6); for (let i = 0; i < N(150); i++) { const a = rand(6.283), h = rand(1), r = rand(2, 5); P(p.x + Math.cos(a) * r, h * 4, p.z + Math.sin(a) * r, Math.cos(a) * rand(2, 5), 6 + h * 22, Math.sin(a) * rand(2, 5), rand(3, 6), 3, 8, G.pick([0xff9a4a, 0x8a7f76, 0x5a524b, 0xb0a498]), .7, rand() < .25 ? .6 : 0, SMOKE, -.6, .85); } for (let i = 0; i < N(120); i++) { const a = rand(6.283), v = rand(22, 44); P(p.x, .8, p.z, Math.cos(a) * v, rand(1, 3), Math.sin(a) * v, rand(1.8, 3.4), 1.5, 6, 0xb0a08a, .55, 0, SMOKE, 0, 1.5); } FX.ring(p, 46, 0xffe8c8, 1.2); FX.shake = 2; };
  FX.muzzle = (p, d, w, big = 1) => { if (far(p, 70)) return; const c = w.en ? w.color : 0xffc060; FX.light(p, c, 14 * big, .07); P(p.x, p.y, p.z, d.x * 2, d.y * 2, d.z * 2, .06, .16 * big, .26 * big, c, 1, 1, STAR); for (let i = N(3 * big); i--;) P(p.x, p.y, p.z, d.x * rand(4, 13) + rand(-1.4, 1.4), d.y * rand(4, 13) + rand(-1, 1.6), d.z * rand(4, 13) + rand(-1.4, 1.4), rand(.08, .2), .022, .008, c, 1, 1, SPARK, 4, 2); if (!w.en) P(p.x, p.y, p.z, d.x * 1.6, d.y * 1.6 + .4, d.z * 1.6, rand(.5, .9), .06, .34 * big, 0xc4c0b8, .28, 0, SMOKE, -.4, 2); };
  // what a wall of a certain kind throws out when it is hit
  FX.impact = (p, n, mat, c = 0xb0a898, k = 1) => {
    if (far(p, 60)) return; const x = n ? n.x : 0, y = n ? n.y : 1, z = n ? n.z : 0;
    if (mat === 'metal') for (let i = N(9 * k); i--;) P(p.x, p.y, p.z, x * rand(2, 7) + rand(-4, 4), y * rand(2, 7) + rand(-1, 5), z * rand(2, 7) + rand(-4, 4), rand(.18, .45), .025, .008, G.pick([0xffd080, 0xffb050, 0xfff0c0]), 1, 1, SPARK, 14, 1);
    else { for (let i = N(5 * k); i--;) P(p.x, p.y, p.z, x * rand(1, 4) + rand(-1.6, 1.6), y * rand(1, 4) + rand(0, 2.4), z * rand(1, 4) + rand(-1.6, 1.6), rand(.4, .8), .03, .02, c, 1, 0, FLAKE, 10, .6); }
    for (let i = N(3 * k); i--;) P(p.x, p.y, p.z, x * rand(.5, 1.8) + rand(-.4, .4), y * rand(.5, 1.8) + rand(0, .5), z * rand(.5, 1.8) + rand(-.4, .4), rand(.5, 1.1), .07, .36 * k, c, .4, 0, SMOKE, 0, 2.5);
  };
  // people are toys: they lose fluff and stars, never blood
  FX.ouch = (p, c, n = 8) => { if (far(p, 60)) return; burst(p, n, 5, .6, .05, .03, [c, c, 0xffffff], 1, .1, FLAKE, 12, 1.5, 2); burst(p, 4, 2.4, .4, .12, .3, 0xffffff, .5, .3, DOT, 0, 3); };
  FX.pop = (p, c) => { burst(p, 46, 7, 1.1, .08, .03, [c, 0xffffff, 0xffc83d], 1, .25, FLAKE, 9, 1.6, 3.5); burst(p, 16, 3, 1.1, .25, .9, 0xe8e2d6, .5, 0, SMOKE, -1, 2.4, .6); burst(p, 8, 5, .7, .16, .02, 0xffe9a0, 1, 1, STAR, 4, 1.5, 2); };
  FX.coins = (p, n = 14) => { burst(p, n, 4.2, 1.3, .085, .075, [0xffc83d, 0xffdc6a, 0xe8a820], 1, .15, COIN, 13, .4, 4.2); burst(p, 5, 2, .6, .1, .01, 0xfff0a8, 1, 1, STAR, 0, 1, 1.5); };
  FX.heal = p => { for (let i = N(10); i--;) P(p.x + rand(-.5, .5), p.y + rand(.1, 1), p.z + rand(-.5, .5), 0, rand(.8, 2), 0, rand(.6, 1.1), .09, .02, 0x7dffa0, 1, .8, STAR, 0, .5); };
  FX.tele = (p, c = 0x8fd8ff) => { FX.light(p, c, 40, .5); FX.ring(p, 2.4, c, .5); for (let i = N(70); i--;) { const a = rand(6.283), r = rand(.25, .75); P(p.x + Math.cos(a) * r, p.y + rand(0, .4), p.z + Math.sin(a) * r, -Math.sin(a) * 2.2, rand(1, 7), Math.cos(a) * 2.2, rand(.4, 1.1), .06, .01, rand() < .3 ? 0xffffff : c, 1, 1, rand() < .5 ? SPARK : DOT, 0, 1.6); } };
  FX.build = (x, y, z, r = 2) => { a1.set(x, y, z); if (far(a1, 80)) return; for (let i = N(8); i--;) P(x + rand(-r, r), y + rand(0, .6), z + rand(-r, r), rand(-.7, .7), rand(.2, 1.2), rand(-.7, .7), rand(.6, 1.2), .2, .75, 0xd8cdb8, .38, 0, SMOKE, 0, 2); for (let i = N(5); i--;) P(x + rand(-r, r), y + rand(.2, 3), z + rand(-r, r), 0, rand(.3, 1), 0, rand(.4, .9), .12, .01, 0xffe9a0, 1, 1, STAR, 0, 1); };
  FX.dust = (p, n = 4, s = .4) => { if (far(p, 45)) return; for (let i = N(n); i--;) P(p.x + rand(-.2, .2), p.y + .05, p.z + rand(-.2, .2), rand(-1, 1), rand(.2, .9), rand(-1, 1), rand(.4, .9), .08, s, 0xb5a78c, .3, 0, SMOKE, 0, 2.6); };
  // a broken wall: chunks in its own colour plus a cloud
  FX.crumble = (p, w, h, d, yaw, c, snd, dir) => {
    a1.copy(p); if (far(a1, 90)) return; const s = Math.sin(yaw), k = Math.cos(yaw); for (let i = N(16); i--;) { const u = rand(-w / 2, w / 2), v = rand(-d / 2, d / 2), x = p.x + u * k + v * s, z = p.z - u * s + v * k; FX.chunk(x, p.y + rand(0, h), z, rand(-2.5, 2.5) + (dir ? dir.x * 5 : 0), rand(0, 4), rand(-2.5, 2.5) + (dir ? dir.z * 5 : 0), rand(.12, .5), rand(.1, .34), rand(.1, .3), c, 5); }
    for (let i = N(14); i--;) { const u = rand(-w / 2, w / 2); P(p.x + u * k, p.y + rand(0, h), p.z - u * s, rand(-1.6, 1.6), rand(.1, 1.2), rand(-1.6, 1.6), rand(1, 2.4), .35, 1.5, snd === 'glass' ? 0xdff4fa : 0xb9ad9a, .5, 0, SMOKE, 0, 1.7); } if (snd === 'glass') burst(a2.set(p.x, p.y + h / 2, p.z).clone(), 40, 6, .9, .06, .04, [0xe8fbff, 0xbfe6ee], .9, .5, FLAKE, 13, .6, 1); if (snd === 'metal') burst(a2.set(p.x, p.y + h / 2, p.z).clone(), 24, 9, .5, .035, .01, [0xffd080, 0xfff0c0], 1, 1, SPARK, 14, 1, 2);
  };
  const TR = { smoke: p => P(p.x, p.y, p.z, rand(-.3, .3), rand(0, .5), rand(-.3, .3), rand(.7, 1.3), .09, .5, 0xb8b2aa, .5, 0, SMOKE, 0, 1.5), fire: p => P(p.x, p.y, p.z, rand(-.5, .5), rand(0, 1), rand(-.5, .5), rand(.2, .5), .17, .03, G.pick([0xffb040, 0xff6a20]), 1, .9, SMOKE, -2, 1), spark: p => P(p.x, p.y, p.z, rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5), rand(.3, .7), .05, .01, G.pick([0xffe08a, 0xff8a5a]), 1, 1, DOT, 3, 1), glow: (p, c) => P(p.x, p.y, p.z, rand(-.3, .3), rand(-.3, .3), rand(-.3, .3), .3, .12, .01, c, .8, 1, DOT), ice: p => P(p.x, p.y, p.z, rand(-.4, .4), rand(-.2, .4), rand(-.4, .4), .5, .06, .01, 0xd8f4ff, .9, .6, STAR, 1, 1) };
  FX.trail = (k, p, c) => { if (!far(p, 85)) { TR[k](p, c); if (k === 'smoke') P(p.x, p.y, p.z, 0, 0, 0, .12, .16, .05, 0xffb050, .9, 1, DOT); } };
  // continuous spray of flamethrowers and the like
  FX.spray = (p, d, k, rng, c) => { if (far(p, 70)) return; if (k === 'ring') { for (let i = 0; i < 3; i++) P(p.x, p.y, p.z, d.x * (12 + i * 6), d.y * (12 + i * 6), d.z * (12 + i * 6), .4, .2, 2.4, c || 0xcfe6f5, .35, .7, BUB, 0, .8); return; } for (let i = N(k === 'fire' ? 4 : 5); i--;) { const s = rng * rand(1.3, 2.1), j = .13; const vx = (d.x + rand(-j, j)) * s, vy = (d.y + rand(-j, j)) * s, vz = (d.z + rand(-j, j)) * s; if (k === 'fire') P(p.x, p.y, p.z, vx, vy, vz, rand(.35, .65), .07, rand(.5, .95), G.pick([0xffc04a, 0xff8020, 0xff5010, 0xffe08a]), .85, .85, SMOKE, -2.5, 1.6); else P(p.x, p.y, p.z, vx, vy, vz, rand(.35, .7), .05, rand(.25, .6), G.pick([0xe8fbff, 0xa8e4ff]), .55, .6, rand() < .4 ? STAR : SMOKE, 1, 1.6); } if (Math.random() < .3) FX.light(p, k === 'fire' ? 0xff8030 : 0x9fe0ff, 18, .12); };
  // what you see on somebody who burns, freezes, ...
  FX.status = (p, k) => { if (far(p, 50)) return; const x = p.x + rand(-.3, .3), y = p.y + rand(.1, 1.6), z = p.z + rand(-.3, .3); if (k === 'burn') P(x, y, z, 0, rand(.8, 2), 0, rand(.3, .7), .17, .04, G.pick([0xffb040, 0xff6a20]), .9, .9, SMOKE, -1, 1); else if (k === 'slow' || k === 'freeze') P(x, y, z, 0, -.4, 0, .8, .05, .01, 0xd8f4ff, 1, .7, STAR); else if (k === 'poison') P(x, y, z, rand(-.2, .2), .7, rand(-.2, .2), .9, .05, .12, 0x9ade4a, .8, .2, BUB); else if (k === 'shock') { a2.set(x, y, z); a3.set(p.x + rand(-.4, .4), p.y + rand(.1, 1.7), p.z + rand(-.4, .4)); FX.line(a2, a3, 0xfff08a, .012, .09); } else if (k === 'dizzy' || k === 'sleep') { const a = G.time * 5 + rand(.4); P(p.x + Math.cos(a) * .35, p.y + 1.95, p.z + Math.sin(a) * .35, 0, .1, 0, .5, .08, .02, 0xffe27a, 1, .8, STAR); } else if (k === 'lift') P(x, p.y, z, 0, 2.5, 0, .7, .05, .01, 0xb48cff, 1, 1, DOT); };
  FX.confetti = p => burst(p, 90, 8, 2.6, .07, .06, [0xff5fa0, 0xffc83d, 0x4ac3ff, 0x7dff8a, 0xb07cff], 1, .2, FLAKE, 5, 2.2, 5);

  // a little life in the air: pollen by day, fireflies by night, dust underground
  const ambient = dt => { const c = G.cam.position; if (Math.random() > dt * (G.touch ? 8 : 26)) return; const x = c.x + rand(-16, 16), z = c.z + rand(-16, 16); if (c.y < -.5) P(x * .3 + c.x * .7, rand(-3.2, -.5), z * .3 + c.z * .7, rand(-.1, .1), rand(-.05, .05), rand(-.1, .1), 5, .012, .012, 0xe8d8b8, .5, .3, DOT); else if (G.R.day < .35) P(x, rand(.3, 2.2), z, rand(-.5, .5), rand(-.1, .2), rand(-.5, .5), rand(2, 4), .05, .04, 0xd8ff7a, 1, 1, DOT); else if (Math.random() < .25) P(x, rand(3, 7), z, rand(.5, 1.4), -.5, rand(-.3, .5), 7, .05, .05, G.pick([0x8aa83a, 0xb8a03a, 0x6f9438]), 1, 0, FLAKE, .1, 0); else P(x, rand(.4, 4), z, rand(-.2, .5), rand(-.05, .12), rand(-.2, .3), 5, .016, .016, 0xfff4d0, .75, .5, DOT); };

  const sd = [];
  FX.update = dt => {
    if (count) { if (count >= MAX) buf.clearUpdateRanges(); else { buf.clearUpdateRanges(); if (from + count <= MAX) buf.addUpdateRange(from * ST, count * ST); else { buf.addUpdateRange(from * ST, (MAX - from) * ST); buf.addUpdateRange(0, (from + count - MAX) * ST); } } buf.needsUpdate = true; from = head; count = 0; }
    pm.uniforms.uL.value = G.cam.position.y < -.4 ? .5 : .28 + G.R.day * .72; ambient(dt);
    let ch = false; for (let i = 0; i < deb.n; i++) { const o = deb.l[i]; if (o.t <= 0) continue; ch = true; o.t -= dt; if (o.t <= 0) { m4.makeScale(0, 0, 0); deb.m.setMatrixAt(i, m4); continue; } const h = Math.min(o.s.x, o.s.y, o.s.z) / 2 + .01; if (!o.z) { o.v.y -= 19 * dt; o.p.addScaledVector(o.v, dt); o.r.addScaledVector(o.w, dt); if (o.p.y < o.f + h) { o.p.y = o.f + h; o.v.y *= -.32; o.v.x *= .6; o.v.z *= .6; o.w.multiplyScalar(.5); } } const s = Math.min(1, o.t * 2); m4.compose(o.p, q.setFromEuler(e.set(o.r.x, o.r.y, o.r.z)), a1.copy(o.s).multiplyScalar(s)); deb.m.setMatrixAt(i, m4); } if (ch) deb.m.instanceMatrix.needsUpdate = true; deb.m.visible = ch;
    let tv = false; for (let i = 0; i < tra.n; i++) { const o = tra.l[i]; if (o.t <= 0) { if (o.on) { o.on = 0; m4.makeScale(0, 0, 0); tra.m.setMatrixAt(i, m4); tv = true; } continue; } o.on = 1; tv = true; const k = o.t / o.T; o.t -= dt; a1.subVectors(o.b, o.a); const l = a1.length() || .001; m4.compose(a2.addVectors(o.a, o.b).multiplyScalar(.5), q.setFromUnitVectors(ZF, a1.multiplyScalar(1 / l)), a3.set(o.w * k, o.w * k, l)); tra.m.setMatrixAt(i, m4); tra.m.setColorAt(i, col.copy(o.c).multiplyScalar(.4 + k)); } if (tv) { tra.m.instanceMatrix.needsUpdate = true; tra.m.instanceColor.needsUpdate = true; }
    for (const o of rings) { if (o.t <= 0) { o.m.visible = false; continue; } o.t -= dt; const k = 1 - o.t / o.T; o.m.scale.setScalar(o.r * (1 - (1 - k) ** 3) + .01); o.m.material.opacity = (1 - k) * .7; }
    for (const f of flashes) { if (f.t > 0) { f.t -= dt; f.l.intensity = f.p * Math.max(0, f.t / f.T) ** 1.5; } else f.l.intensity = 0; }
    // the lamps closest to the camera get the real lights
    if (G.world && (FX.lt = (FX.lt || 0) - dt) < 0) { FX.lt = .3; sd.length = 0; const c = G.cam.position; for (const p of G.world.lamps) { const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2 + (p.y - c.y) ** 2 * 3; if (d < 1400) sd.push([d, p]); } sd.sort((a, b) => a[0] - b[0]); lamps.forEach((l, i) => { const s = sd[i]; if (s) { l.position.set(s[1].x, s[1].y + 1.5, s[1].z); l.color.set(s[1].t.color); l.intensity = s[1].y < -1 ? 15 : 3 + 11 * (1 - G.R.day); } else l.intensity = 0; }); }
    FX.shake = Math.max(0, FX.shake - dt * 2.4);
  };
  FX.count = () => MAX;
})();
