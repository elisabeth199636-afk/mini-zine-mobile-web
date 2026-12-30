import React, { useEffect, useMemo, useState } from "react";
import { Check, ImageIcon, Loader2, RotateCcw } from "lucide-react";
import type { AssetRecord, PhotoSlotLayer } from "../types/zine";
import { FILTERS_CATALOG } from "../features/zine/assetsCatalog";
import { applyLutToImage } from "../features/filters/lutEngine";
import { getDecodedAssetImage } from "../features/zine/photoAssets";

interface FilterPanelProps {
  targetSlot: PhotoSlotLayer | null;
  filledSlots: PhotoSlotLayer[];
  assets: AssetRecord[];
  mobile: boolean;
  applyingFilterId: string | null;
  filterError: string | null;
  onSelectSlot: (slotId: string) => void;
  onSelectFilter: (slotId: string, filterId: string) => void;
  onOpenPhotoTab: () => void;
  onCloseMobileSheet?: () => void;
}

const MAX_PREVIEW_CACHE = 42;
const filterPreviewCache = new Map<string, string>();

function setPreviewCache(key: string, dataUrl: string) {
  while (filterPreviewCache.size >= MAX_PREVIEW_CACHE) {
    const oldest = filterPreviewCache.keys().next().value;
    if (!oldest) break;
    filterPreviewCache.delete(oldest);
  }
  filterPreviewCache.set(key, dataUrl);
}

function loadThumbnailElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("缩略图加载失败"));
    img.src = src;
  });
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  targetSlot,
  filledSlots,
  assets,
  mobile,
  applyingFilterId,
  filterError,
  onSelectSlot,
  onSelectFilter,
  onOpenPhotoTab,
  onCloseMobileSheet,
}) => {
  const activeAsset = useMemo(
    () => (targetSlot?.assetId ? assets.find((a) => a.id === targetSlot.assetId) ?? null : null),
    [assets, targetSlot?.assetId]
  );

  const assetId = targetSlot?.assetId ?? null;
  const activeFilterId = targetSlot?.filterId || "original";
  const activeFilterMeta = useMemo(
    () => FILTERS_CATALOG.find((f) => f.id === activeFilterId) ?? FILTERS_CATALOG[0],
    [activeFilterId]
  );

  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!assetId) {
      setPreviews({});
      return;
    }

    let cancelled = false;
    const initial: Record<string, string> = {};
    for (const flt of FILTERS_CATALOG) {
      const cached = filterPreviewCache.get(`${assetId}:${flt.id}`);
      if (cached) initial[flt.id] = cached;
    }
    if (!initial.original && activeAsset?.thumbnailDataUrl) {
      initial.original = activeAsset.thumbnailDataUrl;
      setPreviewCache(`${assetId}:original`, activeAsset.thumbnailDataUrl);
    }
    setPreviews(initial);

    const generatePreviews = async () => {
      let baseImg: HTMLImageElement | null = null;
      if (activeAsset?.thumbnailDataUrl) {
        try {
          baseImg = await loadThumbnailElement(activeAsset.thumbnailDataUrl);
        } catch {
          baseImg = null;
        }
      }
      if (!baseImg) {
        try {
          baseImg = await getDecodedAssetImage(assetId);
        } catch {
          baseImg = null;
        }
      }
      if (!baseImg || cancelled) return;

      if (!filterPreviewCache.has(`${assetId}:original`)) {
        const origCanvas = await applyLutToImage(baseImg, "original", 180);
        const origUrl = origCanvas.toDataURL("image/jpeg", 0.86);
        origCanvas.width = 0;
        origCanvas.height = 0;
        setPreviewCache(`${assetId}:original`, origUrl);
        if (!cancelled) {
          setPreviews((prev) => ({ ...prev, original: origUrl }));
        }
      }

      for (const flt of FILTERS_CATALOG) {
        if (cancelled) return;
        if (flt.id === "original") continue;
        const cacheKey = `${assetId}:${flt.id}`;
        if (filterPreviewCache.has(cacheKey)) continue;
        try {
          const canvas = await applyLutToImage(baseImg, flt.id, 180);
          if (cancelled) {
            canvas.width = 0;
            canvas.height = 0;
            return;
          }
          const url = canvas.toDataURL("image/jpeg", 0.86);
          canvas.width = 0;
          canvas.height = 0;
          setPreviewCache(cacheKey, url);
          setPreviews((prev) => ({ ...prev, [flt.id]: url }));
        } catch {
          // Leave fallback thumbnail when a LUT fails to load
        }
      }
    };

    generatePreviews();
    return () => {
      cancelled = true;
    };
  }, [assetId, activeAsset?.thumbnailDataUrl]);

  if (!targetSlot?.assetId) {
    return (
      <div className="filter-panel filter-panel-empty" data-testid="filter-panel">
        <div className="filter-panel-header">
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            LUT 胶片滤镜
          </div>
          {mobile && onCloseMobileSheet && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseMobileSheet}>
              收起
            </button>
          )}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.55 }}>
          当前页面暂无已填入照片。请先拍照或导入照片，再实时预览并套用胶片滤镜。
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenPhotoTab}>
          <ImageIcon size={14} /> 去添加照片
        </button>
      </div>
    );
  }

  return (
    <div className={`filter-panel ${mobile ? "mobile" : ""}`} data-testid="filter-panel">
      <div className="filter-panel-header">
        <div className="filter-panel-title-wrap">
          <span className="filter-panel-title">
            {mobile ? `滤镜 · ${activeFilterMeta.name}` : "LUT 胶片滤镜（仅作用于选中照片）"}
          </span>
          {!mobile && (
            <span className="badge badge-accent" style={{ height: 20, fontSize: 10 }}>
              {targetSlot.name} · {activeFilterMeta.name}
            </span>
          )}
        </div>
        <div className="filter-panel-header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={activeFilterId === "original"}
            onClick={() => onSelectFilter(targetSlot.id, "original")}
            title="恢复选中照片为原图"
          >
            <RotateCcw size={13} /> 恢复原图
          </button>
          {mobile && onCloseMobileSheet && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onCloseMobileSheet}
            >
              收起
            </button>
          )}
        </div>
      </div>

      {/* Multi-photo slot switcher when the page has more than one filled photo */}
      {filledSlots.length > 1 && (
        <div className="filter-slot-switcher" role="group" aria-label="选择要应用滤镜的照片">
          {filledSlots.map((slot, idx) => {
            const isTarget = slot.id === targetSlot.id;
            return (
              <button
                key={slot.id}
                type="button"
                className={`filter-slot-chip ${isTarget ? "active" : ""}`}
                onClick={() => onSelectSlot(slot.id)}
              >
                {slot.name || `照片 ${idx + 1}`}
              </button>
            );
          })}
        </div>
      )}

      {/* Filter options with real-photo preview thumbnails */}
      <div className="filter-list" role="listbox" aria-label="LUT 胶片滤镜列表">
        {FILTERS_CATALOG.map((flt) => {
          const active = activeFilterId === flt.id;
          const isApplying = applyingFilterId === flt.id;
          const hasRenderedPreview = flt.id === "original" || Boolean(previews[flt.id]);
          const thumbSrc = previews[flt.id] ?? previews.original ?? activeAsset?.thumbnailDataUrl;

          return (
            <button
              key={flt.id}
              type="button"
              role="option"
              aria-selected={active}
              data-testid={`filter-option-${flt.id}`}
              data-preview-ready={hasRenderedPreview ? "true" : "false"}
              className={`filter-card ${active ? "active" : ""}`}
              onClick={() => onSelectFilter(targetSlot.id, flt.id)}
            >
              <div className="filter-card-thumb">
                {thumbSrc ? (
                  <img
                    src={thumbSrc}
                    alt={`${flt.name} 效果预览`}
                    style={{ opacity: hasRenderedPreview ? 1 : 0.72, transition: "opacity 0.16s ease" }}
                  />
                ) : (
                  <div className="filter-card-thumb-placeholder" />
                )}
                {(isApplying || !hasRenderedPreview) && (
                  <span className="filter-card-badge loading" aria-label="正在生成预览">
                    <Loader2 size={11} className="spin-icon" />
                  </span>
                )}
                {!isApplying && hasRenderedPreview && active && (
                  <span className="filter-card-badge active" aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </div>
              <div className="filter-card-meta">
                <div className="filter-card-name">{flt.name}</div>
                {!mobile && <div className="filter-card-desc">{flt.description}</div>}
              </div>
            </button>
          );
        })}
      </div>

      {mobile && (
        <div className="filter-active-caption">
          {applyingFilterId
            ? "正在加载并渲染胶片滤镜..."
            : filterError
              ? filterError
              : `${targetSlot.name}：${activeFilterMeta.description}`}
        </div>
      )}
      {!mobile && filterError && (
        <div className="alert-warning" style={{ padding: "8px 10px" }}>
          {filterError}
        </div>
      )}
    </div>
  );
};
