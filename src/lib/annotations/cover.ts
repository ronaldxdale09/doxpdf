/**
 * The opaque rectangle an inline text edit paints over the original glyphs.
 *
 * The annotation box grows as the user types (sideways for a single run,
 * downward for a reflowed paragraph) so the replacement stays visible and
 * exports in full. The **cover** must not follow it blindly:
 *
 *  - shrinking it below the original would uncover the glyphs it is hiding;
 *  - growing it past the neighbouring content would silently erase that content
 *    (the bake paints a filled rectangle — there is no undo for the reader).
 *
 * So the fill is clamped to `[original, room-before-the-next-block]`. Text that
 * outgrows the room overlaps its neighbour — visibly wrong and fixable, rather
 * than invisibly destructive. Screen and bake both go through this function so
 * what you see is what is written.
 */
import type { Annotation } from "@/types/annotations";

export interface CoverBox {
  width: number;
  height: number;
}

function clampAxis(current: number, min: number, max: number): number {
  // `min` wins if the two bounds cross (a run wider than the room to its right).
  return Math.max(min, Math.min(current, Math.max(min, max)));
}

/** Size (points) of the cover fill for an inline edit. */
export function coverBox(a: Annotation): CoverBox {
  return {
    width: clampAxis(
      a.width,
      a.coverWidth ?? a.width,
      a.coverMaxWidth ?? Infinity,
    ),
    height: clampAxis(
      a.height,
      a.coverHeight ?? a.height,
      a.coverMaxHeight ?? Infinity,
    ),
  };
}
