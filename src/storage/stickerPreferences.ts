import type { RecentStickerItem, StickerPreferences } from "../types/zine";

export const STICKER_PREFS_STORAGE_KEY = "mini_zine_mobile_sticker_preferences_v1";
export const MAX_RECENT_STICKERS = 30;

export const EMPTY_STICKER_PREFERENCES: StickerPreferences = {
  favoriteIds: [],
  recentItems: [],
};

function sanitizePreferences(raw: unknown): StickerPreferences {
  if (!raw || typeof raw !== "object") {
    return { favoriteIds: [], recentItems: [] };
  }
  const obj = raw as Record<string, unknown>;

  const favSeen = new Set<string>();
  const favoriteIds: string[] = [];
  if (Array.isArray(obj.favoriteIds)) {
    for (const id of obj.favoriteIds) {
      if (typeof id === "string" && id.trim() && !favSeen.has(id)) {
        favSeen.add(id);
        favoriteIds.push(id);
      }
    }
  }

  const recentSeen = new Set<string>();
  const recentRaw: RecentStickerItem[] = [];
  if (Array.isArray(obj.recentItems)) {
    for (const item of obj.recentItems) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as RecentStickerItem).stickerId === "string" &&
        (item as RecentStickerItem).stickerId.trim()
      ) {
        const usedAt = Number((item as RecentStickerItem).usedAt);
        recentRaw.push({
          stickerId: (item as RecentStickerItem).stickerId,
          usedAt: Number.isFinite(usedAt) ? usedAt : 0,
        });
      }
    }
  }
  recentRaw.sort((a, b) => b.usedAt - a.usedAt);
  const recentItems: RecentStickerItem[] = [];
  for (const item of recentRaw) {
    if (!recentSeen.has(item.stickerId)) {
      recentSeen.add(item.stickerId);
      recentItems.push(item);
      if (recentItems.length >= MAX_RECENT_STICKERS) break;
    }
  }

  return { favoriteIds, recentItems };
}

export function loadStickerPreferences(): StickerPreferences {
  if (typeof window === "undefined") return { favoriteIds: [], recentItems: [] };
  try {
    const text = window.localStorage.getItem(STICKER_PREFS_STORAGE_KEY);
    if (!text) return { favoriteIds: [], recentItems: [] };
    return sanitizePreferences(JSON.parse(text));
  } catch {
    return { favoriteIds: [], recentItems: [] };
  }
}

export function saveStickerPreferences(prefs: StickerPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STICKER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Gracefully ignore storage quota / private-mode restrictions
  }
}

export function toggleFavoriteInPreferences(
  prefs: StickerPreferences,
  stickerId: string
): StickerPreferences {
  const exists = prefs.favoriteIds.includes(stickerId);
  const nextFavoriteIds = exists
    ? prefs.favoriteIds.filter((id) => id !== stickerId)
    : [stickerId, ...prefs.favoriteIds];
  return {
    ...prefs,
    favoriteIds: nextFavoriteIds,
  };
}

export function recordRecentInPreferences(
  prefs: StickerPreferences,
  stickerId: string,
  usedAt = Date.now()
): StickerPreferences {
  const filtered = prefs.recentItems.filter((item) => item.stickerId !== stickerId);
  const nextRecent: RecentStickerItem[] = [
    { stickerId, usedAt },
    ...filtered,
  ].slice(0, MAX_RECENT_STICKERS);
  return {
    ...prefs,
    recentItems: nextRecent,
  };
}
