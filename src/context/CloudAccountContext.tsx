import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import type { CloudProfile } from "../types/cloud";

interface CloudAccountContextValue {
  enabled: boolean; configured: boolean; configHint: string; loading: boolean;
  profile: CloudProfile | null; user: User | null;
  signUp: (email: string, password: string, displayName?: string, rememberMe?: boolean) => Promise<void>;
  signIn: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  signOut: () => Promise<void>; updateDisplayName: (name: string) => Promise<void>;
  refresh: () => Promise<void>;
}
const CloudAccountContext = createContext<CloudAccountContextValue | null>(null);

/** Compatibility provider: personal accounts and cloud profile sync are disabled. */
export function CloudAccountProvider({ children }: { children: ReactNode }) {
  const unsupported = useCallback(async () => {
    throw new Error("Gli account online non sono disponibili in Branchefy.");
  }, []);
  const noop = useCallback(async () => {}, []);
  const value = useMemo<CloudAccountContextValue>(() => ({
    enabled: false, configured: false,
    configHint: "Profili e dati salvati solo su questo dispositivo.",
    loading: false, profile: null, user: null,
    signUp: unsupported, signIn: unsupported, signOut: noop,
    updateDisplayName: unsupported, refresh: noop,
  }), [unsupported, noop]);
  return <CloudAccountContext.Provider value={value}>{children}</CloudAccountContext.Provider>;
}
export function useCloudAccount() {
  const ctx = useContext(CloudAccountContext);
  if (!ctx) throw new Error("useCloudAccount must be used within CloudAccountProvider");
  return ctx;
}
