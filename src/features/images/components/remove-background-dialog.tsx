"use client";

import { Loader2, Pipette, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DEFAULT_OPTIONS,
  type PreparedImage,
  type RemoveBgMode,
  type RemoveBgOptions,
  applyRemoval,
  loadImage,
  prepareImage,
  toDataUrl,
} from "@/lib/images/remove-background";
import { cn } from "@/lib/utils";

/** Working resolution — big enough for print, small enough to stay interactive. */
const MAX_DIM = 1400;

interface RemoveBackgroundDialogProps {
  /** Source image (data URL). The dialog opens when this is non-null. */
  src: string | null;
  onClose: () => void;
  /** Receives the processed PNG data URL. */
  onApply: (dataUrl: string) => void;
  /** Shown when the user skips removal — omit to hide the skip button. */
  onSkip?: (src: string) => void;
  title?: string;
}

/** Labelled 0-1 range, matching the native-input idiom used elsewhere. */
function Range({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-xs font-medium">
        {label}
        <span className="text-muted-foreground font-mono tabular-nums">
          {Math.round(value * 100)}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-signal w-full"
      />
    </label>
  );
}

/**
 * Remounts per image (via `key`), so each one starts from clean state instead of
 * an effect resetting the previous image's settings.
 */
export function RemoveBackgroundDialog(props: RemoveBackgroundDialogProps) {
  if (!props.src) return null;
  return <Editor key={props.src} {...props} src={props.src} />;
}

function Editor({
  src,
  onClose,
  onApply,
  onSkip,
  title = "Remove background",
}: RemoveBackgroundDialogProps & { src: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preparedRef = useRef<PreparedImage | null>(null);

  const [options, setOptions] = useState<RemoveBgOptions>(DEFAULT_OPTIONS);
  const [busy, setBusy] = useState(true);
  const [picking, setPicking] = useState(false);
  /** Auto-sampled border colour, mirrored into state so render never reads the ref. */
  const [autoKey, setAutoKey] = useState<[number, number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof RemoveBgOptions>(
    key: K,
    value: RemoveBgOptions[K],
  ) => setOptions((o) => ({ ...o, [key]: value }));

  /** Re-run the (cheap) alpha pass and paint the preview. */
  const render = useCallback((opts: RemoveBgOptions) => {
    const prepared = preparedRef.current;
    const canvas = canvasRef.current;
    if (!prepared || !canvas) return;
    canvas.width = prepared.width;
    canvas.height = prepared.height;
    canvas.getContext("2d")?.putImageData(applyRemoval(prepared, opts), 0, 0);
  }, []);

  // Prepare once. State starts at its defaults because the component is keyed
  // on `src`, so there is nothing to reset here.
  useEffect(() => {
    let cancelled = false;
    loadImage(src)
      .then((img) => {
        if (cancelled) return;
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const prepared = prepareImage(img, w, h);
        preparedRef.current = prepared;
        setAutoKey(prepared.borderColor);
        render(DEFAULT_OPTIONS);
        setBusy(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("That image couldn't be read.");
        setBusy(false);
      });

    return () => {
      cancelled = true;
      preparedRef.current = null;
    };
  }, [src, render]);

  // Repaint whenever the settings change. Deliberately synchronous: the alpha
  // pass is a few milliseconds on a 1400px image (the costly Lab and background
  // passes already ran in `prepareImage`), and one render per input event is
  // exactly the cadence a slider drag produces.
  useEffect(() => {
    if (busy) return;
    render(options);
  }, [options, busy, render]);

  /** Eyedropper: sample the ORIGINAL pixel under the click as the key colour. */
  const pickColor = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const prepared = preparedRef.current;
    const canvas = canvasRef.current;
    if (!prepared || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * prepared.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * prepared.height);
    if (x < 0 || y < 0 || x >= prepared.width || y >= prepared.height) return;
    const p = (y * prepared.width + x) * 4;
    setOptions((o) => ({
      ...o,
      mode: "color",
      keyColor: [prepared.rgba[p], prepared.rgba[p + 1], prepared.rgba[p + 2]],
    }));
    setPicking(false);
  };

  const apply = () => {
    const prepared = preparedRef.current;
    if (!prepared) return;
    onApply(toDataUrl(applyRemoval(prepared, options), true));
  };

  const key = options.keyColor ?? autoKey;

  return (
    <Dialog
      open
      onOpenChange={(o: boolean) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Processed on your device — the image is never uploaded.
          </DialogDescription>
        </DialogHeader>

        {/* Preview on a checkerboard so transparency is unmistakable. */}
        <div
          className="relative grid min-h-44 place-items-center overflow-hidden rounded-lg border p-2"
          style={{
            backgroundImage:
              "repeating-conic-gradient(rgba(120,120,120,.20) 0% 25%, transparent 0% 50%)",
            backgroundSize: "16px 16px",
          }}
        >
          {busy && (
            <div className="text-muted-foreground absolute inset-0 z-10 grid place-items-center backdrop-blur-sm">
              <Loader2 className="size-5 animate-spin" />
            </div>
          )}
          {error ? (
            <p className="text-muted-foreground text-sm">{error}</p>
          ) : (
            <canvas
              ref={canvasRef}
              onClick={picking ? pickColor : undefined}
              className={cn(
                "max-h-64 w-auto max-w-full object-contain",
                picking && "cursor-crosshair",
              )}
            />
          )}
        </div>

        {picking && (
          <p className="text-muted-foreground text-center text-xs">
            Click the colour you want removed.
          </p>
        )}

        {/* Mode */}
        <div className="flex items-center gap-2">
          <div className="bg-muted flex flex-1 items-center rounded-full p-0.5 text-xs">
            {(
              [
                ["paper", "Ink on paper"],
                ["color", "One colour"],
              ] as [RemoveBgMode, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => set("mode", value)}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 transition-colors",
                  options.mode === value
                    ? "bg-background shadow-sm"
                    : "text-muted-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant={picking ? "default" : "outline"}
            size="icon"
            aria-label="Pick the background colour"
            title="Pick the background colour"
            onClick={() => setPicking((p) => !p)}
          >
            <Pipette className="size-4" />
          </Button>
          {options.mode === "color" && key && (
            <span
              aria-hidden
              className="size-8 shrink-0 rounded-md border"
              style={{ background: `rgb(${key[0]},${key[1]},${key[2]})` }}
            />
          )}
        </div>

        <p className="text-muted-foreground text-xs">
          {options.mode === "paper"
            ? "Best for signatures, stamps and scans — follows shadows and uneven lighting across the page."
            : "Best for logos and flat backgrounds — removes one colour wherever it appears."}
        </p>

        {/* Controls */}
        <div className="space-y-3.5">
          <Range
            label="Strength"
            value={options.tolerance}
            min={0.05}
            onChange={(v) => set("tolerance", v)}
          />
          <Range
            label="Edge softness"
            value={options.softness}
            min={0}
            onChange={(v) => set("softness", v)}
          />

          {options.mode === "color" && (
            <label className="flex cursor-pointer items-start justify-between gap-4 text-xs">
              <span className="leading-snug font-medium">
                Keep enclosed areas
                <span className="text-muted-foreground block font-normal">
                  Only clears background touching the edge, so gaps inside a logo
                  stay filled.
                </span>
              </span>
              <input
                type="checkbox"
                className="accent-signal mt-0.5 size-4 shrink-0"
                checked={options.edgesOnly}
                onChange={(e) => set("edgesOnly", e.target.checked)}
              />
            </label>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOptions(DEFAULT_OPTIONS)}
          >
            <RotateCcw className="size-3.5" />
            Reset
          </Button>
          <div className="flex gap-2">
            {onSkip && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onSkip(src)}
              >
                Keep original
              </Button>
            )}
            <Button type="button" onClick={apply} disabled={busy || !!error}>
              Apply
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
