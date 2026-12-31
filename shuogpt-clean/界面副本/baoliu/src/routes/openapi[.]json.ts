import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_HTTPS } from "@/lib/site-config";

/**
 * GET /openapi.json
 *
 * OpenAPI 3.1 specification for the SHUOGPT Core Integration Hub v4.2
 * (multi-language SEO edition). Kept in lock-step with the FastAPI
 * backend configured through site-config so Postman, Swagger UI
 * and code generators all see the same contract.
 */

const SPEC = {
  openapi: "3.1.0",
  info: {
    title: "SHUOGPT Core Integration Hub",
    version: "4.2.0",
    summary: "Multi-language translation, sessions and hreflang-aware SEO metadata.",
    description:
      "Standardized SHUOGPT backend. Exposes translation session lifecycle plus a route-level SEO metadata endpoint that the workbench calls on navigation to keep <html lang> and hreflang tags aligned.",
    contact: { name: "SHUOGPT", url: PUBLIC_HTTPS.www },
    license: { name: "Proprietary" },
  },
  servers: [
    { url: PUBLIC_HTTPS.api, description: "Production" },
    { url: PUBLIC_HTTPS.workbench, description: "Workbench proxy" },
    { url: "/", description: "Same-origin (local preview)" },
  ],
  tags: [
    { name: "sessions", description: "Translation profile lifecycle" },
    { name: "translation", description: "Run a translation against a session" },
    { name: "seo", description: "Route-level multi-language metadata" },
    { name: "system", description: "Health & crawler policy" },
  ],
  paths: {
    "/robots.txt": {
      get: {
        tags: ["system"],
        summary: "Crawler policy for the API host",
        responses: {
          "200": {
            description: "Plain-text robots directives",
            content: { "text/plain": { schema: { type: "string" } } },
          },
        },
      },
    },
    "/api/seo/metadata": {
      get: {
        tags: ["seo"],
        summary: "Get html lang + hreflang graph for a route",
        description:
          "Called by the workbench whenever the route or UI locale changes. Returns the normalized html lang plus a full hreflang graph (including x-default).",
        parameters: [
          {
            name: "current_lang",
            in: "query",
            required: false,
            schema: { type: "string", default: "zh", examples: ["zh", "en", "ja"] },
            description: "Current UI locale code.",
          },
          {
            name: "current_path",
            in: "query",
            required: false,
            schema: { type: "string", default: "/" },
            description: "Path being rendered, e.g. /dashboard.",
          },
        ],
        responses: {
          "200": {
            description: "Metadata payload",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SEOMetadataResponse" },
                examples: {
                  chinese: {
                    value: {
                      html_lang: "zh-CN",
                      hreflangs: [
                        { hreflang: "zh-CN", href: `${PUBLIC_HTTPS.www}/dashboard` },
                        { hreflang: "en", href: `${PUBLIC_HTTPS.www}/en/dashboard` },
                        { hreflang: "ja", href: `${PUBLIC_HTTPS.www}/ja/dashboard` },
                        { hreflang: "x-default", href: `${PUBLIC_HTTPS.www}/dashboard` },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/sessions": {
      get: {
        tags: ["sessions"],
        summary: "List translation sessions",
        responses: {
          "200": {
            description: "Array of session profiles",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/SessionResponse" },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["sessions"],
        summary: "Create a translation session",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SessionCreate" },
            },
          },
        },
        responses: {
          "200": {
            description: "Created session",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SessionResponse" },
              },
            },
          },
          "400": { description: "Profile name already exists" },
        },
      },
    },
    "/api/sessions/{sid}/translate": {
      post: {
        tags: ["translation"],
        summary: "Run a translation on the given session",
        parameters: [
          {
            name: "sid",
            in: "path",
            required: true,
            schema: { type: "integer", format: "int64" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/TranslationRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Translation result (ok=false on soft failure)",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TranslationResponse" },
              },
            },
          },
          "404": { description: "Active translation profile not found" },
        },
      },
    },
  },
  components: {
    schemas: {
      HreflangLink: {
        type: "object",
        required: ["hreflang", "href"],
        properties: {
          hreflang: { type: "string", examples: ["zh-CN", "en", "x-default"] },
          href: { type: "string", format: "uri" },
        },
      },
      SEOMetadataResponse: {
        type: "object",
        required: ["html_lang", "hreflangs"],
        properties: {
          html_lang: { type: "string", examples: ["zh-CN", "en", "ja"] },
          hreflangs: {
            type: "array",
            items: { $ref: "#/components/schemas/HreflangLink" },
          },
        },
      },
      SessionCreate: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string" },
          api_endpoint: {
            type: "string",
            format: "uri",
            default: "https://api.openai.com/v1/chat/completions",
          },
          api_key: { type: "string", default: "" },
          model: { type: "string", default: "gpt-4o-mini" },
          source_lang: { type: "string", default: "auto" },
          target_lang: { type: "string", default: "zh" },
          reply_templates: { type: "array", items: { type: "string" }, default: [] },
          notes: { type: "string", default: "" },
          max_rpm: { type: "integer", default: 30, minimum: 1 },
        },
      },
      SessionResponse: {
        type: "object",
        required: [
          "id",
          "name",
          "api_endpoint",
          "model",
          "source_lang",
          "target_lang",
          "reply_templates",
          "notes",
          "max_rpm",
          "status",
        ],
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          api_endpoint: { type: "string", format: "uri" },
          model: { type: "string" },
          source_lang: { type: "string" },
          target_lang: { type: "string" },
          reply_templates: { type: "array", items: { type: "string" } },
          notes: { type: "string" },
          max_rpm: { type: "integer" },
          status: { type: "string", enum: ["Active", "Disabled"] },
        },
      },
      TranslationRequest: {
        type: "object",
        required: ["text"],
        properties: { text: { type: "string", minLength: 1 } },
      },
      TranslationResponse: {
        type: "object",
        required: ["ok", "result", "latency_ms"],
        properties: {
          ok: { type: "boolean" },
          result: { type: "string" },
          latency_ms: { type: "number", format: "double" },
          error: { type: "string", nullable: true },
        },
      },
    },
  },
} as const;

export const Route = createFileRoute("/openapi.json")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify(SPEC, null, 2), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=300, s-maxage=3600",
          },
        }),
    },
  },
});
