'use strict';
// Renderer, sky, sun, ground, grass, trees, soft post processing and the automatic quality control that keeps it smooth.
(() => {
  const R = G.R = { q: 2, scale: 1 }, M = G.M, U = M.U, V = G.V;
  const QN = ['Low', 'Medium', 'High'];
  let ren, scene, cam, sun, hemi, sky, comp, bloom, grade, grass, skyU, ground;
  const sunDir = V(0, 1, 0), fogC = new THREE.Color();

  R.init = () => {
    const saved = G.store.get('quality', 'auto'); R.auto = saved === 'auto'; R.q = R.auto ? (G.touch ? 1 : 2) : saved;
    ren = R.ren = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true, powerPreference: 'high-performance', stencil: false });
    ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.02; ren.shadowMap.type = THREE.PCFShadowMap; ren.info.autoReset = false;
    scene = R.scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xbfd4dd, .0042);
    cam = G.cam = new THREE.PerspectiveCamera(72, 1, .06, 1400); cam.rotation.order = 'YXZ'; scene.add(cam);
    U.uTex.value = M.makeTextures(G.touch ? 128 : 256);
    R.struct = M.structMat(); R.glass = M.structMat({ transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide }); R.prop = M.propMat();
    makeSky(); makeLights(); makeGround(); makeHills(); makeGrass(); G.fx.init(scene); R.setQuality(R.q); addEventListener('resize', R.size); R.size();
  };

  // ---------- sky: soft gradient, drifting clouds, stars at night ----------
  function makeSky() {
    skyU = { uSun: { value: sunDir }, uT: U.uT, uDay: { value: 1 }, uTex: U.uTex, uCover: U.uCover, uFlash: U.uFlash };
    sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w*.99999; }',
      fragmentShader: `uniform vec3 uSun; uniform float uT,uDay,uCover,uFlash; varying vec3 vD;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.; a*=.5; } return s; }
        void main(){ vec3 d=normalize(vD); float y=max(d.y,0.), s=max(dot(d,uSun),0.), dusk=smoothstep(.35,.0,abs(uSun.y-.03));
          vec3 top=mix(vec3(.012,.022,.06),vec3(.13,.34,.72),uDay), hor=mix(vec3(.04,.06,.11),vec3(.62,.78,.88),uDay); hor=mix(hor,vec3(.98,.55,.3),dusk*(.35+.65*pow(s,2.))*(1.-uCover*.7)); float gy=smoothstep(.3,1.,uCover); vec3 over=mix(vec3(.03,.035,.05),vec3(.5,.55,.6),uDay); hor=mix(hor,over*1.12,gy*.9); top=mix(top,over*.62,gy*.9);
          vec3 c=mix(hor,top,pow(y,.48)); c+=vec3(1.,.82,.55)*(pow(s,900.)*14.+pow(s,60.)*.3+pow(s,7.)*.13)*smoothstep(-.06,.06,uSun.y)*(1.-gy*.97);
          if(uDay<.6&&gy<.6){ vec2 g=d.xz/(d.y+.4)*90.; float q=h(floor(g)); c+=step(.988,q)*smoothstep(.5,.0,length(fract(g)-.5))*(1.-uDay)*smoothstep(.02,.3,d.y)*1.3; vec3 md=normalize(vec3(-uSun.x,-uSun.y,-uSun.z)); float mo=dot(d,md); c+=vec3(.75,.82,1.)*(smoothstep(.9993,.9996,mo)*1.6+pow(max(mo,0.),300.)*.25)*(1.-uDay); }
          if(d.y>.01){ vec2 p=d.xz/(d.y+.16)*1.25+uT*.0045; float f=smoothstep(mix(.5,.1,uCover),mix(.85,.62,uCover),fb(p)), l=fb(p+uSun.xz*.22); vec3 cc=mix(vec3(.07,.08,.13),vec3(1.02,.99,.96),uDay)*(1.12-l*.5); cc=mix(cc,vec3(1.,.62,.42),dusk*.6*(1.-gy)); cc*=mix(1.,.62-.22*smoothstep(.35,.8,l),gy); c=mix(c,cc,f*.88*smoothstep(.01,.2,d.y)); }
          c+=vec3(.6,.68,.9)*uFlash*(.35+.65*uCover);
          gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`.replace('gl_FragColor=vec4(c,1.); #include', 'gl_FragColor=vec4(c,1.);\n#include')
    })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  }
  function makeLights() {
    sun = new THREE.DirectionalLight(0xfff0d8, 3); sun.castShadow = true; const s = sun.shadow, w = 46; Object.assign(s.camera, { left: -w, right: w, top: w, bottom: -w, near: 10, far: 260 }); s.bias = -.0004; s.normalBias = .045; s.radius = 3; scene.add(sun, sun.target);
    hemi = new THREE.HemisphereLight(0xcfe4f5, 0x7c8a5e, .55); scene.add(hemi);
    // environment for reflections, made from the sky
    sunDir.set(.5, .72, .35).normalize(); const pm = new THREE.PMREMGenerator(ren), s2 = new THREE.Scene(), sk = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), sky.material), fl = new THREE.Mesh(new THREE.CircleGeometry(49, 20), new THREE.MeshBasicMaterial({ color: 0x6f7a55 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -2; s2.add(sk, fl);
    scene.environment = pm.fromScene(s2, .03).texture; pm.dispose();
  }

  // ---------- ground. R: road, G: paving, B: path. A second small texture knows which cells are dug open or built over ----------
  R.onRoad = (x, z) => { const a = Math.abs(x), b = Math.abs(z); return Math.abs(a - 62) < 5 && b < 126 || Math.abs(b - 62) < 5 && a < 126 || (a < 5 && b > 57 && b < 126) || (b < 5 && a > 57 && a < 126); };
  R.onPath = (x, z) => (Math.abs(x) < 3.4 || Math.abs(z) < 3.4) && Math.max(Math.abs(x), Math.abs(z)) < 60;
  function makeGround() {
    const n = 560, D = new Uint8Array(n * n * 4), noise = G.rng(5), w = Array.from({ length: 4096 }, noise);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const wb = (w[(x >> 3) * 31 + (y >> 3) * 57 & 4095] - .5) * .5, X = (x + .5) / n * 280 - 140 + wb, Z = (y + .5) / n * 280 - 140 + wb, i = (y * n + x) * 4, r = Math.hypot(X, Z);
      D[i] = R.onRoad(X, Z) ? 255 : 0; D[i + 1] = r < 15 || Math.hypot(Math.abs(X) - 30, Math.abs(Z) - 30) < 6.5 ? 255 : 0; D[i + 2] = R.onPath(X, Z) ? 255 : 0; D[i + 3] = 255;
    }
    const t = U.uRoad = { value: new THREE.DataTexture(D, n, n) }; t.value.magFilter = THREE.LinearFilter; t.value.minFilter = THREE.LinearMipmapLinearFilter; t.value.generateMipmaps = true; t.value.needsUpdate = true;
    R.mask = new Uint8Array(G.NC * G.NC * 4); const mt = U.uMask.value = new THREE.DataTexture(R.mask, G.NC, G.NC); mt.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uTex: U.uTex, uMask: U.uMask, uRoad: U.uRoad, uWet: U.uWet, uT: U.uT });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2DArray uTex; uniform sampler2D uMask,uRoad; varying vec3 vWP; vec4 gx; float gr; uniform float uWet,uT; float pud;')
        .replace('#include <color_fragment>', `vec2 gu=(vWP.xz+140.)/280.; bool ins = max(abs(vWP.x),abs(vWP.z))<140.; if(ins && texture2D(uMask,gu).r>.5) discard;
          vec3 rd = ins ? texture2D(uRoad,gu).rgb : vec3(0.); vec4 g1=texture(uTex,vec3(vWP.xz*.21,16.)), g2=texture(uTex,vec3(vWP.zx*.037,16.)), g3=texture(uTex,vec3(vWP.xz*.011,0.)); vec4 lf=mix(texture(uTex,vec3(vWP.xz*mat2(.8,.6,-.6,.8)*.83,16.)),texture(uTex,vec3(vWP.zx*.31,16.)),.4);
          vec3 gras=mix(vec3(.1,.155,.045),vec3(.215,.262,.085),smoothstep(.32,.55,g2.r))*(.6+lf.r*.95); gras=mix(gras,vec3(.34,.26,.15)*(.5+g1.r*1.1),smoothstep(.5,.62,g2.r*.55+g3.r*.55)*.75); float far=smoothstep(60.,240.,length(vWP-cameraPosition)); gras*=1.+far*.15;
          vec4 as=texture(uTex,vec3(vWP.xz*.3,15.)); vec4 pv=texture(uTex,vec3(vWP.xz*.25,12.)); vec4 dt=texture(uTex,vec3(vWP.xz*.23,16.));
          float ro=smoothstep(.35,.65,rd.r+(g1.r-.45)*.35), pa=smoothstep(.35,.65,rd.g+(g1.r-.45)*.3), di=smoothstep(.3,.7,rd.b+(g1.r-.45)*.9);
          vec3 c=mix(gras,vec3(.42,.33,.21)*(.35+dt.r*1.3),di*.9); c=mix(c,vec3(.2,.2,.205)*(.45+as.r*1.15),ro); c=mix(c,vec3(.52,.49,.44)*(.4+pv.r*1.25),pa); diffuseColor.rgb=c;
          gx=mix(mix(mix(lf,dt,di),as,ro),pv,pa); gr=mix(mix(.96,.85,ro),.8,pa);
          pud=uWet*smoothstep(.47,.4,texture(uTex,vec3(vWP.zx*.061+.3,16.)).r+(g3.r-.5)*.4+(1.-max(max(ro,pa),di))*.12); diffuseColor.rgb*=1.-uWet*.32-pud*.3; gr=mix(gr*(1.-uWet*.35),.06,pud);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gr;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(normalize(vec3((gx.g-.5)*1.1*(1.-.75*uWet),1.,(gx.b-.5)*1.1*(1.-.75*uWet))),0.)).xyz); if(pud>.01){ vec2 w=vec2(sin(vWP.x*9.+uT*5.)+sin(vWP.z*13.-uT*6.3),cos(vWP.z*11.+uT*4.6)+sin(vWP.x*15.+uT*7.1))*.02*smoothstep(26.,4.,length(vWP-cameraPosition)); normal=normalize(mix(normal,(viewMatrix*vec4(normalize(vec3(w.x,1.,w.y)),0.)).xyz,pud)); }');
    };
    ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800, 1, 1).rotateX(-Math.PI / 2), m); ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground);
  }
  // value 1: hole in the ground (stairs down); built: no grass here
  R.setCell = (i, j, hole, built) => { const k = (j * G.NC + i) * 4; if (hole !== undefined) R.mask[k] = hole ? 255 : 0; if (built !== undefined) R.mask[k + 1] = built ? 255 : 0; U.uMask.value.needsUpdate = true; };

  // ---------- hills around the map ----------
  function makeHills() {
    const ra = 72, rr = 9, P = [], C = [], I = [], r = G.rng(9), ph = [r() * 6, r() * 6, r() * 6], c = new THREE.Color();
    for (let j = 0; j <= rr; j++) for (let i = 0; i <= ra; i++) {
      const a = i / ra * Math.PI * 2, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), d = G.lerp(146 * Math.min(1.25, sq), 780, Math.pow(j / rr, 1.5)), k = j / rr;
      const h = j === 0 ? -1 : (Math.sin(a * 5 + ph[0]) * .35 + Math.sin(a * 11 + ph[1] + j) * .3 + Math.sin(a * 23 + ph[2] + j * 2) * .18 + .75) * (9 + k * 95) * Math.min(1, j / 2.2);
      P.push(Math.cos(a) * d, h, Math.sin(a) * d); c.setHSL(.24 - k * .02, .34 - k * .12, .2 + k * .06 + r() * .02); C.push(c.r, c.g, c.b); if (i < ra && j < rr) { const q = j * (ra + 1) + i; I.push(q, q + 1, q + ra + 1, q + 1, q + ra + 2, q + ra + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m);
  }

  // ---------- grass: a patch that follows the camera; the shader wraps it round and hides it on roads and buildings ----------
  function makeGrass() {
    const n = G.touch ? 7000 : 26000, P = [], Nn = [], I = []; let v = 0;
    for (let b = 0; b < 3; b++) { const a = b * 2.1 + .3, c = Math.cos(a), s = Math.sin(a), ox = Math.cos(a * 2) * .07, oz = Math.sin(a * 2) * .07; for (const [w, y, l] of [[.03, 0, 0], [.022, .5, .06], [.0, 1, .2]]) { P.push(ox + c * -w + s * l, y, oz + s * -w - c * l, ox + c * w + s * l, y, oz + s * w - c * l); Nn.push(0, 1, 0, 0, 1, 0); } for (const k of [0, 2]) I.push(v + k, v + k + 1, v + k + 2, v + k + 1, v + k + 3, v + k + 2); v += 6; }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setIndex(I);
    const A = new Float32Array(n * 4), r = G.rng(3); for (let i = 0; i < n * 4; i++) A[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), S = G.touch ? 46 : 84;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uT: U.uT, uMask: U.uMask, uRoad: U.uRoad, uTex: U.uTex, uWind: U.uWind });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; uniform float uT,uWind; uniform sampler2D uMask,uRoad; uniform highp sampler2DArray uTex; varying vec3 vG;').replace('#include <begin_vertex>', `
        float SZ=${S}.; vec2 c=cameraPosition.xz, q=c+mod(aR.xy*SZ-c,SZ)-SZ*.5; vec2 u=(q+140.)/280.; float d=length(q-c)/(SZ*.5);
        float k=1.-smoothstep(.72,1.,d); if(max(abs(q.x),abs(q.y))<140.){ vec4 mk=texture2D(uMask,u); k*=(1.-mk.g)*(1.-mk.r); vec3 rd=textureLod(uRoad,u,0.).rgb; k*=1.-step(.25,max(rd.r,rd.g)); k*=1.-.8*rd.b; } float mc=texture(uTex,vec3(q.yx*.037,16.)).r; float hh=(.17+aR.z*.36)*(.5+smoothstep(.25,.6,mc)*.9)*k;
        float a=aR.w*6.28; vec3 transformed=vec3(position.x*cos(a)-position.z*sin(a),position.y,position.x*sin(a)+position.z*cos(a)); float gu=sin(uT*.9-q.x*.11-q.y*.07)*.5+.5; float w=(sin(uT*1.7+q.x*.35+q.y*.28)*.5+sin(uT*3.1+q.x*1.1)*.2)*(.55+uWind*.7)+uWind*gu*.75; transformed.xz*=1.1; transformed.xz+=vec2(w,w*.6)*transformed.y*transformed.y*.45; transformed.y*=hh; transformed+=vec3(q.x,-.01,q.y); if(hh<.03) transformed=vec3(0.,-60.,0.);
        vG=mix(vec3(.075,.125,.035),mix(vec3(.225,.31,.095),vec3(.42,.39,.17),aR.z*smoothstep(.4,.6,mc)),position.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb = vG;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); vec3 nonPerturbedNormal = normal;');
    };
    grass = new THREE.Mesh(g, m); grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);
  }
  // fluffy leaves: many small leaf quads whose normals point away from the middle, so light rolls softly over the crown
  R.leafGeo = (blobs, count, size, seed) => {
    const r = G.rng(seed), P = [], N = [], I = []; let v = 0; const n = V(), a = V(), b = V(), up = V(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const B = blobs[Math.floor(r() * blobs.length)], u = r() * 2 - 1, f = r() * 6.283, s = Math.sqrt(1 - u * u); n.set(s * Math.cos(f), u, s * Math.sin(f)); const k = .72 + r() * .34, c = V(B[0] + n.x * B[3] * k, B[1] + n.y * B[3] * .82 * k, B[2] + n.z * B[3] * k);
      a.crossVectors(n, up).normalize().applyAxisAngle(n, r() * 3); b.crossVectors(n, a); a.addScaledVector(n, (r() - .5) * .9).normalize(); b.addScaledVector(n, (r() - .5) * .9).normalize(); const z = size * (.6 + r() * .7);
      for (const [x, y] of [[0, -1], [.55, 0], [0, 1], [-.55, 0]]) { P.push(c.x + (a.x * x + b.x * y) * z, c.y + (a.y * x + b.y * y) * z, c.z + (a.z * x + b.z * y) * z); N.push(n.x, n.y * .8 + .25, n.z); } I.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
  };
  R.leafMat = () => {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const wind = s => { s.uniforms.uT = U.uT; s.uniforms.uWind = U.uWind; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uWind; attribute vec3 iC; varying vec3 vL;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3]); float ww = (sin(uT*1.3+ip.x*.3+position.y*.7)*.05+sin(uT*3.7+position.x*3.+position.z*2.)*.022)*(.5+uWind*1.5)+uWind*.03*(sin(uT*.9-ip.x*.11-ip.z*.07)+1.); transformed.xz += ww*max(.3,position.y*.25); vL = iC*(.62+.5*clamp(normal.y,-.2,1.)+fract(sin(float(gl_VertexID/4)*12.9)*437.)*.22);`); };
    m.onBeforeCompile = s => { wind(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <color_fragment>', 'diffuseColor.rgb = vL;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; return m;
  };

  // ---------- post processing: gentle bloom, a soft lens and a vignette ----------
  function makeComposer() {
    if (comp) { comp.dispose(); comp = null; } if (R.q < 2) return;
    const sz = ren.getDrawingBufferSize(new THREE.Vector2()), rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4 }); comp = new THREE.EffectComposer(ren, rt); comp.setPixelRatio(1); comp.setSize(sz.x, sz.y); comp.addPass(new THREE.RenderPass(scene, cam));
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), .3, .7, .95); comp.addPass(bloom); comp.addPass(new THREE.OutputPass());
    grade = new THREE.ShaderPass({ uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2() }, uHurt: { value: 0 }, uSneak: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uHurt,uSneak; varying vec2 vUv; void main(){ vec2 c=vUv-.5; float e=dot(c,c); vec2 o=uPx*(.45+e*3.2); vec3 a=texture2D(tDiffuse,vUv).rgb*.4; a+=(texture2D(tDiffuse,vUv+vec2(o.x,o.y)).rgb+texture2D(tDiffuse,vUv+vec2(-o.x,o.y)).rgb+texture2D(tDiffuse,vUv+vec2(o.x,-o.y)).rgb+texture2D(tDiffuse,vUv-o).rgb)*.15;
        float l=dot(a,vec3(.3,.59,.11)); a=mix(vec3(l),a,1.-uSneak*.25); a=mix(a,a*a*(3.-2.*a),.22); a*=mix(vec3(.985,1.,1.02),vec3(1.02,1.,.975),l); a*=1.-e*(.5+uSneak*.9); a=mix(a,vec3(.62,.05,.03),uHurt*e*2.); gl_FragColor=vec4(a,1.); }` }); comp.addPass(grade); grade.uniforms.uPx.value.set(1 / sz.x, 1 / sz.y);
  }
  R.size = () => {
    const w = innerWidth, h = innerHeight; cam.aspect = w / h; cam.updateProjectionMatrix();
    const max = [1, 1.35, 1.6][R.q]; ren.setPixelRatio(Math.min(devicePixelRatio || 1, max) * R.scale * (R.q === 0 ? .85 : 1)); ren.setSize(w, h, false); makeComposer();
  };
  R.setQuality = (q, user) => {
    if (user !== undefined) { R.auto = user === 'auto'; G.store.set('quality', user); if (R.auto) q = G.touch ? 1 : 2; R.scale = 1; }
    R.q = q; ren.shadowMap.enabled = q > 0; sun.castShadow = q > 0; const ms = q > 1 ? 2048 : 1024; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    grass.geometry.instanceCount = (G.touch ? [0, 4500, 7000] : [5000, 14000, 26000])[q]; scene.traverse(o => { if (o.material && o.material.isMaterial) o.material.needsUpdate = true; }); R.size();
  };
  R.qName = () => (R.auto ? 'Auto: ' : '') + QN[R.q];

  // watches the frame time; first lowers the resolution a little, then drops a quality level
  let acc = 0, cnt = 0, calm = 0; R.fps = 60;
  R.watch = dt => {
    acc += dt; cnt++; if (acc < 1.5) return; const ms = acc / cnt * 1000; R.fps = Math.round(1000 / ms); acc = cnt = 0; if (!R.auto || document.hidden || G.time < 4) return;
    if (ms > 21) { calm = 0; if (R.scale > .72) { R.scale = Math.max(.7, R.scale - .1); R.size(); } else if (R.q > 0) { R.scale = .9; R.setQuality(R.q - 1); } }
    else if (ms < 17.4 && R.scale < 1 && ++calm > 8) { calm = 0; R.scale = Math.min(1, R.scale + .05); R.size(); }
  };
  // ---------- sun, moon and colours by the shared clock: a day takes 12 minutes, night is short ----------
  const A = V(), dayC = new THREE.Color(0xfff0d8), duskC = new THREE.Color(0xffa066), moonC = new THREE.Color(0x8fa8ff), fd = new THREE.Color(0xbcd2da), fn = new THREE.Color(0x0d1420), fk = new THREE.Color(0xe0a888), fg = new THREE.Color(0x9aa5ad);
  let hurt = 0; R.hurt = v => { hurt = Math.min(1, hurt + v); }; R.day = 1;
  R.frame = dt => {
    const t = (G.forceDay ?? (G.now() / 720 + .12)) % 1, a = t < .74 ? t / .74 * Math.PI : Math.PI + (t - .74) / .26 * Math.PI; sunDir.set(Math.cos(a) * .82, Math.sin(a) * .9, .38 + Math.sin(a) * .12).normalize();
    const day = R.day = G.clamp(sunDir.y * 5 + .35, 0, 1), dusk = G.clamp(1 - Math.abs(sunDir.y - .05) * 3.2, 0, 1); skyU.uDay.value = day; U.uT.value = G.time; const wx = G.weather; U.uCover.value = wx.cover; U.uFlash.value = wx.flash; U.uWet.value = wx.wet; U.uWind.value = wx.wind; const dim = G.clamp((wx.cover - .3) / .7, 0, 1);
    const up = sunDir.y > -.02; A.copy(sunDir); if (!up) A.negate(); A.y = Math.max(A.y, .22); A.normalize(); sun.color.copy(up ? dayC : moonC); if (up) sun.color.lerp(duskC, dusk * .8); sun.intensity = up ? G.clamp(sunDir.y * 9 + .2, 0, 3.1) : G.clamp(-sunDir.y * 5, 0, .75); sun.intensity *= 1 - dim * .78;
    hemi.intensity = .16 + day * (.42 + dim * .35) + wx.flash * 2.2; scene.environmentIntensity = .16 + day * .62; scene.fog.color.copy(fn).lerp(fd, day).lerp(fk, dusk * .5 * day * (1 - dim)).lerp(fg, dim * .75 * (.12 + day * .88)); scene.fog.density = .0042 * (1 + wx.fog * 3.2); const f = G.me ? G.me.pos : cam.position, sx = 92 / sun.shadow.mapSize.x * 4; sun.target.position.set(Math.round(f.x / sx) * sx, 0, Math.round(f.z / sx) * sx); sun.position.copy(sun.target.position).addScaledVector(A, 130);
    sky.position.copy(cam.position); const under = cam.position.y < -.3; grass.visible = !under && grass.geometry.instanceCount > 0; hurt = Math.max(0, hurt - dt * 1.6);
    ren.info.reset(); if (comp) { grade.uniforms.uHurt.value = hurt; grade.uniforms.uSneak.value = G.lerp(grade.uniforms.uSneak.value, G.me && G.me.stance > 0 ? 1 : 0, .08); comp.render(dt); } else ren.render(scene, cam);
  };

  // ---------- small pictures for menus, drawn on demand with their own tiny renderer ----------
  let tr, ts, tc, tl; const cache = new Map();
  const thumbInit = () => { const s = 176; tr = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); tr.setSize(s, s, false); tr.toneMapping = THREE.ACESFilmicToneMapping; tr.toneMappingExposure = 1.15; ts = new THREE.Scene(); tc = new THREE.PerspectiveCamera(26, 1, .05, 100); tl = new THREE.DirectionalLight(0xfff2dd, 3.4); tl.position.set(2, 4, 3); ts.add(tl, new THREE.HemisphereLight(0xdcefff, 0x8a8468, 1.7)); const b = new THREE.DirectionalLight(0x9fd0ff, 1.6); b.position.set(-3, 1, -3); ts.add(b); };
  // make() returns an Object3D; the result is a data URL
  R.thumb = (key, make, yaw = .7, pitch = .3) => {
    if (cache.has(key)) return cache.get(key); if (!tr) thumbInit(); const o = make(); ts.add(o); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(V()), r = b.getSize(V()).length() / 2, d = r / Math.sin(13 * Math.PI / 180) * .86;
    tc.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + 8 * 0 + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d); tc.lookAt(c); tr.render(ts, tc); const u = tr.domElement.toDataURL('image/webp', .85); ts.remove(o); o.traverse(x => { if (x.geometry && !x.userData.keep) x.geometry.dispose(); });
    if (cache.size > 900) cache.delete(cache.keys().next().value); cache.set(key, u); return u;
  };
})();
