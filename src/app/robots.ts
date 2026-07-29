import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // The editor is an app shell rendered client-side — there is nothing
        // for a crawler to read, and the copied PDF.js assets are noise.
        disallow: ["/editor", "/pdf/", "/fonts/"],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: absoluteUrl("/"),
  };
}
