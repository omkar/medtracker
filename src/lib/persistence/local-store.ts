/**
 * localStorage-backed persistence for signed-out users (§7 hybrid: signed-out →
 * localStorage). Anonymous-first is a resolved decision (§9.1): the app is fully
 * usable with no account and no network, and the data is a single validated
 * `Workspace` blob under one key.
 *
 * The `Storage` is injected (defaulting to the ambient `localStorage`) so this
 * is testable in a plain Node environment without a DOM.
 */
import { Workspace } from "./workspace";

export const WORKSPACE_STORAGE_KEY = "medtracker:workspace:v1";

function resolveStorage(storage?: Storage): Storage {
  if (storage) return storage;
  const ambient = (globalThis as { localStorage?: Storage }).localStorage;
  if (!ambient) {
    throw new Error(
      "No localStorage available; pass a Storage explicitly (server context).",
    );
  }
  return ambient;
}

/** Persist the workspace to localStorage. Validates before writing (§6). */
export function saveLocalWorkspace(
  workspace: Workspace,
  storage?: Storage,
): void {
  const valid = Workspace.parse(workspace);
  resolveStorage(storage).setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(valid));
}

/**
 * Load the workspace from localStorage, or `null` if nothing is stored. Parsed
 * back through Zod so a corrupt or stale blob is a typed failure, not silent
 * bad state.
 */
export function loadLocalWorkspace(storage?: Storage): Workspace | null {
  const raw = resolveStorage(storage).getItem(WORKSPACE_STORAGE_KEY);
  if (raw === null) return null;
  return Workspace.parse(JSON.parse(raw));
}

/** Remove the stored workspace (e.g. after syncing up on sign-in). */
export function clearLocalWorkspace(storage?: Storage): void {
  resolveStorage(storage).removeItem(WORKSPACE_STORAGE_KEY);
}

/**
 * A minimal in-memory `Storage` implementation. Used by tests and any server
 * context that needs the same localStorage semantics without a DOM.
 */
export function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}
