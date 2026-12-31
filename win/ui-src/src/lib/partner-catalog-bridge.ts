import type { InventoryEvent, PartnerProduct, ProductChannel, ProductStatus } from "./api-client";

/** VPS Partner API uses `/partner/*` and `/admin/partner/*`; web client uses `/catalog/*` and `/admin/products`. */

type VpsProduct = {
  id: number;
  merchant_id: number | null;
  sku: string;
  title: string;
  subtitle: string;
  description: string;
  cover_url: string;
  tags: string[];
  category: string;
  placement: string;
  price_cents: number;
  currency: string;
  billing_period: string;
  entry_channel: string;
  entry_url: string;
  stock_total: number;
  stock_available: number;
  stock_locked: number;
  status: string;
  sort_order: number;
  featured: boolean;
  metadata_json?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

type VpsInventoryEvent = {
  id: number;
  action_id: string;
  product_id: number;
  actor_id: number | null;
  action: string;
  delta_available: number;
  delta_locked: number;
  reason: string;
  created_at: string;
};

const CHANNEL_TO_WEB: Record<string, ProductChannel> = {
  platform_checkout: "own_checkout",
  partner_checkout: "partner_checkout",
  telegram_bot: "telegram_bot",
  support: "contact_support",
};

const CHANNEL_TO_VPS: Record<ProductChannel, string> = {
  own_checkout: "platform_checkout",
  partner_checkout: "partner_checkout",
  telegram_bot: "telegram_bot",
  contact_support: "support",
};

function mapStatus(status: string): ProductStatus {
  if (status === "published" || status === "sold_out") return status;
  if (status === "draft") return "draft";
  if (status === "paused" || status === "archived") return "unpublished";
  return "unpublished";
}

export function mapVpsProduct(row: VpsProduct, merchantName = ""): PartnerProduct {
  const meta = row.metadata_json ?? {};
  return {
    id: String(row.id),
    merchant_id: row.merchant_id != null ? String(row.merchant_id) : "",
    merchant_name: merchantName || (typeof meta.merchant_name === "string" ? meta.merchant_name : ""),
    category: row.category,
    name: row.title,
    subtitle: row.subtitle,
    description: row.description,
    tags: Array.isArray(row.tags) ? row.tags : [],
    cover_url: row.cover_url,
    price_cents: row.price_cents,
    currency: row.currency,
    price_note: row.billing_period || "",
    stock_total: row.stock_total,
    stock_available: row.stock_available,
    stock_locked: row.stock_locked,
    channel: CHANNEL_TO_WEB[row.entry_channel] ?? "contact_support",
    external_url: row.entry_url || null,
    status: mapStatus(row.status),
    sort_order: row.sort_order,
    featured: Boolean(row.featured),
    badge: typeof meta.badge === "string" ? meta.badge : null,
    updated_at: row.updated_at,
  };
}

export function mapVpsInventoryEvent(row: VpsInventoryEvent): InventoryEvent {
  return {
    id: String(row.id),
    product_id: String(row.product_id),
    type: row.action,
    delta_available: row.delta_available,
    delta_locked: row.delta_locked,
    actor: row.actor_id != null ? String(row.actor_id) : "system",
    reason: row.reason,
    created_at: row.created_at,
  };
}

export function rewritePartnerCatalogPath(apiPath: string, method: string): { path: string; method: string } {
  if (apiPath === "/catalog/products" || apiPath.startsWith("/catalog/products?")) {
    const qs = apiPath.includes("?") ? apiPath.slice(apiPath.indexOf("?")) : "";
    return { path: `/partner/products${qs}`, method };
  }
  if (apiPath === "/catalog/orders") {
    return { path: "/partner/orders", method };
  }
  if (apiPath === "/admin/products" || apiPath.startsWith("/admin/products?")) {
    const qs = apiPath.includes("?") ? apiPath.slice(apiPath.indexOf("?")) : "";
    return { path: `/admin/partner/products${qs}`, method };
  }
  const stock = /^\/admin\/products\/([^/]+)\/stock$/.exec(apiPath);
  if (stock) {
    return { path: `/admin/partner/products/${stock[1]}/stock`, method: method === "POST" ? "PATCH" : method };
  }
  const publish = /^\/admin\/products\/([^/]+)\/publish$/.exec(apiPath);
  if (publish) {
    return { path: `/admin/partner/products/${publish[1]}/publish`, method };
  }
  const byId = /^\/admin\/products\/([^/]+)$/.exec(apiPath);
  if (byId) {
    return { path: `/admin/partner/products/${byId[1]}`, method };
  }
  return { path: apiPath, method };
}

export function transformPartnerCatalogResponse(
  apiPath: string,
  method: string,
  status: number,
  bodyText: string,
): string | null {
  if (status < 200 || status >= 300 || method === "HEAD") return null;
  try {
    const data = JSON.parse(bodyText) as unknown;
    if (apiPath === "/catalog/products" || apiPath.startsWith("/catalog/products?")) {
      const rows = Array.isArray(data) ? (data as VpsProduct[]) : [];
      return JSON.stringify({ items: rows.map((row) => mapVpsProduct(row)) });
    }
    if (apiPath === "/admin/products" || apiPath.startsWith("/admin/products?")) {
      const rows = Array.isArray(data) ? (data as VpsProduct[]) : [];
      return JSON.stringify({
        items: rows.map((row) => mapVpsProduct(row)),
        inventory_events: [],
        orders: [],
      });
    }
    if (Array.isArray(data) && data.length && typeof data[0] === "object" && data[0] != null && "title" in data[0]) {
      return JSON.stringify((data as VpsProduct[]).map((row) => mapVpsProduct(row)));
    }
    if (data && typeof data === "object" && "title" in (data as VpsProduct)) {
      return JSON.stringify(mapVpsProduct(data as VpsProduct));
    }
  } catch {
    return null;
  }
  return null;
}

export async function fetchAdminProductsBundle(
  origin: string,
  headers: Headers,
): Promise<Response> {
  const auth = headers.get("authorization");
  const baseHeaders = new Headers({ Accept: "application/json" });
  if (auth) baseHeaders.set("Authorization", auth);

  const [productsRes, eventsRes] = await Promise.all([
    fetch(`${origin}/admin/partner/products`, { headers: baseHeaders }),
    fetch(`${origin}/admin/partner/inventory-events?limit=100`, { headers: baseHeaders }),
  ]);

  if (!productsRes.ok) {
    return new Response(await productsRes.text(), {
      status: productsRes.status,
      headers: { "content-type": productsRes.headers.get("content-type") || "application/json", "Cache-Control": "no-store" },
    });
  }

  const products = (await productsRes.json()) as VpsProduct[];
  let events: VpsInventoryEvent[] = [];
  if (eventsRes.ok) {
    events = (await eventsRes.json()) as VpsInventoryEvent[];
  }

  return Response.json(
    {
      items: products.map((row) => mapVpsProduct(row)),
      inventory_events: events.map(mapVpsInventoryEvent),
      orders: [],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export { CHANNEL_TO_VPS };

/** Map web admin write body → VPS `/admin/partner/*` body. */
export function transformPartnerCatalogRequest(
  apiPath: string,
  method: string,
  bodyText: string,
): string | null {
  if (method === "GET" || method === "HEAD" || !bodyText.trim()) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(bodyText) as Record<string, unknown>;
  } catch {
    return null;
  }

  const stock = /^\/admin\/products\/[^/]+\/stock$/.exec(apiPath);
  if (stock) {
    const action = typeof data.type === "string" ? data.type : data.action;
    return JSON.stringify({
      action_id: data.action_id,
      admin_totp_code: data.admin_totp_code,
      action,
      quantity: data.quantity,
      reason: data.reason,
      reference: typeof data.reference === "string" ? data.reference : "",
    });
  }

  const publish = /^\/admin\/products\/[^/]+\/publish$/.exec(apiPath);
  if (publish) {
    return JSON.stringify({
      action_id: data.action_id,
      admin_totp_code: data.admin_totp_code,
      publish: Boolean(data.publish),
      reason: data.reason,
    });
  }

  if (apiPath === "/admin/products" && method === "POST") {
    const channel = typeof data.channel === "string" ? data.channel : "contact_support";
    const entryChannel = CHANNEL_TO_VPS[channel as ProductChannel] ?? "support";
    const name = typeof data.name === "string" ? data.name : "合作商品";
    const skuRaw =
      typeof data.sku === "string" && data.sku
        ? data.sku
        : typeof data.id === "string" && data.id
          ? data.id
          : `partner-${Date.now().toString(36)}`;
    const sku = skuRaw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || `partner-${Date.now().toString(36)}`;
    const badge = typeof data.badge === "string" ? data.badge : null;
    const merchantName = typeof data.merchant_name === "string" ? data.merchant_name : "";
    return JSON.stringify({
      action_id: data.action_id,
      admin_totp_code: data.admin_totp_code,
      reason: data.reason,
      merchant_id: data.merchant_id != null && data.merchant_id !== "" ? Number(data.merchant_id) || null : null,
      sku,
      title: name,
      subtitle: typeof data.subtitle === "string" ? data.subtitle : "",
      description: typeof data.description === "string" ? data.description : "",
      cover_url: typeof data.cover_url === "string" ? data.cover_url : "",
      tags: Array.isArray(data.tags) ? data.tags : [],
      category: typeof data.category === "string" ? data.category : "partner_subscription",
      placement: "home",
      price_cents: typeof data.price_cents === "number" ? data.price_cents : 0,
      currency: typeof data.currency === "string" ? data.currency : "USD",
      billing_period: typeof data.price_note === "string" && data.price_note ? data.price_note : "1 month",
      entry_channel: entryChannel,
      entry_url: typeof data.external_url === "string" ? data.external_url : "",
      stock_total: typeof data.stock_total === "number" ? data.stock_total : 0,
      stock_available: typeof data.stock_available === "number" ? data.stock_available : 0,
      stock_locked: typeof data.stock_locked === "number" ? data.stock_locked : 0,
      status: typeof data.status === "string" ? data.status : "draft",
      sort_order: typeof data.sort_order === "number" ? data.sort_order : 100,
      featured: Boolean(data.featured),
      metadata_json: {
        ...(typeof data.metadata_json === "object" && data.metadata_json ? data.metadata_json : {}),
        ...(badge ? { badge } : {}),
        ...(merchantName ? { merchant_name: merchantName } : {}),
      },
    });
  }

  if (/^\/admin\/products\/[^/]+$/.test(apiPath) && method === "PATCH") {
    const out: Record<string, unknown> = {
      action_id: data.action_id,
      admin_totp_code: data.admin_totp_code,
      reason: data.reason,
    };
    if (typeof data.name === "string") out.title = data.name;
    if (typeof data.subtitle === "string") out.subtitle = data.subtitle;
    if (typeof data.description === "string") out.description = data.description;
    if (typeof data.cover_url === "string") out.cover_url = data.cover_url;
    if (Array.isArray(data.tags)) out.tags = data.tags;
    if (typeof data.category === "string") out.category = data.category;
    if (typeof data.price_cents === "number") out.price_cents = data.price_cents;
    if (typeof data.currency === "string") out.currency = data.currency;
    if (typeof data.price_note === "string") out.billing_period = data.price_note;
    if (typeof data.channel === "string") {
      out.entry_channel = CHANNEL_TO_VPS[data.channel as ProductChannel] ?? "support";
    }
    if (typeof data.external_url === "string" || data.external_url === null) {
      out.entry_url = data.external_url ?? "";
    }
    if (typeof data.status === "string") {
      out.status = data.status === "unpublished" ? "paused" : data.status;
    }
    if (typeof data.sort_order === "number") out.sort_order = data.sort_order;
    if (typeof data.featured === "boolean") out.featured = data.featured;
    return JSON.stringify(out);
  }

  return null;
}

