'use strict';
// One person: movement, injuries, ragdoll, animation and drawing. Players, bots and remote players are all Actors.
// Animation moves 11 body parts; 19 bones for the sculpted skin (js/body.js) are worked out from them when drawing.
// `sim` ones are simulated on this machine, the others are shown from what the network says.
(() => {
  const V = G.V, W = G.world, M = G.M, lerp = G.lerp, clamp = G.clamp;
  // part: parent, joint relative to the parent's centre, offset from the joint to the centre. 0 pelvis, 1 chest, 2 head, 3-6 arms (3, 4 left), 7-10 legs
  const SX = .25, SY = .27, UA = .425, FA = .36, TH = .6, SN = .595, HX = .125, HY = -.075;
  const PARTS = [
    { p: -1 }, { p: 0, j: [0, .1, 0], o: [0, .32, 0] }, { p: 1, j: [0, .33, -.01], o: [0, .205, .02] },
    { p: 1, j: [SX, SY, -.01], o: [0, -.2, 0] }, { p: 3, j: [0, -.225, 0], o: [0, -.18, 0] }, { p: 1, j: [-SX, SY, -.01], o: [0, -.2, 0] }, { p: 5, j: [0, -.225, 0], o: [0, -.18, 0] },
    { p: 0, j: [HX, HY, 0], o: [0, -.3, 0] }, { p: 7, j: [0, -.3, 0], o: [0, -.295, 0] }, { p: 0, j: [-HX, HY, 0], o: [0, -.3, 0] }, { p: 9, j: [0, -.3, 0], o: [0, -.295, 0] }
  ].map(p => ({ ...p, jv: V(...(p.j || [0, 0, 0])), ov: V(...(p.o || [0, 0, 0])) }));
  const SXB = .44, HXB = .15, PB = PARTS.map((p, i) => i === 3 || i === 5 ? { ...p, jv: V(i === 3 ? SXB : -SXB, SY, -.01) } : i === 7 || i === 9 ? { ...p, jv: V(i === 7 ? HXB : -HXB, HY, 0) } : p);
  const TALL = [2.48, 1.5, .62], RUN = 12; // heights standing, sneaking, crawling; running speed in metres per second
  const MAXA = 40, m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), a1 = V(), a2 = V(), a3 = V(), bx = V(), by = V(), bz = V(), col = new THREE.Color(), dark = new THREE.Color(), tmp = new THREE.Color(), b1 = V(), b2 = V(), b3 = V(), b4 = V(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion(), q5 = new THREE.Quaternion(), XA = V(1, 0, 0), YA = V(0, 1, 0), ZA = V(0, 0, 1), qz = a => new THREE.Quaternion().setFromAxisAngle(ZA, a);
  const ICE = new THREE.Color(0xa8e4ff), CHAR = new THREE.Color(0x3a2a20), TOX = new THREE.Color(0x8fd63a);
  G.actors = new Map();
  const A = G.A = { PARTS, SKINS: [0xf6d3bd, 0xeab896, 0xd49a72, 0xb0764e, 0x84512f, 0x68422b], HAIRS: [0x17120f, 0x3a2317, 0x6b4226, 0xa8763c, 0xdcb46a, 0xa33a1c, 0x8f9299, 0xeceae4], CUTS: ['bald', 'short', 'long', 'tied', 'curly'], IRIS: [0x4a2c16, 0x3d6f9e, 0x5d7a45, 0x6b6f75] };
  // skin, haircut and hair colour: chosen, or by chance from the name
  A.face = (l, seed) => { const h = G.hash(seed || ''); return { skin: A.SKINS[l.skin ?? h % 6], cut: A.CUTS[l.cut ?? 1 + (h >>> 4) % 4], hair: l.hair ?? A.HAIRS[(h >>> 8) % 6], iris: A.IRIS[(h >>> 12) % 4] }; };

  // ---------- the sculpted body. All people are drawn together: one row of a small texture per person holds the bones and colours ----------
  const BONES = 19, WID = BONES * 2 + 6, ROWS = MAXA + 1, D = new Float32Array(WID * ROWS * 4); let tex, mat, dep, lay = [], used = 0;
  const unpackGeo = u => {
    const dv = new DataView(u.buffer), n = dv.getUint32(0, true), m = dv.getUint32(4, true), P = new Float32Array(n * 3), I = new Uint16Array(m); let o = 8;
    // numbers are stored as differences, low bytes first and high bytes after, which packs better
    const diff = (k, put) => { let v = 0; for (let i = 0; i < k; i++) { v = v + (u[o + i] | u[o + k + i] << 8) & 65535; put(i, v); } o += k * 2; }; for (let a = 0; a < 3; a++) diff(n, (i, v) => { P[i * 3 + a] = (v > 32767 ? v - 65536 : v) / 12000; }); diff(m, (i, v) => { I[i] = v; });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(u.buffer.slice(o, o += n * 3)), 3, true)); g.setAttribute('aB', new THREE.BufferAttribute(u.slice(o, o += n * 3), 3)); g.setAttribute('aK', new THREE.BufferAttribute(u.slice(o, o += n * 3), 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
  };
  const f3 = v => v.map(x => x.toFixed(4)).join();
  const VERT = B => `
    uniform sampler2D uB; attribute vec3 aB; attribute vec3 aK; attribute float iRow; vec4 gR, gD;
    vec4 bt(float i){ return texelFetch(uB, ivec2(int(i+.5), int(iRow+.5)), 0); }
    vec3 rq(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
    void bones(){ vec4 r0=bt(aB.x*2.), d0=bt(aB.x*2.+1.), r1=bt(aB.y*2.), d1=bt(aB.y*2.+1.); float w=aB.z/255.; if(dot(r0,r1)<0.){ r1=-r1; d1=-d1; } gR=mix(r0,r1,w); gD=mix(d0,d1,w); float l=length(gR); gR/=l; gD/=l; }
    vec3 lid(vec3 p, float pos){ float k=bt(${BONES * 2 + 3}.).x; vec3 r=p; if(aK.x>10.5) r.y=mix(p.y, ${EYB}*pos, k*.85); else if(aK.x>7.5&&aK.x<8.5){ float a=k*(aK.z>.5?.62:-.2), c=cos(a), s=sin(a); vec3 o=vec3(p.x, ${B.eye[1]}, ${B.eye[2]})*pos, q=p-o; r=vec3(p.x, q.y*c-q.z*s+o.y, q.y*s+q.z*c+o.z); } return r; }
    vec3 skin(vec3 p){ bones(); p=lid(p,1.); return rq(gR,p) + 2.*(gR.w*gD.xyz - gD.w*gR.xyz + cross(gR.xyz,gD.xyz)); }`;
  const skinMat = (m, lit) => { m.onBeforeCompile = s => {
    const B = G.BODY; s.uniforms.uB = { value: tex }; s.uniforms.uTex = M.U.uTex; s.uniforms.uWet = M.U.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT(B) + (lit ? '\nvarying vec3 vC; varying vec3 vP; varying vec4 vK; varying vec4 vA; varying vec3 vI; varying vec3 vTr; varying float vHid; varying float vBl;' : ''))
      .replace('#include <begin_vertex>', 'vec3 transformed = skin(position);' + (lit ? `
        vP = position; float rg = floor(aK.x+.5), base = ${BONES * 2}.; vec3 cS = bt(base).rgb, cJ = bt(base+1.).rgb, cH = bt(base+2.).rgb; vec4 st = bt(base+3.), fxc = bt(base+4.); vI = bt(base+5.).rgb; float tn = aK.z/255.;
        vC = rg<.5 ? mix(cS, cS*vec3(.8,.42,.4), tn) : rg<1.5 ? cJ : rg<2.5 ? cJ*.62 : rg<3.5 ? vec3(.052,.058,.07) : rg<4.5 ? mix(vec3(.03), cJ, .28) : rg<5.5 ? vec3(.74,.73,.7) : rg<6.5 ? cH : rg<7.5 ? vec3(.82,.8,.77) : rg<8.5 ? cS*mix(1.,.82,step(.5,1.-aK.y/200.)) : rg<9.5 ? cJ : rg<10.5 ? cJ*.74 : vec3(.016,.018,.022); vBl = rg>8.5 ? rg-8. : 0.;
        vK = vec4(rg<.5||abs(rg-8.)<.5?1.:0., rg>.5&&rg<3.5?1.:0., abs(rg-6.)<.5?1.:0., abs(rg-7.)<.5?1.:0.); vA = vec4(aK.y/255., rg>1.5&&rg<2.5?1.:0., rg>2.5&&rg<3.5?1.:0., rg>.5&&rg<1.5?1.:0.); vTr = fxc.rgb*fxc.a; vHid = st.y>.5 ? (aB.x<2.5&&aB.x>.5 ? 1. : 0.) : st.z>.5 ? 1.-vK.w : 0.;` : ''));
    if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'bones(); vec3 objectNormal = rq(gR, lid(normal,0.));');
    if (lit) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2DArray uTex; uniform float uWet; varying vec3 vC; varying vec3 vP; varying vec4 vK; varying vec4 vA; varying vec3 vI; varying vec3 vTr; varying float vHid; varying float vBl; vec4 tx2; float gBump;
        vec4 tri(vec3 p, vec3 n, float l){ n=abs(n); n/=n.x+n.y+n.z; return texture(uTex,vec3(p.zy,l))*n.x+texture(uTex,vec3(p.xz,l))*n.y+texture(uTex,vec3(p.xy,l))*n.z; }`)
      .replace('#include <color_fragment>', `if(vHid>.5) discard; vec3 c = vC; float ax = abs(vP.x); vec3 nn = normalize(cross(dFdx(vP),dFdy(vP))+1e-9); float big = tri(vP*.9,nn,0.).r, ao = vA.x; tx2 = vec4(.5); gBump = 0.;
        if(vK.y>.5){ tx2 = tri(vP*5.,nn,${M.layer('fabric')}.); c *= .62+tx2.r*.5+(big-.5)*.7; vec2 arm = vec2(ax-${B.sh[0].toFixed(4)}, vP.y-${B.sh[1].toFixed(4)}); float al = arm.x*${Math.sin(B.arm).toFixed(5)}-arm.y*${Math.cos(B.arm).toFixed(5)}, ac = arm.x*${Math.cos(B.arm).toFixed(5)}+arm.y*${Math.sin(B.arm).toFixed(5)};
          if(vA.y>.5){ float a = ax>.4 ? atan(ac,vP.z)*9. : atan(vP.x,vP.z)*34.; gBump = sin(a*2.); c *= .86+.16*gBump; }
          if(vA.w>.5){ float ln = 0.; if(vP.z>.05){ float zp = ax/.0055; ln = max(ln, smoothstep(1.6,.9,zp)*step(vP.y,2.12)); c = mix(c, vec3(.55,.56,.58), smoothstep(.75,.35,zp)*step(vP.y,2.12)*(.55+.45*step(.5,fract(vP.y*70.))));
              float e = ax - (.208-(vP.y-1.368)*.35), q = max(abs(e), 0.); ln = max(ln, smoothstep(.006,.002,q)*step(abs(vP.y-1.452),.086)); ln = max(ln, smoothstep(.004,.002,abs(vP.y-1.538))*step(e,0.)); }
            ln = max(ln, smoothstep(.0045,.0015,abs(al-.03-ac*.12))*.8*step(1.6,vP.y)); ln = max(ln, smoothstep(.004,.001,abs(vP.z+.004))*step(al,.03)*step(vP.y,1.95)*.5); c *= 1.-.55*ln; }
          if(vA.z>.5){ float sm = smoothstep(.0042,.0012,abs(vP.z+.002)); c *= 1.+sm*.55; c *= 1.+.35*smoothstep(.45,.75,big)*smoothstep(.3,.0,abs(vP.y-.75))*step(0.,vP.z); } }
        if(vK.x>.5){ c *= .93+(big-.45)*.5; float beard = 0.; c *= mix(vec3(1.),vec3(.9,.94,1.),beard); }
        if(vK.z>.5){ float a = atan(vP.x,vP.z+.03); float h = texture(uTex,vec3(a*1.3+vP.y*.12,vP.y*.35,0.)).r, h2 = texture(uTex,vec3(a*4.1,vP.y*.8,0.)).r; gBump = (h2-.5)*2.; c *= .35+h*.75+h2*.75; }
        if(vK.w>.5){ vec3 d = normalize(vP-vec3(sign(vP.x)*${B.eye[0].toFixed(4)},${B.eye[1].toFixed(4)},${B.eye[2].toFixed(4)})); float r = length(d.xy); if(d.z>0.){ c = mix(c, vI*(.55+1.1*smoothstep(.18,.5,r))*(.8+.4*fract(sin(floor(atan(d.y,d.x)*9.)*7.1)*9.)), smoothstep(.54,.5,r)); c = mix(c, vec3(.015), smoothstep(.55,.5,r)*smoothstep(.44,.5,r)*.8); c = mix(c, vec3(.006), smoothstep(.24,.2,r)); } ao *= .55+.45*smoothstep(.012,-.006,vP.y-${B.eye[1].toFixed(4)}); }
        if(vBl>.5&&vBl<2.5){ c *= .95+(big-.5)*.18; c *= 1.-.22*uWet; } if(vK.y>.5) c *= 1.-.38*uWet; diffuseColor.rgb = c*mix(.32,1.,ao);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vBl>2.5 ? .1 : vBl>.5 ? .46-.26*uWet : vK.w>.5 ? .06 : vK.z>.5 ? .48 : vK.x>.5 ? .52-.24*uWet : vK.y>.5 ? .93-.38*uWet : .6;')
      .replace('#include <normal_fragment_maps>', 'if(vK.y>.5||vK.z>.5){ vec3 t = normalize(cross(normal, vec3(0.,1.,.02))); normal = normalize(normal + t*((tx2.g-.5)*.5+gBump*.16)); }')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vTr; if(vK.x>.5) totalEmissiveRadiance += diffuseColor.rgb*vec3(.07,.016,.008);');
  }; m.customProgramCacheKey = () => 'body' + lit; return m; };
  const B = G.BODY, bindQ = [], bindP = [], invQ = []; { const a = B.arm, l = B.leg, P = (b, p, z) => { bindP[b] = V(...p); bindQ[b] = qz(z); invQ[b] = qz(-z); }, m = p => [-p[0], p[1], p[2]], along = (o, z, d) => [o[0] + Math.sin(z) * d, o[1] - Math.cos(z) * d, o[2]];
    P(0, [0, 1.38, 0], 0); P(1, [0, 1.8, 0], 0); P(2, [0, 2.335, .01], 0); P(3, B.sh, a); P(4, B.el, a); P(5, m(B.sh), -a); P(6, m(B.el), -a); P(7, B.hip, l); P(8, B.kn, l); P(9, m(B.hip), -l); P(10, m(B.kn), -l); P(11, B.wr, a); P(12, m(B.wr), -a); P(13, B.an, 0); P(14, m(B.an), 0); const k = along(B.wr, a, B.palm[0]), k2 = along(B.wr, a, B.palm[1]); P(15, k, a); P(16, k2, a); P(17, m(k), -a); P(18, m(k2), -a); }
  let BLK = 0; const putBone = (o, b, p, q) => { if (BLK) { q4.copy(q); b4.copy(p); } else { q4.copy(q).multiply(invQ[b]); b4.copy(bindP[b]).applyQuaternion(q4).negate().add(p); } const i = o + b * 8, { x, y, z, w } = q4; D[i] = x; D[i + 1] = y; D[i + 2] = z; D[i + 3] = w; D[i + 4] = .5 * (b4.x * w + b4.y * z - b4.z * y); D[i + 5] = .5 * (b4.y * w + b4.z * x - b4.x * z); D[i + 6] = .5 * (b4.z * w + b4.x * y - b4.y * x); D[i + 7] = -.5 * (b4.x * x + b4.y * y + b4.z * z); };
  const putCol = (o, k, c, a = 0) => { const i = o + (BONES * 2 + k) * 4; D[i] = c.r; D[i + 1] = c.g; D[i + 2] = c.b; D[i + 3] = a; };
  const DOWN = { hand: V(0, -FA, 0), k1: V(0, -B.palm[0], 0), k2: V(0, B.palm[0] - B.palm[1], 0), ank: V(0, -SN, 0) };
  // row of the texture, part positions and turns, grip 0..1 of both hands, pitch of both feet (null: in line with the leg)
  const putBody = (row, wp, wq, grip, feet, yawQ, f, color, blink, flags, tint, hands, blk) => {
    BLK = blk ? 1 : 0; const o = row * WID * 4, J = [.2, .18, .3, .295]; for (let b = 0; b < 3; b++) putBone(o, b, wp[b], wq[b]);
    for (let b = 3; b < 11; b++) putBone(o, b, b1.set(0, J[b < 7 ? (b + 1) % 2 : 2 + (b + 1) % 2], 0).applyQuaternion(wq[b]).add(wp[b]), wq[b]);
    for (let s = 0; s < 2; s++) {
      const h = s ? 6 : 4, sg = s ? 1 : -1, hq = hands?.[s] || wq[h]; b1.set(0, -.18, 0).applyQuaternion(wq[h]).add(wp[h]); putBone(o, 11 + s, b1, hq); b1.add(b2.copy(DOWN.k1).applyQuaternion(hq)); q5.setFromAxisAngle(ZA, sg * lerp(.3, 1.45, grip[s])); q3.copy(hq).multiply(q5); putBone(o, 15 + s * 2, b1, q3); b1.add(b2.copy(DOWN.k2).applyQuaternion(q3)); q5.setFromAxisAngle(ZA, sg * lerp(.4, 1.6, grip[s])); q3.multiply(q5); putBone(o, 16 + s * 2, b1, q3);
      const l = s ? 10 : 8; b1.set(0, -.3, 0).applyQuaternion(wq[l]).add(wp[l]); if (feet) q3.copy(yawQ).multiply(q5.setFromAxisAngle(XA, feet[s])); else q3.copy(wq[l]).multiply(q5.setFromAxisAngle(XA, feet === 0 ? .75 : .25)); putBone(o, 13 + s, b1, q3);
    }
    putCol(o, 0, tmp.set(f.skin)); putCol(o, 1, color); putCol(o, 2, tmp.set(f.hair)); const i = o + (BONES * 2 + 3) * 4; D[i] = blink; D[i + 1] = flags[0]; D[i + 2] = flags[1]; putCol(o, 4, tint || tmp.setRGB(0, 0, 0), tint ? 1 : 0); putCol(o, 5, tmp.set(f.iris)); tex.needsUpdate = true;
  };
  // the body file is compressed; this runs once before anything is drawn
  A.load = async () => { for (const q of ['hi', 'lo']) for (const k in B[q]) { const s = new Blob([Uint8Array.from(atob(B[q][k]), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate')); B[q][k] = new Uint8Array(await new Response(s).arrayBuffer()); } };
  A.init = () => {
    tex = new THREE.DataTexture(D, WID, ROWS, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; mat = skinMat(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), true); dep = skinMat(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tP, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(tC, 4).setUsage(THREE.DynamicDrawUsage)); tMesh = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); tMesh.frustumCulled = false; tMesh.renderOrder = 8; G.R.scene.add(tMesh);
    for (const q of ['hi', 'lo']) for (const k in B[q]) { const g = unpackGeo(B[q][k]), r = new THREE.InstancedBufferAttribute(new Float32Array(MAXA), 1); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', r); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = dep; m.visible = false; G.R.scene.add(m); lay.push({ q, k, m, g, r, n: 0 }); B[q][k] = null; }
    { const g = blockGeo(), r = new THREE.InstancedBufferAttribute(new Float32Array(MAXA), 1); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', r); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = dep; m.visible = false; G.R.scene.add(m); lay.push({ q: 'hi', k: 'block', m, g, r, n: 0 }); }
  };
  const BOX = [[0, [.56, .3, .36], [0, -.03, 0], 9, .06], [1, [.62, .68, .38], [0, 0, 0], 9, .06], [2, [.52, .52, .52], [0, .05, 0], 9, .065],
    [3, [.26, .52, .28], [0, -.18, 0], 9, .05], [5, [.26, .52, .28], [0, -.18, 0], 9, .05], [4, [.24, .38, .26], [0, -.17, 0], 9, .045], [6, [.24, .38, .26], [0, -.17, 0], 9, .045], [11, [.25, .19, .27], [0, -.09, 0], 10, .05], [12, [.25, .19, .27], [0, -.09, 0], 10, .05],
    [7, [.29, .66, .32], [0, -.27, 0], 9, .05], [9, [.29, .66, .32], [0, -.27, 0], 9, .05], [8, [.28, .56, .3], [0, -.28, 0], 9, .045], [10, [.28, .56, .3], [0, -.28, 0], 9, .045], [13, [.3, .17, .38], [0, -.03, .06], 10, .05], [14, [.3, .17, .38], [0, -.03, .06], 10, .05],
    [2, [.1, .15, .03], [.123, .095, .262], 11, .013], [2, [.1, .15, .03], [-.123, .095, .262], 11, .013]], EYB = .095;
  const blockGeo = () => {
    const P = [], N = [], Bn = [], K = [], I = [];
    for (const [b, sz, c, k, r] of BOX) { const g = M.softBox(...sz, r), p = g.attributes.position, n = g.attributes.normal, o = P.length / 3;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) / sz[1] + .5; P.push(p.getX(i) + c[0], p.getY(i) + c[1], p.getZ(i) + c[2]); N.push(...[n.getX(i), n.getY(i), n.getZ(i)].map(v => Math.round(v * 127))); Bn.push(b, b, 0); K.push(k, k === 11 || b === 2 ? 255 : Math.round(255 * (.78 + .22 * y)), 0); }
      for (const i of g.index.array) I.push(i + o); g.dispose(); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 3, true)); g.setAttribute('aB', new THREE.BufferAttribute(new Uint8Array(Bn), 3)); g.setAttribute('aK', new THREE.BufferAttribute(new Uint8Array(K), 3)); g.setIndex(I); return g;
  };
  const addRow = (q, k, row) => { const l = lay.find(l => l.q === q && l.k === k); if (l) l.r.array[l.n++] = row; };

  // ---------- geometry of held things and clothes, shared between everybody who uses the same one ----------
  const gc = new Map(); const cached = (k, f) => { let g = gc.get(k); if (!g) { if (gc.size > 160) { const o = gc.keys().next().value; gc.get(o).dispose(); gc.delete(o); } gc.set(k, g = f()); } else { gc.delete(k); gc.set(k, g); } return g; };
  A.weaponGeo = w => cached('w' + w.id, () => M.build(w.arch.parts, w.color, w.glow));
  A.hatGeo = (k, c, b) => (b &&= !!G.HATS[k].bparts, cached('h' + k + c + (b ? 'b' : ''), () => M.build(b ? G.HATS[k].bparts : G.HATS[k].parts, c)));

  // ---------- ragdoll: 15 joints joined by sticks ----------
  const RIG = [[SX, HX], [SXB, HXB]].map(([SX, HX]) => { const REST = [[0, 2.335, .01], [0, 1.8, 0], [0, 1.38, 0], [SX, 1.645, 0], [SX, 1.265, .02], [-SX, 1.645, 0], [-SX, 1.265, .02], [HX, .705, .01], [HX, .105, 0], [-HX, .705, .01], [-HX, .105, 0], [SX, 2.07, 0], [-SX, 2.07, 0], [HX, 1.305, 0], [-HX, 1.305, 0]];
  const CONS = [[1, 0], [11, 3], [3, 4], [12, 5], [5, 6], [13, 7], [7, 8], [14, 9], [9, 10], [1, 11], [1, 12], [11, 12], [2, 13], [2, 14], [13, 14], [1, 2], [11, 13], [12, 14], [11, 14], [12, 13], [0, 11], [0, 12], [1, 13], [1, 14]].map(([a, b]) => [a, b, Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1], REST[a][2] - REST[b][2])]);
  const FROM = [[2, [0, 0, 0]], [1, [0, 0, 0]], [0, [0, 0, 0]], [3, [0, -.225, 0]], [4, [0, -.2, 0]], [5, [0, -.225, 0]], [6, [0, -.2, 0]], [7, [0, -.3, 0]], [8, [0, -.3, 0]], [9, [0, -.3, 0]], [10, [0, -.3, 0]], [1, [SX, SY, -.01]], [1, [-SX, SY, -.01]], [0, [HX, HY, 0]], [0, [-HX, HY, 0]]].map(f => [f[0], V(...f[1])]); return { CONS, FROM }; });
  const LIM = [[0, 2, .82], [11, 4, .34], [12, 6, .34], [13, 8, .5], [14, 10, .5], [4, 2, .3], [6, 2, .3], [7, 9, .2], [8, 10, .2], [7, 1, .62], [9, 1, .62], [3, 2, .4], [5, 2, .4], [4, 0, .32], [6, 0, .32]];
  const RAD = [.17, .19, .17, .08, .07, .08, .07, .1, .1, .1, .1, .12, .12, .14, .14];
  // which part ends define which joint: [part, local offset]
  class Rag {
    constructor(a, vx, vy, vz, spin = 1) {
      this.p = []; this.o = []; this.t = 0; this.calm = 0; const s = spin * .02; this.k = RIG[a.blk ? 1 : 0];
      this.k.FROM.forEach(([i, l], k) => { const p = V().copy(l).applyQuaternion(a.wq[i]).add(a.wp[i]); if (p.y > -.3 && p.y < RAD[k]) p.y = RAD[k]; this.p.push(p); const top = p.y - a.pos.y - 1.3; this.o.push(V(p.x - vx / 60 - (vx * .004 * top) - G.rand(-s, s), p.y - vy / 60 - G.rand(-s, s), p.z - vz / 60 - (vz * .004 * top) - G.rand(-s, s))); });
      this.acc = 0;
    }
    push(x, y, z, k) { const s = 1 / 60; this.p.forEach((p, i) => { if (k === undefined || i === k) { this.o[i].x -= x * s; this.o[i].y -= y * s; this.o[i].z -= z * s; } }); }
    step(dt, a) {
      this.t += dt; this.acc = Math.min(this.acc + dt, .05); const h = 1 / 60; const P = this.p, O = this.o;
      while (this.acc >= h) {
        this.acc -= h; const lift = a.fx.lift > G.time ? 5 : 21, g = lift * h * h;
        for (let i = 0; i < 15; i++) { const p = P[i], o = O[i]; let vx = (p.x - o.x) * .992, vy = (p.y - o.y) * .992, vz = (p.z - o.z) * .992; const l = Math.hypot(vx, vy, vz); if (l > .75) { const k = .75 / l; vx *= k; vy *= k; vz *= k; } o.copy(p); p.x += vx; p.y += vy - g; p.z += vz; }
        if (a.fx.shock > G.time) for (let i = 3; i < 11; i++) P[i].add(a1.set(G.rand(-.03, .03), G.rand(-.02, .04), G.rand(-.03, .03)));
        const hb = a.heldBy && G.actors.get(a.heldBy); if (hb) { const s = Math.sin(hb.yaw), c = Math.cos(hb.yaw); a1.set(hb.pos.x + s * 1.05, hb.pos.y + 1.9, hb.pos.z + c * 1.05); P[1].lerp(a1, .5); O[1].lerp(P[1], .35); }
        if (!a.sim && a.net) { const d = a1.subVectors(a.net.p, P[2]); d.y += .4; if (d.length() > 5) { P.forEach(p => p.add(d)); O.forEach(p => p.add(d)); } else { d.multiplyScalar(.04); P[1].add(d); P[2].add(d); } }
        for (let n = 0; n < 7; n++) {
          for (const [i, j, r] of this.k.CONS) { const p = P[i], q = P[j], x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, d = Math.hypot(x, y, z) || .001, k = (d - r) / d * .5; p.x += x * k; p.y += y * k; p.z += z * k; q.x -= x * k; q.y -= y * k; q.z -= z * k; }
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
      for (const [i, s, e, r, half] of [[3, 11, 3, sh, .2], [4, 3, 4, sh, .18], [5, 12, 5, sh, .2], [6, 5, 6, sh, .18], [7, 13, 7, hip, .3], [8, 7, 8, hip, .295], [9, 14, 9, hip, .3], [10, 9, 10, hip, .295]]) { a1.subVectors(P[s], P[e]); bas(i, a1, r); wp[i].copy(P[s]).addScaledVector(a1.normalize(), -half); }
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
    sit: ['Sit down', (t, S, o) => { o.down = .24; S(7, -1.62, 0, .22); S(8, .22); S(9, -2.15, 0, -.12); S(10, 1.45); S(3, .5, 0, .25); S(5, .5, 0, -.25); S(1, -.1); }],
    sleep: ['Lie down', (t, S, o) => { o.lean = -1.5; o.down = .2; S(3, -2.6, 0, .6); S(4, -1.6); S(5, -2.6, 0, -.6); S(6, -1.6); S(7, -.1, 0, .08); S(9, -.4, 0, -.05); S(10, .7); S(1, sin(t * 1.5) * .03); }],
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

  // ---------- swings: k 0..1 -> where the grip is, where the weapon points and where its edge faces, seen from the body (x their left, y up, z ahead) ----------
  const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, out = (a, b, x) => 1 - (1 - clamp((x - a) / (b - a), 0, 1)) ** 2.4;
  const SW = { g: V(), d: V(), e: V(), w: 0, tw: 0, ln: 0 };
  // m: 0 chop, 1 slash from the right, 5 slash from the left, 2 thrust, 3 spin, 4 power tool
  const swing = (k, m, pit, two) => {
    const u = ease(0, .2, k), go = out(.2, .52, k), o = SW; o.w = Math.min(ease(0, .1, k), 1 - ease(.68, 1, k)); o.ln = u * (1 - ease(.6, 1, k));
    if (m === 2) { const p = lerp(0, -.28, u) + go * .98 * (1 - ease(.6, 1, k)); o.g.set(two ? -.12 : -.17, 1.82 + sin(pit) * p - (1 - go) * .12, .22 + p); o.d.set(.1 - .1 * go, sin(pit) * .9 + .05, 1).normalize(); o.e.set(0, 1, -.1); o.tw = lerp(-.55 * u, .6, go) * (1 - ease(.6, 1, k)); return o; }
    if (m === 4) { const j = Math.random() * .03; o.w = 1; o.g.set(-.14 + j, 1.66 + sin(pit) * .5 + j, .46 + j); o.d.set(.06, sin(pit) * .9, 1).normalize(); o.e.set(0, 1, 0); o.tw = .1; return o; }
    if (m === 3) { o.w = Math.min(ease(0, .12, k), 1 - ease(.85, 1, k)); o.g.set(-.62, 1.7, .22); o.d.set(-1, -.08, .25).normalize(); o.e.set(0, 0, 1); o.tw = 0; return o; }
    if (m === 0) { const a = lerp(lerp(1.2, 2.25, u), -.62 + pit * .6, go), w = a + lerp(.55 * u, -.12, out(.24, .5, k)); o.g.set(two ? -.04 : -.16 + .1 * go, 1.86 + sin(a) * .56, .12 + cos(a) * .58); o.d.set(two ? 0 : .08 * go, sin(w), cos(w)).normalize(); o.e.set(0, -cos(w), sin(w)); o.tw = two ? 0 : lerp(-.35 * u, .35, go) * (1 - ease(.6, 1, k)); return o; }
    const f = m === 5 ? -1 : 1, a = f > 0 ? lerp(-.3 - 1.75 * u, 1.45, go) : lerp(.2 + 1.25 * u, -1.75, go), w = a - f * lerp(.75 * u, -.3, out(.22, .5, k)), h = f > 0 ? lerp(.42, -.3, go) : lerp(-.22, .3, go);
    o.g.set(-.1 + sin(a) * .52, 1.82 + h * .6 + sin(pit) * .35, .16 + cos(a) * .5); o.d.set(sin(w), h * .55 + sin(pit) * .6 * go, cos(w)).normalize(); o.e.set(cos(w) * f, f > 0 ? -.4 : .35, -sin(w) * f); o.tw = f * lerp(-.75 * u, .7, go) * (1 - ease(.62, 1, k)); return o;
  };
  // bends an arm (first part i) so that the fist lands on T
  const FL = FA + .09, s1 = V(), el = V(), pole = V(), basis = (q, by, bx) => q.setFromRotationMatrix(m4.makeBasis(bx, by, bz.crossVectors(bx, by)));
  const reachFor = (a, i, T, k, px, py, pz) => {
    const P = a.J[i], wq = a.wq, wp = a.wp; s1.copy(P.jv).applyQuaternion(wq[1]).add(wp[1]); b1.subVectors(T, s1); let d = b1.length(); const L = clamp(d, .3, UA + FL - .015); b1.divideScalar(d || 1); const c = (UA * UA + L * L - FL * FL) / (2 * UA * L), h = UA * Math.sqrt(Math.max(0, 1 - c * c));
    pole.set(px, py, pz).applyQuaternion(q3.setFromAxisAngle(YA, a.yaw + (a.spin || 0))); pole.addScaledVector(b1, -pole.dot(b1)).normalize(); el.copy(s1).addScaledVector(b1, UA * c).addScaledVector(pole, h); b2.copy(s1).addScaledVector(b1, L);
    by.subVectors(s1, el).normalize(); bx.crossVectors(by, b3.copy(pole).negate()).normalize(); basis(q4, by, bx); by.subVectors(el, b2).normalize(); basis(q5, by, bx); if (k < 1) { wq[i].slerp(q4, k); wq[i + 1].slerp(q5, k); } else { wq[i].copy(q4); wq[i + 1].copy(q5); }
    wp[i].copy(P.ov).applyQuaternion(wq[i]).add(s1); b1.set(0, -.225, 0).applyQuaternion(wq[i]).add(wp[i]); wp[i + 1].copy(a.J[i + 1].ov).applyQuaternion(wq[i + 1]).add(b1);
  };
  const isGun = w => w.cls !== 'Melee' && w.hold !== 'throw';

  // ---------- the shine behind a swung blade ----------
  const TQ = 420, tP = new Float32Array(TQ * 18), tC = new Float32Array(TQ * 24); let tMesh, tN = 0; const tCol = new THREE.Color();
  const ribbon = (a, now) => { const l = a.trail; while (l.length && now - l[0].t > .16) l.shift(); if (!l.length) return; tCol.set(a.weapon?.color ?? 0xffffff).lerp(dark.set(0xffffff), .6); for (let i = 1; i < l.length && tN < TQ; i++) { const p = l[i - 1], q = l[i]; if (q.n) continue; const al = x => (1 - (now - x.t) / .16) ** 1.5 * .42, A0 = al(p), A1 = al(q), v = [[p.b, 0], [p.p, A0], [q.p, A1], [p.b, 0], [q.p, A1], [q.b, 0]]; v.forEach(([c, o], j) => { const i3 = (tN * 6 + j) * 3, i4 = (tN * 6 + j) * 4; tP[i3] = c.x; tP[i3 + 1] = c.y; tP[i3 + 2] = c.z; tC[i4] = tCol.r; tC[i4 + 1] = tCol.g; tC[i4 + 2] = tCol.b; tC[i4 + 3] = o; }); tN++; } };

  let seq = 1;
  class Actor {
    constructor(o) {
      this.id = o.id || 'b' + (seq++) + G.uid(); this.name = o.name || 'Player'; this.color = o.color || '#3f8fe0'; this.look = o.look || {}; this.kind = o.kind || 'net'; this.bot = this.kind === 'bot'; this.sim = o.sim ?? this.kind !== 'net';
      this.pos = V(o.x || 0, o.y || 0, o.z || 0); this.vel = V(); this.yaw = o.yaw || 0; this.pitch = 0; this.ground = true; this.stance = 0; this.h = TALL[0]; this.up = o.up || {}; this.maxHp = 100 + (this.up.hp || 0) * 20; this.hp = this.maxHp; this.money = o.money || 0; this.inv = o.inv || []; this.sel = 0; this.wid = -1; this.fx = {}; this.im = {}; this.cd = [0, 0, 0]; this.lastHurt = -9; this.loud = -9; this.prot = 0;
      this.wp = PARTS.map(() => V()); this.wq = PARTS.map(() => new THREE.Quaternion()); this.op = PARTS.map(() => V()); this.oq = PARTS.map(() => new THREE.Quaternion()); this.ang = new Float32Array(33); this.av = new Float32Array(33); this.tg = new Float32Array(33); this.phase = Math.random() * 6; this.lean = 0; this.roll = 0; this.bob = 0; this.spin = 0; this.py = 1; this.lastV = V(); this.swing = 0; this.blend = 0; this.recoil = 0; this.hats = []; this.blink = G.rand(3); this.side = V(); this.feet = [0, 0]; this.grip = [0, 0]; this.trail = []; this.hp3 = V(); this.hq = new THREE.Quaternion(); this.handQ = [null, null]; this.turn = 0; this.lastYaw = this.yaw;
      this.col = new THREE.Color(this.color); this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tagTex(this)), transparent: true, depthWrite: false, toneMapped: false, fog: false })); this.tag.material.map.colorSpace = THREE.SRGBColorSpace; this.tag.renderOrder = 20; this.tag.visible = false; G.R.scene.add(this.tag); this.held = new THREE.Mesh(new THREE.BufferGeometry(), G.R.prop); this.held.castShadow = true; this.held.matrixAutoUpdate = false; this.held.visible = false; this.held.frustumCulled = false; G.R.scene.add(this.held); this.dress(); this.pose(.016); G.actors.set(this.id, this);
    }
    free() { G.actors.delete(this.id); G.R.scene.remove(this.tag, this.held); this.tag.material.map.dispose(); this.tag.material.dispose(); for (const h of this.hats) G.R.scene.remove(h.m); this.gone = 1; }
    dress() {
      for (const h of this.hats) G.R.scene.remove(h.m); this.hats = []; this.col.set(this.color); this.faceD = A.face(this.look, this.name); this.blk = !this.look.body; this.J = this.blk ? PB : PARTS; if (this.rag) this.rag.k = RIG[this.blk ? 1 : 0];
      for (const s of ['head', 'face', 'neck', 'back']) { const l = this.look[s]; if (!l || !G.HATS[l[0]]) continue; const m = new THREE.Mesh(A.hatGeo(l[0], l[1] ?? G.HATS[l[0]].color, this.blk), G.R.prop); m.castShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; G.R.scene.add(m); this.hats.push({ m, part: this.blk ? (s === 'back' ? 1 : 2) : s === 'back' || s === 'neck' ? 1 : 2, f: this.blk ? A.bfit(s) : A.fit(l[0], s) }); } this.tagHp = -1;
    }
    get weapon() { return this.sim ? (this.inv[this.sel] ? G.W[this.inv[this.sel].id] : null) : G.WEAPONS[this.wid] || null; }
    get busy() { return this.dead || !!this.rag || this.fx.freeze > G.time || this.fx.shock > G.time || this.danceT > G.time; }
    center(out = V()) { return this.rag ? out.copy(this.rag.p[1]) : out.set(this.pos.x, this.pos.y + this.h * .62, this.pos.z); }
    headPos(out = V()) { return out.copy(this.wp[2]); }
    eye(out = V()) { return out.set(this.pos.x, this.pos.y + (this.stance === 2 ? .48 : this.stance === 1 ? 1.5 : 2.28), this.pos.z); }

    // ---------- getting hurt (only called on the machine that simulates this actor) ----------
    // base upgrades, while standing on your own land
    homeU() { const p = W.plotAt(this.pos.x, this.pos.z); return p && p.owner === this.id ? p.u : null; }
    // o: d damage, by attacker id, k [x,y,z] push, fx [names], rag seconds, src what did it
    hurt(o) {
      if (this.dead || !this.sim) return 0; const t = G.time; if (this.prot > t) return 0; let d = o.d || 0; const k = o.k;
      if (this.bubble > t || (this.parry > t && o.shot)) { G.fx.impact(this.center(a1), null, 'metal'); G.snd.play('metal', this.pos); return 0; }
      const x = o.x && typeof o.x === 'object' ? o.x : null; if (x) d = d * (1 + clamp(+x.ex || 0, 0, 5) * (1 - clamp(this.hp / this.maxHp, 0, 1))) + this.maxHp * clamp(+x.pct || 0, 0, .3);
      d *= .94 ** (this.up.armor || 0) * (1 - (this.homeU()?.turf || 0) * .04); if (this.bot && o.by && G.actors.get(o.by)?.bot) d *= .5; this.hp -= d; if (d > .5) { this.hitT = t + .22; this.lastHurt = t; this.lastBy = o.by || this.lastBy; this.lastByT = o.by ? t : this.lastByT; }
      if (this === G.me && d > 0) { G.R.hurt(clamp(d / 45, .12, .7)); G.fx.shake = Math.min(1, G.fx.shake + clamp(d / 70, .04, .5)); if (d > 4) G.snd.play('hurt', null, .6); G.ui?.hurtFrom(o.by); }
      if (d > 2) { G.fx.ouch(this.center(a1), this.col.getHex(), clamp(d / 3, 4, 16)); this.av[1 * 3] += G.rand(-5, 5); this.av[2 * 3] -= 7; this.av[2 * 3 + 2] += G.rand(-6, 6); }
      for (const f of o.fx || []) this.addFx(f); if (x && this.hp > 0) G.combat.extra(this, x);
      const kl = k ? Math.hypot(k[0], k[1], k[2]) : 0; if (this.hp <= 0) { this.die(o, k); return d; }
      if (o.rag || kl > 14) { if (this.rag) this.rag.push(k ? k[0] : 0, k ? k[1] : 0, k ? k[2] : 0); else if (!(this.im.rag > t)) this.ragdoll(o.rag || .9 + kl * .02, k); else if (k) this.vel.add(a1.set(k[0], k[1], k[2])); }
      else if (k) { if (this.rag) this.rag.push(k[0], k[1], k[2]); else { this.vel.x += k[0]; this.vel.y = Math.max(this.vel.y, k[1]); this.vel.z += k[2]; if (k[1] > 2) this.jumped = .2; } } return d;
    }
    addFx(f) {
      const t = G.time, L = { burn: 3, slow: 2.6, freeze: 1.7, poison: 5, shock: .55, glue: .6, dizzy: 3, blind: 2.6, lift: 1.1, sleep: 2.6 }[f]; if (!L) return; if (this.im[f] > t) return; if (f === 'freeze') this.im.freeze = t + 4.5; if (f === 'shock') this.im.shock = t + 1.7; if (f === 'lift') { this.im.lift = t + 2.4; this.vel.y = Math.max(this.vel.y, 7); this.jumped = .2; this.rag?.push(0, 8, 0); }
      if (f === 'sleep') { this.im.sleep = t + 8; this.ragdoll(L); } this.fx[f] = t + L; if (f === 'blind' && this === G.me) G.ui?.flash();
    }
    ragdoll(sec, k) { if (this.dead && this.rag) return; if (!this.rag) { this.ragT = 0; this.rag = new Rag(this, this.vel.x + (k ? k[0] : 0), this.vel.y + (k ? k[1] : 0), this.vel.z + (k ? k[2] : 0)); this.emote = null; if (this.holding) G.combat.letGo(this, false); } this.ragT = Math.max(this.ragT || 0, G.time + sec); }
    getUp() { const p = this.rag.p[2]; for (let i = 0; i < 11; i++) { this.op[i].copy(this.wp[i]); this.oq[i].copy(this.wq[i]); } this.pos.set(p.x, W.floorUnder(p.x, p.y + .25, p.z), p.z); if (p.y - this.pos.y > 1) this.pos.y = p.y - .7; this.rag = null; this.blend = 1; this.vel.set(0, 0, 0); this.ground = true; this.im.rag = G.time + .7; this.ang.fill(0); this.av.fill(0); this.heldBy = null; }
    die(o, k) { this.hp = 0; this.dead = true; this.deadAt = G.time; this.fx = {}; this.heldBy = null; this.ragdoll(99, k ? k.map(v => v * 1.15) : [0, 2, 0]); if (o && !o.by && this.lastByT > G.time - 8) o = { ...o, by: this.lastBy }; G.snd.play('die', this.pos); G.fx.pop(this.center(a1), this.col.getHex()); G.game.onDeath(this, o || {}); }
    revive(x, y, z) { this.dead = false; this.rag = null; this.ragT = 0; this.heldBy = null; this.haste = this.holdT = this.danceT = 0; this.blend = 0; this.hp = this.maxHp = 100 + (this.up.hp || 0) * 20; this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.fx = {}; this.stance = 0; this.h = TALL[0]; this.tele = G.time; G.fx.tele(this.pos, this.col.getHex()); G.snd.play('teleport', this.pos, .6); this.pose(.016); }
    warp(x, y, z) { G.fx.tele(this.pos, this.col.getHex()); this.rag = null; this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.stepY = 0; this.tele = G.time; G.fx.tele(this.pos, this.col.getHex()); G.snd.play('teleport', this.pos); }

    // ---------- movement. I: { x, z: wish direction in the world, jump, sprint, stance } ----------
    step(dt, I) {
      const t = G.time, f = this.fx, v = this.vel; this.recoil = Math.max(0, this.recoil - dt * 7); this.jumped = Math.max(0, (this.jumped || 0) - dt);
      if (f.burn > t) { this.tick('burn', dt, 6); if (G.weather.rain > .4 && this.pos.y > -.5 && Math.random() < dt * 1.2) f.burn = t; } if (f.poison > t) this.tick('poison', dt, 4.5);
      if (!this.dead && this.hp < this.maxHp && t - this.lastHurt > 5 && !(f.poison > t)) this.hp = Math.min(this.maxHp, this.hp + (2 + (this.up.regen || 0) * 1.6 + (this.homeU()?.heal || 0) * 2) * dt);
      if (this.dead && !this.rag) return;
      if (this.rag) { this.rag.step(dt, this); const p = this.rag.p[2]; this.pos.set(p.x, p.y - .3, p.z); this.ground = false; if (I.jump && !this.dead && !this.heldBy && !(f.sleep > t) && this.rag.t > .8) this.ragT = Math.min(this.ragT, t - .01); if (!this.dead && !this.heldBy && t > this.ragT && (this.rag.calm > .15 || t > this.ragT + 1.5)) this.getUp(); return; }
      const lock = f.freeze > t || f.shock > t || this.holdT > t || this.danceT > t, st = lock ? this.stance : I.stance || 0;
      if (this.danceT > t) this.emote = this.danceK;
      // standing up needs room above the head
      if (st !== this.stance) { const H = TALL; if (st > this.stance || W.headroom(this, H[st])) { this.stance = st; } else if (this.stance === 2 && st === 0 && W.headroom(this, TALL[1])) this.stance = 1; } this.h = lerp(this.h, TALL[this.stance], Math.min(1, dt * 14)); if (this.stance === 2) this.h = Math.min(this.h, .7);
      const w = this.weapon, sl = w && this.firing > t ? w.atk[0].slow || 1 : 1; let mx = I.x || 0, mz = I.z || 0; if (f.dizzy > t) { mx = -mx; mz = -mz; } if (lock) mx = mz = 0;
      const sp = (this.stance === 2 ? 2.8 : this.stance === 1 ? 4.6 : !this.bot ? RUN : I.sprint ? 10.5 : 6.5) * (1 + (this.up.speed || 0) * .04) * (this.haste > t ? 1.45 : 1) * (f.slow > t ? .5 : 1) * (f.glue > t ? .18 : 1) * (this.holding ? .62 : 1) * sl * (this.slide > t ? 0 : 1); this.sprint = !!I.sprint && this.stance === 0 && mx * mx + mz * mz > .1;
      if (this.slide > t) { v.x *= 1 - 1.1 * dt; v.z *= 1 - 1.1 * dt; } else if (this.dash > t) { /* keeps its speed */ } else if (this.ground) { const k = 1 - Math.exp(-(mx || mz ? 11 : 13) * dt); v.x += (mx * sp - v.x) * k; v.z += (mz * sp - v.z) * k; } else { const k = 1 - Math.exp(-2.6 * dt); if (mx || mz) { v.x += (mx * sp - v.x) * k; v.z += (mz * sp - v.z) * k; } }
      if (I.jump && this.ground && !lock && this.stance < 2 && !(f.glue > t) && !this.jumped) { v.y = 8.3 * Math.sqrt(1 + (this.up.jump || 0) * .08 * 1.6); this.ground = false; this.jumped = .25; G.snd.play('jump', this.pos, .5); G.fx.dust(this.pos, 3); }
      v.y -= (f.lift > t ? 6 : v.y < 0 ? 25 : 21) * dt; v.y = Math.max(v.y, -42); this.bump = 0; const was = this.ground, land = W.move(this, dt);
      if (land < -5 && !was) this.sq = clamp(-land / 17, .3, 1); if (land < -7 && !was) { G.snd.play('land', this.pos, clamp(-land / 22, .2, 1)); G.fx.dust(this.pos, 6, .6); this.av[8 * 3] += 12; this.av[10 * 3] += 12; if (land < -19) { this.hurt({ d: (-land - 19) * 5, src: 'a long fall', k: [v.x * .4, 2, v.z * .4], rag: 1 }); } } if (this.bump > 25 && !this.rag) this.hurt({ d: (this.bump - 22) * 1.6, src: 'a wall', rag: 1.1, k: [0, 2, 0] });
      const hs = Math.hypot(v.x, v.z); if (this.sprint && hs > 6) this.loud = Math.max(this.loud, t - 2.4);
    }
    tick(k, dt, d) { this[k + 'A'] = (this[k + 'A'] || 0) + dt; if (this[k + 'A'] > .5) { this[k + 'A'] = 0; this.hurt({ d: d / 2, src: k === 'burn' ? 'fire' : 'poison' }); } }
    // how easy this one is to see: 1 is normal, 0 is invisible
    visible() { const t = G.time; if (this.cloak > t) return this.loud > t - .6 ? .5 : .03; let k = this.stance === 2 ? .3 : this.stance === 1 ? .5 : this.sprint ? 1.25 : 1; if (this.inBush()) k *= this.stance ? .14 : .5; k *= .9 ** (this.up.stealth || 0) * (.72 + G.R.day * .28); k *= 1 - Math.min(.35, G.weather.fog * .22); if (this.loud > t - 1.6) k = Math.max(k, 1.1); return k; }
    inBush() { if (G.time > (this.bt || 0)) { this.bt = G.time + .25; this.bu = W.bushes.some(b => (b.x - this.pos.x) ** 2 + (b.z - this.pos.z) ** 2 < b.r * b.r) && this.pos.y < .5; } return this.bu; }

    // ---------- network copies ----------
    pack() { const t = G.time, p = this.pos, v = this.vel, f = (this.ground ? 1 : 0) | this.stance << 1 | (this.rag ? 8 : 0) | (this.dead ? 16 : 0) | (this.cloak > t ? 32 : 0) | (this.visible() < .36 ? 64 : 0) | (this.sprint ? 128 : 0) | (this.bubble > t ? 256 : 0) | (this.fx.burn > t ? 512 : 0) | (this.fx.freeze > t ? 1024 : 0) | (this.fx.poison > t ? 2048 : 0) | (this.fx.shock > t ? 4096 : 0) | (this.loud > t - 3 ? 8192 : 0) | (this.slide > t ? 16384 : 0) | (this.fx.slow > t ? 32768 : 0); const r = G.r2; return [this.id, r(p.x), r(p.y), r(p.z), r(this.yaw), r(this.pitch), f, r(v.x), r(v.y), r(v.z), Math.ceil(this.hp), this.maxHp, this.weapon ? this.weapon.i : -1, this.emote || 0, this.heldBy || 0]; }
    unpack(s) {
      if (!this.net) { this.net = { p: V(s[1], s[2], s[3]), v: V() }; this.pos.copy(this.net.p); } const n = this.net, f = s[6] | 0, t = G.time; n.p.set(s[1], s[2], s[3]); n.v.set(s[7], s[8], s[9]); n.t = t; this.yawT = s[4]; this.pitchT = s[5]; if (s[10] < this.hp - .5) this.hitT = t + .22; this.hp = s[10]; this.maxHp = s[11] || 100; this.wid = s[12]; const em = G.EMOTES[s[13]] ? s[13] : null; if (em !== this.emote) { this.emote = em; this.emT = 0; } this.heldBy = s[14] || null;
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
          else { const b = sin(t * 2 + this.phase); lean = cr * .4; S(1, .02 + b * .015 + cr * .1); S(3, -cr * .3, 0, .17 + b * .02); S(5, -cr * .3, 0, -.17 - b * .02); S(4, -.16 - cr * .6); S(6, -.16 - cr * .6); if (!cr) roll = sin(t * .45 + this.phase * .1) * .022; S(7, -.04 - cr * 1.25, 0, .05 + cr * .12); S(9, -.04 - cr * .85, 0, -.05 - cr * .12); S(8, .08 + cr * 1.75); S(10, .08 + cr * 1.75); this.phase += dt * .1; }
        } else { const fl = sin(t * 13 + this.phase), f2 = cos(t * 11 + this.phase), k = clamp(-v.y / 16, 0, 1); K = 120; D = 12; S(3, -.7 + fl * .5 * k, 0, .6 + k * .9); S(5, -.7 - fl * .5 * k, 0, -.6 - k * .9); S(4, -.6); S(6, -.6); S(7, -.75 + fl * .4 * k, 0, .1); S(8, 1.1); S(9, .05 - f2 * .4 * k, 0, -.1); S(10, .8); lean = clamp(fwd * .02, -.3, .35); }
        const yr = dt ? clamp(G.angDiff(this.lastYaw, this.yaw) / dt, -9, 9) : 0; this.lastYaw = this.yaw; this.turn = lerp(this.turn, yr, 1 - Math.exp(-9 * dt)); if (this.ground && h > 2 && !this.stance) roll -= clamp(this.turn * h * .0042, -.3, .3);
        this.sq = Math.max(0, (this.sq || 0) - dt * 3.4); if (this.sq > 0 && this.ground && this.stance < 2) { const q = this.sq * this.sq; g[21] -= .85 * q; g[24] += 1.6 * q; g[27] -= .7 * q; g[30] += 1.5 * q; lean += .4 * q; g[9] -= .5 * q; g[15] -= .5 * q; }
        // looks where they aim, or at whoever is near; hurt people hold their side
        let ly = this.lookYaw; if (ly === undefined) { if (!(this.gz > t)) { this.gz = t + .4 + Math.random() * .5; let bd = 81; this.gaze = null; for (const b of G.actors.values()) { if (b === this || b.dead || b.cloak > t) continue; const q = b.pos.distanceToSquared(this.pos); if (q < bd) { bd = q; this.gaze = b; } } } if (this.gaze && !this.gaze.gone) ly = Math.atan2(this.gaze.pos.x - this.pos.x, this.gaze.pos.z - this.pos.z); } if (ly !== undefined && this.stance < 2) { const q = G.angDiff(this.yaw, ly); if (abs(q) < 2) { g[7] += clamp(q * .75, -1, 1); g[4] += clamp(q * .18, -.25, .25); } }
        if (this.hp < this.maxHp * .3 && this.ground && this.stance < 2) { lean += .16; g[3] += .14; if (!(w && w.hold === 'two')) S(3, -.55, 0, -.25), S(4, -1.75); }
        g[6] += clamp(-pit * .75 - lean * .85, -1, .9);
        if (this.holding) { S(3, -1.5 - lean, 0, -.2); S(4, -.25); S(5, -1.5 - lean, 0, .2); S(6, -.25); }
        else if (w && kt < 0) { const up = -1.5 - pit - lean, gun = w.cls !== 'Melee' && w.hold !== 'throw', tk = this.stance === 2 ? -.6 : 0; if (gun) { const rd = this.firing > t - 1.6 || this.aim ? 1 : .45; if (rd > .9 || w.hold === 'two') { S(5, lerp(-.95, up, rd) + tk + this.recoil * -.25, 0, w.hold === 'two' ? .06 : .02); S(6, -.12 - this.recoil * .3 - (1 - rd) * .9); if (w.hold === 'two') { S(3, lerp(-.95, up, rd) + .12 + tk, 0, -.62); S(4, -.4 - (1 - rd) * .5); } } else { S(5, -.6, 0, -.14); S(6, -.95); } } else if (w.hold === 'two') { S(5, -.8, 0, .05); S(6, -.8); S(3, -.95, 0, -.4); S(4, -.75); } else { S(5, -.62, 0, -.16); S(6, -.95); } }
        if (kt >= 0) { const k = kt < .35 ? kt / .35 : 1 - (kt - .35) / .65, e = sin(k * PI / 2); S(9, lerp(.3, -1.75, e), 0, -.05); S(10, lerp(1.6, .05, e)); lean = -.32 * e; S(3, .5 * e, 0, .9); S(5, -.6 * e, 0, -.8); K = 700; D = 34; }
        if (this.rollT > t) { const k = 1 - (this.rollT - t) / .5; this.lean = lean = k * PI * 2; down = .62; S(7, -1.9); S(8, 2.1); S(9, -1.9); S(10, 2.1); S(3, -1.2); S(4, -1.6); S(5, -1.2); S(6, -1.6); S(2, .8); S(1, .5); }
        if (this.swing > 0 && w !== undefined) {
          if (!(this.stopT > t)) this.swing = Math.max(0, this.swing - dt * (this.swSp || 3.4)); const k = 1 - this.swing, m = this.swM, o = swing(k, m, pit, w && w.hold === 'two'); if (m === 3) this.spin = spin = ease(.08, .9, k) * PI * 2;
          this.ang[4] = lerp(this.ang[4], o.tw, .55); this.av[4] = 0; g[4] = o.tw; g[3] += o.ln * (m === 0 ? lerp(-.22, .42, out(.2, .5, k)) : .12); if (!w || !w.hold || w.hold !== 'two') S(3, -.5 - o.tw * .7, 0, .35), S(4, -1.1); if (this.ground && h < 3 && !this.stance && m !== 4) { const z = o.ln * out(.1, .45, k); S(7, -.62 * z, 0, .08); S(8, .5 * z); S(9, .42 * z, 0, -.1); S(10, .25 * z); K = 420; D = 30; }
        }
      }
      // limbs lag behind acceleration
      const ax = dt ? clamp((v.x - this.lastV.x) / dt, -160, 160) : 0, az = dt ? clamp((v.z - this.lastV.z) / dt, -160, 160) : 0, af = (ax * fs + az * fc) * .16, as = (ax * fc - az * fs) * .16; this.lastV.copy(v); const n = dt > .02 ? 3 : 2, h2 = Math.min(dt, .05) / n;
      for (let s = 0; s < n; s++) for (let i = 3; i < 33; i++) { const x = i % 3, kick = i > 8 ? (x === 0 ? af : x === 2 ? -as : 0) : 0; this.av[i] += ((g[i] - this.ang[i]) * K - this.av[i] * D + kick) * h2; this.ang[i] = clamp(this.ang[i] + this.av[i] * h2, -4, 4); }
      if (!(this.rollT > t) && abs(lean) <= 2) { if (abs(this.lean) > 3) this.lean = 0; this.lean = lerp(this.lean, lean, 1 - Math.exp(-11 * dt)); } this.roll = lerp(this.roll, roll, 1 - Math.exp(-8 * dt)); this.bob = bob; this.spin = this.emote || this.swM === 3 && this.swing > 0 ? spin : 0;
      // keep the lower foot on the floor, whatever the legs do
      const L = this.lean, q = this.ang, reach = (a, b, s) => { const k = L + q[a * 3], th = k + q[b * 3], y = -HY * cos(L) + TH * cos(k) * cos(q[a * 3 + 2]) + SN * cos(th); this.side.setComponent(s, y); this.feet[s] = th; return y; }, ra = reach(7, 8, 0), rb = reach(9, 10, 1), top = Math.max(ra, rb); let sole = .11;
      for (let s = 0; s < 2; s++) { const c = clamp((top - this.side.getComponent(s)) / .22, 0, 1), th = this.feet[s]; this.feet[s] = this.ground && !down ? th * (.3 * clamp(th * 2, 0, 1) + c * .6) : th * .8 + .3; if (this.ground && c < .02) sole = .11 * cos(this.feet[s]) + .24 * Math.max(0, sin(this.feet[s])) + .07 * Math.max(0, -sin(this.feet[s])); }
      this.rigid = !!down || this.stance === 2; const py = down || (this.ground || this.emote ? clamp(top + sole, .3, 1.5) : 1.28); this.py = lerp(this.py, py, 1 - Math.exp(-(this.ground ? 26 : 9) * dt)); this.stepY = lerp(this.stepY || 0, 0, 1 - Math.exp(-13 * dt)); this.fk(); this.hold(dt);
      if (this.blend > 0) { this.blend = Math.max(0, this.blend - dt * 2.8); const k = this.blend * this.blend * (3 - 2 * this.blend); for (let i = 0; i < 11; i++) { this.wp[i].lerp(this.op[i], k); this.wq[i].slerp(this.oq[i], k); } }
    }
    strideSound(s, h) { const k = s > 0; if (k !== this.foot) { this.foot = k; if (h > 3.4) { G.snd.play('step', this.pos, this.stance ? .12 : h > 7 ? .55 : .35); if (h > 6.5 && this.pos.y < .1) G.fx.dust(this.pos, 2, .3); } } }
    fk() {
      this.wq[0].setFromEuler(e1.set(this.lean, this.yaw + (this.spin || 0), this.roll, 'YXZ')); this.wp[0].set(this.pos.x, this.pos.y + this.py + (this.bob || 0) + clamp(this.stepY || 0, -.5, .5), this.pos.z);
      for (let i = 1; i < 11; i++) { const p = this.J[i], a = i * 3; this.wq[i].copy(this.wq[p.p]).multiply(q1.setFromEuler(e1.set(this.ang[a], this.ang[a + 1], this.ang[a + 2], 'XYZ'))); this.wp[i].copy(p.jv).applyQuaternion(this.wq[p.p]).add(this.wp[p.p]).add(a1.copy(p.ov).applyQuaternion(this.wq[i])); }
    }
    // puts the weapon in the hands and the hands on the weapon
    hold(dt) {
      const w = this.weapon, t = G.time, P = this.hp3, Q = this.hq, wq = this.wq, wp = this.wp; this.handQ[0] = this.handQ[1] = null; if (this.holding || this.emote || this.dead) return; const sw = this.swing > 0 && !(this.rollT > t);
      if (!w) { if (sw) { const o = swing(1 - this.swing, 2, this.pitch, 0), l = this.combo & 1; if (l) o.g.x *= -1; this.toWorld(o.g, P); reachFor(this, l ? 3 : 5, P, o.w, l ? .7 : -.7, -.6, -.3); this.fist = l ? 0 : 1; } return; }
      const S = w.size * 1.12, two = w.hold === 'two'; a1.set(.02, -.27, .02).applyQuaternion(wq[6]).add(wp[6]);
      if (isGun(w)) { const rd = this.firing > t - 1.6 || this.aim; q1.setFromEuler(e1.set(-this.pitch * (rd ? 1 : .3) - this.recoil * .3 + (rd ? 0 : .25), this.yaw + (rd ? 0 : -.1), 0, 'YXZ')); Q.slerp(q1, dt ? .5 : 1); P.copy(a1).addScaledVector(a2.set(0, 0, 1).applyQuaternion(Q), -.07 * this.recoil); if (two && !(this.kickT > t) && !sw) { a2.set(.02, -.03, .34 * Math.min(S, 1.2)).applyQuaternion(Q).add(P); reachFor(this, 3, a2, 1, .75, -.8, -.1); } return; }
      q1.copy(wq[6]).multiply(q2.setFromAxisAngle(XA, w.hold === 'throw' ? 0 : -.35)); if (w.cls === 'Melee' && !['chainsaw', 'drill', 'gloves'].includes(w.arch.k)) q1.multiply(q2.setFromAxisAngle(ZA, PI)); P.copy(a1); Q.copy(q1);
      if (sw) {
        const k1 = 1 - this.swing, o = swing(k1, this.swM, this.pitch, two); this.toWorld(o.g, a2); P.lerp(a2, o.w); this.faceDir(o, q2); Q.slerp(q2, o.w);
        // the shine: a few points between this frame and the last one
        if (w.cls === 'Melee' && this.swM !== 2 && this.swM !== 4 && dt) { const k0 = Math.max(.18, this.lastK ?? k1); if (k1 > .2 && k1 < .72) for (let i = 1; i <= 4; i++) { const kk = lerp(k0, k1, i / 4); if (kk < .2) continue; swing(kk, this.swM, this.pitch, two); const b = this.toWorld(SW.g, V()); this.faceDir(SW, q2); const L = this.len(w) * S; this.trail.push({ b: b.clone().add(b1.set(0, 0, L * .35).applyQuaternion(q2)), p: b.add(b1.set(0, 0, L).applyQuaternion(q2)), t: t - dt * (1 - i / 4), n: !this.trail.length }); } this.lastK = k1; swing(k1, this.swM, this.pitch, two); }
        reachFor(this, 5, b4.copy(P), o.w, -.75, -.7, -.35);
      } else this.lastK = undefined;
      if (two && w.hold !== 'throw') { a2.set(0, 0, w.arch.k === 'chainsaw' || w.arch.k === 'drill' ? .22 * S : -.2 * S).applyQuaternion(Q).add(P); reachFor(this, 3, a2, 1, .75, -.8, -.2); }
      // fists close around the handle
      for (const s of two ? [1, 0] : [1]) { const f = wq[s ? 6 : 4]; bz.set(0, 0, 1).applyQuaternion(Q); by.set(0, 1, 0).applyQuaternion(f); by.addScaledVector(bz, -by.dot(bz)); if (by.lengthSq() < .04) continue; by.normalize(); bx.crossVectors(by, bz); this.handQ[s] = (this.hqs ||= [new THREE.Quaternion(), new THREE.Quaternion()])[s].setFromRotationMatrix(m4.makeBasis(bx, by, bz)); }
    }
    len(w) { return w.reach ||= (() => { const g = A.weaponGeo(w); g.computeBoundingBox(); return g.boundingBox.max.z; })(); }
    toWorld(v, o) { const a = this.yaw + (this.spin || 0), s = sin(a), c = cos(a); return o.set(this.pos.x + v.x * c + v.z * s, this.wp[1].y - 1.8 + v.y, this.pos.z - v.x * s + v.z * c).add(b3.set(this.wp[1].x - this.pos.x, 0, this.wp[1].z - this.pos.z).multiplyScalar(.8)); }
    faceDir(o, q) { bz.copy(o.d); by.copy(o.e).addScaledVector(bz, -o.e.dot(bz)).normalize(); bx.crossVectors(by, bz); return q.setFromRotationMatrix(m4.makeBasis(bx, by, bz)).premultiply(q3.setFromAxisAngle(YA, this.yaw + (this.spin || 0))); }
    // where shots come out
    muzzle(d, out = V()) { if (this.rag) return out.copy(this.wp[6]); const w = this.weapon, l = w && w.cls !== 'Melee' && w.hold !== 'throw' ? .55 : .25; return out.copy(this.wp[6]).addScaledVector(a1.set(0, -.27, 0).applyQuaternion(this.wq[6]), 1).addScaledVector(d, l).addScaledVector(a1.set(0, 1, 0), .05); }

    draw(first) {
      const t = G.time, inv = this.cloak > t, mine = this === G.me, c = col.copy(this.col), w0 = this.weapon; let ti = null; if (this.fx.freeze > t) { c.lerp(ICE, .6); ti = dark.set(0x2a5f80).multiplyScalar(.5); } else if (this.fx.slow > t) c.lerp(ICE, .35); if (this.fx.burn > t) { c.lerp(CHAR, .35 + sin(t * 20) * .15); ti = dark.set(0xff5a10).multiplyScalar(.18 + sin(t * 20) * .08); } if (this.fx.poison > t) { c.lerp(TOX, .35); ti = dark.set(0x4f9010).multiplyScalar(.15); } if (this.hitT > t) ti = dark.set(0xff3a20).multiplyScalar((this.hitT - t) * 2.2);
      if ((!inv || mine) && used < MAXA) {
        const row = used++, gr = !w0 && this.swing > 0 ? 1 : w0 && !this.emote && !this.rag ? 1 : this.holding ? .6 : h01(this.vel) * .35, d = G.cam.position.distanceToSquared(this.pos), hi = first || d < (G.R.q > 1 ? 130 : G.R.q ? 80 : 30), bl = this.dead || this.fx.sleep > t ? 1 : t % 3.4 < .13 + this.blink * .02 ? 1 : 0;
        this.grip[1] = lerp(this.grip[1], gr, .3); this.grip[0] = lerp(this.grip[0], w0 && w0.hold === 'two' ? gr * .85 : this.holding ? .6 : h01(this.vel) * .35, .3); q2.setFromAxisAngle(YA, this.yaw + (this.spin || 0)); putBody(row, this.wp, this.wq, this.grip, this.rag ? null : this.rigid ? (this.stance === 2 ? 0 : null) : this.feet, q2, this.faceD, c, bl, [first ? 1 : 0, inv ? 1 : 0], ti, this.rag ? null : this.handQ, this.blk);
        const q = hi ? 'hi' : 'lo'; if (this.blk) addRow('hi', 'block', row); else if (addRow(q, 'body', row), !inv && !first && this.faceD.cut !== 'bald') addRow(q, A.under(this), row);
      }
      for (const h of this.hats) { h.m.visible = !inv && !first; h.m.matrix.compose(a1.copy(h.f.o).applyQuaternion(this.wq[h.part]).add(this.wp[h.part]), this.wq[h.part], h.f.s); h.m.matrixWorldNeedsUpdate = true; }
      ribbon(this, t); const w = this.weapon, H = this.held; H.visible = !!w && !inv && !this.dead && !(this.holding) && !(this.emote) && !(w.hold === 'throw' && this.cd[0] > t + .15 && w.arch.k !== 'medkit'); if (H.visible) {
        if (this.heldG !== w.id) { this.heldG = w.id; H.geometry = A.weaponGeo(w); } if (this.rag) { this.hp3.set(.02, -.27, .02).applyQuaternion(this.wq[6]).add(this.wp[6]); this.hq.copy(this.wq[6]).multiply(q2.setFromAxisAngle(XA, isGun(w) ? 1.2 : -.35)); }
        H.matrix.compose(this.hp3, this.hq, a2.setScalar(w.size * 1.12)); H.matrixWorldNeedsUpdate = true;
      }
      for (const k of ['burn', 'freeze', 'slow', 'poison', 'shock', 'dizzy', 'lift']) if (this.fx[k] > t && Math.random() < .35) G.fx.status(this.rag ? this.wp[0] : this.pos, k); if (this.rag && this.ragT > t + .5 && !this.dead && Math.random() < .15) G.fx.status(a2.set(this.wp[2].x, this.wp[2].y - 1.8, this.wp[2].z), 'dizzy');
      if (this.bubble > t || this.prot > t) { const p = this.center(a2), r = 1.15; for (let i = 0; i < 2; i++) { const u = G.rand(-1, 1), f = G.rand(6.28), s = Math.sqrt(1 - u * u); G.fx.p(p.x + s * cos(f) * r, p.y + u * r, p.z + s * sin(f) * r, 0, .2, 0, .4, .12, .05, 0x8fe4ff, .8, 1, 0); } } if (inv && Math.random() < .12) G.fx.p(this.pos.x + G.rand(-.2, .2), this.pos.y + G.rand(1.7), this.pos.z + G.rand(-.2, .2), 0, .2, 0, .5, .05, .01, 0xbfe8ff, .5, 1, 0);
      // name tag: hidden for sneaking, hidden or far away people
      const T = this.tag, dx = this.pos.distanceTo(G.cam.position); T.visible = !mine && !this.dead && !inv && !(this.sim ? this.visible() < .36 : this.hidden) && dx < 55; if (T.visible) { if (abs(this.hp - this.tagHp) > 1 || this.tagN !== this.name) { this.tagHp = this.hp; this.tagN = this.name; tagTex(this, T.material.map.image); T.material.map.needsUpdate = true; } const s = clamp(dx * .11, 1.15, 4.2); T.scale.set(s, s * .281, 1); T.position.set(this.wp[2].x, this.wp[2].y + .5 + (this.look.head ? .35 : 0) + s * .12, this.wp[2].z); T.material.opacity = clamp((55 - dx) / 12, 0, 1); }
    }
  }
  G.Actor = Actor;
  const h01 = v => clamp(Math.hypot(v.x, v.z) / 8, 0, 1);
  A.begin = () => { used = 0; tN = 0; for (const l of lay) l.n = 0; }; A.end = () => { for (const l of lay) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; l.r.needsUpdate = true; } const g = tMesh.geometry; g.setDrawRange(0, tN * 6); tMesh.visible = tN > 0; if (tN) { g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; } };
  // how the hats (drawn for another head) sit on this one: size and place relative to the head or chest
  const FIT = { head: [.68, .68, .8, 0, -.03, -.03], face: [.56, .6, .66, 0, -.012, .0], neck: [.62, .62, .66, 0, .47, -.02], back: [1.05, 1.05, 1.05, 0, .02, 0],
    knight: [.68, .86, .8, 0, .01, -.02], robot: [.68, .9, .8, 0, .01, -.02], astro: [.8, .85, .9, 0, .02, -.02], party: [.75, .75, .75, 0, .02, -.03], horns: [.62, .7, .7, 0, .015, -.02], traffic: [.75, .7, .8, 0, .015, -.03], ushanka: [.64, .72, .78, 0, -.03, -.03], mohawk: [.7, .75, .85, 0, -.05, -.02], scarf: [.78, .95, .88, 0, .49, -.01], chain: [.85, .9, .95, 0, .49, -.02], bowtie: [.7, .7, .66, 0, .4, .035], bandana: [.6, .62, .7, 0, -.01, -.005], beard: [.56, .6, .66, 0, -.022, .0] }, HIDE = { mohawk: 'bald', knight: 'bald', astro: 'bald', robot: 'bald' };
  const BHS = V(1.44, 1.44, 1.44), BBS = V(1.29, 1.26, 1.31), HO = V(0, .05, 0), ZO = V(); A.bfit = s => ({ s: s === 'back' ? BBS : BHS, o: s === 'back' ? ZO : HO });
  A.FIT = FIT; A.fit = (k, s) => { const f = FIT[k] || FIT[s]; return { s: V(f[0], f[1], f[2]), o: V(f[3], f[4], f[5]) }; };
  // big hair does not fit under a hat
  A.under = a => { const h = a.look.head?.[0], c = a.faceD.cut; return HIDE[h] || (h && !['halo', 'horns', 'bunny', 'headset', 'flower'].includes(h) && c === 'curly' ? 'short' : c); };
  // a still person for the menu: uses the spare last row
  A.statue = (color, look) => {
    const g = new THREE.Group(), id = new THREE.Quaternion(), blk = !look.body, J = blk ? PB : PARTS, P = [V(0, 1.4, 0)], Q = J.map((p, i) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...({ 3: [.05, 0, .14], 4: [-.3, 0, 0], 5: [.05, 0, -.14], 6: [-.3, 0, 0], 7: [-.03, 0, .06], 8: [.05, 0, 0], 9: [-.03, 0, -.06], 10: [.05, 0, 0] }[i] || [0, 0, 0])))); const W2 = []; J.forEach((p, i) => { if (!i) { W2[0] = id; return; } W2[i] = W2[p.p].clone().multiply(Q[i]); P[i] = p.jv.clone().applyQuaternion(W2[p.p]).add(P[p.p]).add(p.ov.clone().applyQuaternion(W2[i])); });
    const f = A.face(look, G.game?.profile?.name), a = { look, faceD: f }; putBody(ROWS - 1, P, W2, [0, 0], [0, 0], id, f, new THREE.Color(color), 0, [0, 0], null, null, blk); const box = new THREE.Box3(V(-.5, 0, -.3), V(.5, 2.62, .3));
    for (const k of blk ? ['block'] : ['body', A.under(a)]) { const l = lay.find(l => l.q === 'hi' && l.k === k); if (!l) continue; const h = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal', 'aB', 'aK']) h.setAttribute(n, l.g.attributes[n]); h.setIndex(l.g.index); h.setAttribute('iRow', new THREE.InstancedBufferAttribute(new Float32Array([ROWS - 1]), 1)); h.instanceCount = 1; h.boundingBox = box; h.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.add(new THREE.Mesh(h, mat)); }
    for (const s in look) { const l = look[s]; if (!Array.isArray(l) || !G.HATS[l[0]]) continue; const m = new THREE.Mesh(M.build(blk && G.HATS[l[0]].bparts || G.HATS[l[0]].parts, l[1] ?? G.HATS[l[0]].color), G.R.prop), i = blk ? (s === 'back' ? 1 : 2) : s === 'back' || s === 'neck' ? 1 : 2, t = blk ? A.bfit(s) : A.fit(l[0], s); m.position.copy(P[i]).add(t.o); m.scale.copy(t.s); g.add(m); } return g;
  };
})();
