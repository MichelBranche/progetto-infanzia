import type { Dispatch, SetStateAction } from "react";
import type { BrowseItem } from "../lib/browse";
import type { AddonWatchTarget } from "../lib/streamingBrowse";
import type { WelibBook } from "../types/welib";
import { SuspenseRoute } from "./AppShell";
import {
  AddonWatchPage,
  BookReaderPage,
  WatchPage,
} from "./lazyPages";

export type BookReaderState = {
  book: WelibBook;
  kind: "read" | "listen";
};

interface WatchOverlayStackProps {
  profileId: string;
  addonWatch: AddonWatchTarget | null;
  setAddonWatch: Dispatch<SetStateAction<AddonWatchTarget | null>>;
  watchingId: string | null;
  watchAutoplay: boolean;
  detailSimilar: BrowseItem[];
  setDetailSimilar: Dispatch<SetStateAction<BrowseItem[]>>;
  bookReader: BookReaderState | null;
  setBookReader: Dispatch<SetStateAction<BookReaderState | null>>;
  refreshStreamingContinue: () => void | Promise<void>;
  handleBackFromWatch: () => void;
  handlePlayNow: (id: string) => void;
  handleOpenBrowseDetail: (item: BrowseItem) => void;
  handlePlayStreaming: (preview: import("../types/stremio").StremioMetaPreview) => void;
  handlePlay: (id: string) => void;
  handleOpenSeries: (seriesKey: string) => void;
  handleToggleStreamingList: (
    preview: import("../types/stremio").StremioMetaPreview,
  ) => void;
}

/**
 * Overlay watch/party/reader fuori dalla shell: restano montati sopra
 * senza smontare home keep-alive / nav.
 */
export function WatchOverlayStack({
  profileId,
  addonWatch,
  setAddonWatch,
  watchingId,
  watchAutoplay,
  detailSimilar,
  setDetailSimilar,
  bookReader,
  setBookReader,
  refreshStreamingContinue,
  handleBackFromWatch,
  handlePlayNow,
  handleOpenBrowseDetail,
  handlePlayStreaming,
  handlePlay,
  handleOpenSeries,
  handleToggleStreamingList,
}: WatchOverlayStackProps) {
  return (
    <>
      {addonWatch && (
        <div className="fixed inset-0 z-[70] overflow-y-auto overflow-x-hidden bg-void">
          <SuspenseRoute>
            <AddonWatchPage
              key={`${addonWatch.catalogPrefix ?? "sc"}:${addonWatch.metaId}:${addonWatch.slug ?? ""}:${addonWatch.videoId ?? ""}:${addonWatch.preferredVideoId ?? ""}`}
              profileId={profileId}
              contentType={addonWatch.contentType}
              metaId={addonWatch.metaId}
              videoId={addonWatch.videoId}
              preferredVideoId={addonWatch.preferredVideoId}
              slug={addonWatch.slug}
              catalogPrefix={addonWatch.catalogPrefix}
              onBack={() => {
                setAddonWatch(null);
                setDetailSimilar([]);
                void refreshStreamingContinue();
              }}
              onRefreshContinue={refreshStreamingContinue}
              relatedItems={detailSimilar}
              onOpenDetail={handleOpenBrowseDetail}
              onPlayRelated={handlePlay}
              onPlayStreamingRelated={handlePlayStreaming}
              onOpenSeries={handleOpenSeries}
              onToggleStreamingList={handleToggleStreamingList}
            />
          </SuspenseRoute>
        </div>
      )}

      {!addonWatch && watchingId && (
        <div className="fixed inset-0 z-[70] bg-void">
          <SuspenseRoute>
            <WatchPage
              mediaId={watchingId}
              autoplay={watchAutoplay}
              relatedItems={detailSimilar}
              onBack={handleBackFromWatch}
              onPlayEpisode={handlePlayNow}
              onOpenDetail={handleOpenBrowseDetail}
              onPlayStreaming={handlePlayStreaming}
              onOpenSeries={handleOpenSeries}
              onToggleStreamingList={handleToggleStreamingList}
            />
          </SuspenseRoute>
        </div>
      )}

      {bookReader && (
        <SuspenseRoute>
          <BookReaderPage
            book={bookReader.book}
            kind={bookReader.kind}
            onBack={() => setBookReader(null)}
          />
        </SuspenseRoute>
      )}
    </>
  );
}
