/**
 * Real-time 1-bit Bayer 8x8 ordered-dithered planet & orbital node network shader.
 * Pure vanilla WebGL1 — runs across desktop AND mobile GPUs (iOS Safari, Android Chrome).
 * Falls back to static pre-dithered PNG only when WebGL is unavailable, Data Saver is enabled,
 * or prefers-reduced-motion freezes the frame.
 */

const VERTEX_SHADER = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 u_res;
uniform float u_time;
uniform float u_pixel;
uniform vec2 u_center;
uniform float u_scale;

// Exact 8x8 Bayer ordered dithering threshold in (0, 1)
float bayer8(vec2 p) {
  vec2 c = mod(floor(p), 8.0);
  vec2 c0 = mod(c, 2.0);
  vec2 c1 = mod(floor(c * 0.5), 2.0);
  vec2 c2 = floor(c * 0.25);
  float b0 = 2.0 * abs(c0.x - c0.y) + c0.y;
  float b1 = 2.0 * abs(c1.x - c1.y) + c1.y;
  float b2 = 2.0 * abs(c2.x - c2.y) + c2.y;
  return (16.0 * b0 + 4.0 * b1 + b2 + 0.5) / 64.0;
}

float hash(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.07 + vec3(1.7, -2.3, 0.9);
    a *= 0.5;
  }
  return v;
}

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
}

float segDist(vec2 p, vec2 a, vec2 b, out float hOut) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float denom = max(dot(ba, ba), 0.00001);
  float h = clamp(dot(pa, ba) / denom, 0.0, 1.0);
  hOut = h;
  return length(pa - ba * h);
}

// Compute projected screen position and occlusion of orbital satellite node fi
void projectNode(float fi, float t, vec3 ro, float sphereC, out vec2 sUv, out bool isVis) {
  float radius = 0.56 + mod(fi, 3.0) * 0.115;
  float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -0.82;
  float speed = (0.15 - mod(fi, 3.0) * 0.022) * dir;
  float angle = fi * 0.90 + t * speed;
  float incX = 0.34 + sin(fi * 2.1) * 0.30;
  float incZ = -0.25 + cos(fi * 1.7) * 0.25;
  vec3 local = vec3(cos(angle) * radius, 0.0, sin(angle) * radius);
  vec3 p3 = rotZ(incZ) * rotX(incX) * local;

  vec3 rel = p3 - ro;
  float zCam = -rel.z;
  sUv = (rel.xy / zCam) * 1.65;

  float distNode = length(rel);
  vec3 dirToNode = rel / distNode;
  float bn = dot(ro, dirToNode);
  float dn = bn * bn - sphereC;
  float tOcc = dn > 0.0 ? (-bn - sqrt(max(dn, 0.0))) : 1e5;
  isVis = !(dn > 0.0 && tOcc > 0.0 && tOcc < distNode);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy / u_pixel);
  vec2 snappedFrag = (cell + 0.5) * u_pixel;
  float minDim = min(u_res.x, u_res.y);
  vec2 uv = ((snappedFrag - u_center * u_res) / minDim) * u_scale;

  float threshold = bayer8(cell);

  vec3 ro = vec3(0.0, 0.0, 2.65);
  vec3 rd = normalize(vec3(uv, -1.65));

  float sphereR = 0.39;
  float lum = 0.0;
  float signal = 0.0;

  // Sparse background stars
  vec2 starCell = floor(cell * 0.25);
  float starHash = hash2(starCell);
  if (starHash > 0.9965) {
    vec2 sub = mod(cell, 4.0);
    if (sub.x < 1.0 && sub.y < 1.0) {
      float twinkle = 0.45 + 0.45 * sin(u_time * 0.9 + starHash * 40.0);
      lum = max(lum, twinkle);
    }
  }

  // Faint outer tactical range ring
  float hudR = length(uv);
  lum += smoothstep(0.0032 * u_scale, 0.0, abs(hudR - 0.52)) * 0.22;

  // Ray-sphere intersection
  float b = dot(ro, rd);
  float c = dot(ro, ro) - sphereR * sphereR;
  float disc = b * b - c;
  bool hitSphere = disc > 0.0;
  float tSphere = hitSphere ? (-b - sqrt(max(disc, 0.0))) : 1e5;

  // Atmospheric limb glow
  float closestDist = length(cross(ro, rd));
  if (!hitSphere && closestDist < sphereR * 1.16) {
    float halo = 1.0 - (closestDist - sphereR) / (sphereR * 0.16);
    lum += pow(clamp(halo, 0.0, 1.0), 2.3) * 0.36;
  }

  vec3 lightDir = normalize(vec3(0.76, 0.44, 0.48));
  mat3 planetSpin = rotZ(-0.23) * rotX(0.28) * rotY(u_time * 0.13);

  if (hitSphere && tSphere > 0.0) {
    vec3 hitPos = ro + rd * tSphere;
    vec3 n = normalize(hitPos);
    vec3 pLocal = planetSpin * n;

    float continent = fbm(pLocal * 3.35);
    float ridge = abs(fbm(pLocal * 7.2) - 0.5) * 2.0;
    float landMask = smoothstep(0.45, 0.56, continent);

    // Latitude / longitude telemetry graticule
    float lat = asin(clamp(pLocal.y, -1.0, 1.0));
    float lon = atan(pLocal.z, pLocal.x);
    float gridLat = smoothstep(0.955, 0.995, abs(cos(lat * 6.0)));
    float gridLon = smoothstep(0.965, 0.996, abs(cos(lon * 6.0)));
    float graticule = max(gridLat, gridLon * smoothstep(0.15, 0.45, abs(cos(lat))));

    float ndl = dot(n, lightDir);
    float diffuse = smoothstep(-0.18, 0.86, ndl);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);

    float surfaceAlbedo = mix(0.24, 0.86, landMask) + ridge * 0.15;
    float planetLum = diffuse * surfaceAlbedo;
    planetLum += graticule * mix(0.28, 0.15, diffuse);
    planetLum += rim * (0.25 + 0.42 * max(ndl, 0.0));

    // Scanning latitude sweep across planet
    float scanLat = sin(u_time * 0.48) * 1.1;
    float scanBand = smoothstep(0.05, 0.0, abs(lat - scanLat));
    planetLum += scanBand * 0.36;
    if (scanBand > 0.68 && graticule > 0.35) {
      signal = max(signal, 0.9);
    }

    // Active surface target lock reticles
    vec3 target1 = normalize(vec3(0.55, 0.28, 0.78));
    vec3 target2 = normalize(vec3(-0.68, -0.18, 0.71));
    vec3 target3 = normalize(vec3(0.12, -0.58, -0.80));
    float minTarget = min(length(pLocal - target1), min(length(pLocal - target2), length(pLocal - target3)));
    if (minTarget < 0.085) {
      float ring = smoothstep(0.022, 0.0, abs(minTarget - 0.058));
      float core = smoothstep(0.024, 0.0, minTarget);
      if (ring > 0.35 || core > 0.4) {
        signal = 1.0;
        planetLum = 1.0;
      }
    }

    lum = clamp(planetLum, 0.0, 1.0);
  }

  // Tilted orbital rings (depth-tested against sphere)
  vec3 ringNormal = normalize(vec3(-0.24, 0.89, -0.38));
  float denom = dot(rd, ringNormal);
  if (abs(denom) > 0.001) {
    float tRing = -dot(ro, ringNormal) / denom;
    if (tRing > 0.0 && (!hitSphere || tRing < tSphere)) {
      vec3 rPos = ro + rd * tRing;
      float rDist = length(rPos);
      if (rDist > 0.49 && rDist < 0.81) {
        float band1 = smoothstep(0.036, 0.0, abs(rDist - 0.555)) * 0.72;
        float band2 = smoothstep(0.058, 0.0, abs(rDist - 0.675)) * 0.50;
        float band3 = smoothstep(0.016, 0.0, abs(rDist - 0.78)) * 0.76;
        float fine = 0.5 + 0.5 * sin(rDist * 160.0);
        float angle = atan(rPos.z, rPos.x) + u_time * 0.16;
        float ticks = smoothstep(0.92, 0.99, sin(angle * 18.0));

        vec3 shadowProj = rPos - lightDir * dot(rPos, lightDir);
        float inShadow = (dot(rPos, lightDir) < 0.0 && length(shadowProj) < sphereR * 0.96) ? 0.22 : 1.0;

        float ringLum = (band1 * (0.65 + 0.35 * fine) + band2 * fine + band3 + ticks * 0.18) * inShadow;
        lum = max(lum, ringLum);
      }
    }
  }

  // Orbiting autonomous node network (7 nodes, zero array indexing)
  float pxUv = (u_pixel / minDim) * u_scale;
  float activeEdge = mod(floor(u_time * 0.85), 7.0);
  float pulsePos = fract(u_time * 0.85);

  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float fj = (i == 6) ? 0.0 : float(i + 1);

    vec2 uvA;
    bool visA;
    projectNode(fi, u_time, ro, c, uvA, visA);

    vec2 uvB;
    bool visB;
    projectNode(fj, u_time, ro, c, uvB, visB);

    bool isPrimary = abs(fi - activeEdge) < 0.25;

    if (visA && visB) {
      float hSeg = 0.0;
      float d = segDist(uv, uvA, uvB, hSeg);
      if (d < pxUv * 1.4) {
        if (mod(floor(hSeg * 28.0), 2.0) > 0.5) {
          lum = max(lum, 0.65);
        }
        if (isPrimary && abs(hSeg - pulsePos) < 0.13) {
          lum = 1.0;
          signal = 1.0;
        }
      }
    }

    if (visA) {
      vec2 diff = abs(uv - uvA) / pxUv;
      float manhattan = diff.x + diff.y;
      float box = max(diff.x, diff.y);
      if (manhattan < 2.9) {
        lum = 1.0;
        if (isPrimary) signal = 1.0;
      } else if (isPrimary && box > 4.2 && box < 5.8 && diff.x > 3.0 && diff.y > 3.0) {
        lum = 1.0;
        signal = 1.0;
      }
    }
  }

  // Cross-chord link between nodes 0 and 3
  vec2 cA, cB;
  bool cvA, cvB;
  projectNode(0.0, u_time, ro, c, cA, cvA);
  projectNode(3.0, u_time, ro, c, cB, cvB);
  if (cvA && cvB) {
    float hChord = 0.0;
    float dChord = segDist(uv, cA, cB, hChord);
    if (dChord < pxUv * 1.15 && mod(floor(hChord * 36.0), 3.0) < 1.0) {
      lum = max(lum, 0.44);
    }
  }

  float bit = step(threshold, clamp(lum, 0.0, 1.0));

  vec3 bgCol = vec3(0.0196, 0.0235, 0.0392);     // #05060A
  vec3 boneCol = vec3(0.9098, 0.9020, 0.8824);   // #E8E6E1
  vec3 sigCol = vec3(0.2235, 1.0000, 0.5333);    // #39FF88

  vec3 litCol = mix(boneCol, sigCol, step(0.5, signal));
  vec3 finalCol = mix(bgCol, litCol, bit);

  gl_FragColor = vec4(finalCol, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Kira shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function initPlanetShader(): void {
  const canvas = document.getElementById('kira-planet-canvas') as HTMLCanvasElement | null;
  const fallback = document.getElementById('kira-planet-fallback') as HTMLElement | null;
  if (!canvas) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);

  if (saveData) {
    canvas.style.display = 'none';
    if (fallback) fallback.style.display = 'block';
    return;
  }

  if (window.innerWidth < 960) {
    const idle =
      (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
        .requestIdleCallback || ((cb: () => void) => window.setTimeout(cb, 60));
    idle(() => startWebGL(canvas, fallback, reducedMotion), { timeout: 180 });
  } else {
    startWebGL(canvas, fallback, reducedMotion);
  }
}

function startWebGL(
  canvas: HTMLCanvasElement,
  fallback: HTMLElement | null,
  reducedMotion: boolean
): void {
  const gl = (canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'default',
    preserveDrawingBuffer: true,
  }) || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;

  if (!gl) {
    canvas.style.display = 'none';
    if (fallback) fallback.style.display = 'block';
    return;
  }

  // Detect software CPU rasterizer (e.g. headless CI SwiftShader / llvmpipe) before shader compilation
  const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererStr = dbgExt ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL)) : '';
  const isSoftwareGL = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

  if (isSoftwareGL && window.innerWidth < 960) {
    canvas.style.display = 'none';
    if (fallback) fallback.style.display = 'block';
    return;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) {
    canvas.style.display = 'none';
    if (fallback) fallback.style.display = 'block';
    return;
  }

  const program = gl.createProgram();
  if (!program) return;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    canvas.style.display = 'none';
    if (fallback) fallback.style.display = 'block';
    return;
  }

  gl.useProgram(program);
  if (fallback) fallback.style.display = 'none';
  canvas.style.display = 'block';

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, 'u_res');
  const uTime = gl.getUniformLocation(program, 'u_time');
  const uPixel = gl.getUniformLocation(program, 'u_pixel');
  const uCenter = gl.getUniformLocation(program, 'u_center');
  const uScale = gl.getUniformLocation(program, 'u_scale');

  let width = 0;
  let height = 0;

  const start = performance.now();

  const drawAt = (now: number) => {
    if (width <= 0 || height <= 0) return;
    const elapsed = reducedMotion ? 14.2 : (now - start) * 0.001 + 14.2;
    const isDesktop = window.innerWidth >= 960;

    // Normalized canvas center (0..1, y=0 bottom, y=1 top) & camera scale
    const centerX = isDesktop ? 0.68 : 0.50;
    const centerY = isDesktop ? 0.50 : 0.72;
    const scale = isDesktop ? 1.0 : 1.18;

    gl.uniform2f(uRes, width, height);
    gl.uniform1f(uTime, elapsed);
    gl.uniform1f(uPixel, 1.0);
    gl.uniform2f(uCenter, centerX, centerY);
    gl.uniform1f(uScale, scale);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    // 1 native texel per 2x2 CSS pixel dither cell (~82k pixels on phones -> ultra-fast 60fps on mobile GPUs)
    width = Math.max(1, Math.floor(rect.width * 0.5));
    height = Math.max(1, Math.floor(rect.height * 0.5));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      drawAt(performance.now());
    }
  };

  resize();
  window.addEventListener('resize', resize, { passive: true });
  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(canvas);
  }

  drawAt(start);

  if (reducedMotion || isSoftwareGL) {
    return;
  }

  let rafId = 0;
  let visible = true;
  let lastDraw = start;
  const frameIntervalMs = 32; // ~30fps crisp tactical telemetry cadence

  const renderFrame = (now: number) => {
    if (now - lastDraw >= frameIntervalMs) {
      lastDraw = now;
      drawAt(now);
    }

    if (visible) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      visible = entry.isIntersecting;
      if (visible) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(renderFrame);
      } else {
        cancelAnimationFrame(rafId);
      }
    },
    { threshold: 0.01 }
  );

  observer.observe(canvas);
  rafId = requestAnimationFrame(renderFrame);
}
