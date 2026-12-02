/**
 * Chromium can apply SVG filters inside `backdrop-filter`, which lets the
 * glass genuinely refract what is behind it. We generate a displacement map
 * (edges bend inward like a thick lens; the centre stays true) and enable it
 * only where supported. Other engines keep the layered CSS glass.
 */
function displacementMap(size = 128): string {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1;
      const v = (y / (size - 1)) * 2 - 1;
      // Superellipse distance gives a rounded-rectangle rim.
      const d = Math.pow(Math.pow(Math.abs(u), 4) + Math.pow(Math.abs(v), 4), 0.25);
      const t = Math.min(1, Math.max(0, (d - 0.55) / 0.45));
      const bend = t * t * (3 - 2 * t);
      const i = (y * size + x) * 4;
      img.data[i] = Math.round(128 - u * bend * 127);
      img.data[i + 1] = Math.round(128 - v * bend * 127);
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

export function lensSupported(): boolean {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => b.brand === 'Chromium');
}

export function installLens(): void {
  if (!lensSupported()) return;
  const map = displacementMap();
  if (!map) return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="liquid-lens" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">
    <feImage href="${map}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="0.08" xChannelSelector="R" yChannelSelector="G"/>
  </filter>`;
  document.body.append(svg);
  document.documentElement.classList.add('lens-capable');
}
