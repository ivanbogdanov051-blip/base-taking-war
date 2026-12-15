'use strict';
// Textures, the shared materials and the little part language all models are made of.
// Two materials draw almost the whole game: `struct` (walls, floors: world-space textures) and `prop` (models with baked colours).
(() => {
  const M = G.M = {};
  // ---------- underground is dark: patch the light chunks that every lit material uses ----------
  const SC = THREE.ShaderChunk, WY = '(cameraPosition.y + dot(viewMatrix[1].xyz, -vViewPosition))';
  SC.lights_fragment_begin = SC.lights_fragment_begin.replace('IncidentLight directLight;', `IncidentLight directLight; float uSky = smoothstep(-1.6, -.15, ${WY});`)
    .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= uSky;');
  SC.lights_fragment_end = `#if defined( RE_IndirectDiffuse )
    irradiance *= mix(.4, 1., uSky);
    #endif
    #if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( RE_IndirectSpecular )
    iblIrradiance *= mix(.4, 1., uSky); radiance *= mix(.3, 1., uSky);
    #endif\n` + SC.lights_fragment_end;

  // ---------- procedural texture layers: R shade, G/B normal, A roughness ----------
  const LAY = M.LAYERS = ['plain', 'planks', 'brick', 'concrete', 'stone', 'metal', 'corrugated', 'tiles', 'marble', 'thatch', 'logs', 'hex', 'cobble', 'leaf', 'circuit', 'asphalt', 'dirt', 'fabric', 'tread', 'crystal', 'slats', 'knit', 'bubbles', 'spots', 'scales', 'honey', 'stripes', 'bones', 'checker'];
  M.layer = n => Math.max(0, LAY.indexOf(n));
  const N = 64, grid = (() => { const r = G.rng(77), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = r(); return a; })();
  const vn = (x, y, w) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), g = (a, b) => grid[(((b % w) + w) % w) * N + ((a % w) + w) % w]; return (g(xi, yi) * (1 - s) + g(xi + 1, yi) * s) * (1 - t) + (g(xi, yi + 1) * (1 - s) + g(xi + 1, yi + 1) * s) * t; };
  const fbm = (u, v, f = 4) => vn(u * f, v * f, f) * .5 + vn(u * f * 2, v * f * 2, f * 2) * .28 + vn(u * f * 4, v * f * 4, f * 4) * .15 + vn(u * f * 8, v * f * 8, Math.min(64, f * 8)) * .07;
  const sm = (a, b, x) => { x = G.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const tone = (a, b) => grid[((a * 7 + 13) % N + N) % N * N + ((b * 11 + 5) % N + N) % N];
  const blocks = (u, v, nx, ny, gap, off) => { const y = v * ny, r = Math.floor(y), x = u * nx + (r % 2 ? off : 0), c = Math.floor(x) % nx, fx = x - Math.floor(x), fy = y - r, e = Math.min(Math.min(fx, 1 - fx) / nx, Math.min(fy, 1 - fy) / ny); return [sm(0, gap, e), tone(c, r)]; };
  const voro = (u, v, n) => { const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = ((xi + i) % n + n) % n, cy = ((yi + j) % n + n) % n, px = xi + i + tone(cx, cy) * .8 + .1, py = yi + j + tone(cy + 9, cx + 3) * .8 + .1, d = Math.hypot(x - px, y - py); if (d < a) { b = a; a = d; id = tone(cx + 20, cy + 31); } else if (d < b) b = d; } return [a, b - a, id]; };
  const bev = (f, w) => sm(0, w, Math.min(f, 1 - f));
  // each returns [height, shade, roughness]
  const TEX = {
    plain: (u, v) => { const n = fbm(u, v, 6); return [n * .15, .42 + n * .16, .5]; },
    planks: (u, v) => { const p = Math.floor(v * 6), e = bev(v * 6 - p, .06), g = fbm(u, v + p * .37, 4), l = vn(u * 4 + p * 9, v * 64, 64), k = tone(p, 3); return [e * .6 + l * .12, (.3 + k * .18 + g * .16 + l * .12) * (.45 + .55 * e), .55 + l * .2]; },
    brick: (u, v) => { const [e, t] = blocks(u, v, 4, 8, .016, .5), n = fbm(u, v, 8); return [e * .7 + n * .2, e * (.36 + t * .2 + n * .14) + (1 - e) * .62, .8]; },
    concrete: (u, v) => { const n = fbm(u, v, 5), e = Math.min(bev(u, .006), bev(v, .006)), h = vn(u * 48, v * 48, 48) > .9 ? 1 : 0; return [e * .5 + n * .22 - h * .12, (.42 + n * .18 - h * .05) * (.7 + .3 * e), .78]; },
    stone: (u, v) => { const [e, t] = blocks(u, v, 2, 4, .022, .5), n = fbm(u, v, 8); return [e * .9 + n * .45, (.28 + t * .16 + n * .24) * (.45 + .55 * e), .85]; },
    metal: (u, v) => { const a = u * 2 % 1, b = v * 2 % 1, e = Math.min(bev(a, .025), bev(b, .025)), w = sm(.045, .02, Math.hypot(Math.min(a, 1 - a) - .09, Math.min(b, 1 - b) - .09)), n = fbm(u, v, 6); return [e * .5 + w * .5, (.42 + n * .14 + w * .08) * (.6 + .4 * e), .3 + n * .35]; },
    corrugated: (u, v) => { const s = Math.sin(u * Math.PI * 24) * .5 + .5, n = fbm(u, v, 4); return [s * 1.1, .34 + s * .14 + n * .1, .35 + n * .3]; },
    tiles: (u, v) => { const [e, t] = blocks(u, v, 6, 6, .008, 0), n = fbm(u, v, 6); return [e * .5, e * (.46 + t * .08 + n * .04) + (1 - e) * .25, e * .16 + .25]; },
    marble: (u, v) => { const s = Math.abs(Math.sin((u + fbm(u, v, 4) * 1.1) * Math.PI * 2)); return [.1, .36 + sm(0, .35, s) * .2, .15]; },
    thatch: (u, v) => { const l = vn(u * 64, v * 8 + u * 8, 64), k = v * 5 % 1; return [l * .8 + k * .5, .3 + l * .26 + k * .08, .95]; },
    logs: (u, v) => { const f = v * 5 % 1 - .5, h = Math.sqrt(Math.max(0, .25 - f * f)) * 2, l = vn(u * 6, v * 64, 64); return [h * 1.5 + l * .12, (.28 + l * .2) * (.35 + .75 * h), .8]; },
    hex: (u, v) => { const w = x => ((x % 1) + 1) % 1 - .5, x = u * 6, y = v * 4, a = Math.hypot(w(x), w(y)), b = Math.hypot(w(x + .5), w(y + .5)), e = sm(0, .1, Math.abs(a - b)); return [e * .6, (.46 - Math.min(a, b) * .1) * (.45 + .55 * e), .35]; },
    cobble: (u, v) => { const [a, e, t] = voro(u, v, 7), k = sm(.02, .22, e); return [k * 1.3 - a * .3, (.26 + t * .2 + fbm(u, v, 8) * .1) * (.45 + .6 * k), .8]; },
    leaf: (u, v) => { const [, e, t] = voro(u, v, 14); return [e * .9, .24 + t * .26 + e * .16, .8]; },
    circuit: (u, v) => { const x = u * 16, y = v * 16, f = tone(Math.floor(x), Math.floor(y)) > .5 ? x % 1 : y % 1, l = sm(.16, .08, Math.abs(f - .5)); return [l * .4, .34 + l * .36, .4]; },
    asphalt: (u, v) => { const n = vn(u * 64, v * 64, 64), m = fbm(u, v, 4); return [n * .5, .4 + n * .14 + m * .12, .92]; },
    dirt: (u, v) => { const n = fbm(u, v, 5), p = voro(u, v, 12); return [n * .9 + (p[2] > .8 ? sm(.35, .1, p[0]) * .5 : 0), .32 + n * .26, .95]; },
    fabric: (u, v) => { const a = Math.sin(u * Math.PI * 64) * Math.sin(v * Math.PI * 64); return [a * .25 + .25, .44 + a * .06 + fbm(u, v, 4) * .08, .95]; },
    tread: (u, v) => { const x = u * 8, y = v * 8, o = (Math.floor(x) + Math.floor(y)) % 2, a = x % 1 - .5, b = y % 1 - .5, e = sm(.14, .07, Math.abs(o ? a + b : a - b)) * sm(.5, .4, Math.abs(o ? a - b : a + b)); return [e * .7, .42 + e * .14, .32]; },
    crystal: (u, v) => { const [, e, t] = voro(u, v, 6); return [t * .9 + e * .5, .32 + t * .3 + sm(.05, 0, e) * .2, .1]; },
    slats: (u, v) => { const x = u * 16, f = x - Math.floor(x), e = bev(f, .14), n = vn(u * 4, v * 32, 32); return [e * .9, (.34 + tone(Math.floor(x), 5) * .14 + n * .1) * (.45 + .55 * e), .6]; },
    knit: (u, v) => { const x = u * 12, y = v * 12, o = (Math.floor(x) + Math.floor(y)) % 2, f = (o ? x : y) % 1, g = (o ? y : x) % 1, h = Math.sin(f * Math.PI) * .7 + .3 * Math.sin(g * Math.PI); return [h * 1.3, .2 + h * .34, .9]; },
    bubbles: (u, v) => { const [a, , t] = voro(u, v, 9), k = sm(.18 + t * .2, .1 + t * .2, a); return [1 - k * 1.1, (.5 + fbm(u, v, 8) * .1) * (1 - k * .55), .7]; },
    spots: (u, v) => { const [a, , t] = voro(u, v, 6), k = sm(.26 + t * .14, .22 + t * .14, a); return [k * .35 + fbm(u, v, 8) * .2, .32 + k * (.2 + t * .25) + fbm(u, v, 6) * .08, .7]; },
    scales: (u, v) => { const y = v * 10, r = Math.floor(y), x = u * 8 + (r % 2 ? .5 : 0), f = x - Math.floor(x) - .5, g = y - r, d = Math.hypot(f, g * .9), e = sm(.62, .5, d); return [e * (1 - g * .5) * 1.2, (.3 + tone(Math.floor(x) % 8, r) * .16) * (.5 + .6 * e) + g * .05, .45]; },
    honey: (u, v) => { const w = x => ((x % 1) + 1) % 1 - .5, x = u * 8, y = v * 4.0 * 1.0, q = (a, b) => Math.max(Math.abs(a), Math.abs(a) * .5 + Math.abs(b) * .87 * 1.15), a = q(w(x), w(y) * 1.7), b = q(w(x + .5), w(y + .5) * 1.7), e = sm(.5, .4, Math.min(a, b)); return [(1 - e) * 1.1, .26 + (1 - e) * .34 + e * Math.min(a, b) * .12, .35]; },
    stripes: (u, v) => { const f = ((u + v) * 5) % 1, k = sm(.46, .5, f) * sm(1, .96, f); return [k * .12, .26 + k * .42, .5]; },
    bones: (u, v) => { const y = v * 7, r = Math.floor(y), f = y - r - .5, x = (u * 2 + r * .37) % 1, end = Math.min(x, 1 - x), w = .22 + sm(.16, .04, end) * .2, e = sm(w + .05, w - .06, Math.abs(f)) * sm(.0, .02, end); return [e * 1.4, .14 + e * .42 + fbm(u, v, 8) * .06, .75]; },
    checker: (u, v) => { const x = u * 10, y = v * 10, o = (Math.floor(x) + Math.floor(y)) % 2, e = Math.min(bev(x % 1, .07), bev(y % 1, .07)), t = tone(Math.floor(x), Math.floor(y)); return [e * .6, (.3 + o * .16 + t * .12) * (.35 + .65 * e), .25 + t * .3]; }
  };
  M.makeTextures = size => {
    const n = LAY.length, D = new Uint8Array(size * size * 4 * n), H = new Float32Array(size * size), k = size / 64 * .32;
    LAY.forEach((name, l) => {
      const f = TEX[name], o = l * size * size * 4;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x, r = f(x / size, y / size); H[i] = r[0]; D[o + i * 4] = G.clamp(r[1], 0, 1) * 255; D[o + i * 4 + 3] = G.clamp(r[2], 0, 1) * 255; }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x, dx = H[y * size + (x + 1) % size] - H[y * size + (x + size - 1) % size], dy = H[(y + 1) % size * size + x] - H[(y + size - 1) % size * size + x]; D[o + i * 4 + 1] = G.clamp(.5 - dx * k, 0, 1) * 255; D[o + i * 4 + 2] = G.clamp(.5 - dy * k, 0, 1) * 255; }
    });
    const t = new THREE.DataArrayTexture(D, size, size, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = G.touch ? 2 : 6; t.needsUpdate = true; return t;
  };
  M.U = { uTex: { value: null }, uT: { value: 0 }, uMask: { value: null }, uWet: { value: 0 }, uWind: { value: .3 }, uCover: { value: 0 }, uFlash: { value: 0 } };
  M.TRI = `uniform sampler2DArray uTex; varying vec3 vWP; varying vec3 vWN;
    vec4 triS(float layer, float sc, out vec3 T, out vec3 B){ vec3 a = abs(vWN); vec2 uv; if(a.y>=a.x&&a.y>=a.z){uv=vWP.xz;T=vec3(1,0,0);B=vec3(0,0,1);} else if(a.x>a.z){uv=vWP.zy;T=vec3(0,0,1);B=vec3(0,1,0);} else {uv=vWP.xy;T=vec3(1,0,0);B=vec3(0,1,0);} return texture(uTex, vec3(uv*sc, layer)); }\n`;
  M.structMat = (o = {}) => {
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 1, metalness: 0 }, o));
    m.onBeforeCompile = s => {
      s.uniforms.uTex = M.U.uTex; s.uniforms.uWet = M.U.uWet;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iC; attribute vec4 iM; attribute float iD; varying vec3 vC; varying vec4 vM; varying float vD; varying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vC=iC; vM=iM; vD=iD; vec4 wp0 = vec4(transformed,1.); vec3 wn0 = objectNormal;
        #ifdef USE_INSTANCING
        wp0 = instanceMatrix*wp0; wn0 = mat3(instanceMatrix)*wn0;
        #endif
        vWP = (modelMatrix*wp0).xyz; vWN = normalize(mat3(modelMatrix)*wn0);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; varying vec4 vM; varying float vD; uniform float uWet;\n' + M.TRI)
        .replace('#include <color_fragment>', `vec3 tT,tB; vec4 tx = triS(floor(vM.x+.5), .25, tT, tB); diffuseColor.rgb = vC * (.25 + tx.r*1.65);
          float macro = texture(uTex, vec3((vWP.xz+vWP.yy)*.031, 0.)).r; diffuseColor.rgb *= .75+macro*.5;
          if(vD>.02){ float c = texture(uTex, vec3((abs(vWN.y)>.5?vWP.xz:vec2(vWP.x+vWP.z,vWP.y))*.42, 19.)).r; float n = texture(uTex, vec3(vWP.xy*.17+vWP.z*.1, 16.)).r; float k = smoothstep(.6-vD*.14,.64,c+n*.12*vD); diffuseColor.rgb *= 1.-.8*k*vD; diffuseColor.rgb *= 1.-vD*.35*smoothstep(.35,.6,n); }`)
        .replace('#include <roughnessmap_fragment>', 'float wt = uWet*smoothstep(-.2,.9,vWN.y)*step(.0,vWP.y); diffuseColor.rgb *= 1.-.35*wt; float roughnessFactor = clamp(vM.y*(.55+tx.a*.9)*(1.-.65*wt),.06,1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.z;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(normalize(vWN + (tT*(tx.g-.5)+tB*(tx.b-.5))*1.5),0.)).xyz);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb*vM.w;');
    };
    m.customProgramCacheKey = () => 'struct'; return m;
  };
  M.propMat = (o = {}) => {
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 1, metalness: 0 }, o));
    m.onBeforeCompile = s => {
      s.uniforms.uT = M.U.uT;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec3 aC; attribute vec4 aV; attribute vec4 aS; varying vec3 vC; varying vec4 vV; uniform float uT;
        #ifdef USE_INSTANCING
        attribute vec3 iC;
        #endif
        vec3 spin(vec3 p, float w){ if(aS.w==0.) return p; float a=uT*aS.w, c=cos(a), s=sin(a); if(aS.z>.5){ vec3 o=vec3(aS.xy,0.)*w; p-=o; return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z)+o; } vec3 o=vec3(aS.x,0.,aS.y)*w; p-=o; return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s)+o; }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = spin(normal, 0.);')
        .replace('#include <begin_vertex>', `vec3 transformed = spin(position, 1.); vC = aC; vV = aV;
        #ifdef USE_INSTANCING
        vC = aC*mix(vec3(1.), iC, aV.w);
        #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; varying vec4 vV; uniform float uT;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vC;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vV.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vV.y;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vC*vV.z*(.85+.15*sin(uT*5.));');
    };
    m.customProgramCacheKey = () => 'prop'; return m;
  };

  // ---------- geometry ----------
  // A box with soft, rounded looking edges for only 44 triangles: 24 corners, each with its face's normal, joined by bevel strips.
  M.softBox = (w, h, d, r) => {
    const H = [w / 2, h / 2, d / 2]; r = Math.min(r ?? Math.min(w, h, d) * .16, Math.min(...H) * .95);
    const P = [], Nn = [], I = [], id = {};
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const u of [-1, 1]) for (const v of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, p = [0, 0, 0], n = [0, 0, 0], k = [0, 0, 0]; p[a] = s * H[a]; p[b] = u * (H[b] - r); p[c] = v * (H[c] - r); n[a] = s; k[a] = s; k[b] = u; k[c] = v; id[a + '|' + k.join()] = P.length / 3; P.push(...p); Nn.push(...n); }
    const tri = (a, b, c) => { const g = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], A = g(a), B = g(b), C = g(c), e = B.map((x, i) => x - A[i]), f = C.map((x, i) => x - A[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], m = [0, 1, 2].map(i => Nn[a * 3 + i] + Nn[b * 3 + i] + Nn[c * 3 + i]); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= 0) I.push(a, b, c); else I.push(a, c, b); };
    const quad = (a, b, c, e) => { tri(a, b, c); tri(b, e, c); };
    const key = (f, a, t, b, u, c, v) => { const k = [0, 0, 0]; k[a] = t; k[b] = u; k[c] = v; return id[f + '|' + k.join()]; };
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, c = (a + 2) % 3;
      for (const s of [-1, 1]) quad(key(a, a, s, b, -1, c, -1), key(a, a, s, b, 1, c, -1), key(a, a, s, b, -1, c, 1), key(a, a, s, b, 1, c, 1));
      for (const u of [-1, 1]) for (const v of [-1, 1]) quad(key(b, a, -1, b, u, c, v), key(b, a, 1, b, u, c, v), key(c, a, -1, b, u, c, v), key(c, a, 1, b, u, c, v));
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const k = [x, y, z].join(); tri(id['0|' + k], id['1|' + k], id['2|' + k]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setIndex(I); return g;
  };
  // part makers: last argument o = { m: metal, r: rough, e: glow, rx, ry, rz, sp: spin speed, sz: spin round z, cx, cy: spin centre }. Colour 0 = tinted.
  M.P = {
    B: (w, h, d, x = 0, y = 0, z = 0, c = 0, o) => ['b', [w, h, d], x, y, z, c, o],
    C: (a, b, h, x = 0, y = 0, z = 0, c = 0, o) => ['c', [a, b, h], x, y, z, c, o],     // along y: top radius, bottom radius
    Z: (a, b, l, x = 0, y = 0, z = 0, c = 0, o) => ['z', [a, b, l], x, y, z, c, o],     // along z: back radius, front radius
    S: (r, x = 0, y = 0, z = 0, c = 0, o) => ['s', [r], x, y, z, c, o],
    H: (r, x = 0, y = 0, z = 0, c = 0, o) => ['h', [r], x, y, z, c, o],                 // half sphere, dome up
    T: (R, r, x = 0, y = 0, z = 0, c = 0, o) => ['t', [R, r], x, y, z, c, o]            // ring lying flat
  };
  const prim = ([k, d]) => {
    switch (k) {
      case 'b': return M.softBox(...d);
      case 'c': return new THREE.CylinderGeometry(d[0], d[1], d[2], Math.max(d[0], d[1]) > .5 ? 24 : 12);
      case 'z': return new THREE.CylinderGeometry(d[1], d[0], d[2], Math.max(d[0], d[1]) > .5 ? 24 : 12).rotateX(Math.PI / 2);
      case 's': return new THREE.SphereGeometry(d[0], 14, 10);
      case 'h': return new THREE.SphereGeometry(d[0], 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      default: return new THREE.TorusGeometry(d[0], d[1], 8, 20).rotateX(Math.PI / 2);
    }
  };
  const col = new THREE.Color(), mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  // bake = a colour for the tinted parts; without it the instance colour is used
  M.build = (parts, bake, glow = 0) => {
    let nv = 0, ni = 0; const L = parts.map(p => { const g = prim(p); nv += g.attributes.position.count; ni += g.index.count; return g; });
    const A = new Float32Array(nv * 3), N3 = new Float32Array(nv * 3), C = new Float32Array(nv * 3), V = new Float32Array(nv * 4), S = new Float32Array(nv * 4), I = new Uint32Array(ni); let v = 0, i = 0;
    parts.forEach((p, n) => {
      const g = L[n], o = p[6] || {}; mx.compose(pos.set(p[2], p[3], p[4]), q.setFromEuler(e.set(o.rx || 0, o.ry || 0, o.rz || 0)), one); g.applyMatrix4(mx);
      const c = g.attributes.position.count, tint = p[5] === 0; A.set(g.attributes.position.array, v * 3); N3.set(g.attributes.normal.array, v * 3);
      if (tint && bake === undefined) col.setRGB(1, 1, 1); else col.set(tint ? bake : p[5]);
      const rough = o.r ?? (o.m ? .34 : .62), met = o.m ? .85 : 0, em = (o.e || 0) + (tint ? glow : 0);
      for (let k = 0; k < c; k++) {
        const j = v + k; C[j * 3] = col.r; C[j * 3 + 1] = col.g; C[j * 3 + 2] = col.b; V[j * 4] = rough; V[j * 4 + 1] = met; V[j * 4 + 2] = em; V[j * 4 + 3] = tint && bake === undefined ? 1 : 0;
        if (o.sp) { S[j * 4] = o.cx ?? p[2]; S[j * 4 + 1] = o.cy ?? (o.sz ? p[3] : p[4]); S[j * 4 + 2] = o.sz ? 1 : 0; S[j * 4 + 3] = o.sp; }
      }
      const ix = g.index.array; for (let k = 0; k < ix.length; k++) I[i + k] = ix[k] + v; v += c; i += ix.length; g.dispose();
    });
    const R = new THREE.BufferGeometry(), at = (n, a, s) => R.setAttribute(n, new THREE.BufferAttribute(a, s)); at('position', A, 3); at('normal', N3, 3); at('aC', C, 3); at('aV', V, 4); at('aS', S, 4); R.setIndex(new THREE.BufferAttribute(I, 1)); return R;
  };
  M.join = list => {
    let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; } const A = new Float32Array(nv * 3), B = new Float32Array(nv * 3), I = new Uint32Array(ni); let v = 0, i = 0;
    for (const g of list) { A.set(g.attributes.position.array, v * 3); B.set(g.attributes.normal.array, v * 3); const x = g.index.array; for (let k = 0; k < x.length; k++) I[i + k] = x[k] + v; v += g.attributes.position.count; i += x.length; }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(A, 3)); o.setAttribute('normal', new THREE.BufferAttribute(B, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
  };

  // ---------- instanced batches with stable handles: one draw call per kind of thing ----------
  M.Batch = class {
    constructor(scene, geo, mat, struct, cap = 64) { this.scene = scene; this.geo = geo; this.mat = mat; this.struct = struct; this.n = 0; this.h = []; this.make(cap); }
    make(cap) {
      const g = this.geo.clone(), o = this.mesh, at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); };
      at('iC', 3); if (this.struct) { at('iM', 4); at('iD', 1); }
      const m = new THREE.InstancedMesh(g, this.mat, cap); m.frustumCulled = false; m.castShadow = !this.mat.transparent; m.receiveShadow = true; m.count = this.n; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (o) { m.instanceMatrix.array.set(o.instanceMatrix.array); for (const k of ['iC', 'iM', 'iD']) if (g.attributes[k]) g.attributes[k].array.set(o.geometry.attributes[k].array); this.scene.remove(o); o.geometry.dispose(); o.dispose(); }
      this.cap = cap; this.mesh = m; m.visible = this.n > 0; this.scene.add(m);
    }
    add(mat4, c, sm) { if (this.n === this.cap) this.make(this.cap * 2); const h = { b: this, i: this.n++ }; this.h.push(h); this.mesh.count = this.n; this.mesh.visible = true; this.set(h, mat4); this.color(h, c); if (this.struct) { const a = this.mesh.geometry.attributes; a.iM.array.set(sm, h.i * 4); a.iM.needsUpdate = true; this.damage(h, 0); } return h; }
    set(h, m) { m.toArray(this.mesh.instanceMatrix.array, h.i * 16); this.mesh.instanceMatrix.needsUpdate = true; }
    color(h, c) { const a = this.mesh.geometry.attributes.iC; col.set(c); a.array[h.i * 3] = col.r; a.array[h.i * 3 + 1] = col.g; a.array[h.i * 3 + 2] = col.b; a.needsUpdate = true; }
    damage(h, d) { const a = this.mesh.geometry.attributes.iD; if (a) { a.array[h.i] = d; a.needsUpdate = true; } }
    del(h) {
      if (h.i < 0) return; const l = --this.n, i = h.i;
      if (i !== l) { const o = this.h[l]; this.h[i] = o; o.i = i; const mv = (a, s) => { a.array.copyWithin(i * s, l * s, l * s + s); a.needsUpdate = true; }, at = this.mesh.geometry.attributes; mv(this.mesh.instanceMatrix, 16); mv(at.iC, 3); if (this.struct) { mv(at.iM, 4); mv(at.iD, 1); } }
      this.h.length = l; this.mesh.count = l; this.mesh.visible = l > 0; h.i = -1;
    }
  };
})();
