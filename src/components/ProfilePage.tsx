import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, Library, Loader2, X } from "lucide-react";
import type { Profile } from "../types/profile";
import type { StremioMetaPreview } from "../types/stremio";
import { MediaGrid } from "./MediaGrid";


import { ProfileHero } from "./profile/ProfileHero";
import { ProfileEmptyState, ProfileTabBar } from "./profile/ProfileUi";
import { getStreamingWatchHistory } from "../lib/addonsApi";
import {
  enrichStreamingPreview,
  mergeContinueBrowseItems,
} from "../lib/unifiedBrowse";
import { streamingBrowseItem } from "../lib/streamingBrowse";
import { markStreamingInMyList } from "../lib/myList";

import { useProfile } from "../context/ProfileContext";



import {
  ProfileCustomizeForm,
  valueFromProfile,
} from "./profile/ProfileCustomizeForm";
import { applyProfileCustomization } from "../lib/profileCustomization";
import { PROFILE_CARD } from "./profile/ProfileUi";





export type ProfileTab = "watched" | "list";

interface ProfilePageProps {
  profile: Profile;
  profileId: string;
  activeTab: ProfileTab;
  onTabChange: (tab: ProfileTab) => void;
  streamingList: StremioMetaPreview[];
  streamingListKeys: Set<string>;
  onPlayStreaming: (preview: StremioMetaPreview) => void;
  onToggleStreamingList?: (preview: StremioMetaPreview) => void;
}

const tabs: { id: ProfileTab; label: string; icon: typeof Clock }[] = [
  { id: "watched", label: "Guardati", icon: Clock },
  { id: "list", label: "La mia lista", icon: Library },
];

export function ProfilePage({
  profile,
  profileId,
  activeTab,
  onTabChange,
  streamingList,
  streamingListKeys,
  onPlayStreaming,
  onToggleStreamingList,
}: ProfilePageProps) {
  const { refreshProfiles } = useProfile();

  const [customizing, setCustomizing] = useState(false);
  const [customizeError, setCustomizeError] = useState<string | null>(null);
  const [customizeSubmitting, setCustomizeSubmitting] = useState(false);
  const [streamingHistory, setStreamingHistory] = useState<
    Awaited<ReturnType<typeof getStreamingWatchHistory>>
  >([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    void getStreamingWatchHistory(profileId, 50)
      .then((items) => {
        if (!cancelled) setStreamingHistory(items);
      })
      .catch(() => {
        if (!cancelled) setStreamingHistory([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, activeTab]);

  const watchedItems = useMemo(
    () => mergeContinueBrowseItems([], streamingHistory),
    [streamingHistory],
  );

  const listItems = useMemo(() => {
    return streamingList.map((preview) =>
      streamingBrowseItem(
        markStreamingInMyList(enrichStreamingPreview(preview), streamingListKeys),
      ),
    );
  }, [streamingList, streamingListKeys]);

  return (
    <div className="pb-16">
      <ProfileHero
        profile={profile}
        watchedCount={watchedItems.length}
        listCount={listItems.length}
        onCustomize={() => {
          setCustomizeError(null);
          setCustomizing(true);
        }}
      />

      <div className="page-px mt-8">
        <div className="mx-auto max-w-3xl">
          <ProfileTabBar
            tabs={tabs}
            active={activeTab}
            onChange={onTabChange}
          />
        </div>
      </div>

      <div className="page-px mt-8">
        <div className="mx-auto max-w-6xl">
          {activeTab === "watched" && (
            <div>
              {historyLoading ? (
                <div className="flex justify-center py-24">
                  <Loader2 className="h-7 w-7 animate-spin text-text-muted" />
                </div>
              ) : watchedItems.length === 0 ? (
                <ProfileEmptyState
                  icon={Clock}
                  title="Nessun titolo guardato"
                  description="I film e le serie che inizi a guardare con questo profilo compariranno qui, così puoi riprendere da dove avevi lasciato."
                />
              ) : (
                <MediaGrid
                  items={watchedItems}
                  onPlay={() => {}}
                  onPlayStreaming={onPlayStreaming}
                  onToggleStreamingList={onToggleStreamingList}
                />
              )}
            </div>
          )}

          {activeTab === "list" && (
            <div>
              {listItems.length === 0 ? (
                <ProfileEmptyState
                  icon={Library}
                  title="La lista è vuota"
                  description="Salva i titoli che ti interessano premendo + su un film o una serie. Li troverai tutti qui, pronti da guardare."
                />
              ) : (
                <MediaGrid
                  items={listItems}
                  onPlay={() => {}}
                  onPlayStreaming={onPlayStreaming}
                  onToggleStreamingList={onToggleStreamingList}
                />
              )}
            </div>
          )}




        </div>
      </div>

      <AnimatePresence>
        {customizing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-void/92 p-4 backdrop-blur-md sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              className={`relative flex max-h-[min(90vh,52rem)] w-full max-w-lg flex-col overflow-hidden p-6 shadow-2xl sm:p-8 ${PROFILE_CARD}`}
            >
              <button
                type="button"
                onClick={() => setCustomizing(false)}
                className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/[0.06] hover:text-text-primary"
                aria-label="Chiudi"
              >
                <X className="h-4 w-4" />
              </button>
              <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-text-muted">
                Profilo
              </p>
              <h2 className="font-display mb-4 mt-1 shrink-0 text-2xl font-semibold tracking-[-0.03em] text-text-primary">
                Personalizza
              </h2>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ProfileCustomizeForm
                initial={valueFromProfile(profile)}
                previewProfileId={profileId}
                showRole={false}
                submitLabel="Salva modifiche"
                submitting={customizeSubmitting}
                error={customizeError}
                onCancel={() => setCustomizing(false)}
                onSubmit={async (value) => {
                  setCustomizeSubmitting(true);
                  setCustomizeError(null);
                  try {
                    await applyProfileCustomization(profileId, value);
                    await refreshProfiles();
                    setCustomizing(false);
                  } catch (err) {
                    setCustomizeError(
                      err instanceof Error ? err.message : String(err),
                    );
                  } finally {
                    setCustomizeSubmitting(false);
                  }
                }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
