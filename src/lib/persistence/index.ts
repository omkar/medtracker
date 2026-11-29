/**
 * Hybrid persistence (§7, §9 resolved decision 1): one `WorkspaceStore`
 * interface with two implementations. Signed-out users get the localStorage
 * store (anonymous-first, offline, no keys); signed-in users get the
 * server-autosave store. `selectStore` picks between them from auth state, and
 * `migrateLocalToServer` performs the one-time handoff of an anonymous
 * workspace up to the server on sign-in.
 */
import type { Db } from "../../db/client";

import {
  clearLocalWorkspace,
  loadLocalWorkspace,
  saveLocalWorkspace,
} from "./local-store";
import {
  loadServerWorkspace,
  saveServerWorkspace,
} from "./server-store";
import type { Workspace } from "./workspace";

export type PersistenceMode = "local" | "server";

export interface WorkspaceStore {
  readonly mode: PersistenceMode;
  load(): Promise<Workspace | null>;
  save(workspace: Workspace): Promise<void>;
}

/** localStorage-backed store for signed-out users. */
export function createLocalStore(storage?: Storage): WorkspaceStore {
  return {
    mode: "local",
    load: async () => loadLocalWorkspace(storage),
    save: async (workspace) => saveLocalWorkspace(workspace, storage),
  };
}

/** Server-autosave store for signed-in users. */
export function createServerStore(
  db: Db,
  opts: { personId: string; userId?: string | null },
): WorkspaceStore {
  return {
    mode: "server",
    load: async () => loadServerWorkspace(db, opts.personId),
    save: async (workspace) =>
      saveServerWorkspace(db, workspace, opts.userId ?? null),
  };
}

/** Pick the store that matches the current auth state (§7 hybrid). */
export function selectStore(args: {
  signedIn: boolean;
  db?: Db;
  personId?: string;
  userId?: string | null;
  storage?: Storage;
}): WorkspaceStore {
  if (args.signedIn) {
    if (!args.db || !args.personId) {
      throw new Error(
        "Signed-in persistence requires a db handle and a personId.",
      );
    }
    return createServerStore(args.db, {
      personId: args.personId,
      userId: args.userId ?? null,
    });
  }
  return createLocalStore(args.storage);
}

/**
 * Handoff on sign-in: push any anonymous localStorage workspace up to the
 * server, then clear it locally. Returns the migrated workspace, or `null` when
 * there was nothing stored locally.
 */
export async function migrateLocalToServer(
  db: Db,
  opts: { userId?: string | null; storage?: Storage } = {},
): Promise<Workspace | null> {
  const local = loadLocalWorkspace(opts.storage);
  if (!local) return null;
  await saveServerWorkspace(db, local, opts.userId ?? null);
  clearLocalWorkspace(opts.storage);
  return local;
}

export * from "./workspace";
export * from "./local-store";
export * from "./server-store";
