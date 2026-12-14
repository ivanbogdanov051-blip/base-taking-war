'use strict';
// Weather: worked out from the shared clock, so everybody in a world sees the same sky without sending anything.
(() => {
  const X = G.weather = { cover: 0, rain: 0, fog: 0, wind: .25, wet: 0, flash: 0, kind: 'clear' }, LEN = 110;
  //            cloud, rain, fog, wind
  const KIND = { clear: [.08, 0, 0, .25], fair: [.32, 0, 0, .45], grey: [.75, 0, .25, .6], drizzle: [.8, .4, .45, .55], rain: [.92, .85, .6, .9], storm: [1, 1, .8, 1.6], mist: [.45, 0, 1.7, .12] };
  const at = n => { if (n % 2 === 0) return G.rng(n * 31 + 7)() < .6 ? 'clear' : 'fair'; const r = G.rng(n * 97 + 3)(); return r < .22 ? 'rain' : r < .42 ? 'storm' : r < .58 ? 'drizzle' : r < .74 ? 'mist' : r < .88 ? 'grey' : 'fair'; };
  let mesh, mat, bolt = 4, thunder = 0, spl = 0, was;
  const make = () => {
    const n = G.touch ? 900 : 2200, P = [], R = [], I = [], r = G.rng(8); for (let i = 0; i < n; i++) { const a = [r(), r(), r(), r()]; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(x, y, 0); R.push(...a); } const v = i * 4; I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setIndex(I);
    mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: G.M.U.uT, uMask: G.M.U.uMask, uA: { value: 0 }, uW: { value: 0 }, uL: { value: 1 } },
      // streaks live in a box around the camera that wraps round; none fall inside cells that are built over
      vertexShader: `attribute vec4 aR; uniform float uT,uA,uW; uniform sampler2D uMask; varying float vA; varying float vX; void main(){ vec3 B=vec3(26.,15.,26.), c=cameraPosition; float sp=19.+aR.w*8.; vec3 q=vec3(aR.x*B.x+uT*uW*2.4, aR.y*B.y-uT*sp, aR.z*B.z+uT*uW*1.1); q=c+mod(q-c,B)-B*.5;
        vec3 d=normalize(vec3(uW*2.4,-sp,uW*1.1)); vec3 s=normalize(cross(d,normalize(q-c))); float l=length(q-c); vec3 p=q+d*position.y*(.35+aR.w*.35)+s*position.x*(.0035+l*.0006);
        float k=step(aR.x*.37+aR.z*.63,uA)*smoothstep(13.,9.,l)*smoothstep(.5,1.6,l); if(max(abs(q.x),abs(q.z))<140.) k*=1.-step(.5,texture2D(uMask,(q.xz+140.)/280.).g); if(q.y<.0||c.y<-.4) k=0.; vA=k; vX=position.x; gl_Position=k<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'uniform float uL; varying float vA; varying float vX; void main(){ gl_FragColor=vec4(vec3(.72,.79,.86)*uL, vA*.34*(1.-vX*vX)); }' });
    mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false; G.R.scene.add(mesh);
  };
  X.frame = dt => {
    if (!mesh) make(); const n = Math.floor(G.now() / LEN), k = X.force || at(n), K = KIND[k], e = 1 - Math.exp(-dt * (X.fast ? 9 : .22)); X.kind = k;
    X.cover += (K[0] - X.cover) * e; X.rain += (K[1] - X.rain) * e; X.fog += (K[2] - X.fog) * e; X.wind += (K[3] - X.wind) * e; X.wet += ((X.rain > .15 ? 1 : 0) - X.wet) * (1 - Math.exp(-dt * (X.fast ? 9 : X.rain > .15 ? .12 : .025))); X.flash = Math.max(0, X.flash - dt * 3.2);
    if (k !== was) { if (was && G.player?.on) { const s = { rain: 'It starts to rain', storm: 'A storm is coming', mist: 'Mist rolls in. Harder to be seen' }[k]; if (s) G.ui.toast(s); } was = k; }
    const under = G.cam.position.y < -.4; mesh.visible = X.rain > .03 && !under; mat.uniforms.uA.value = X.rain * (G.R.q ? 1 : .5); mat.uniforms.uW.value = X.wind; mat.uniforms.uL.value = .25 + G.R.day * .75 + X.flash; G.snd.weather?.(under ? X.rain * .15 : X.rain, X.wind);
    // drops bursting on the ground
    if (X.rain > .2 && !under) { spl += dt * X.rain * (G.R.q ? 90 : 35); const c = G.cam.position; while (spl > 1) { spl--; const a = G.rand(6.283), l = 1.5 + G.rand(1) * 11, x = c.x + Math.cos(a) * l, z = c.z + Math.sin(a) * l, y = G.world.floorUnder(x, 40, z); if (Math.abs(y - c.y) < 14) G.fx.p(x, y + .03, z, G.rand(-.4, .4), G.rand(.7, 1.5), G.rand(-.4, .4), .2, .035, .02, 0xcfe0ea, .5, 0, 0, 9); } }
    if (k === 'storm' && X.rain > .6) { bolt -= dt; if (bolt < 0) { bolt = G.rand(5, 15); X.flash = 1; const a = G.rand(6.283), d = G.rand(90, 260), x = G.cam.position.x + Math.cos(a) * d, z = G.cam.position.z + Math.sin(a) * d; let p = G.V(x, 120, z); for (let i = 1; i <= 9; i++) { const q = G.V(x + G.rand(-9, 9) * (1 - i / 10), 120 - i * 13.3, z + G.rand(-9, 9) * (1 - i / 10)); G.fx.line(p, q, 0xdfe8ff, .22, .22); if (i === 4 || i === 6) G.fx.line(q, G.V(q.x + G.rand(-16, 16), q.y - 22, q.z + G.rand(-16, 16)), 0xcfdcff, .1, .18); p = q; } thunder = d / 150; } }
    if (thunder > 0) { thunder -= dt; if (thunder <= 0) G.snd.play('thunder', null, 1); }
  };
})();
