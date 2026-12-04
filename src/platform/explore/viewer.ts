/**
 * Reusable structure viewer. three.js (WebGL) with instanced atoms and bonds, unit cell,
 * boundary images, Miller planes, coordination polyhedra, picking for distances and angles,
 * labels, and PNG export. Without WebGL it falls back to an orthographic 2D canvas with the
 * same picking and measurements.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { element } from '../../sci/elements';
import { addv, cartToFrac, convexHull, coordination, findBonds, fracToCart, millerPolygon, type Structure, type Vec3 } from '../../sci/structure';
import { h } from '../dom';

export type Representation = 'ball-stick' | 'space-filling' | 'sticks';

export interface ViewOptions {
  rep: Representation;
  /** Draw periodic images of atoms that sit on cell faces, edges and corners. */
  boundary: boolean;
  cell: boolean;
  plane: { h: number; k: number; l: number; offset: number } | null;
  polyhedra: boolean;
  labels: boolean;
}

/** A drawn atom: index into the structure plus the position it is drawn at (may be a periodic image). */
export interface DrawnAtom {
  index: number;
  el: string;
  pos: Vec3;
}

const DEFAULT: ViewOptions = { rep: 'ball-stick', boundary: true, cell: true, plane: null, polyhedra: false, labels: false };

export function hasWebGL(): boolean {
  try {
    if (document.documentElement.dataset.gfx === 'static') return false;
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

/** Atoms to draw, including boundary images within ε of 1 in fractional coordinates. */
export function drawnAtoms(s: Structure, boundary: boolean): DrawnAtom[] {
  const out: DrawnAtom[] = s.atoms.map((a, i) => ({ index: i, el: a.el, pos: a.pos }));
  if (!s.lattice || !boundary || s.atoms.length > 4000) return out;
  const eps = 0.02;
  s.atoms.forEach((a, i) => {
    const f = cartToFrac(a.pos, s.lattice!).map((v) => v - Math.floor(v + 1e-9)) as Vec3;
    const shifts = f.map((v) => (v < eps ? [0, 1] : [0]));
    for (const x of shifts[0]) for (const y of shifts[1]) for (const z of shifts[2]) if (x || y || z) out.push({ index: i, el: a.el, pos: fracToCart([f[0] + x, f[1] + y, f[2] + z], s.lattice!) });
  });
  return out;
}

const radiusFor = (el: string, rep: Representation) => {
  const r = element(el).rcov;
  return rep === 'space-filling' ? r * 1.25 + 0.35 : rep === 'sticks' ? 0.16 : 0.16 + r * 0.22;
};

export class StructureViewer {
  readonly el: HTMLElement;
  readonly gl: boolean;
  private s: Structure | null = null;
  private atoms: DrawnAtom[] = [];
  private opts: ViewOptions = { ...DEFAULT };
  private selected: number[] = []; // indices into this.atoms
  private selectCb: (sel: DrawnAtom[]) => void = () => {};
  private overlay: HTMLElement;
  // WebGL
  private renderer?: THREE.WebGLRenderer;
  private scene?: THREE.Scene;
  private camera?: THREE.OrthographicCamera;
  private controls?: OrbitControls;
  private group?: THREE.Group;
  private atomMeshes: { mesh: THREE.InstancedMesh; map: number[] }[] = [];
  private frame = 0;
  // 2D fallback
  private canvas2d?: HTMLCanvasElement;
  private yaw = 0.7;
  private pitch = -0.4;
  private zoom = 1;
  private center: Vec3 = [0, 0, 0];
  private extent = 10;

  constructor() {
    this.gl = hasWebGL();
    this.overlay = h('div', { class: 'viewer__labels', 'aria-hidden': 'true' });
    this.el = h('div', { class: 'viewer', tabindex: 0, role: 'application', 'aria-roledescription': 'structure viewer', 'aria-label': 'Structure viewer. Drag to rotate, scroll or press plus and minus to zoom, arrow keys to rotate, click an atom to select it.' }, this.overlay);
    if (this.gl) this.initGL();
    else this.init2D();
    this.el.addEventListener('keydown', (e) => this.key(e));
    new ResizeObserver(() => this.resize()).observe(this.el);
  }

  onSelect(cb: (sel: DrawnAtom[]) => void): void {
    this.selectCb = cb;
  }

  load(s: Structure): void {
    this.s = s;
    this.selected = [];
    this.build();
    this.fit();
    this.selectCb([]);
  }

  set(o: Partial<ViewOptions>): void {
    this.opts = { ...this.opts, ...o };
    this.build();
  }

  get options(): ViewOptions {
    return this.opts;
  }

  clearSelection(): void {
    this.selected = [];
    this.build();
    this.selectCb([]);
  }

  /** PNG data URL of the current view. */
  png(): string {
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/png');
    }
    return this.canvas2d!.toDataURL('image/png');
  }

  private fit(): void {
    if (!this.s) return;
    const pts = this.atoms.map((a) => a.pos);
    if (this.s.lattice) for (let i = 0; i < 8; i++) pts.push(fracToCart([i & 1, (i >> 1) & 1, (i >> 2) & 1], this.s.lattice));
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const p of pts)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    this.center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    this.extent = Math.max(2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 1);
    this.zoom = 1;
    if (this.camera && this.controls) {
      const c = new THREE.Vector3(...this.center);
      this.controls.target.copy(c);
      this.camera.position.copy(c.clone().add(new THREE.Vector3(1, 0.7, 1.4).normalize().multiplyScalar(this.extent * 4)));
      this.camera.zoom = 1;
      this.camera.lookAt(c);
      this.controls.update();
      this.resize();
    }
    this.render();
  }

  // ------------------------------------------------------------------ input
  private key(e: KeyboardEvent): void {
    const rot = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (rot) {
      e.preventDefault();
      if (this.camera && this.controls) {
        const off = this.camera.position.clone().sub(this.controls.target);
        off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -rot[0]);
        const right = new THREE.Vector3().crossVectors(this.camera.up, off).normalize();
        off.applyAxisAngle(right, rot[1]);
        this.camera.position.copy(this.controls.target.clone().add(off));
        this.camera.lookAt(this.controls.target);
      } else {
        this.yaw += rot[0];
        this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + rot[1]));
      }
      this.render();
    } else if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault();
      const f = e.key === '-' ? 1 / 1.15 : 1.15;
      if (this.camera) {
        this.camera.zoom = Math.max(0.2, Math.min(20, this.camera.zoom * f));
        this.camera.updateProjectionMatrix();
      } else this.zoom = Math.max(0.2, Math.min(20, this.zoom * f));
      this.render();
    } else if (e.key === 'Escape') this.clearSelection();
  }

  private pick(index: number | null): void {
    if (index === null) return;
    const at = this.selected.indexOf(index);
    if (at >= 0) this.selected.splice(at, 1);
    else {
      this.selected.push(index);
      if (this.selected.length > 3) this.selected.shift();
    }
    this.build();
    this.selectCb(this.selected.map((i) => this.atoms[i]));
  }

  // ------------------------------------------------------------------ WebGL
  private initGL(): void {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r.setClearColor(0x0c0d10, 1);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x303040, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1, 2, 3);
    this.camera.add(key);
    this.scene.add(this.camera);
    this.el.prepend(r.domElement);
    r.domElement.style.touchAction = 'none';
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = false;
    this.controls.addEventListener('change', () => this.render());
    let down: { x: number; y: number } | null = null;
    r.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const rect = r.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, this.camera!);
      const hits = ray.intersectObjects(this.atomMeshes.map((m) => m.mesh));
      if (hits.length && hits[0].instanceId !== undefined) {
        const m = this.atomMeshes.find((x) => x.mesh === hits[0].object)!;
        this.pick(m.map[hits[0].instanceId]);
      }
    });
  }

  private build(): void {
    if (!this.s) return;
    this.atoms = drawnAtoms(this.s, this.opts.boundary);
    if (!this.gl) return this.render();
    const g = new THREE.Group();
    if (this.group) {
      this.scene!.remove(this.group);
      this.group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    this.group = g;
    this.atomMeshes = [];
    const rep = this.opts.rep;
    const big = this.atoms.length > 3000;
    const sphere = new THREE.SphereGeometry(1, big ? 10 : 24, big ? 8 : 16);
    const byEl = new Map<string, number[]>();
    this.atoms.forEach((a, i) => (byEl.get(a.el) ?? byEl.set(a.el, []).get(a.el)!).push(i));
    const m4 = new THREE.Matrix4();
    for (const [el, idx] of byEl) {
      const mat = new THREE.MeshStandardMaterial({ color: element(el).color, roughness: 0.45, metalness: 0.05 });
      const mesh = new THREE.InstancedMesh(sphere, mat, idx.length);
      const r = radiusFor(el, rep);
      idx.forEach((ai, k) => {
        const p = this.atoms[ai].pos;
        m4.makeScale(r, r, r).setPosition(p[0], p[1], p[2]);
        mesh.setMatrixAt(k, m4);
      });
      mesh.computeBoundingSphere();
      g.add(mesh);
      this.atomMeshes.push({ mesh, map: idx });
    }
    // Bonds: half-cylinders coloured by each end's element.
    if (rep !== 'space-filling') {
      const bonds = this.s.bonds?.length ? this.s.bonds.map(([i, j]) => ({ i, j, image: [0, 0, 0] as Vec3 })) : findBonds(this.s);
      const segs: [Vec3, Vec3, string][] = [];
      for (const b of bonds.slice(0, 60000)) {
        const pi = this.s.atoms[b.i].pos;
        const pj = this.s.lattice ? addv(this.s.atoms[b.j].pos, fracToCart(b.image, this.s.lattice)) : this.s.atoms[b.j].pos;
        const mid: Vec3 = [(pi[0] + pj[0]) / 2, (pi[1] + pj[1]) / 2, (pi[2] + pj[2]) / 2];
        segs.push([pi, mid, this.s.atoms[b.i].el], [pj, mid, this.s.atoms[b.j].el]);
      }
      const cyl = new THREE.CylinderGeometry(1, 1, 1, big ? 6 : 12, 1, true);
      const byCol = new Map<string, [Vec3, Vec3][]>();
      for (const [a, b, el] of segs) (byCol.get(el) ?? byCol.set(el, []).get(el)!).push([a, b]);
      const up = new THREE.Vector3(0, 1, 0);
      const br = rep === 'sticks' ? 0.16 : 0.09;
      for (const [el, list] of byCol) {
        const mesh = new THREE.InstancedMesh(cyl, new THREE.MeshStandardMaterial({ color: element(el).color, roughness: 0.5 }), list.length);
        list.forEach(([a, b], k) => {
          const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
          const dir = vb.clone().sub(va);
          const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
          m4.compose(va.clone().add(vb).multiplyScalar(0.5), q, new THREE.Vector3(br, dir.length(), br));
          mesh.setMatrixAt(k, m4);
        });
        g.add(mesh);
      }
    }
    // Unit cell
    if (this.s.lattice && this.opts.cell) {
      const L = this.s.lattice;
      const pts: number[] = [];
      for (let a = 0; a < 8; a++)
        for (let b = a + 1; b < 8; b++) {
          const d = a ^ b;
          if (d !== 1 && d !== 2 && d !== 4) continue;
          pts.push(...fracToCart([a & 1, (a >> 1) & 1, (a >> 2) & 1], L), ...fracToCart([b & 1, (b >> 1) & 1, (b >> 2) & 1], L));
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xd3d6db, transparent: true, opacity: 0.55 })));
    }
    // Miller plane
    const pl = this.opts.plane;
    if (pl && this.s.lattice) {
      const poly = millerPolygon(this.s.lattice, pl.h, pl.k, pl.l, pl.offset);
      if (poly.length >= 3) {
        const pos: number[] = [];
        for (let i = 1; i < poly.length - 1; i++) pos.push(...poly[0], ...poly[i], ...poly[i + 1]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff531f, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })));
      }
    }
    // Coordination polyhedron around the first selected atom
    if (this.opts.polyhedra && this.selected.length) {
      const a = this.atoms[this.selected[0]];
      const c = coordination(this.s, a.index);
      const shift: Vec3 = [a.pos[0] - this.s.atoms[a.index].pos[0], a.pos[1] - this.s.atoms[a.index].pos[1], a.pos[2] - this.s.atoms[a.index].pos[2]];
      const nb = c.neighbours.map((n) => addv(n.pos, shift));
      const faces = convexHull(nb);
      if (faces.length) {
        const pos: number[] = [];
        for (const [i, j, k] of faces) pos.push(...nb[i], ...nb[j], ...nb[k]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9887ef, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
        g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 1), new THREE.LineBasicMaterial({ color: 0xb8acf5 })));
      }
    }
    // Selection halos
    for (const si of this.selected) {
      const a = this.atoms[si];
      const r = radiusFor(a.el, rep) * 1.35 + 0.08;
      const halo = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff531f, wireframe: true, transparent: true, opacity: 0.45 }));
      halo.position.set(...a.pos);
      g.add(halo);
    }
    this.scene!.add(g);
    this.render();
  }

  private resize(): void {
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    if (this.renderer && this.camera) {
      this.renderer.setSize(w, hgt, false);
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      const asp = w / hgt;
      const e = this.extent;
      this.camera.left = -e * asp;
      this.camera.right = e * asp;
      this.camera.top = e;
      this.camera.bottom = -e;
      this.camera.updateProjectionMatrix();
    }
    this.render();
  }

  private render(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
        this.labels((p) => {
          const v = new THREE.Vector3(...p).project(this.camera!);
          return [((v.x + 1) / 2) * this.el.clientWidth, ((1 - v.y) / 2) * this.el.clientHeight];
        });
      } else this.draw2D();
    });
  }

  /** Element labels (option) and selection numbers, positioned over the canvas. */
  private labels(project: (p: Vec3) => [number, number]): void {
    const items: [string, Vec3, boolean][] = [];
    this.selected.forEach((si, k) => items.push([`${k + 1}: ${this.atoms[si].el}${this.atoms[si].index + 1}`, this.atoms[si].pos, true]));
    if (this.opts.labels && this.atoms.length <= 300) this.atoms.forEach((a) => !this.selected.includes(this.atoms.indexOf(a)) && items.push([a.el, a.pos, false]));
    if (this.s?.lattice && this.opts.cell) {
      const L = this.s.lattice;
      items.push(['a', fracToCart([1.08, 0, 0], L), false], ['b', fracToCart([0, 1.08, 0], L), false], ['c', fracToCart([0, 0, 1.08], L), false]);
    }
    this.overlay.replaceChildren(
      ...items.map(([t, p, sel]) => {
        const [x, y] = project(p);
        return h('span', { class: `viewer__label${sel ? ' is-sel' : ''}`, style: `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` }, t);
      }),
    );
  }

  // ------------------------------------------------------------------ 2D fallback
  private init2D(): void {
    const c = h('canvas', { role: 'img', 'aria-label': 'Structure drawn in 2D (WebGL is unavailable).' });
    this.canvas2d = c;
    this.el.prepend(c);
    this.el.dataset.mode = '2d';
    let drag: { x: number; y: number; moved: boolean } | null = null;
    c.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, moved: false };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      this.yaw += dx * 0.01;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.01));
      drag.x = e.clientX;
      drag.y = e.clientY;
      this.render();
    });
    c.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved) {
        const r = c.getBoundingClientRect();
        this.pick(this.nearest2D(e.clientX - r.left, e.clientY - r.top));
      }
      drag = null;
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.2, Math.min(20, this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      this.render();
    }, { passive: false });
  }

  private proj2D(): (p: Vec3) => [number, number, number] {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const s = (Math.min(W, H) / (2 * this.extent)) * this.zoom;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const [ox, oy, oz] = this.center;
    return (p) => {
      const x = p[0] - ox, y = p[1] - oy, z = p[2] - oz;
      const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;
      const y1 = cp * y - sp * z1, z2 = sp * y + cp * z1;
      return [W / 2 + x1 * s, H / 2 - y1 * s, z2];
    };
  }

  private nearest2D(x: number, y: number): number | null {
    const P = this.proj2D();
    let best: number | null = null, bd = 18;
    this.atoms.forEach((a, i) => {
      const [px, py] = P(a.pos);
      const d = Math.hypot(px - x, py - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private draw2D(): void {
    const c = this.canvas2d;
    if (!c || !this.s) return;
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    c.style.width = '100%';
    c.style.height = '100%';
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0c0d10';
    g.fillRect(0, 0, W, H);
    const P = this.proj2D();
    const s = (Math.min(W, H) / (2 * this.extent)) * this.zoom;
    if (this.s.lattice && this.opts.cell) {
      g.strokeStyle = 'rgba(211,214,219,0.5)';
      for (let a = 0; a < 8; a++)
        for (let b = a + 1; b < 8; b++) {
          const d = a ^ b;
          if (d !== 1 && d !== 2 && d !== 4) continue;
          const p = P(fracToCart([a & 1, (a >> 1) & 1, (a >> 2) & 1], this.s.lattice));
          const q = P(fracToCart([b & 1, (b >> 1) & 1, (b >> 2) & 1], this.s.lattice));
          g.beginPath();
          g.moveTo(p[0], p[1]);
          g.lineTo(q[0], q[1]);
          g.stroke();
        }
    }
    if (this.opts.rep !== 'space-filling' && this.atoms.length < 5000) {
      const bonds = this.s.bonds?.length ? this.s.bonds.map(([i, j]) => ({ i, j, image: [0, 0, 0] as Vec3 })) : findBonds(this.s);
      g.strokeStyle = 'rgba(200,200,210,0.7)';
      g.lineWidth = this.opts.rep === 'sticks' ? 3 : 2;
      for (const b of bonds) {
        const pj = this.s.lattice ? addv(this.s.atoms[b.j].pos, fracToCart(b.image, this.s.lattice)) : this.s.atoms[b.j].pos;
        const p = P(this.s.atoms[b.i].pos), q = P(pj);
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      }
    }
    const order = this.atoms.map((a, i) => ({ i, p: P(a.pos) })).sort((a, b) => a.p[2] - b.p[2]);
    for (const { i, p } of order) {
      const a = this.atoms[i];
      g.fillStyle = element(a.el).color;
      g.beginPath();
      g.arc(p[0], p[1], Math.max(1.5, radiusFor(a.el, this.opts.rep) * s), 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = this.selected.includes(i) ? '#ff531f' : 'rgba(0,0,0,0.5)';
      g.lineWidth = this.selected.includes(i) ? 3 : 1;
      g.stroke();
    }
    this.labels((p) => {
      const q = P(p);
      return [q[0], q[1]];
    });
  }
}
