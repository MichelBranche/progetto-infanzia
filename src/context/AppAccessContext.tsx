import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type AccessBanInfo = null;
type AppAccessMode = "local" | null;

interface AppAccessContextValue {
  loading: boolean;
  setupComplete: boolean;
  mode: AppAccessMode;
  isGuest: boolean;
  isRegistered: boolean;
  guestSecondsUsed: number;
  guestSecondsRemaining: number;
  guestLimitReached: boolean;
  guestAccessBlocked: boolean;
  guestCooldownRemainingMs: number;
  guestWatching: boolean;
  accessBan: AccessBanInfo;
  completeGuestSetup: () => Promise<void>;
  completeRegisteredSetup: () => void;
  refreshGuestUsage: () => void;
  recordGuestPlayback: (seconds: number) => number;
  setGuestWatching: (watching: boolean) => void;
  syncFromStorage: () => void;
  logoutAccess: () => void;
  clearAccessBan: () => void;
}

const AppAccessContext = createContext<AppAccessContextValue | null>(null);

/** Legacy access API retained temporarily; there is no guest/account gate anymore. */
export function AppAccessProvider({ children }: { children: ReactNode }) {
  const [guestWatching, setGuestWatching] = useState(false);
  const completeGuestSetup = useCallback(async () => {}, []);
  const completeRegisteredSetup = useCallback(() => {}, []);
  const refreshGuestUsage = useCallback(() => {}, []);
  const recordGuestPlayback = useCallback((_seconds: number) => 0, []);
  const syncFromStorage = useCallback(() => {}, []);
  const logoutAccess = useCallback(() => {}, []);
  const clearAccessBan = useCallback(() => {}, []);

  const value = useMemo<AppAccessContextValue>(() => ({
    loading: false,
    setupComplete: true,
    mode: null,
    isGuest: false,
    isRegistered: false,
    guestSecondsUsed: 0,
    guestSecondsRemaining: Number.MAX_SAFE_INTEGER,
    guestLimitReached: false,
    guestAccessBlocked: false,
    guestCooldownRemainingMs: 0,
    guestWatching,
    accessBan: null,
    completeGuestSetup,
    completeRegisteredSetup,
    refreshGuestUsage,
    recordGuestPlayback,
    setGuestWatching,
    syncFromStorage,
    logoutAccess,
    clearAccessBan,
  }), [guestWatching, completeGuestSetup, completeRegisteredSetup, refreshGuestUsage,
    recordGuestPlayback, syncFromStorage, logoutAccess, clearAccessBan]);

  return <AppAccessContext.Provider value={value}>{children}</AppAccessContext.Provider>;
}

export function useAppAccess() {
  const ctx = useContext(AppAccessContext);
  if (!ctx) throw new Error("useAppAccess must be used within AppAccessProvider");
  return ctx;
}

export const GUEST_DAILY_LIMIT_SECONDS = Number.MAX_SAFE_INTEGER;
