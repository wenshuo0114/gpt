import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { PUBLIC_HTTPS } from "@/lib/site-config";

const BASE_URL = PUBLIC_HTTPS.workbench;

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/translate", changefreq: "weekly", priority: "0.9" },
          { path: "/bridge", changefreq: "weekly", priority: "0.8" },
          { path: "/chat", changefreq: "weekly", priority: "0.8" },
          { path: "/ai-lab", changefreq: "weekly", priority: "0.8" },
          { path: "/personas", changefreq: "monthly", priority: "0.6" },
          { path: "/apps", changefreq: "weekly", priority: "0.8" },
          { path: "/history", changefreq: "weekly", priority: "0.5" },
          { path: "/plans", changefreq: "monthly", priority: "0.9" },
          { path: "/settings", changefreq: "monthly", priority: "0.4" },
        ];

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
