import type { Metadata, Viewport } from "next";
import {
  Caveat,
  Dancing_Script,
  Geist_Mono,
  Great_Vibes,
  Hanken_Grotesk,
  Newsreader,
} from "next/font/google";

import { Providers } from "@/components/providers";
import { APP_NAME } from "@/lib/constants";
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  REPO_URL,
  SITE_KEYWORDS,
  SITE_URL,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";

import "./globals.css";

// Body & UI face — a warm humanist grotesque (the "Claude" voice): clean,
// approachable, human-centered. Carries all interface text and the wordmark.
const hankenGrotesk = Hanken_Grotesk({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display face — an editorial serif (the "Anthropic" voice): used for
// headlines and pull quotes, with true italics, to feel considered and human.
const newsreader = Newsreader({
  variable: "--font-display",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

// Handwriting faces for typed signatures.
const dancingScript = Dancing_Script({
  variable: "--font-sign-1",
  subsets: ["latin"],
  weight: ["600"],
});
const caveat = Caveat({
  variable: "--font-sign-2",
  subsets: ["latin"],
  weight: ["600"],
});
const greatVibes = Great_Vibes({
  variable: "--font-sign-3",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  // Required for canonical/OG/Twitter URLs to resolve to absolute addresses.
  metadataBase: new URL(SITE_URL),
  title: {
    default: HOME_TITLE,
    template: `%s · ${APP_NAME}`,
  },
  description: HOME_DESCRIPTION,
  applicationName: APP_NAME,
  keywords: SITE_KEYWORDS,
  authors: [{ name: "Ronald Dale Fuentebella", url: REPO_URL }],
  creator: "Ronald Dale Fuentebella",
  publisher: APP_NAME,
  category: "technology",
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    url: SITE_URL,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F3EE" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1714" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${hankenGrotesk.variable} ${geistMono.variable} ${newsreader.variable} ${dancingScript.variable} ${caveat.variable} ${greatVibes.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground min-h-full font-sans">
        {/* Site-wide structured data. Emitted server-side so crawlers that don't
            run JavaScript still see it. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              websiteJsonLd(),
              softwareApplicationJsonLd(),
            ]),
          }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
