import { ImageResponse } from "next/og";

import { APP_NAME } from "@/lib/constants";

/**
 * The card that shows up when the site is shared. Generated at build time from
 * the brand palette (globals.css) so it can never drift from a checked-in PNG.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${APP_NAME} — free, open-source PDF editor that never uploads your file`;

export default function OpenGraphImage() {
  const ivory = "#F5F3EE";
  const charcoal = "#16150F";
  const terracotta = "#D97759";
  const muted = "#A8A199";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: charcoal,
          color: ivory,
          padding: "72px 80px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: terracotta,
            }}
          />
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em" }}>
            {APP_NAME}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              fontSize: 66,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.035em",
              color: terracotta,
              maxWidth: 940,
            }}
          >
            The free, open-source PDF editor that never sees your file
          </div>
          <div style={{ fontSize: 30, color: muted, maxWidth: 820 }}>
            Edit text, sign, redact and export — entirely in your browser.
          </div>
        </div>

        <div style={{ display: "flex", gap: 40, fontSize: 22, color: muted }}>
          <div style={{ display: "flex" }}>No account</div>
          <div style={{ display: "flex" }}>No upload</div>
          <div style={{ display: "flex" }}>No watermark</div>
          <div style={{ display: "flex" }}>MIT licensed</div>
        </div>
      </div>
    ),
    size,
  );
}
