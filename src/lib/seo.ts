/**
 * Search / social metadata, in one place.
 *
 * Everything that needs an absolute URL (canonical tags, the sitemap, OG image
 * references) reads `SITE_URL` from here, so a domain change is a one-line edit
 * — or an env var on the deployment, which is why `NEXT_PUBLIC_SITE_URL` wins
 * when it is set (preview deployments, a custom domain later).
 */
import { APP_DESCRIPTION, APP_NAME } from "./constants";

/** Canonical origin, no trailing slash. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://doxpdf.vercel.app"
).replace(/\/+$/, "");

export const REPO_URL = "https://github.com/ronaldxdale09/doxpdf";

/** Absolute URL for `path` (which should start with "/"). */
export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * The <title> for the home page. Written as the phrase a person actually
 * searches, front-loaded, and kept under ~60 characters so Google shows it
 * whole rather than rewriting it.
 */
export const HOME_TITLE = "Free, Open-Source PDF Editor That Never Uploads Your File";

/**
 * The meta description. Not a ranking factor on its own, but it is the ad copy
 * in the result — it decides the click. Under ~155 characters, leads with the
 * differentiator, ends with the reason to click.
 */
export const HOME_DESCRIPTION =
  "DoxPDF is a free, open-source PDF editor that runs entirely in your browser. Edit text, sign, redact and export — no account, no upload, no watermark.";

export const SITE_KEYWORDS = [
  "free PDF editor",
  "open source PDF editor",
  "private PDF editor",
  "PDF editor no upload",
  "edit PDF without uploading",
  "offline PDF editor",
  "browser PDF editor",
  "edit PDF text",
  "redact PDF",
  "sign PDF free",
];

/**
 * Questions people actually type, answered honestly. Rendered as visible copy
 * *and* as FAQPage structured data — Google requires the two to match, and a
 * page that only has the markup gets the markup ignored.
 */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "Is DoxPDF really free?",
    a: "Yes. Every feature is free, with no account, no trial, no watermark and no paid tier. The source is MIT-licensed, so you can also run your own copy.",
  },
  {
    q: "Are my PDFs uploaded to a server?",
    a: "No. Your file is opened and edited by JavaScript running in your own tab. There is no upload endpoint and no storage — closing the tab is all it takes to remove the file from DoxPDF entirely.",
  },
  {
    q: "Is DoxPDF open source?",
    a: "Yes, under the MIT licence. The whole editor — text editing, redaction, export — is on GitHub, so you can read exactly what it does with your file rather than taking a privacy policy's word for it.",
  },
  {
    q: "Can I edit the actual text inside a PDF?",
    a: "Yes. Double-click any text on the page and it becomes editable in place, matched to the original font, size and colour. Paragraphs re-wrap as you type.",
  },
  {
    q: "Does DoxPDF work offline?",
    a: "Yes. After the first visit the editor is cached, and because nothing is sent anywhere, editing works with no connection at all.",
  },
  {
    q: "Is the redaction real, or just a black box on top?",
    a: "Real. DoxPDF removes the underlying content rather than covering it, scans the document for personal information, and verifies the file before it downloads so nothing recoverable slips through.",
  },
  {
    q: "Do I need to install anything or create an account?",
    a: "Neither. Open the site, drop a PDF in, and start editing. There is nothing to install and no sign-up.",
  },
];

/**
 * Structured data for the app itself. `SoftwareApplication` with a zero-price
 * offer is what makes a free tool eligible for the richer result treatment.
 */
export function softwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: APP_NAME,
    alternateName: "DoxPDF — private PDF editor",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "PDF Editor",
    operatingSystem: "Any (runs in a web browser)",
    browserRequirements: "Requires a modern browser with JavaScript enabled",
    url: SITE_URL,
    description: APP_DESCRIPTION,
    isAccessibleForFree: true,
    license: "https://opensource.org/licenses/MIT",
    codeRepository: REPO_URL,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    featureList: [
      "Edit existing PDF text in place",
      "Annotate, highlight and draw",
      "Sign PDFs and add initials",
      "True redaction with on-device PII detection",
      "Fill AcroForm fields",
      "Reorder, rotate, duplicate and delete pages",
      "Export to PDF, PNG, JPEG, ZIP, text or Markdown",
      "Full-text search",
      "Runs entirely on your device — no upload",
    ],
  };
}

export function faqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: APP_NAME,
    url: SITE_URL,
    description: APP_DESCRIPTION,
    inLanguage: "en",
  };
}
