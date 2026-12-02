/**
 * Particle target shapes. Each returns a Float32Array of `count` xyzw points
 * (w = per-particle random), written into a float DataTexture so the GPU
 * simulation can attract each particle to its slot.
 */
export type Rng = () => number;

/** Small deterministic PRNG so shapes (and tests) are reproducible. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function out(count: number): Float32Array {
  return new Float32Array(count * 4);
}

/** Cubic lattice matching the raymarched crystal: octahedral nodes joined by bonds. */
export function lattice(count: number, rng: Rng, cell = 0.46, radius = 1.32): Float32Array {
  const nodes: [number, number, number][] = [];
  const n = Math.ceil(radius / cell);
  for (let x = -n; x <= n; x++)
    for (let y = -n; y <= n; y++)
      for (let z = -n; z <= n; z++) {
        const p: [number, number, number] = [x * cell, y * cell, z * cell];
        if (Math.hypot(...p) <= radius - 0.05) nodes.push(p);
      }
  const a = out(count);
  for (let i = 0; i < count; i++) {
    const node = nodes[Math.floor(rng() * nodes.length)];
    let x: number, y: number, z: number;
    if (rng() < 0.6) {
      // Octahedron surface around the node: |x|+|y|+|z| = s.
      const s = 0.17;
      let u = rng(), v = rng();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v;
      x = u * s * (rng() < 0.5 ? -1 : 1);
      y = v * s * (rng() < 0.5 ? -1 : 1);
      z = w * s * (rng() < 0.5 ? -1 : 1);
    } else {
      // Along a bond toward a neighbour.
      const axis = Math.floor(rng() * 3);
      const t = (rng() - 0.5) * cell;
      x = axis === 0 ? t : 0;
      y = axis === 1 ? t : 0;
      z = axis === 2 ? t : 0;
    }
    a.set([node[0] + x, node[1] + y, node[2] + z, rng()], i * 4);
  }
  return a;
}

export function sphereShell(count: number, rng: Rng, radius = 1.6, thickness = 0.06): Float32Array {
  const a = out(count);
  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const th = rng() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const r = radius + (rng() - 0.5) * thickness * 2;
    a.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r, rng()], i * 4);
  }
  return a;
}

/** A flattened spiral vortex, slightly tilted toward the viewer. */
export function vortex(count: number, rng: Rng, radius = 2.4): Float32Array {
  const a = out(count);
  const tilt = 0.5;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = 0; i < count; i++) {
    const r = Math.pow(rng(), 0.6) * radius;
    const arm = Math.floor(rng() * 3);
    const th = arm * ((Math.PI * 2) / 3) + r * 2.1 + (rng() - 0.5) * (0.5 / (0.4 + r));
    const y = (rng() - 0.5) * 0.18 * (1.2 - r / radius);
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    a.set([x, y * ct - z * st, y * st + z * ct, rng()], i * 4);
  }
  return a;
}

export function point(count: number, rng: Rng, radius = 0.035): Float32Array {
  return sphereShell(count, rng, radius, radius);
}

/**
 * Sample filled pixels from an alpha mask (e.g. rendered text) and map them to
 * world space, centred, `width` units wide.
 */
export function fromMask(mask: Uint8ClampedArray, w: number, h: number, count: number, rng: Rng, width: number, depth = 0.12): Float32Array {
  const filled: number[] = [];
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) if (mask[(y * w + x) * 4 + 3] > 140) filled.push(x, y);
  const a = out(count);
  const pts = filled.length / 2;
  if (pts === 0) return sphereShell(count, rng);
  const s = width / w;
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rng() * pts) * 2;
    const x = (filled[k] + rng() - w / 2) * s;
    const y = -(filled[k + 1] + rng() - h / 2) * s;
    a.set([x, y, (rng() - 0.5) * depth, rng()], i * 4);
  }
  return a;
}

/** Render a line of text with the display face into an offscreen canvas and return its pixels. */
export function rasterText(text: string, weight = 800, stretch = '100%'): { data: Uint8ClampedArray; w: number; h: number } {
  const w = 1200;
  const h = 300;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { data: new Uint8ClampedArray(w * h * 4), w, h };
  let size = 260;
  const font = (s: number) => `${weight} ${stretch === '100%' ? '' : ''}${s}px "Bricolage Grotesque Variable", "Arial Black", sans-serif`;
  ctx.font = font(size);
  const m = ctx.measureText(text).width;
  if (m > w * 0.96) size = Math.floor((size * w * 0.96) / m);
  ctx.font = font(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}
