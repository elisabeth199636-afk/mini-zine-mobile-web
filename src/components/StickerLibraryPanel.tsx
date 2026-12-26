import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import type { StickerCategory, StickerMeta } from "../types/zine";
import { STICKERS_CATALOG, STICKER_CATEGORIES } from "../features/zine/assetsCatalog";
import { resolvePublicAssetUrl } from "../features/zine/photoAssets";

const loadedThumbCache = new Set<string>();

interface StickerThumbCardProps {
  sticker: StickerMeta;
  onAdd: (meta: StickerMeta) => void;
}

const StickerThumbCard: React.FC<StickerThumbCardProps> = memo(({ sticker, onAdd }) => {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const resolvedThumbUrl = resolvePublicAssetUrl(sticker.thumbnail);
  const alreadyLoaded = loadedThumbCache.has(resolvedThumbUrl);
  const [shouldLoad, setShouldLoad] = useState<boolean>(
    alreadyLoaded || typeof IntersectionObserver === "undefined"
  );
  const [loaded, setLoaded] = useState<boolean>(alreadyLoaded);

  useEffect(() => {
    if (shouldLoad) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldLoad]);

  const thumbSrc = shouldLoad ? resolvedThumbUrl : undefined;

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={() => onAdd(sticker)}
      style={{
        minWidth: 0,
        width: "100%",
        overflow: "hidden",
        padding: 8,
        borderRadius: "var(--radius-sm)",
        background: "var(--bg-elevated)",
        border: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
      title={`点击添加：${sticker.name}`}
    >
      <div
        className="checkerboard-bg"
        style={{
          width: "100%",
          height: 68,
          borderRadius: 4,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 6,
        }}
      >
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={sticker.name}
            loading="lazy"
            decoding="async"
            onLoad={() => {
              loadedThumbCache.add(resolvedThumbUrl);
              setLoaded(true);
            }}
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              objectFit: "contain",
              opacity: loaded ? 1 : 0,
              transition: "opacity 140ms ease",
            }}
          />
        ) : (
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "rgba(0, 0, 0, 0.04)",
            }}
          />
        )}
      </div>
      <span
        style={{
          fontSize: 11,
          color: "var(--text-secondary)",
          width: "100%",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          textAlign: "center",
        }}
      >
        {sticker.name}
      </span>
    </button>
  );
});

StickerThumbCard.displayName = "StickerThumbCard";

interface StickerLibraryPanelProps {
  activeCategory: StickerCategory;
  onCategoryChange: (category: StickerCategory) => void;
  onAddSticker: (meta: StickerMeta) => void;
}

export const StickerLibraryPanel: React.FC<StickerLibraryPanelProps> = memo(
  ({ activeCategory, onCategoryChange, onAddSticker }) => {
    const countsByCategory = useMemo(() => {
      const counts: Record<StickerCategory, number> = {
        normal: 0,
        fullscreen: 0,
      };
      for (const item of STICKERS_CATALOG) {
        counts[item.category] += 1;
      }
      return counts;
    }, []);

    const filteredStickers = useMemo(
      () => STICKERS_CATALOG.filter((s) => s.category === activeCategory),
      [activeCategory]
    );

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
          贴纸素材库（点击添加，支持重复添加）
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {STICKER_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`btn btn-sm ${activeCategory === cat.id ? "btn-primary" : ""}`}
              onClick={() => onCategoryChange(cat.id)}
              style={{ height: 28, padding: "0 8px", fontSize: 11 }}
            >
              {cat.label} ({countsByCategory[cat.id]})
            </button>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {filteredStickers.map((stk) => (
            <StickerThumbCard key={stk.id} sticker={stk} onAdd={onAddSticker} />
          ))}
        </div>
      </div>
    );
  }
);

StickerLibraryPanel.displayName = "StickerLibraryPanel";
