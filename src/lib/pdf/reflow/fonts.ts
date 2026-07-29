/**
 * Resolve the font a reflowed paragraph is measured, rendered, and baked with —
 * a single source so screen ⇄ export stay identical. Prefers the original
 * embedded program (exact look) when it covers the text; otherwise a bundled
 * metric-compatible face. Bytes are kept in an in-memory registry keyed by id so
 * the on-screen renderer and the bake can both reach them. See
 * `docs/reflow-text-editing.md`.
 */
import { nanoid } from "nanoid";

import { loadEmbeddableFont } from "../fonts/embeddable";
import type { FontIdentity } from "../fonts/identify";

import { createMeasurer, type Measurer } from "./measure";

const byteRegistry = new Map<string, Uint8Array>();
const renderFamilyCache = new Map<Uint8Array, string>();
// One id per distinct font, so repeated edits (and undo/redo cycles) reuse a
// registry entry instead of growing it without bound. Keyed by a stable string:
// the PDF.js `loadedName` for embedded programs, the URL-backed byte object for
// bundled faces (which are shared instances).
const idCache = new Map<string | Uint8Array, string>();
// fontId+size → measurer, so a re-edit doesn't re-parse the font with fontkit.
const measurerCache = new Map<string, Promise<Measurer>>();

function measurerFor(
  fontId: string,
  bytes: Uint8Array,
  size: number,
): Promise<Measurer> {
  const key = `${fontId}:${size}`;
  let m = measurerCache.get(key);
  if (!m) {
    // Don't cache a rejection — a transient fontkit failure would otherwise
    // poison this font for the rest of the session.
    m = createMeasurer(bytes, size).catch((err) => {
      measurerCache.delete(key);
      throw err;
    });
    measurerCache.set(key, m);
  }
  return m;
}

/** Bytes for a resolved reflow font (renderer + bake look them up by id). */
export function getReflowFontBytes(id: string): Uint8Array | null {
  return byteRegistry.get(id) ?? null;
}

/** Drop per-document embedded-font bytes (call when a new file is opened). */
export function clearReflowFonts() {
  byteRegistry.clear();
  idCache.clear();
  measurerCache.clear();
  // `renderFamilyCache` is intentionally kept: the FontFaces it names are still
  // registered in `document.fonts` and safe to reuse across documents.
}

/**
 * The characters a reflow font must be able to draw for editing to be safe: the
 * printable ASCII a user can reach from any keyboard. A subset that covers only
 * the words already on the page would tofu on the next keystroke.
 */
const TYPEABLE =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,;:!?'\"()-";

/** Stable id for a font, so repeated edits reuse one registry entry. */
function idFor(key: string | Uint8Array): string {
  let id = idCache.get(key);
  if (!id) {
    id = `rf-${nanoid(8)}`;
    idCache.set(key, id);
  }
  return id;
}

export interface ReflowFont {
  fontId: string;
  bytes: Uint8Array;
  /** CSS family that renders identically to `bytes` (no synthetic bold/italic). */
  cssFamily: string;
}

/** Register bundled bytes as a FontFace so on-screen render matches the bake. */
async function registerRenderFace(bytes: Uint8Array): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const cached = renderFamilyCache.get(bytes);
  if (cached) return cached;
  const family = `rf-${nanoid(6)}`;
  try {
    const face = new FontFace(family, bytes.slice().buffer);
    await face.load();
    document.fonts.add(face);
    renderFamilyCache.set(bytes, family);
    return family;
  } catch {
    return null;
  }
}

/**
 * Resolve a font for a reflowable paragraph. Returns null when none is faithful
 * and complete (caller then falls back to single-run inline editing).
 */
export async function resolveReflowFont(
  identity: FontIdentity,
  loadedName: string,
  size: number,
  text: string,
): Promise<ReflowFont | null> {
  // 1. Exact: the original embedded program — but only if it can render both the
  //    existing text AND ordinary typing. Embedded fonts are usually *subsets*;
  //    reusing one that lacks, say, "z" would silently bake tofu the moment the
  //    user types it (pdf-lib does not throw on a missing glyph). When the subset
  //    is too thin we fall through to the complete bundled face instead.
  if (identity.embeddedBytes && identity.embeddedBytes.byteLength > 0) {
    try {
      const fontId = idFor(`emb:${loadedName}`);
      const m = await measurerFor(fontId, identity.embeddedBytes, size);
      if (m.covers(text) && m.covers(TYPEABLE)) {
        byteRegistry.set(fontId, identity.embeddedBytes);
        return { fontId, bytes: identity.embeddedBytes, cssFamily: identity.cssFamily };
      }
    } catch {
      // fall through to bundled
    }
  }

  // 2. Metric-compatible bundled face (sans today; serif/mono → caller falls back).
  const bundled = await loadEmbeddableFont(identity.category, identity.bold, identity.italic);
  if (bundled) {
    const family = await registerRenderFace(bundled);
    const fontId = idFor(bundled);
    byteRegistry.set(fontId, bundled);
    return {
      fontId,
      bytes: bundled,
      cssFamily: family ? `"${family}", ${identity.cssFamily}` : identity.cssFamily,
    };
  }

  return null;
}
