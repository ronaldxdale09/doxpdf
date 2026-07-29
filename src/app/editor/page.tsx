import type { Metadata } from "next";

import { EditorClient } from "@/features/editor/components/editor-client";

export const metadata: Metadata = {
  title: "Editor",
  description:
    "Open a PDF and edit it in your browser — text, annotations, signatures, redaction and export. Nothing is uploaded.",
  // The editor mounts client-side (pdf.js needs browser globals), so a crawler
  // sees an empty shell. Indexing it would place a thin page alongside the
  // landing page it competes with; `follow` still passes link equity through.
  robots: { index: false, follow: true },
};

export default function EditorPage() {
  return <EditorClient />;
}
