import { runtimeInvoke as invoke, usesBackendApi } from "./runtimeInvoke";
import type { StreamingContinueItem, StreamingWatchProgressInput } from "../types/stremio";
import { listDevStreamingWatchHistory } from "./streamingDevStore";

/** Compatibility exports: personal viewing state is device-local, never synced. */
export async function upsertCloudStreamingProgress(_input: StreamingWatchProgressInput): Promise<void> {}
export async function fetchCloudStreamingContinue(_limit = 40): Promise<StreamingContinueItem[]> { return []; }
export async function syncStreamingProgressWithCloud(_profileId: string): Promise<void> {}

export async function getMergedStreamingContinue(profileId: string, limit = 20): Promise<StreamingContinueItem[]> {
  if (!profileId) return [];
  if (!usesBackendApi()) return listDevStreamingWatchHistory(profileId, limit);
  const items = await invoke<StreamingContinueItem[]>("get_streaming_continue_cmd", { profileId, limit: limit * 4 });
  return items.slice(0, limit);
}
