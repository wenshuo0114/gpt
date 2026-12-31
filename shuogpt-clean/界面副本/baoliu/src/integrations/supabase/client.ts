// 云端库已关闭。这个文件不再连接外面。
import { CLOUD_TRANSLATION_HISTORY_UNLOCKED } from '@/lib/feature-gates';

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // New Supabase API keys are opaque strings, not bearer JWTs.
    if (isNewSupabaseApiKey(supabaseKey) && headers.get('Authorization') === `Bearer ${supabaseKey}`) {
      headers.delete('Authorization');
    }

    headers.set('apikey', supabaseKey);
    return fetch(input, { ...init, headers });
  };
}


function createDisabledSupabaseClient(message: string) {
  const unavailableError = new Error(message);

  const makeEmptyQuery = () => {
    const query = {
      select: () => query,
      insert: () => query,
      delete: () => query,
      update: () => query,
      upsert: () => query,
      eq: () => query,
      neq: () => query,
      gt: () => query,
      gte: () => query,
      lt: () => query,
      lte: () => query,
      ilike: () => query,
      is: () => query,
      not: () => query,
      or: () => query,
      order: () => query,
      limit: () => query,
      range: () => query,
      single: () => Promise.resolve({ data: null, error: unavailableError }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (
        resolve: (value: { data: never[]; error: null; count: number }) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject),
    };
    return query;
  };

  return {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({
        data: {
          subscription: {
            id: 'supabase-disabled',
            callback: () => undefined,
            unsubscribe: () => undefined,
          },
        },
      }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: unavailableError }),
      signUp: async () => ({ data: { user: null, session: null }, error: unavailableError }),
      signOut: async () => ({ error: null }),
    },
    from: () => makeEmptyQuery(),
  } as unknown as { auth: { getSession: () => Promise<unknown>; onAuthStateChange: () => unknown }; from: () => unknown };
}

function readSupabasePublicEnv(): {
  url: string | undefined;
  publishableKey: string | undefined;
  missing: string[];
} {
  // Prefer VITE_* so the browser bundle always sees them (Vite injects only VITE_ by default).
  // Fall back to process.env for SSR / non-prefixed local .env.
  const url =
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const publishableKey =
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const missing = [
    ...(!url ? ["SUPABASE_URL"] : []),
    ...(!publishableKey ? ["SUPABASE_PUBLISHABLE_KEY"] : []),
  ];
  return { url, publishableKey, missing };
}

/** True when URL + publishable/anon key are present (env only; ignores product gate). */
export function isCloudHistoryConfigured(): boolean {
  const { missing } = readSupabasePublicEnv();
  return missing.length === 0;
}

/**
 * Cloud translation history may run only when product gate is open AND env is set.
 * Default gate is closed — we are not a chat/translation cloud warehouse.
 */
export function isCloudTranslationHistoryEnabled(): boolean {
  return CLOUD_TRANSLATION_HISTORY_UNLOCKED && isCloudHistoryConfigured();
}

/** Human-readable reason when Cloud history is disabled (English, for logs / fallback). */
export function getCloudHistoryUnavailableMessage(): string | null {
  if (!CLOUD_TRANSLATION_HISTORY_UNLOCKED) {
    return "Cloud translation history is locked by product policy (local keep by default).";
  }
  const { missing } = readSupabasePublicEnv();
  if (missing.length === 0) return null;
  return `Cloud history is unavailable because Supabase environment variable(s) are missing: ${missing.join(", ")}.`;
}

/**
 * Vite SSR (Node 20) has no native WebSocket and cannot use bare `require("ws")`.
 * History / auth only need REST + Auth — provide a minimal transport so
 * createClient() does not throw. Realtime is not used by the workbench UI.
 */
class SsrNoopWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly readyState = SsrNoopWebSocket.CLOSED;
  readonly url: string;
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: unknown) => void) | null = null;
  constructor(url: string | URL) {
    this.url = String(url);
  }
  close() {
    /* no-op */
  }
  send() {
    /* no-op */
  }
  addEventListener() {
    /* no-op */
  }
  removeEventListener() {
    /* no-op */
  }
}

/** True when a real browser WebSocket exists (not our SSR stub). */
function hasNativeWebSocket(): boolean {
  try {
    // Free identifier first (what realtime-js checks)
    // eslint-disable-next-line no-undef
    if (typeof WebSocket === "function") return true;
  } catch {
    /* ignore */
  }
  const g = globalThis as typeof globalThis & { WebSocket?: unknown };
  return typeof g.WebSocket === "function" && g.WebSocket !== (SsrNoopWebSocket as unknown);
}

/**
 * Always provide a transport when native WebSocket is missing.
 * Do not key off `window` — some SSR hosts polyfill an empty window object.
 */
function resolveWsTransport(): unknown | undefined {
  if (hasNativeWebSocket()) return undefined;
  const g = globalThis as typeof globalThis & { WebSocket?: unknown };
  g.WebSocket = SsrNoopWebSocket as unknown as typeof g.WebSocket;
  return SsrNoopWebSocket;
}

function createSupabaseClient() {
  return createDisabledSupabaseClient("云端库已删除，这一份不再连接。");
}

let _supabase: ReturnType<typeof createSupabaseClient> | undefined;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";
export const supabase = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(_, prop, receiver) {
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.get(_supabase, prop, receiver);
  },
});

