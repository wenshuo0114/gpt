/**
 * Ports/processes never blocked by local relay checks or demo cleanup.
 * User-editable; persisted in localStorage.
 */

const KEY = "mgpt.cleanup.whitelist.v1";

export type CleanupWhitelist = {
  ports: number[];
  processHints: string[];
};

const DEFAULTS: CleanupWhitelist = {
  ports: [
    443, // product / HTTPS
    8080,
    8085,
    11434, // Ollama default
    7890,
    1080,
  ],
  processHints: [
    "shuogpt",
    "ollama",
    "relay",
    "xray",
    "v2ray",
    "clash",
  ],
};

export function defaultCleanupWhitelist(): CleanupWhitelist {
  return {
    ports: [...DEFAULTS.ports],
    processHints: [...DEFAULTS.processHints],
  };
}

export function loadCleanupWhitelist(): CleanupWhitelist {
  if (typeof localStorage === "undefined") return defaultCleanupWhitelist();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultCleanupWhitelist();
    const o = JSON.parse(raw) as Partial<CleanupWhitelist>;
    const ports = Array.isArray(o.ports)
      ? o.ports.map(Number).filter((n) => n > 0 && n < 65536)
      : defaultCleanupWhitelist().ports;
    const processHints = Array.isArray(o.processHints)
      ? o.processHints.map(String).filter(Boolean)
      : defaultCleanupWhitelist().processHints;
    return { ports, processHints };
  } catch {
    return defaultCleanupWhitelist();
  }
}

export function saveCleanupWhitelist(w: CleanupWhitelist) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {
    /* ignore */
  }
}

export function isPortProtected(port: number, w = loadCleanupWhitelist()): boolean {
  return w.ports.includes(port);
}
