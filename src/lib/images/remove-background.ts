/**
 * On-device background removal for signatures, stamps, logos and photos.
 *
 * The whole point of DoxPDF is that nothing leaves the tab, so a hosted
 * cutout API is out, and a segmentation model would mean shipping tens of
 * megabytes of weights for a feature most people use on a photo of ink on
 * paper. Instead this is a tuned classical pipeline, which for the dominant
 * case (dark marks on a light page) is not a compromise — it is *more* exact
 * than a learned matte, because the boundary it has to find is a colour
 * boundary rather than a semantic one.
 *
 * Two modes:
 *
 *  - **paper** — estimates the background *locally* rather than assuming one
 *    flat colour, so a phone photo with a shadow gradient across the page, or
 *    an off-white scan, still keys cleanly. The estimate is a max-pooled,
 *    bilinearly-upsampled copy of the image: thin ink strokes disappear under
 *    a wide enough max filter, leaving the paper behind them.
 *  - **colour** — keys against a single colour (auto-sampled from the border,
 *    or picked with the eyedropper), optionally only where that colour is
 *    connected to the edge of the image, so the white inside a logo's counters
 *    survives.
 *
 * Both compare in **CIE Lab**, not RGB: RGB distance badly misjudges how
 * different two colours look, which shows up as ragged edges exactly where a
 * signature's anti-aliased strokes need the most care. Alpha comes out of a
 * smoothstep across a tolerance band rather than a hard cut, so strokes keep
 * their anti-aliasing instead of turning into jagged 1-bit edges.
 */

export type RemoveBgMode = "paper" | "color";

export interface RemoveBgOptions {
  mode: RemoveBgMode;
  /** Key colour as sRGB 0-255. Null uses the auto-sampled border colour. */
  keyColor?: [number, number, number] | null;
  /** 0-1. How different from the background a pixel may be and still go. */
  tolerance: number;
  /** 0-1. Width of the partial-alpha band at the boundary. */
  softness: number;
  /** Colour mode only: remove only background reachable from the border. */
  edgesOnly: boolean;
}

export const DEFAULT_OPTIONS: RemoveBgOptions = {
  mode: "paper",
  keyColor: null,
  tolerance: 0.45,
  softness: 0.35,
  edgesOnly: true,
};

/** Per-image work that doesn't depend on the sliders, computed once. */
export interface PreparedImage {
  width: number;
  height: number;
  /** Original pixels, untouched — every pass reads from here. */
  rgba: Uint8ClampedArray;
  /** Lab triples, one per pixel. */
  lab: Float32Array;
  /** Lab of the locally-estimated background, one per pixel (paper mode). */
  bgLab: Float32Array;
  /** Dominant border colour (sRGB), the default key for colour mode. */
  borderColor: [number, number, number];
  /** True when the subject is darker than its background (ink on paper). */
  darkOnLight: boolean;
}

/* ------------------------------------------------------------------ colour */

// sRGB → linear, then → CIE XYZ (D65), then → Lab. Standard formulae; written
// out rather than pulled in as a dependency since it's the only colour maths
// this feature needs.
function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function labFinv(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : t / 0.1284 + 4 / 29;
}

/** sRGB 0-255 → CIE Lab, written into `out` at `i`. */
function rgbToLab(r: number, g: number, b: number, out: Float32Array, i: number) {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  // D65 reference white, already divided out.
  const x = labFinv((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = labFinv(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = labFinv((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  out[i] = 116 * y - 16;
  out[i + 1] = 500 * (x - y);
  out[i + 2] = 200 * (y - z);
}

/** ΔE (CIE76). Good enough here and far cheaper than CIEDE2000. */
function deltaE(a: Float32Array, i: number, b: Float32Array, j: number): number {
  const dL = a[i] - b[j];
  const da = a[i + 1] - b[j + 1];
  const db = a[i + 2] - b[j + 2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x < edge0 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------- background estimate */

/**
 * Local background estimate: max- (or min-) pool the luminance-carrying channel
 * over a coarse grid, then bilinearly upsample. A stroke narrower than a cell
 * vanishes entirely, so what's left is the page — including its shadows and
 * gradients, which is the whole reason not to use one global colour.
 */
function estimateBackground(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  darkOnLight: boolean,
): Float32Array {
  // ~24 cells across the longer side: wide enough to swallow handwriting,
  // tight enough to track a shadow.
  const cell = Math.max(8, Math.round(Math.max(width, height) / 24));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);

  // Per-cell extreme colour (the "most background-like" pixel in the cell).
  const cellR = new Float32Array(cols * rows);
  const cellG = new Float32Array(cols * rows);
  const cellB = new Float32Array(cols * rows);

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let best = darkOnLight ? -1 : 256;
      let br = 255;
      let bg = 255;
      let bb = 255;
      const y1 = Math.min(height, (cy + 1) * cell);
      const x1 = Math.min(width, (cx + 1) * cell);
      for (let y = cy * cell; y < y1; y++) {
        for (let x = cx * cell; x < x1; x++) {
          const p = (y * width + x) * 4;
          const r = rgba[p];
          const g = rgba[p + 1];
          const b = rgba[p + 2];
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (darkOnLight ? lum > best : lum < best) {
            best = lum;
            br = r;
            bg = g;
            bb = b;
          }
        }
      }
      const c = cy * cols + cx;
      cellR[c] = br;
      cellG[c] = bg;
      cellB[c] = bb;
    }
  }

  // Smooth the cell grid so the upsample doesn't reproduce blocking, then
  // bilinearly sample it back up to full resolution.
  const blur = (src: Float32Array) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy;
            const xx = x + dx;
            if (yy < 0 || yy >= rows || xx < 0 || xx >= cols) continue;
            sum += src[yy * cols + xx];
            n++;
          }
        }
        out[y * cols + x] = sum / n;
      }
    }
    return out;
  };
  const sr = blur(cellR);
  const sg = blur(cellG);
  const sb = blur(cellB);

  const bgLab = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(rows - 1, Math.max(0, y / cell - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(rows - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(cols - 1, Math.max(0, x / cell - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(cols - 1, x0 + 1);
      const tx = fx - x0;
      const mix = (m: Float32Array) =>
        m[y0 * cols + x0] * (1 - tx) * (1 - ty) +
        m[y0 * cols + x1] * tx * (1 - ty) +
        m[y1 * cols + x0] * (1 - tx) * ty +
        m[y1 * cols + x1] * tx * ty;
      rgbToLab(mix(sr), mix(sg), mix(sb), bgLab, (y * width + x) * 3);
    }
  }
  return bgLab;
}

/** Median colour of the outermost ring of pixels — the default key colour. */
function sampleBorder(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { color: [number, number, number]; meanLum: number } {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  const push = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    rs.push(rgba[p]);
    gs.push(rgba[p + 1]);
    bs.push(rgba[p + 2]);
  };
  const stepX = Math.max(1, Math.floor(width / 200));
  const stepY = Math.max(1, Math.floor(height / 200));
  for (let x = 0; x < width; x += stepX) {
    for (let d = 0; d < band; d++) {
      push(x, d);
      push(x, height - 1 - d);
    }
  }
  for (let y = 0; y < height; y += stepY) {
    for (let d = 0; d < band; d++) {
      push(d, y);
      push(width - 1 - d, y);
    }
  }
  const mid = (xs: number[]) => {
    xs.sort((a, b) => a - b);
    return xs[Math.floor(xs.length / 2)] ?? 255;
  };
  const color: [number, number, number] = [mid(rs), mid(gs), mid(bs)];
  return {
    color,
    meanLum: 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2],
  };
}

/* ------------------------------------------------------------------- public */

/** Per-image precomputation. Reused across every slider change. */
export function prepareImage(
  source: CanvasImageSource,
  width: number,
  height: number,
): PreparedImage {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(source, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;

  const { color: borderColor, meanLum } = sampleBorder(rgba, width, height);

  // Compare the border against the whole image: if the frame is brighter than
  // average, the subject is dark on light (the ordinary scan).
  let total = 0;
  const n = width * height;
  const stride = Math.max(1, Math.floor(n / 20000));
  let counted = 0;
  for (let i = 0; i < n; i += stride) {
    const p = i * 4;
    total += 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
    counted++;
  }
  const darkOnLight = meanLum >= total / Math.max(1, counted);

  const lab = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    rgbToLab(rgba[p], rgba[p + 1], rgba[p + 2], lab, i * 3);
  }

  return {
    width,
    height,
    rgba,
    lab,
    bgLab: estimateBackground(rgba, width, height, darkOnLight),
    borderColor,
    darkOnLight,
  };
}

/**
 * Apply the current settings and return new pixels. Cheap enough to re-run on
 * every slider frame — the expensive Lab and background passes already ran in
 * `prepareImage`.
 */
export function applyRemoval(
  img: PreparedImage,
  opts: RemoveBgOptions,
): ImageData {
  const { width, height, rgba, lab, bgLab } = img;
  const n = width * height;
  const out = new Uint8ClampedArray(rgba); // copy — keep the original intact

  // ΔE of ~2.3 is "just noticeable"; ~40 is a different colour entirely. The
  // slider spans a useful range rather than the whole theoretical one.
  const band = 4 + opts.tolerance * 46;
  const feather = Math.max(0.5, opts.softness * band * 0.9);
  const edge0 = Math.max(0, band - feather);
  const edge1 = band;

  const alpha = new Float32Array(n);

  if (opts.mode === "paper") {
    for (let i = 0; i < n; i++) {
      // Distance from the *local* paper colour: 0 on blank page, large on ink.
      alpha[i] = smoothstep(edge0, edge1, deltaE(lab, i * 3, bgLab, i * 3));
    }
  } else {
    const key = opts.keyColor ?? img.borderColor;
    const keyLab = new Float32Array(3);
    rgbToLab(key[0], key[1], key[2], keyLab, 0);
    for (let i = 0; i < n; i++) {
      alpha[i] = smoothstep(edge0, edge1, deltaE(lab, i * 3, keyLab, 0));
    }
    if (opts.edgesOnly) restrictToEdgeConnected(alpha, width, height);
  }

  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    const p = i * 4;
    // Respect any transparency the source already had.
    out[p + 3] = Math.round(rgba[p + 3] * a);
    // Un-blend the paper out of the partially-transparent rim. Without this,
    // every anti-aliased edge keeps a pale halo of the old background, which is
    // exactly what makes a naive cutout look pasted-on.
    if (a > 0.02 && a < 0.98) {
      const j = i * 3;
      const bl = Math.max(0.001, a);
      for (let c = 0; c < 3; c++) {
        const bgc = opts.mode === "paper" ? labToChannel(bgLab, j, c) : -1;
        const back = bgc >= 0 ? bgc : (opts.keyColor ?? img.borderColor)[c];
        out[p + c] = Math.round(
          Math.min(255, Math.max(0, (rgba[p + c] - back * (1 - bl)) / bl)),
        );
      }
    }
  }

  return new ImageData(out, width, height);
}

// Lab → an sRGB channel, for un-blending. Only needed for three values per
// edge pixel, so the round-trip is cheaper than caching a parallel RGB buffer.
function labToChannel(lab: Float32Array, j: number, channel: number): number {
  const L = lab[j];
  const a = lab[j + 1];
  const b = lab[j + 2];
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const f = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 4 / 29) * 0.1284);
  const X = f(fx) * 0.95047;
  const Y = f(fy);
  const Z = f(fz) * 1.08883;
  const lin =
    channel === 0
      ? 3.2406 * X - 1.5372 * Y - 0.4986 * Z
      : channel === 1
        ? -0.9689 * X + 1.8758 * Y + 0.0415 * Z
        : 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const c = lin <= 0.0031308 ? 12.92 * lin : 1.055 * lin ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, c * 255));
}

/**
 * Keep only the background that touches the border. A flood fill from every
 * edge pixel over "would have been removed" pixels; anything it can't reach —
 * the white inside an O, the paper showing through a loop — is restored.
 */
function restrictToEdgeConnected(
  alpha: Float32Array,
  width: number,
  height: number,
) {
  const n = width * height;
  const reached = new Uint8Array(n);
  const stack: number[] = [];
  const CLEAR = 0.5; // below this a pixel counts as background

  const seed = (i: number) => {
    if (alpha[i] < CLEAR && !reached[i]) {
      reached[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }

  while (stack.length) {
    const i = stack.pop()!;
    const x = i % width;
    const y = (i / width) | 0;
    if (x > 0) seed(i - 1);
    if (x < width - 1) seed(i + 1);
    if (y > 0) seed(i - width);
    if (y < height - 1) seed(i + width);
  }

  // Anything the fill never reached is interior — put it back.
  for (let i = 0; i < n; i++) if (!reached[i] && alpha[i] < 1) alpha[i] = 1;
}

/**
 * Pixels → PNG data URL, optionally cropped to what's left. Cropping matters
 * for signatures: the placed annotation should be the ink, not the page it was
 * photographed on.
 */
export function toDataUrl(data: ImageData, autoCrop = true, pad = 2): string {
  const canvas = document.createElement("canvas");
  canvas.width = data.width;
  canvas.height = data.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(data, 0, 0);
  if (!autoCrop) return canvas.toDataURL("image/png");

  const { width, height } = data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data.data[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return canvas.toDataURL("image/png"); // nothing left — don't crop to nothing

  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  const cropped = document.createElement("canvas");
  cropped.width = w;
  cropped.height = h;
  cropped.getContext("2d")!.drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  return cropped.toDataURL("image/png");
}

/** Load a data URL / object URL into an image element. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}
