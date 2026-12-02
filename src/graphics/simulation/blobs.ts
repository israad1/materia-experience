/**
 * Droplet dynamics for the liquid sculpture.
 *
 * Six metaballs are integrated on the CPU (cheap: 6 bodies) and uploaded as
 * uniforms; the raymarcher blends them with a smooth union. The physical
 * parameters act on this integrator, so lab controls change real dynamics
 * rather than only colours:
 *   tension   → spring stiffness toward the core and smooth-union radius
 *   viscosity → velocity damping
 *   gravity   → constant downward acceleration
 *   turbulence/temperature → stochastic forcing
 *   pressure  → radius compression
 */
import type { PhysicalParams } from '../../lab/params';

export const BLOB_COUNT = 6;

interface Body {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number;
  phase: number;
  orbit: number;
  tilt: number;
}

/** Deterministic hash noise in [-1, 1]. */
function noise1(t: number, seed: number): number {
  const s = Math.sin(t * 1.31 + seed * 12.9898) * 0.5 + Math.sin(t * 0.73 + seed * 4.1414) * 0.35 + Math.sin(t * 2.17 + seed * 7.77) * 0.15;
  return s;
}

export class BlobField {
  readonly data = new Float32Array(BLOB_COUNT * 4);
  private bodies: Body[] = [];
  private time = 0;
  /** Kinetic energy of the droplets, smoothed, for the live readout. */
  energy = 0;

  constructor() {
    const radii = [0.62, 0.42, 0.37, 0.33, 0.28, 0.24];
    for (let i = 0; i < BLOB_COUNT; i++) {
      this.bodies.push({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        r: radii[i],
        phase: (i / BLOB_COUNT) * Math.PI * 2,
        orbit: i === 0 ? 0 : 0.68 + (i % 3) * 0.14,
        tilt: (i * 0.7) % 1.4 - 0.7,
      });
    }
    this.reset();
  }

  reset(): void {
    for (const b of this.bodies) {
      const a = this.anchor(b, 0, 1);
      b.x = a[0]; b.y = a[1]; b.z = a[2];
      b.vx = b.vy = b.vz = 0;
    }
    this.time = 0;
    this.write(1);
  }

  private anchor(b: Body, t: number, spread: number): [number, number, number] {
    if (b.orbit === 0) return [0, 0, 0];
    const a = b.phase + t * (0.35 + b.orbit * 0.2);
    const r = b.orbit * spread;
    return [Math.cos(a) * r, Math.sin(a * 0.7 + b.tilt) * r * 0.55, Math.sin(a) * r * 0.8];
  }

  /** Apply an impulse at an object-space point (pointer interaction). */
  impulse(px: number, py: number, pz: number, dx: number, dy: number, strength: number): void {
    for (const b of this.bodies) {
      const d = Math.hypot(b.x - px, b.y - py, b.z - pz);
      const w = Math.exp(-d * d * 2.5) * strength;
      b.vx += dx * w;
      b.vy += dy * w;
      b.vz += (b.z - pz) * w * 0.5;
    }
  }

  step(dt: number, p: PhysicalParams): void {
    const speed = 0.15 + p.speed * 1.7;
    const h = Math.min(dt, 1 / 30) * speed;
    this.time += h;
    const stiffness = 3 + p.tension * 22;
    const damping = 0.6 + p.viscosity * 9;
    const gravity = p.gravity * 3.2;
    const agitation = p.turbulence * 5 + p.temperature * 3.5;
    const spread = 1 - p.tension * 0.35 + p.temperature * 0.25;

    let e = 0;
    const subs = 2;
    const sh = h / subs;
    for (let s = 0; s < subs; s++) {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        const [ax, ay, az] = this.anchor(b, this.time, spread);
        // The core is heavier: weaker forcing, same spring.
        const mass = i === 0 ? 3 : 1;
        let fx = (ax - b.x) * stiffness;
        let fy = (ay - b.y) * stiffness - gravity * (i === 0 ? 0.4 : 1);
        let fz = (az - b.z) * stiffness;
        fx += noise1(this.time * 1.7, i * 3 + 1) * agitation;
        fy += noise1(this.time * 1.9, i * 3 + 2) * agitation;
        fz += noise1(this.time * 1.5, i * 3 + 3) * agitation;
        b.vx += ((fx - b.vx * damping) / mass) * sh;
        b.vy += ((fy - b.vy * damping) / mass) * sh;
        b.vz += ((fz - b.vz * damping) / mass) * sh;
        b.x += b.vx * sh;
        b.y += b.vy * sh;
        b.z += b.vz * sh;
        // Keep everything inside the raymarch bounding volume.
        const len = Math.hypot(b.x, b.y, b.z);
        const lim = 1.3 - b.r * 0.5;
        if (len > lim) {
          const k = lim / len;
          b.x *= k; b.y *= k; b.z *= k;
          b.vx *= 0.5; b.vy *= 0.5; b.vz *= 0.5;
        }
        if (s === subs - 1) e += 0.5 * mass * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      }
    }
    this.energy += (e - this.energy) * 0.1;
    this.write(1.12 - p.pressure * 0.38);
  }

  private write(radiusScale: number): void {
    this.bodies.forEach((b, i) => {
      this.data[i * 4] = b.x;
      this.data[i * 4 + 1] = b.y;
      this.data[i * 4 + 2] = b.z;
      this.data[i * 4 + 3] = b.r * radiusScale;
    });
  }
}
