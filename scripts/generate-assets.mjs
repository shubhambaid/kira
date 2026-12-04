import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');

const BAYER_8 = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const BG = [5, 6, 10];
const BONE = [232, 230, 225];
const SIG = [57, 255, 136];

function fract(x) {
  return x - Math.floor(x);
}

function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return fract(s);
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);

  const lerp = (a, b, t) => a + (b - a) * t;
  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);

  return lerp(
    lerp(lerp(c000, c100, fx), lerp(c010, c110, fx), fy),
    lerp(lerp(c001, c101, fx), lerp(c011, c111, fx), fy),
    fz
  );
}

function fbm3(x, y, z) {
  let v = 0;
  let a = 0.5;
  for (let i = 0; i < 4; i++) {
    v += a * noise3(x, y, z);
    x = x * 2.05 + 1.3;
    y = y * 2.05 - 2.1;
    z = z * 2.05 + 0.7;
    a *= 0.5;
  }
  return v;
}

function renderDitheredScene({ width, height, centerX, centerY, scale, pixelSize = 2 }) {
  const buf = Buffer.alloc(width * height * 4);
  const light = (() => {
    const lx = 0.76, ly = -0.44, lz = 0.48;
    const len = Math.hypot(lx, ly, lz);
    return [lx / len, ly / len, lz / len];
  })();

  // Ring plane normal
  const rnx = -0.24, rny = 0.89, rnz = -0.38;
  const rnLen = Math.hypot(rnx, rny, rnz);
  const ringN = [rnx / rnLen, rny / rnLen, rnz / rnLen];

  const ro = [0, 0, 2.65];
  const sphereR = 0.43;

  // Precompute 6 orbital nodes in 2D normalized space (comfortably inside frame)
  const nodes = [
    [-0.52, -0.15, true],
    [-0.29, -0.37, false],
    [0.21, -0.41, false],
    [0.54, -0.09, true],
    [0.39, 0.31, false],
    [-0.24, 0.38, false],
  ];

  for (let py = 0; py < height; py++) {
    const cyCell = Math.floor(py / pixelSize);
    for (let px = 0; px < width; px++) {
      const cxCell = Math.floor(px / pixelSize);
      const sx = (cxCell + 0.5) * pixelSize;
      const sy = (cyCell + 0.5) * pixelSize;

      const uvx = (sx - centerX) / scale;
      const uvy = (sy - centerY) / scale;

      const rdx0 = uvx, rdy0 = uvy, rdz0 = -1.65;
      const rdLen = Math.hypot(rdx0, rdy0, rdz0);
      const rd = [rdx0 / rdLen, rdy0 / rdLen, rdz0 / rdLen];

      const threshold = (BAYER_8[cyCell & 7][cxCell & 7] + 0.5) / 64.0;

      let lum = 0;
      let sig = false;

      // Subtle starfield
      const starH = hash3(Math.floor(cxCell / 4), Math.floor(cyCell / 4), 3.0);
      if (starH > 0.996 && (cxCell & 3) === 0 && (cyCell & 3) === 0) {
        lum = 0.65;
      }

      // Ray-sphere
      const b = ro[0] * rd[0] + ro[1] * rd[1] + ro[2] * rd[2];
      const c = ro[2] * ro[2] - sphereR * sphereR;
      const disc = b * b - c;
      const hitSphere = disc > 0;
      const tSphere = hitSphere ? -b - Math.sqrt(disc) : 1e6;

      if (hitSphere && tSphere > 0) {
        const hx = ro[0] + rd[0] * tSphere;
        const hy = ro[1] + rd[1] * tSphere;
        const hz = ro[2] + rd[2] * tSphere;
        const nLen = Math.hypot(hx, hy, hz);
        const nx = hx / nLen, ny = hy / nLen, nz = hz / nLen;

        const cont = fbm3(nx * 3.4 + 0.8, ny * 3.4 - 0.3, nz * 3.4 + 1.2);
        const land = smoothstep(0.45, 0.57, cont);

        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
        const lon = Math.atan2(nz, nx);
        const gLat = smoothstep(0.955, 0.995, Math.abs(Math.cos(lat * 6)));
        const gLon = smoothstep(0.965, 0.996, Math.abs(Math.cos(lon * 6)));
        const grat = Math.max(gLat, gLon * 0.8);

        const ndl = nx * light[0] + ny * light[1] + nz * light[2];
        const diff = smoothstep(-0.18, 0.86, ndl);
        const rim = Math.pow(1 - Math.max(0, -(nx * rd[0] + ny * rd[1] + nz * rd[2])), 3.0);

        lum = diff * (0.22 + 0.68 * land) + grat * 0.22 + rim * 0.36;

        // Target lock hotspot on planet
        const td = Math.hypot(nx - 0.38, ny + 0.16, nz - 0.91);
        if (td < 0.085 && (Math.abs(td - 0.056) < 0.018 || td < 0.022)) {
          lum = 1.0;
          sig = true;
        }
      }

      // Orbital rings
      const denom = rd[0] * ringN[0] + rd[1] * ringN[1] + rd[2] * ringN[2];
      if (Math.abs(denom) > 0.001) {
        const tRing = -(ro[0] * ringN[0] + ro[1] * ringN[1] + ro[2] * ringN[2]) / denom;
        if (tRing > 0 && (!hitSphere || tRing < tSphere)) {
          const rx = ro[0] + rd[0] * tRing;
          const ry = ro[1] + rd[1] * tRing;
          const rz = ro[2] + rd[2] * tRing;
          const rDist = Math.hypot(rx, ry, rz);
          if (rDist > 0.55 && rDist < 0.89) {
            const b1 = smoothstep(0.04, 0, Math.abs(rDist - 0.62)) * 0.68;
            const b2 = smoothstep(0.065, 0, Math.abs(rDist - 0.75)) * 0.45;
            const b3 = smoothstep(0.018, 0, Math.abs(rDist - 0.86)) * 0.72;
            const fine = 0.5 + 0.5 * Math.sin(rDist * 145);
            lum = Math.max(lum, b1 * fine + b2 * fine + b3);
          }
        }
      }

      // Constellation nodes & dashed links
      const pxUv = pixelSize / scale;
      for (let i = 0; i < nodes.length; i++) {
        const [ax, ay] = nodes[i];
        const [bx, by] = nodes[(i + 1) % nodes.length];
        const pax = uvx - ax, pay = uvy - ay;
        const bax = bx - ax, bay = by - ay;
        const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
        const dist = Math.hypot(pax - bax * h, pay - bay * h);
        if (dist < pxUv * 1.25 && Math.floor(h * 28) % 2 === 0) {
          lum = Math.max(lum, 0.62);
          if (i === 0 && Math.abs(h - 0.55) < 0.12) {
            lum = 1.0;
            sig = true;
          }
        }

        const dx = Math.abs(uvx - ax) / pxUv;
        const dy = Math.abs(uvy - ay) / pxUv;
        if (dx + dy < 2.8) {
          lum = 1.0;
          if (nodes[i][2]) sig = true;
        }
      }

      const bit = lum >= threshold;
      const col = !bit ? BG : sig ? SIG : BONE;
      const idx = (py * width + px) * 4;
      buf[idx] = col[0];
      buf[idx + 1] = col[1];
      buf[idx + 2] = col[2];
      buf[idx + 3] = 255;
    }
  }

  return buf;
}

async function main() {
  await fs.mkdir(path.join(PUBLIC_DIR, 'images'), { recursive: true });

  // 1. Mobile / low-power fallback planet (640x640, crisp 2px Bayer dither)
  const fallbackBuf = renderDitheredScene({
    width: 640,
    height: 640,
    centerX: 320,
    centerY: 320,
    scale: 520,
    pixelSize: 2,
  });
  await sharp(fallbackBuf, { raw: { width: 640, height: 640, channels: 4 } })
    .png({ compressionLevel: 9, palette: true, colors: 8 })
    .toFile(path.join(PUBLIC_DIR, 'images', 'planet-fallback.png'));

  // 2. 1200x630 Open Graph card: dithered planet right + typography overlay left
  const ogBgBuf = renderDitheredScene({
    width: 1200,
    height: 630,
    centerX: 845,
    centerY: 320,
    scale: 510,
    pixelSize: 2,
  });

  const ogOverlaySvg = Buffer.from(`
    <svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#05060A" stop-opacity="0.96"/>
          <stop offset="52%" stop-color="#05060A" stop-opacity="0.84"/>
          <stop offset="82%" stop-color="#05060A" stop-opacity="0.15"/>
          <stop offset="100%" stop-color="#05060A" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#fade)"/>
      <rect x="28" y="28" width="1144" height="574" fill="none" stroke="#E8E6E1" stroke-opacity="0.22" stroke-width="1"/>
      <path d="M28 44 V28 H44 M1156 28 H1172 V44 M28 586 V602 H44 M1156 602 H1172 V586" fill="none" stroke="#39FF88" stroke-width="2"/>

      <rect x="72" y="76" width="10" height="10" fill="#39FF88"/>
      <text x="94" y="86" fill="#E8E6E1" font-family="monospace" font-size="18" font-weight="700" letter-spacing="4">KIRA // ALETHIC LABS</text>
      <text x="1128" y="86" text-anchor="end" fill="#9E9C95" font-family="monospace" font-size="13" letter-spacing="2">LAT 12.97 · LON 77.59 · 1-BIT BAYER</text>

      <text x="72" y="196" fill="#39FF88" font-family="monospace" font-size="14" letter-spacing="3">[ 00 / AUTHORIZED AI PENTESTING ]</text>

      <text x="72" y="272" fill="#E8E6E1" font-family="sans-serif" font-size="64" font-weight="700" letter-spacing="-1.5">Break yourself</text>
      <text x="72" y="344" fill="#E8E6E1" font-family="sans-serif" font-size="64" font-weight="700" letter-spacing="-1.5">before they do.</text>

      <text x="72" y="408" fill="#9E9C95" font-family="sans-serif" font-size="22">Autonomous AI pentesting that turns every exploit</text>
      <text x="72" y="440" fill="#9E9C95" font-family="sans-serif" font-size="22">into tamper-evident, audit-ready evidence.</text>

      <line x1="72" y1="518" x2="1128" y2="518" stroke="#E8E6E1" stroke-opacity="0.16"/>
      <text x="72" y="556" fill="#39FF88" font-family="monospace" font-size="14" letter-spacing="2">DISCOVER → ATTACK → PROVE → MAP → FIX → RETEST → EVIDENCE</text>
      <text x="1128" y="556" text-anchor="end" fill="#E8E6E1" font-family="monospace" font-size="14" letter-spacing="1.5">kira.alethic-labs.com</text>
    </svg>
  `);

  await sharp(ogBgBuf, { raw: { width: 1200, height: 630, channels: 4 } })
    .composite([{ input: ogOverlaySvg, top: 0, left: 0 }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(PUBLIC_DIR, 'og-image.png'));

  // 3. Favicon SVG + PNGs
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32" shape-rendering="crispEdges">
  <rect width="32" height="32" fill="#05060A"/>
  <rect x="1" y="1" width="30" height="30" fill="none" stroke="#E8E6E1" stroke-opacity="0.28"/>
  <rect x="12" y="6" width="8" height="2" fill="#E8E6E1"/>
  <rect x="8" y="8" width="12" height="2" fill="#E8E6E1"/>
  <rect x="20" y="8" width="2" height="2" fill="#39FF88"/>
  <rect x="6" y="10" width="14" height="2" fill="#E8E6E1"/>
  <rect x="22" y="10" width="2" height="2" fill="#E8E6E1"/>
  <rect x="6" y="12" width="12" height="2" fill="#E8E6E1"/>
  <rect x="20" y="12" width="2" height="2" fill="#E8E6E1"/>
  <rect x="24" y="12" width="2" height="2" fill="#39FF88"/>
  <rect x="6" y="14" width="10" height="2" fill="#E8E6E1"/>
  <rect x="18" y="14" width="2" height="2" fill="#E8E6E1"/>
  <rect x="22" y="14" width="2" height="2" fill="#E8E6E1"/>
  <rect x="6" y="16" width="8" height="2" fill="#E8E6E1"/>
  <rect x="16" y="16" width="2" height="2" fill="#E8E6E1"/>
  <rect x="20" y="16" width="2" height="2" fill="#E8E6E1"/>
  <rect x="6" y="18" width="6" height="2" fill="#E8E6E1"/>
  <rect x="14" y="18" width="2" height="2" fill="#E8E6E1"/>
  <rect x="24" y="18" width="2" height="2" fill="#39FF88"/>
  <rect x="8" y="20" width="6" height="2" fill="#E8E6E1"/>
  <rect x="18" y="20" width="2" height="2" fill="#E8E6E1"/>
  <rect x="10" y="22" width="8" height="2" fill="#E8E6E1"/>
  <rect x="4" y="20" width="2" height="2" fill="#39FF88"/>
  <rect x="12" y="24" width="6" height="2" fill="#E8E6E1"/>
</svg>
`;
  await fs.writeFile(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');

  const favBuf = Buffer.from(faviconSvg);
  await sharp(favBuf).resize(32, 32, { kernel: sharp.kernel.nearest }).png().toFile(path.join(PUBLIC_DIR, 'favicon-32x32.png'));
  await sharp(favBuf).resize(16, 16, { kernel: sharp.kernel.nearest }).png().toFile(path.join(PUBLIC_DIR, 'favicon-16x16.png'));
  await sharp(favBuf).resize(180, 180, { kernel: sharp.kernel.nearest }).png().toFile(path.join(PUBLIC_DIR, 'apple-touch-icon.png'));
  await sharp(favBuf).resize(192, 192, { kernel: sharp.kernel.nearest }).png().toFile(path.join(PUBLIC_DIR, 'icon-192.png'));

  console.log('Generated dithered OG image, fallback planet PNG, and favicons.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
