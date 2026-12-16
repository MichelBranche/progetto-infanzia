import type { Profile } from "../types/profile";
import { isParentProfile } from "../types/profile";
import { STREMIO_ADDONS_ENABLED } from "../lib/features";

export type NavIcon =
  | "Home"
  | "Plus"
  | "Library"
  | "Settings"
  | "Activity"
  | "Search"
  | "Film"
  | "Sparkles"
  | "Tv"
  | "Trophy"
  | "Clock"
  | "Wifi"
  | "Users"
  | "Anime"
  | "Manga"
  | "Library"
  | "User"
  | "Terminal"
  | "MessageSquare"
  | "MessageCircle"
  | "Share2";

export interface NavItem {
  id: string;
  label: string;
  icon: NavIcon;
  accent?: boolean;
}

export interface NavSection {
  id: string;
  label?: string;
  items: NavItem[];
}

const primaryItems: NavItem[] = [
  { id: "home", label: "Home", icon: "Home" },
  { id: "anime", label: "Anime", icon: "Anime" },
  { id: "profile", label: "Profilo", icon: "User" },
  ...(STREMIO_ADDONS_ENABLED
    ? [{ id: "streaming", label: "In streaming", icon: "Wifi" as const }]
    : []),
];

const browseItems: NavItem[] = [
  { id: "film", label: "Film", icon: "Film" },
  { id: "cartoni", label: "Cartoni", icon: "Sparkles" },
  { id: "serie", label: "Serie TV", icon: "Tv" },
  { id: "capsula", label: "Capsula del tempo", icon: "Clock" },
  { id: "search", label: "Cerca", icon: "Search" },
];

function browseSectionItems(): NavItem[] {
  return browseItems;
}

const systemItems: NavItem[] = [
  { id: "settings", label: "Impostazioni", icon: "Settings" },
  { id: "activity", label: "Attività bambini", icon: "Activity" },
];

const supportItems: NavItem[] = [
];

/**
 * Voci del menu mobile «Altro» (ordine UI).
 * Libri restano fuori nav in v1.0 (stack esistente ma non esposto).
 */
export const MOBILE_MORE_NAV_IDS = [
  "cartoni",
  "anime",
  "capsula",
  "settings",
  "activity",
] as const;

export type MobileMoreNavId = (typeof MOBILE_MORE_NAV_IDS)[number];

function filterItems(items: NavItem[], hasStreaming: boolean) {
  return items.filter((item) => {
    if (item.id === "streaming") return STREMIO_ADDONS_ENABLED && hasStreaming;
    return true;
  });
}

export function getNavSections(
  profile: Profile | null,
  hasStreaming = false,
  devMode = false,
  _isGuest = false,
): NavSection[] {
  if (!profile) return [];

  const isParent = isParentProfile(profile);
  const sections: NavSection[] = [
    {
      id: "primary",
      items: filterItems(primaryItems, hasStreaming),
    },
    {
      id: "browse",
      label: "Esplora",
      items: browseSectionItems(),
    },
  ];

  if (isParent) {
    sections.push({
      id: "system",
      label: "Account",
      items: systemItems,
    });
  }



  if (devMode) {
    sections.push({
      id: "devtools",
      label: "Privata",
      items: [{ id: "dev", label: "Area dev", icon: "Terminal" }],
    });
  }

  return sections.filter((section) => section.items.length > 0);
}

/** @deprecated use getNavSections */
export function getNavItems(
  profile: Profile | null,
  hasStreaming = false,
) {
  return getNavSections(profile, hasStreaming).flatMap(
    (section) => section.items,
  );
}

export const sectionMeta: Record<string, { title: string; subtitle: string }> =
  {
    add: {
      title: "Aggiungi contenuto",
      subtitle: "Importa un nuovo titolo nella libreria",
    },
    manage: {
      title: "Gestisci libreria",
      subtitle: "Modifica ed elimina titoli dalla libreria",
    },
    profile: {
      title: "Profilo",
      subtitle: "Titoli guardati e lista personale",
    },
    mylist: {
      title: "La mia Lista",
      subtitle: "Titoli salvati con + per guardarli dopo",
    },

    settings: {
      title: "Impostazioni",
      subtitle: "Libreria, abbonamenti e controllo genitori",
    },
    activity: {
      title: "Attività bambini",
      subtitle: "Cosa hanno guardato i profili bambino",
    },
    dev: {
      title: "Area privata dev",
      subtitle: "Utenti cloud, dispositivo locale e feedback utenti",
    },



    search: {
      title: "Cerca",
      subtitle: "Film, serie, anime e cataloghi streaming",
    },
    film: { title: "Film", subtitle: "Scopri nuovi film da guardare" },
    anime: {
      title: "Anime",
      subtitle: "Catalogo AnimeSaturn · Sub ITA e ITA",
    },

    cartoni: {
      title: "Cartoni",
      subtitle: "Loonex, YouTube e RaiPlay Bambini",
    },
    serie: { title: "Serie TV", subtitle: "Scopri nuove serie da guardare" },

    capsula: {
      title: "Capsula del tempo",
      subtitle: "Classici e tesori rari",
    },
    streaming: {
      title: "In streaming",
      subtitle: STREMIO_ADDONS_ENABLED
        ? "Cataloghi dagli addon Stremio installati"
        : "Catalogo Streaming Community",
    },
  };
