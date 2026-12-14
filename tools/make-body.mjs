// Sculpts the character and writes js/body.js. Run: node tools/make-body.mjs
// Everything is described as distance fields for a person of 1.8 m (y up, facing +z, +x is their left), turned into
// meshes, given bones and baked shade, and scaled to the size used in the game.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path'; import { fileURLToPath } from 'url';
const SCALE = 2.5 / 1.8, { hypot, min, max, abs, sin, cos, sqrt, atan2, PI } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; }, smax = (a, b, k) => -smin(-a, -b, k);
const cap = (x, y, z, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); return hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - lerp(ra, rb, t); };
const ell = (x, y, z, c, r) => { x -= c[0]; y -= c[1]; z -= c[2]; const k0 = hypot(x / r[0], y / r[1], z / r[2]), k1 = hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2])); return k1 < 1e-9 ? -min(...r) : k0 * (k0 - 1) / k1; };
const box = (x, y, z, c, h, r) => { const a = abs(x - c[0]) - h[0] + r, b = abs(y - c[1]) - h[1] + r, d = abs(z - c[2]) - h[2] + r; return hypot(max(a, 0), max(b, 0), max(d, 0)) + min(max(a, b, d), 0) - r; };
const prof = (P, y) => { if (y <= P[0][0]) return P[0]; for (let i = 1; i < P.length; i++) if (y <= P[i][0]) { const a = P[i - 1], b = P[i], t = ss(0, 1, (y - a[0]) / (b[0] - a[0])) * .5 + (y - a[0]) / (b[0] - a[0]) * .5; return a.map((v, k) => lerp(v, b[k], t)); } return P.at(-1); };
const loft = (P, x, y, z, e = 2.4) => { const [, rx, rz, cz] = prof(P, y), q = (abs(x / rx) ** e + abs((z - cz) / rz) ** e) ** (1 / e), d = (q - 1) * min(rx, rz) * .95; return max(d, P[0][0] - y, y - P.at(-1)[0]); };
const H3 = (a, b, c) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647 - 58); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - a), v = f(y - b), w = f(z - c), g = (i, j) => lerp(H3(a, b + i, c + j), H3(a + 1, b + i, c + j), u); return lerp(lerp(g(0, 0), g(1, 0), v), lerp(g(0, 1), g(1, 1), v), w) * 2 - 1; };

// ---------- skeleton in its sculpting pose: arms out to the side, legs a little apart ----------
const ARM = .6, LEG = .07, SH = [.18, 1.49, -.007], HIP = [.09, .94, 0];
const aD = [sin(ARM), -cos(ARM)], lD = [sin(LEG), -cos(LEG)], at = (o, d, s, z = 0) => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + z];
const EL = at(SH, aD, .306), WR = at(SH, aD, .565), KN = at(HIP, lD, .432), AN = at(HIP, lD, .86);
const arm = (x, y, z) => { const dx = x - SH[0], dy = y - SH[1]; return [dx * aD[0] + dy * aD[1], dx * -aD[1] + dy * aD[0], z - SH[2]]; }; // along, outwards, forwards
const leg = (x, y, z) => { const dx = x - HIP[0], dy = y - HIP[1]; return [dx * lD[0] + dy * lD[1], dx * -lD[1] + dy * lD[0], z]; };
// bones: 0 pelvis 1 chest 2 head 3,4 left arm 5,6 right arm 7,8 left leg 9,10 right leg 11,12 hands 13,14 feet 15,16 fingers L 17,18 fingers R
const J = { palm: .095, pip: .137 };

// ---------- cloth ----------
const fold = (s, a, b, f, amp) => { const w = noise(a * 9, b * 9, s * 7) * .6, n = noise(a * 5 + 3, b * 5, s * f + w), m = noise(a * 11, b * 11 + 5, s * f * 1.9 + w * 2); return (-abs(n) * 1.5 + .5 + m * .45) * amp; };
const TORSO = [[.885, .162, .112, 0], [.9, .172, .121, 0], [.935, .175, .125, 0], [.965, .188, .137, .002], [1.05, .172, .124, .004], [1.12, .165, .118, .005], [1.22, .175, .126, .008], [1.32, .19, .134, .006], [1.4, .192, .13, 0], [1.46, .172, .112, -.01], [1.5, .13, .088, -.016], [1.535, .088, .074, -.016], [1.555, .07, .066, -.014]];
const jacket = (X, y, z) => {
  const x = abs(X); let d = loft(TORSO, X, y, z) + fold(y, X, z, 24, .0045) * ss(1.5, 1.3, y) * (1 + 1.2 * ss(1.12, .97, y)) * ss(.93, .955, y);
  d = smin(d, cap(x, y, z, [.05, 1.522, -.014], [.165, 1.482, -.01], .046, .06), .05); d = smin(d, ell(x, y, z, [.085, 1.385, .07], [.085, .07, .055]), .05); d = smin(d, ell(x, y, z, [.09, 1.4, -.075], [.08, .1, .055]), .05);
  const [s, u, v] = arm(x, y, z), el = Math.exp(-(((s - .3) / .075) ** 2)), wr = ss(.47, .52, s); const rr = prof([[-.05, .062], [.04, .0655], [.14, .0605], [.28, .0545], [.34, .054], [.46, .046], [.515, .0455], [.53, .037], [.56, .0365]], s)[1];
  let a = cap(s, u, v, [0, 0, 0], [.548, 0, 0], rr, rr) + fold(s, u, v, 30, .0035 + el * .006 + wr * .004) * ss(.535, .51, s) * ss(-.02, .08, s); a = max(a, s - .556); d = smin(d, a, .045);
  // hood lying on the back, and the collar around the neck
  let h = ell(X, y, z, [0, 1.505 - abs(X) * .1, -.105], [.105, .062, .05]) + noise(X * 22, y * 26, z * 22) * .005; h = smax(h, -ell(X, y, z, [0, 1.565, -.085], [.06, .05, .035]), .02);
  const ph = atan2(X, z + .016), tilt = cos(ph), rd = hypot(X, (z + .016) * .98), col = hypot(max(0, abs(y - (1.552 - tilt * .026)) - .014), rd - (.073 + .008 * -tilt)) - .0125; d = smin(d, h, .025); d = smin(d, col + noise(X * 30, y * 30, z * 30) * .002, .014);
  d = smax(d, -cap(X, y, z, [0, 1.5, .005], [0, 1.7, -.012], .052, .066), .008);                         // neck hole
  if (z > 0) { const w = .15 - (y - .985) * .35, p = max(abs(X) - w, abs(y - 1.045) - .062); d -= .0055 * ss(.006, -.004, p); d += .003 * ss(.006, .0015, abs(X)) * ss(1.5, 1.48, y); }   // pocket, zip
  return d;
};
const trousers = (X, y, z) => {
  const x = abs(X); let d = loft([[.8, .12, .1, 0], [.86, .16, .112, 0], [.92, .166, .112, 0], [.98, .158, .106, .002], [1.03, .15, .1, .003]], X, y, z) ; d = smin(d, ell(x, y, z, [.07, .905, -.06], [.075, .082, .066]), .05);
  const [s, u, v] = leg(x, y, z), kn = Math.exp(-(((s - .43) / .07) ** 2)), an = Math.exp(-(((s - .8) / .06) ** 2)), P = prof([[0, .093, .1, 0], [.12, .09, .096, .004], [.3, .075, .081, .004], [.42, .067, .072, .006], [.52, .064, .071, -.006], [.6, .064, .072, -.01], [.75, .058, .063, -.004], [.82, .058, .064, 0], [.845, .052, .058, 0]], s);
  let l = (hypot(u / P[1], (v - P[3]) / P[2]) - 1) * P[1] * .95; l = max(l, -.06 - s, s - .845) + fold(s, u, v, 22, .003 + kn * .006 + an * .008 + .004 * Math.exp(-(((s - .05) / .05) ** 2))) * ss(.845, .82, s);
  l = smin(l, box(s, u, v, [.27, P[1] + .002, 0], [.07, .013, .052], .008), .008); l = smin(l, box(s, u, v, [.205, P[1] + .006, 0], [.016, .013, .055], .006), .004); // cargo pocket and flap
  return smin(d, l, .03);
};
// ---------- shoes: local to the ankle ----------
const foot = (x, y, z) => [x - AN[0], y, z];
const sole = (X, Y, Z) => { const [x, y, z] = foot(abs(X), Y, Z), t = (z + .075) / .29, w = prof([[0, .03], [.12, .037], [.35, .034], [.7, .05], [.88, .044], [1, .022]], t)[1], lift = ss(.75, 1.05, t) * .014, d = max(abs(x - .004 * sin(t * 3)) - w, -z - .078, z - .214); return smax(d, abs(y - .016 - lift) - .0155, .006); };
const upper = (X, Y, Z) => {
  const [x, y, z] = foot(abs(X), Y, Z); let d = cap(x, y, z, [0, .052, -.028], [0, .05, .03], .041, .041); d = smin(d, cap(x, y, z, [0, .075, .03], [.002, .04, .15], .04, .037), .03); d = smin(d, ell(x, y, z, [.003, .032, .15], [.045, .032, .06]), .02); d = smin(d, cap(x, y, z, [0, .06, -.02], [0, .115, -.008], .04, .043), .03);
  d = smin(d, cap(x, y, z, [0, .1, .035], [0, .128, .03], .02, .016), .015); d = smax(d, -cap(x, y, z, [0, .118, -.002], [0, .2, 0], .034, .04), .008); return smax(d, .014 - y, .004);
};
const laces = (X, Y, Z) => { const [x, y, z] = foot(abs(X), Y, Z); let d = 9; for (let i = 0; i < 5; i++) { const q = i / 4, zc = lerp(.052, .118, q), yc = lerp(.108, .077, q); d = min(d, cap(x, y, z, [-.021, yc - .009, zc - .004], [0, yc, zc], .0034, .0034), cap(x, y, z, [.021, yc - .009, zc - .004], [0, yc, zc], .0034, .0034)); } return d; };
// ---------- hands: s along the arm from the wrist, t towards the thumb (+z), n to the palm side ----------
const hand = (X, Y, Z) => {
  const [a, u, v] = arm(abs(X), Y, Z), s = a - .565, n = -u, t = v; let d = cap(s, t, n, [-.05, 0, 0], [.01, 0, 0], .027, .026); d = min(d, 9);
  let p = box(s, t, n, [.05, .001, 0], [.05, .04 - .004 * ss(.06, 0, s) * 2, .0155], .0145); p = smin(p, ell(s, t, n, [.035, .026, .009], [.032, .017, .015]), .012); p = smin(p, ell(s, t, n, [.04, -.024, .008], [.035, .013, .012]), .01); d = smin(d, p, .03);
  const F = [[.0315, .071, .0092, .05], [.0105, .079, .0095, .015], [-.0105, .073, .0092, -.02], [-.031, .058, .0082, -.07]];
  for (const [t0, L, r, sp] of F) { const b = [.088, t0, 0], m = [.137, t0 + sp * .049, .002], e = [.092 + L, t0 + sp * L, .007]; let f = smin(cap(s, t, n, b, m, r * 1.04, r * .94), cap(s, t, n, m, e, r * .95, r * .78), .004); f = smin(f, ell(s, t, n, [.096, t0, -.005], [.011, .009, .009]), .006); d = smin(d, f, .0055); }
  let th = cap(s, t, n, [.018, .03, .006], [.052, .056, .012], .0145, .0115); th = smin(th, cap(s, t, n, [.052, .056, .012], [.088, .067, .014], .0112, .0088), .004); return smin(d, th, .012);
};
// ---------- head ----------
const EYE = [.0315, 1.687, .0684], ER = .0123;
const skull = (X, y, z) => { const x = abs(X); let d = ell(X, y, z, [0, 1.716, -.013], [.0745, .0865, .095]); d = smin(d, ell(X, y, z, [0, 1.66, .02], [.0615, .08, .068]), .035); d = smin(d, ell(X, y, z, [0, 1.6, .03], [.042, .034, .05]), .035); return x * 0 + d; };
const headF = (X, y, z) => {
  const x = abs(X); let d = skull(X, y, z);
  d = smin(d, cap(x, y, z, [.051, 1.632, .0], [.018, 1.587, .064], .0125, .0135), .03); d = smin(d, ell(X, y, z, [0, 1.585, .072], [.021, .0165, .016]), .02);          // jaw, chin
  d = smin(d, ell(x, y, z, [.045, 1.668, .056], [.021, .015, .02]), .035); d = smin(d, cap(x, y, z, [.012, 1.7045, .0815], [.045, 1.7055, .064], .0085, .0095), .026); // cheekbone, brow
  d = smax(d, -ell(x, y, z, [.0318, 1.687, .0965], [.0172, .0125, .0165]), .018);                                                                                // eye socket
  d = smin(d, cap(X, y, z, [0, 1.699, .0855], [0, 1.6585, .1015], .0066, .0088), .016); d = smin(d, ell(X, y, z, [0, 1.6555, .1035], [.0098, .0086, .0098]), .008); d = smin(d, ell(x, y, z, [.0112, 1.6525, .0945], [.0066, .0062, .0092]), .0065);
  d = smax(d, -ell(x, y, z, [.0058, 1.6465, .0995], [.0032, .0026, .0045]), .003);                                                                                // nose
  d = smin(d, ell(X, y, z, [0, 1.624, .073], [.033, .023, .0215]), .02); d = smin(d, cap(x, y, z, [.0035, 1.6256, .0935], [.0235, 1.6206, .0822], .0052, .0022), .0045); d = smin(d, cap(x, y, z, [0, 1.614, .092], [.021, 1.6183, .082], .0066, .0026), .0055);
  d = smax(d, -cap(x, y, z, [0, 1.6201, .0985], [.0235, 1.6196, .0835], .0017, .0012), .0025); d += .0016 * Math.exp(-(((X) / .0035) ** 2)) * ss(1.627, 1.631, y) * ss(1.642, 1.638, y) * ss(.07, .09, z);
  d = smax(d, .0 - 9, .01); const ex = x - .0735, ez = z + .012, ey = y - 1.68, rx = ex, rz = ez * .95 + ey * .2, ry = ey * .98; let e = ell(rx, ry, rz, [.002, 0, 0], [.0075, .0305, .0185]); e = smax(e, -ell(rx, ry, rz, [.0095, .002, .003], [.0068, .0225, .0118]), .004); d = smin(d, e, .005);
  let n = cap(X, y, z, [0, 1.48, -.028], [0, 1.65, -.02], .059, .0555); n = smin(n, cap(x, y, z, [.054, 1.645, -.022], [.014, 1.515, .022], .0105, .0115), .02); n = smin(n, ell(X, y, z, [0, 1.568, .032], [.011, .012, .0105]), .016); n = smin(n, cap(x, y, z, [.03, 1.62, -.06], [.07, 1.5, -.04], .02, .03), .03);
  return smin(d, n, .022);
};
const browF = (X, y, z) => { const x = abs(X), c = smin(cap(x, y, z, [.0145, 1.7055, .0935], [.031, 1.7105, .09], .0042, .0046), cap(x, y, z, [.031, 1.7105, .09], [.0475, 1.7045, .076], .0046, .0022), .002), h = headF(X, y, z); return smax(max(c * .9, h - .0022 - noise(X * 400, y * 260, z * 100) * .0006), -h - .003, .001); };
const lidDir = (a, e) => [sin(a) * cos(e), sin(e), cos(a) * cos(e)];
// hair: a shell over the head, cut off at a hairline that depends on the direction
const LINE = [[0, 1.757], [.5, 1.754], [.85, 1.738], [1.1, 1.715], [1.28, 1.678], [1.47, 1.672], [1.58, 1.716], [1.85, 1.712], [2.0, 1.655], [2.3, 1.622], [PI, 1.612]];
const line = (x, z) => prof(LINE, atan2(abs(x), z + .004))[1];
const sdHead = (x, y, z) => smin(skull(x, y, z), cap(x, y, z, [0, 1.5, -.028], [0, 1.65, -.02], .057, .055), .03);
const strand = (x, y, z, f) => noise(atan2(x, z + .02) * f, y * 22, 3) * .6 + noise(atan2(x, z + .02) * f * 2.3, y * 40, 9) * .4;
const hairShort = (x, y, z) => { const top = ss(1.71, 1.79, y), l = line(x, z), th = lerp(.0055, .0185, top) + .004 * strand(x, y, z, 9) * (.4 + top) + .004 * top * noise(x * 60 + z * 30, 4, z * 34); let d = sdHead(x, y, z) - th * ss(-.004, .012, y - l); d = smin(d, cap(x, y, z, [-.035, 1.79, .05], [.04, 1.782, .055], .0135, .011) + .004 * strand(x, y, z, 12), .016); return max(d, (l - y) * .6); };
const hairTied = (x, y, z) => { const l = line(x, z), th = .009 + .0022 * strand(x, y, z, 12); let d = max(sdHead(x, y, z) - th * ss(-.004, .012, y - l), (l - y) * .6); let t = cap(x, y, z, [0, 1.735, -.1], [0, 1.735, -.132], .014, .02); t = smin(t, cap(x, y, z, [0, 1.735, -.13], [.004, 1.62, -.152], .023, .027), .02); t = smin(t, cap(x, y, z, [.004, 1.62, -.152], [.006, 1.5, -.142], .027, .006), .02); return smin(d, t + .004 * noise(x * 90, y * 14, z * 90), .012); };
const hairLong = (x, y, z) => { const a = atan2(abs(x), z + .004), l = a > 1.05 ? lerp(line(x, z), 1.46, ss(1.05, 1.3, a)) : line(x, z), n = .0045 * noise(atan2(x, z + .02) * 11, y * 9, 1) + .003 * noise(atan2(x, z + .02) * 24, y * 16, 5), top = ss(1.7, 1.79, y); let d = sdHead(x, y, z) - (.013 + top * .007) * ss(-.004, .014, y - line(x, z)); const r = prof([[1.44, .09, .05], [1.5, .098, .07], [1.6, .092, .083], [1.7, .088, .098], [1.76, .075, .085]], y), w = (hypot(x / r[1], (z + .018) / r[2]) - 1) * .075; let s = max(w, y - 1.765, 1.452 + abs(x) * .12 - y); s = smax(s, -(w + .03), .01); s = max(s, z - .03 + ss(1.76, 1.6, y) * .02 - max(0, abs(x) - .07) * .5); d = smin(d, s, .02) + n; d = max(d, (l - y) * .6); return smax(d, -(headF(x, y, z) + .004), .004); };
const hairCurly = (x, y, z) => { const b = .010 * noise(x * 58, y * 58, z * 58) + .006 * noise(x * 115, y * 115, z * 115); let d = ell(x, y, z, [0, 1.738, -.026], [.108, .104, .116]) + b; d = smax(d, -ell(x, y, z, [0, 1.66, .105], [.084, .09, .085]) + b * .5, .012); return max(d, 1.625 + ss(-.03, .05, z) * .06 - y); };

const all = (x, y, z) => min(jacket(x, y, z), trousers(x, y, z), headF(x, y, z), upper(x, y, z), sole(x, y, z), hand(x, y, z));

// ---------- distance field -> mesh (surface nets) ----------
const axis = (a, b, f) => { const r = [a]; while (r.at(-1) < b) r.push(r.at(-1) + (typeof f === 'number' ? f : f(r.at(-1)))); return r; };
const mesh = (F, ax, ay, az, info) => {
  const nx = ax.length, ny = ay.length, nz = az.length, D = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[id(i, j, k)] = F(ax[i], ay[j], az[k]);
  const V = [], I = [], vi = new Int32Array(nx * ny * nz).fill(-1), g = (x, y, z) => { const e = .0012, a = F(x + e, y, z) - F(x - e, y, z), b = F(x, y + e, z) - F(x, y - e, z), c = F(x, y, z + e) - F(x, y, z - e), l = hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, s = [0, 0, 0], m = 0; const d = []; for (let c = 0; c < 8; c++) { d[c] = D[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (d[c] < 0) m |= 1 << c; } if (!m || m === 255) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b || (d[a] < 0) === (d[a | b] < 0)) continue; const t = d[a] / (d[a] - d[a | b]), q = [a & 1, a >> 1 & 1, a >> 2]; q[b >> 1] = t; n++; for (let w = 0; w < 3; w++) s[w] += q[w]; }
    let p = [lerp(ax[i], ax[i + 1], s[0] / n), lerp(ay[j], ay[j + 1], s[1] / n), lerp(az[k], az[k + 1], s[2] / n)]; for (let w = 0; w < 2; w++) { const G = g(...p), f = clamp(F(...p), -.004, .004); p = p.map((v, q) => v - G[q] * f * .8); } vi[id(i, j, k)] = V.length; V.push({ p, n: g(...p) });
  }
  const quad = (a, b, c, d, f) => { const q = [a, b, c, d]; if (q.some(v => v < 0)) return; const A = V[a], B = V[b], C = V[c], E = V[d], l1 = hypot(...A.p.map((v, i) => v - C.p[i])), l2 = hypot(...B.p.map((v, i) => v - E.p[i])); const T = l1 < l2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]; for (const t of T) I.push(...(f ? t : [t[0], t[2], t[1]])); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = D[id(i, j, k)] < 0; if (o !== D[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], o); if (o !== D[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], o); if (o !== D[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], o); }
  for (const v of V) { let o = 0; for (const h of [.006, .016, .035, .07]) o += max(0, h - all(v.p[0] + v.n[0] * h, v.p[1] + v.n[1] * h, v.p[2] + v.n[2] * h)) / h; v.ao = clamp(1 - o * .24, .12, 1); Object.assign(v, { tone: 0, ...info(...v.p, v.n) }); } return { V, I };
};
const join = (...l) => { const o = { V: [], I: [] }; for (const m of l) { const b = o.V.length; o.V.push(...m.V); for (const i of m.I) o.I.push(i + b); } return o; };
// ---------- bones for a point ----------
const two = (a, b, w) => w <= 0 ? [a, a, 0] : w >= 1 ? [b, b, 0] : [a, b, w], L = (x, l) => x >= 0 ? l : l + 2;
const bSpine = y => two(0, 1, ss(1.0, 1.17, y)), bArm = (X, y, z) => { const [s, u] = arm(abs(X), y, z); return s > .2 && u > -.095 ? two(L(X, 3), L(X, 4), ss(.262, .35, s)) : null; };
const bCoat = (X, y, z) => { const x = abs(X), b = bArm(X, y, z); if (b) return b; const [s, u] = arm(x, y, z), w = ss(-.06, .12, s) * ss(-.12, -.045, u); if (w > 0) return two(1, L(X, 3), w); return y < 1.0 ? two(0, L(X, 7), ss(.985, .86, y) * ss(.03, .13, x) * .55) : bSpine(y); };
const bLeg = (X, y, z) => { const x = abs(X), [s] = leg(x, y, z); return s > .25 ? two(L(X, 7), L(X, 8), ss(.375, .49, s)) : two(0, L(X, 7), ss(-.075, .085, s + (z < 0 ? z * .35 : 0)) * ss(-.005, .05, x)); };
const bHead = (X, y, z) => two(1, 2, ss(1.525, 1.615, y - z * .25)), one = b => [b, b, 0];
const bHand = (X, y, z) => { const [a, u, t] = arm(abs(X), y, z), s = a - .565, h = X >= 0 ? 11 : 12, f = X >= 0 ? 15 : 17; if (s < .012) return two(L(X, 4), h, ss(-.03, .012, s)); if (t > .042 || s < .07) return one(h); return s < .115 ? two(h, f, ss(.082, .104, s)) : two(f, f + 1, ss(.126, .148, s)); };
// regions: 0 skin 1 jacket 2 ribbed trim 3 trousers 4 shoe 5 sole 6 hair 7 eye 8 eyelid
const build = q => {
  const skinTone = (X, y, z) => { const x = abs(X), lip = z > .07 ? max(ss(.0025, -.0005, cap(x, y, z, [.0035, 1.6256, .0935], [.0235, 1.6206, .0822], .0052, .0022)), ss(.0025, -.0005, cap(x, y, z, [0, 1.614, .092], [.021, 1.6183, .082], .0066, .0026))) : 0, blush = .34 * Math.exp(-((hypot(x - .045, y - 1.66, (z - .065) * .7) / .02) ** 2)) + .3 * Math.exp(-((hypot(X, y - 1.65, z - .112) / .014) ** 2)) + (x > .07 ? .3 : 0); return clamp(max(lip, blush), 0, 1); };
  const fx = v => abs(v) < .056 ? q.f : q.f * 1.9, fy = v => v < 1.565 ? q.f * 2.4 : v < 1.606 ? q.f * 1.5 : v < 1.632 ? q.f * .55 : v < 1.665 ? q.f * .8 : v < 1.72 ? q.f : q.f * 2.2, fz = v => v < -.04 ? q.f * 2.6 : v < .045 ? q.f * 1.7 : q.f;
  const head = mesh(headF, axis(-.1, .1, fx), axis(1.5, 1.82, fy), axis(-.13, .13, fz), (x, y, z) => ({ r: 0, b: bHead(x, y, z), tone: skinTone(x, y, z) })); const brows = q.lo ? { V: [], I: [] } : mesh(browF, axis(-.056, .056, .0021), axis(1.694, 1.722, .0021), axis(.06, .105, .0024), () => ({ r: 6, b: one(2) }));
  const eyes = { V: [], I: [] }; for (const s of [1, -1]) { const N = q.lo ? 5 : 11, o = eyes.V.length; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const d = lidDir((i / N - .5) * 2.4, (j / N - .5) * 1.9), bulge = 1 + .05 * ss(.5, .3, hypot(d[0], d[1])); eyes.V.push({ p: [s * EYE[0] + d[0] * ER * bulge, EYE[1] + d[1] * ER * bulge, EYE[2] + d[2] * ER * bulge], n: d, ao: 1, r: 7, tone: 0, b: one(2) }); if (i < N && j < N) { const a = o + j * (N + 1) + i; eyes.I.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); } } 
    if (!q.lo) for (const up of [1, 0]) { const o2 = eyes.V.length, M = 14, K = 5; for (let k = 0; k <= K; k++) for (let i = 0; i <= M; i++) { const a = (i / M - .5) * 2.5, c = max(0, cos(a * 1.22)), rim = up ? .33 * c ** .8 - .04 - a * s * .05 : -.36 * c ** .9 - .04 - a * s * .05, e = k < 1 ? rim : lerp(rim, up ? 1.25 : -1.2, (k - 1) / (K - 1)), r = k < 1 ? ER * .99 : ER * 1.09, d = lidDir(a, e); eyes.V.push({ p: [s * EYE[0] + d[0] * r, EYE[1] + d[1] * r, EYE[2] + d[2] * r], n: k < 2 ? lidDir(a, e - (up ? .4 : -.4)) : d, ao: k < 1 ? .35 : k < 2 ? .75 : .9, r: 8, tone: up ? 1 : 0, b: one(2) }); if (i < M && k < K) { const t = o2 + k * (M + 1) + i, f = [t, t + 1, t + M + 2, t, t + M + 2, t + M + 1]; eyes.I.push(...(up ? f : [f[0], f[2], f[1], f[3], f[5], f[4]])); } } } }
  const coat = mesh(jacket, axis(-.72, .72, q.c), axis(.87, 1.63, v => q.c * (v < 1.49 ? .92 : .6)), axis(-.185, .175, q.c), (x, y, z) => { const s = arm(abs(x), y, z)[0], cuff = s > .519 && x > .34; return { r: cuff || (y < .94 && abs(x) < .24) ? 2 : 1, b: bCoat(x, y, z) }; });
  const pants = mesh(trousers, axis(-.27, .27, q.c), axis(.06, 1.02, q.c), axis(-.15, .145, q.c), (x, y, z) => ({ r: 3, b: bLeg(x, y, z) })), fb = x => one(x > 0 ? 13 : 14);
  const fa = [axis(-.22, .22, q.s), axis(-.004, .15, q.s), axis(-.09, .225, q.s)], up = mesh(upper, ...fa, x => ({ r: 4, b: fb(x) })), so = mesh(sole, fa[0], axis(-.004, .05, q.s * .8), fa[2], x => ({ r: 5, b: fb(x) })), la = q.lo ? { V: [], I: [] } : mesh(laces, axis(-.185, .185, .0036), axis(.06, .118, .0036), axis(.04, .13, .0036), x => ({ r: 5, b: fb(x) }));
  // a hand is sculpted lying straight and then turned into the arm's direction, so the fingers line up with the grid
  const toW = (s, n, t) => { const a = s + .565, u = -n; return [SH[0] + a * aD[0] - u * aD[1], SH[1] + a * aD[1] + u * aD[0], SH[2] + t]; }, hm = mesh((s, n, t) => hand(...toW(s, n, t)), axis(-.03, .19, q.h * 1.35), axis(-.04, .05, q.h), axis(-.062, .085, q.h), () => ({ r: 0, b: [0, 0, 0] })), rot = n => { const u = -n[1]; return [n[0] * aD[0] - u * aD[1], n[0] * aD[1] + u * aD[0], n[2]]; };
  const det = 1, hL = { V: hm.V.map(v => { const p = toW(...v.p); return { ...v, p, n: rot(v.n), ao: clamp(v.ao * 1.1, .3, 1), b: bHand(...p), tone: .12 }; }), I: [] }, hR = { V: hL.V.map(v => ({ ...v, p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], b: bHand(-v.p[0], v.p[1], v.p[2]) })), I: [] };
  const face = (m, I) => { const c = m.V; let t = 0; for (let i = 0; i < 300; i += 3) { const [A, B, C] = [c[I[i]], c[I[i + 1]], c[I[i + 2]]], e = B.p.map((v, k) => v - A.p[k]), f = C.p.map((v, k) => v - A.p[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; t += Math.sign(n[0] * A.n[0] + n[1] * A.n[1] + n[2] * A.n[2]); } return t > 0 ? I : I.map((_, i) => I[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]); }; hL.I = face(hL, hm.I); hR.I = face(hR, hm.I);
  const hr = (F, f = 1, y0 = 1.59) => mesh(F, axis(-.14, .14, q.k * f), axis(y0, 1.87, q.k * f), axis(-.19, .12, q.k * f), (x, y, z) => ({ r: 6, b: y < 1.6 ? two(1, 2, ss(1.45, 1.57, y)) : one(2) }));
  const out = { body: join(head, brows, eyes, coat, pants, up, so, la, hL, hR), short: hr(hairShort), long: hr(hairLong, 1.05, 1.44), tied: hr(hairTied, 1, 1.47), curly: hr(hairCurly, 1.15) };
  for (const [k, m] of Object.entries({ head, brows, eyes, coat, pants, up, so, la, hand: hL, ...out })) console.log(q.lo ? 'lo' : 'hi', k, m.V.length, 'points', m.I.length / 3, 'triangles'); return out;
};
const pack = m => {
  const n = m.V.length, k = m.I.length, b = Buffer.alloc(8 + n * 15 + k * 2); b.writeUInt32LE(n, 0); b.writeUInt32LE(k, 4); if (n > 65535) throw Error('too many points'); let o = 8;
  const diff = l => { let p = 0; l.forEach((v, i) => { const d = v - p & 65535; b[o + i] = d & 255; b[o + l.length + i] = d >> 8; p = v; }); o += l.length * 2; }; for (let a = 0; a < 3; a++) diff(m.V.map(v => Math.round(v.p[a] * SCALE * 12000))); diff(m.I);
  for (const v of m.V) for (let a = 0; a < 3; a++) b.writeInt8(Math.round(clamp(v.n[a], -1, 1) * 127), o++);
  for (const v of m.V) { b[o++] = v.b[0]; b[o++] = v.b[1]; b[o++] = Math.round(v.b[2] * 255); } for (const v of m.V) { b[o++] = v.r; b[o++] = Math.round(v.ao * 255); b[o++] = Math.round(v.tone * 255); } return zlib.deflateSync(b, { level: 9 }).toString('base64');
};
const Q = { hi: build({ f: .0047, c: .0195, s: .0125, h: .0064, k: .0095 }), lo: build({ lo: 1, f: .0095, c: .034, s: .022, h: .0135, k: .02 }) };
const s = v => v.map(x => +(x * SCALE).toFixed(4));
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../js/body.js');
fs.writeFileSync(file, `'use strict';\n// Made by tools/make-body.mjs: the sculpted character. Change it there, not here.\nG.BODY = ${JSON.stringify({ arm: ARM, leg: LEG, sh: s(SH), el: s(EL), wr: s(WR), hip: s(HIP), kn: s(KN), an: s(AN), eye: s([...EYE, ER]), palm: s([J.palm, J.pip]), hi: Object.fromEntries(Object.entries(Q.hi).map(([k, m]) => [k, pack(m)])), lo: Object.fromEntries(Object.entries(Q.lo).map(([k, m]) => [k, pack(m)])) })};\n`); console.log((fs.statSync(file).size / 1024 | 0) + ' KB');
