import { useLayoutEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  Activity,
  BookOpen,
  Clapperboard,
  Clock,
  MessageCircle,
  MessageSquare,
  Settings,
  Share2,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import {
  MOBILE_MORE_NAV_IDS,
  type MobileMoreNavId,
  type NavItem,
} from "../data/nav";

gsap.registerPlugin(useGSAP);

const iconMap: Record<MobileMoreNavId, LucideIcon> = {
  cartoni: Sparkles,
  anime: Clapperboard,
  manga: BookOpen,
  sport: Trophy,
  capsula: Clock,
  chats: MessageCircle,
  invite: Share2,
  feedback: MessageSquare,
  settings: Settings,
  activity: Activity,
};

interface AppMobileNavMoreMenuProps {
  panelRef: RefObject<HTMLDivElement | null>;
  anchorRef: RefObject<HTMLElement | null>;
  activeId: string;
  moreNav: NavItem[];
  badgeCounts?: Record<string, number>;
  onNavigate: (id: string) => void;
  onClose: () => void;
}

export function animateAppMobileNavMoreMenuClose(
  panelRef: RefObject<HTMLDivElement | null>,
  onDone: () => void,
) {
  const panel = panelRef.current;
  if (!panel) {
    onDone();
    return;
  }

  gsap.killTweensOf(panel);
  gsap.to(panel, {
    opacity: 0,
    y: 10,
    scale: 0.92,
    duration: 0.18,
    ease: "power2.in",
    onComplete: onDone,
  });
}

export function AppMobileNavMoreMenu({
  panelRef,
  anchorRef,
  activeId,
  moreNav,
  badgeCounts,
  onNavigate,
  onClose,
}: AppMobileNavMoreMenuProps) {
  const tweenRef = useRef<gsap.core.Timeline | null>(null);
  const items = MOBILE_MORE_NAV_IDS.map((id) =>
    moreNav.find((entry) => entry.id === id),
  ).filter((entry): entry is NavItem => entry != null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!panel || !anchor) return;

    const syncPosition = () => {
      const rect = anchor.getBoundingClientRect();
      panel.style.left = `${rect.left + rect.width / 2}px`;
      panel.style.bottom = `${window.innerHeight - rect.top + 14}px`;
    };

    syncPosition();
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", syncPosition, true);

    return () => {
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", syncPosition, true);
    };
  }, [anchorRef, panelRef, items.length]);

  useGSAP(
    () => {
      const panel = panelRef.current;
      if (!panel || items.length === 0) return;

      tweenRef.current?.kill();
      const entries = panel.querySelectorAll("[data-mobile-more-item]");

      gsap.set(panel, {
        pointerEvents: "auto",
        transformOrigin: "50% 100%",
        opacity: 0,
        y: 12,
        scale: 0.9,
      });
      gsap.set(entries, { opacity: 0, y: 8 });

      const tl = gsap.timeline({
        defaults: { ease: "power3.out" },
        onComplete: () => {
          gsap.set(panel, { clearProps: "opacity,transform" });
          gsap.set(entries, { clearProps: "opacity,transform" });
        },
      });

      tl.to(panel, { opacity: 1, y: 0, scale: 1, duration: 0.32 }).to(
        entries,
        { opacity: 1, y: 0, duration: 0.24, stagger: 0.05 },
        "-=0.16",
      );

      tweenRef.current = tl;

      return () => {
        tweenRef.current?.kill();
      };
    },
    { scope: panelRef, dependencies: [items.length] },
  );

  if (items.length === 0) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Chiudi menu categorie"
        className="mobile-nav-more-backdrop"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className="mobile-nav-more-bubble"
        role="menu"
        aria-label="Altre categorie"
      >
        <div className="mobile-nav-more-bubble__tail" aria-hidden />
        <div className="mobile-nav-more-bubble__items">
          {items.map((item) => {
            const Icon = iconMap[item.id as MobileMoreNavId];
            const active = activeId === item.id;
            const badge = badgeCounts?.[item.id] ?? 0;

            return (
              <button
                key={item.id}
                type="button"
                data-mobile-more-item
                role="menuitem"
                onClick={() => onNavigate(item.id)}
                className={`mobile-nav-more-bubble__item${active ? " mobile-nav-more-bubble__item--active" : ""}`}
              >
                <span className="mobile-nav-more-bubble__icon relative" aria-hidden>
                  <Icon strokeWidth={active ? 2.35 : 2} />
                  {badge > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold tabular-nums text-void">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </span>
                <span className="mobile-nav-more-bubble__label">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
