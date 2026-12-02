/**
 * MATTER raymarcher. One signed distance field covers both the liquid metal
 * (smooth-union metaballs + surface waves) and the crystal lattice
 * (domain-repeated octahedra + bonds). `uMorph` drives a per-cell nucleation
 * front between them, so crystallisation spreads cell by cell instead of
 * cross-fading globally.
 */
export const fullscreenVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const matterFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform vec2 uRes;
uniform float uPhase;       // integrated, speed-scaled time
uniform vec2 uCenter;       // object centre in pixels
uniform float uScale;       // object scale relative to viewport height
uniform float uCamDist;
uniform mat3 uRot;
uniform float uMorph;
uniform vec4 uBlobs[6];
uniform float uK;
uniform float uTurb;
uniform vec4 uRipples[4];   // xyz = object-space origin, w = age (s)
uniform float uRippleAmp[4];
uniform float uRippleFreq;
uniform float uSpikes;
uniform float uFacet;
uniform vec3 uBase;
uniform vec3 uTint;
uniform float uMetal;
uniform float uRough;
uniform float uRefl;
uniform float uTrans;
uniform float uIor;
uniform float uFilm;
uniform float uTemp;
uniform float uEnvTone;     // 0 = dark studio, 1 = pale studio
uniform float uFloor;
uniform float uAlpha;

#define BOUND 1.85

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float band(float x, float w, float s) { return 1.0 - smoothstep(w, w + s, abs(x)); }
float sdOcta(vec3 p, float s) { p = abs(p); return (p.x + p.y + p.z - s) * 0.57735027; }

float liquid(vec3 p) {
  float d = 1e5;
  for (int i = 0; i < 6; i++) d = smin(d, length(p - uBlobs[i].xyz) - uBlobs[i].w, uK);
  float t = uPhase;
  d += uTurb * 0.055 * sin(p.x * 4.1 + t * 1.3) * sin(p.y * 3.7 - t * 1.1) * sin(p.z * 4.3 + t * 0.9);
  d += uTurb * 0.02 * sin(p.x * 9.3 + p.y * 7.1 - t * 2.3) * sin(p.z * 8.7 + t * 1.7);
  for (int i = 0; i < 4; i++) {
    float dist = length(p - uRipples[i].xyz);
    float age = uRipples[i].w;
    d += uRippleAmp[i] * 0.045 * sin(dist * uRippleFreq - age * 9.0) * exp(-dist * 2.2) * exp(-age * 1.4);
  }
  if (uSpikes > 0.001) {
    vec3 q = normalize(p + 1e-4);
    float s = sin(q.x * 13.0) * sin(q.y * 13.0 + 1.3) * sin(q.z * 13.0 + 0.7);
    float lobe = smoothstep(0.6, 1.25, length(p));
    d -= uSpikes * 0.22 * pow(max(s, 0.0), 1.6) * lobe;
  }
  return d;
}

float crystal(vec3 p, out float local) {
  const float c = 0.46;
  vec3 id = floor(p / c + 0.5);
  vec3 q = p - c * id;
  // Nucleation: each cell crystallises at its own threshold, seeded from the centre outwards.
  float seed = hash3(id) * 0.45 + length(id * c) * 0.3;
  local = smoothstep(seed, seed + 0.35, uMorph * 1.6);
  // Nodes shrink to nothing toward the edge of the volume instead of being sliced by it.
  float edge = 1.0 - smoothstep(0.85, 1.3, length(id * c));
  float oct = sdOcta(q, (0.17 * local + 0.02) * edge);
  float bond = min(min(length(q.xy), length(q.yz)), length(q.xz)) - 0.024 * local * edge;
  float lat = min(oct, bond);
  return max(lat, length(p) - 1.2);
}

float map(vec3 p) {
  p = uRot * p;
  if (uMorph <= 0.001) return liquid(p);
  float local;
  float c = crystal(p, local);
  float l = liquid(p);
  if (uMorph >= 0.999) return c;
  return mix(l, c, local);
}

vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  float e = 0.0012;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

/** Procedural studio: graded softboxes with falloff, strip lights, a dark floor and horizon. Roughness widens light edges. */
float softbox(float x, float w, float s) {
  // Bright core with gaussian-like falloff, so reflections read as diffused light rather than flat cutouts.
  float core = 1.0 - smoothstep(w - s, w + s, abs(x));
  float halo = exp(-abs(x) * abs(x) / (w * w * 6.0 + s));
  return core * 0.85 + halo * 0.25;
}
vec3 env(vec3 d, float rough, float gain) {
  float s = 0.01 + rough * 0.5;
  float y = d.y;
  vec3 pale = mix(vec3(0.5, 0.52, 0.56), vec3(0.9, 0.91, 0.93), smoothstep(-0.1, 0.9, y));
  vec3 dark = mix(vec3(0.008, 0.009, 0.011), vec3(0.06, 0.064, 0.072), smoothstep(-0.1, 0.9, y));
  vec3 col = mix(dark, pale, uEnvTone);
  // Floor: much darker than the walls, with a soft gradient toward the horizon. Chrome needs this contrast.
  float floorMask = 1.0 - smoothstep(-0.12, 0.02, y);
  vec3 floorCol = mix(vec3(0.012, 0.013, 0.015), vec3(0.16, 0.165, 0.175), uEnvTone) * (0.6 + 0.4 * smoothstep(-1.0, -0.1, y));
  col = mix(col, floorCol, floorMask);
  float az = atan(d.x, d.z);
  float top = smoothstep(0.62 - s, 0.62 + s, y) * softbox(d.x, 0.28, s) * softbox(d.z + 0.15, 0.36, s);
  float key = softbox(az - 1.05, 0.07, s) * softbox(y - 0.18, 0.42, s);
  float fill = softbox(az + 1.85, 0.035, s) * softbox(y - 0.1, 0.5, s);
  float kick = softbox(az - 2.75, 0.018, s * 0.7) * softbox(y - 0.25, 0.35, s);
  float horizon = (1.0 - smoothstep(0.0, 0.012 + s * 0.5, abs(y + 0.01))) * 0.5;
  float lights = top * 2.0 + key * 2.2 + fill * 1.3 + kick * 1.6 + horizon;
  // Gentle vertical variation in the walls avoids dead flat areas.
  col *= 0.9 + 0.1 * sin(az * 3.0 + 0.4);
  return col + vec3(1.0, 0.99, 0.975) * lights * gain * mix(1.0, 0.55, rough);
}

vec3 blackbody(float t) {
  vec3 c = mix(vec3(0.5, 0.03, 0.0), vec3(1.0, 0.325, 0.12), smoothstep(0.15, 0.55, t));
  c = mix(c, vec3(1.0, 0.82, 0.58), smoothstep(0.65, 1.0, t));
  return c * t * t * 2.6;
}

vec3 shade(vec3 p, vec3 rd, vec3 n) {
  vec3 v = -rd;
  if (uFacet > 0.001) {
    vec3 fn = normalize(floor(n * 3.0 + 0.5));
    n = normalize(mix(n, fn, uFacet * 0.6));
  }
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(rd, n);
  vec3 F0 = mix(vec3(0.045), uBase, uMetal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);
  // Light sources are far brighter than the walls (HDR). Dark, low-F0 materials need that
  // headroom to show crisp highlights; bright metals don't, or they would clip.
  float f0 = max(F0.r, max(F0.g, F0.b));
  float gain = mix(5.0, 1.0, smoothstep(0.05, 0.6, f0));
  vec3 spec = env(r, uRough, gain) * F * (0.25 + uRefl * 0.95);
  if (uFilm > 0.001) {
    vec3 film = 0.55 + 0.45 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + ndv * 1.6 + uFilm * 0.8));
    spec *= mix(vec3(1.0), film * 1.35, uFilm);
  }
  vec3 diff = uBase * (1.0 - uMetal) * env(n, 1.0, 1.0) * 0.55;
  vec3 col = diff + spec;

  if (uTrans > 0.001) {
    float eta = 1.0 / uIor;
    vec3 tr;
#ifdef RICH
    tr.r = env(refract(rd, n, eta * 0.985), uRough * 0.5, 1.6).r;
    tr.g = env(refract(rd, n, eta), uRough * 0.5, 1.6).g;
    tr.b = env(refract(rd, n, eta * 1.02), uRough * 0.5, 1.6).b;
#else
    tr = env(refract(rd, n, eta), uRough * 0.5, 1.6);
#endif
    // Thicker at grazing angles: absorb more.
    tr *= uTint * mix(1.0, 0.55, pow(1.0 - ndv, 2.0));
    col = mix(col, tr * (1.0 - F) + spec, uTrans);
  }

  if (uTemp > 0.001) {
    vec3 q = uRot * p;
    float flicker = 0.62 + 0.38 * sin(q.x * 5.0 + uPhase * 2.1) * sin(q.y * 4.3 - uPhase * 1.7) * sin(q.z * 5.7 + uPhase);
    float heat = clamp(uTemp * (0.7 + 0.45 * flicker) * mix(1.0, 0.75, ndv), 0.0, 1.2);
    col = col * (1.0 - uTemp * 0.35) + blackbody(heat) * 0.85;
  }

#ifdef RICH
  float ao = clamp(map(p + n * 0.12) / 0.12, 0.0, 1.0);
  col *= mix(0.55, 1.0, ao);
#endif
  return col;
}

void main() {
  vec2 frag = vUv * uRes;
  vec2 uv = (frag - uCenter) / (uRes.y * uScale);
  vec3 ro = vec3(0.0, 0.0, uCamDist);
  vec3 rd = normalize(vec3(uv, -1.75));

  // Bounding sphere: skip empty pixels entirely.
  float b = dot(ro, rd);
  float c = dot(ro, ro) - BOUND * BOUND;
  float h = b * b - c;
  vec4 outc = vec4(0.0);
  if (h > 0.0) {
    h = sqrt(h);
    float t = max(-b - h, 0.0);
    float tmax = -b + h;
    bool hit = false;
    // Track the closest miss for a one-pixel anti-aliased silhouette.
    float pix = 1.5 / (uRes.y * uScale) / 1.75;
    float minRatio = 1e5;
    float tMin = t;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ro + rd * t;
      float d = map(p);
      if (d < 0.0009 * t) { hit = true; break; }
      float ratio = d / (pix * t);
      if (ratio < minRatio) { minRatio = ratio; tMin = t; }
      t += d * 0.72;
      if (t > tmax) break;
    }
    if (hit) {
      vec3 p = ro + rd * t;
      vec3 n = calcNormal(p);
      vec3 col = shade(p, rd, n);
      col = col / (1.0 + col * 0.18);
      outc = vec4(col, 1.0);
    } else if (minRatio < 1.0) {
      // Near miss: shade the closest point and blend by coverage.
      vec3 p = ro + rd * tMin;
      vec3 n = calcNormal(p);
      vec3 col = shade(p, rd, n);
      col = col / (1.0 + col * 0.18);
      outc = vec4(col, 1.0 - clamp(minRatio, 0.0, 1.0));
    }
  }
  if (outc.a < 0.999 && uFloor > 0.001 && rd.y < 0.0) {
    // Soft contact shadow on an invisible floor plane.
    float tf = (-1.25 - ro.y) / rd.y;
    vec3 hp = ro + rd * tf;
    float s = exp(-dot(hp.xz, hp.xz) * 2.2) * 0.2 * uFloor;
    outc = vec4(outc.rgb * outc.a / max(outc.a + s * (1.0 - outc.a), 1e-4), outc.a + s * (1.0 - outc.a));
  }
  gl_FragColor = vec4(outc.rgb * outc.a, outc.a) * uAlpha;
}`;
