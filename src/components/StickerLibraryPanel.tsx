import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Check, Layers, Plus, X } from "lucide-react";
import type {
  FullscreenStickerDraft,
  NormalStickerDraft,
  OverlayCoverage,
  StickerCategory,
  StickerLayer,
  StickerMeta,
} from "../types/zine";
import { STICKERS_CATALOG, STICKER_CATEGORIES } from "../features/zine/assetsCatalog";
import { resolvePublicAssetUrl } from "../features/zine/photoAssets";

const loadedThumbCache = new Set<string>();

interface StickerThumbCardProps {
  sticker: StickerMeta;
  active?: boolean;
  badgeText?: string;
  draggable?: boolean;
  onSelect: (meta: StickerMeta) => void;
}

const StickerThumbCard: React.FC<StickerThumbCardProps> = memo(
  ({ sticker, active, badgeText, draggable, onSelect }) => {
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
        draggable={Boolean(draggable)}
        onDragStart={(e) => {
          if (!draggable) return;
          e.dataTransfer.setData("application/x-minizine-sticker", sticker.id);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => onSelect(sticker)}
        style={{
          position: "relative",
          minWidth: 0,
          width: "100%",
          overflow: "hidden",
          padding: 7,
          borderRadius: "var(--radius-sm)",
          background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
          border: active ? "1.5px solid var(--accent)" : "1px solid var(--border-subtle)",
          boxShadow: active ? "0 0 0 2px rgba(0, 113, 227, 0.12)" : "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 5,
          transition: "border-color 0.14s ease, background 0.14s ease",
        }}
        title={
          draggable
            ? `点击画布试用，或拖拽至画布直接添加：${sticker.name}`
            : `点击预览：${sticker.name}`
        }
      >
        {badgeText && (
          <span
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              zIndex: 2,
              padding: "1px 5px",
              borderRadius: 999,
              background: "var(--accent)",
              color: "#ffffff",
              fontSize: 9,
              fontWeight: 600,
              lineHeight: 1.4,
            }}
          >
            {badgeText}
          </span>
        )}
        <div
          className="checkerboard-bg"
          style={{
            width: "100%",
            height: 64,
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
              draggable={false}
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
                width: 34,
                height: 34,
                borderRadius: 6,
                background: "rgba(0, 0, 0, 0.04)",
              }}
            />
          )}
        </div>
        <span
          style={{
            fontSize: 11,
            color: active ? "var(--accent)" : "var(--text-secondary)",
            fontWeight: active ? 600 : 400,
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
  }
);

StickerThumbCard.displayName = "StickerThumbCard";

interface StickerLibraryPanelProps {
  activeCategory: StickerCategory;
  activeNormalDraft: NormalStickerDraft | null;
  activeFullscreenDraft: FullscreenStickerDraft | null;
  primaryFullscreenLayer: StickerLayer | null;
  filledPhotoCount: number;
  onCategoryChange: (category: StickerCategory) => void;
  onSelectNormalSticker: (meta: StickerMeta) => void;
  onSelectFullscreenSticker: (meta: StickerMeta | null, mode?: "replace" | "stack") => void;
  onConfirmNormalDraft: () => void;
  onCancelNormalDraft: () => void;
  onConfirmFullscreenDraft: () => void;
  onCancelFullscreenDraft: () => void;
  onStackFullscreenDraft: () => void;
  onChangeFullscreenDraftCoverage: (coverage: OverlayCoverage) => void;
  onChangePrimaryFullscreenCoverage: (coverage: OverlayCoverage) => void;
  onSelectLayerById: (layerId: string) => void;
}

export const StickerLibraryPanel: React.FC<StickerLibraryPanelProps> = memo(
  ({
    activeCategory,
    activeNormalDraft,
    activeFullscreenDraft,
    primaryFullscreenLayer,
    filledPhotoCount,
    onCategoryChange,
    onSelectNormalSticker,
    onSelectFullscreenSticker,
    onConfirmNormalDraft,
    onCancelNormalDraft,
    onConfirmFullscreenDraft,
    onCancelFullscreenDraft,
    onStackFullscreenDraft,
    onChangeFullscreenDraftCoverage,
    onChangePrimaryFullscreenCoverage,
    onSelectLayerById,
  }) => {
    const primaryFullscreenStickerId = primaryFullscreenLayer?.stickerId ?? null;
    const primaryCoverage: OverlayCoverage =
      primaryFullscreenLayer?.overlayCoverage === "photos" ? "photos" : "page";
    const [stackMode, setStackMode] = useState<boolean>(false);

    // Exit stack mode when leaving fullscreen tab or after confirming/canceling
    useEffect(() => {
      if (activeCategory !== "fullscreen") {
        setStackMode(false);
      }
    }, [activeCategory]);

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

    const isNoneActive =
      activeFullscreenDraft?.mode === "remove" ||
      (!activeFullscreenDraft && !primaryFullscreenStickerId);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            贴纸素材库
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.45 }}>
            {activeCategory === "normal"
              ? "单击试用并切换素材，确认后添加；也可直接拖拽到画布"
              : "单击实时预览并替换主全屏装饰，不影响模板自带装饰"}
          </div>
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

        {/* Inline confirmation banner for active Normal Sticker Draft */}
        {activeNormalDraft && (
          <div
            style={{
              padding: 8,
              borderRadius: "var(--radius-sm)",
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
              正在试用：{activeNormalDraft.name}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--text-secondary)", lineHeight: 1.4 }}>
              可在画布中移动、缩放、旋转，或点击其他贴纸切换试用。
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 26, fontSize: 11 }}
                onClick={onConfirmNormalDraft}
              >
                <Check size={12} /> 确认添加
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 26, fontSize: 11 }}
                onClick={onCancelNormalDraft}
              >
                <X size={12} /> 取消
              </button>
            </div>
          </div>
        )}

        {/* Inline confirmation banner for active Fullscreen Sticker Preview */}
        {activeFullscreenDraft && (
          <div
            style={{
              padding: 8,
              borderRadius: "var(--radius-sm)",
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
              {activeFullscreenDraft.mode === "remove"
                ? "预览移除当前主全屏装饰"
                : activeFullscreenDraft.mode === "stack"
                  ? `预览新增叠加：${activeFullscreenDraft.sticker?.name ?? ""}`
                  : `正在预览：${activeFullscreenDraft.sticker?.name ?? ""}`}
            </div>
            {activeFullscreenDraft.mode !== "remove" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontSize: 10.5, color: "var(--text-secondary)", fontWeight: 500 }}>
                  覆盖范围
                </div>
                <div className="seg-track" style={{ width: "100%" }}>
                  <button
                    type="button"
                    className={`seg-btn ${activeFullscreenDraft.coverage === "page" ? "active" : ""}`}
                    style={{ flex: 1, height: 24, fontSize: 11 }}
                    onClick={() => onChangeFullscreenDraftCoverage("page")}
                  >
                    整页覆盖
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${activeFullscreenDraft.coverage === "photos" ? "active" : ""}`}
                    style={{ flex: 1, height: 24, fontSize: 11 }}
                    onClick={() => onChangeFullscreenDraftCoverage("photos")}
                  >
                    仅覆盖照片
                  </button>
                </div>
                {activeFullscreenDraft.coverage === "photos" && filledPhotoCount === 0 && (
                  <div style={{ fontSize: 10.5, color: "var(--warning-text, #b45309)", lineHeight: 1.4 }}>
                    添加照片后生效（可先确认保存覆盖范围）
                  </div>
                )}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 26, fontSize: 11 }}
                onClick={() => {
                  setStackMode(false);
                  onConfirmFullscreenDraft();
                }}
              >
                <Check size={12} />{" "}
                {activeFullscreenDraft.mode === "remove"
                  ? "确认移除"
                  : activeFullscreenDraft.mode === "stack"
                    ? "确认叠加"
                    : activeFullscreenDraft.targetLayerId
                      ? "确认替换"
                      : "确认应用"}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 26, fontSize: 11 }}
                onClick={() => {
                  setStackMode(false);
                  onCancelFullscreenDraft();
                }}
              >
                <X size={12} /> 取消
              </button>
            </div>
            {activeFullscreenDraft.mode === "replace" &&
              activeFullscreenDraft.targetLayerId &&
              activeFullscreenDraft.sticker && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 25, fontSize: 11 }}
                  onClick={() => {
                    setStackMode(false);
                    onStackFullscreenDraft();
                  }}
                >
                  <Layers size={11} /> 保留原图层并新增叠加
                </button>
              )}
          </div>
        )}

        {/* Active primary full-screen overlay coverage control & direct selection */}
        {activeCategory === "fullscreen" && !activeFullscreenDraft && primaryFullscreenLayer && (
          <div
            style={{
              padding: 8,
              borderRadius: "var(--radius-sm)",
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                主装饰：{primaryFullscreenLayer.name}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ height: 22, padding: "0 6px", fontSize: 10.5, flexShrink: 0 }}
                onClick={() => onSelectLayerById(primaryFullscreenLayer.id)}
              >
                选中图层
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>覆盖范围</div>
              <div className="seg-track" style={{ width: "100%" }}>
                <button
                  type="button"
                  className={`seg-btn ${primaryCoverage === "page" ? "active" : ""}`}
                  style={{ flex: 1, height: 24, fontSize: 11 }}
                  onClick={() => onChangePrimaryFullscreenCoverage("page")}
                >
                  整页覆盖
                </button>
                <button
                  type="button"
                  className={`seg-btn ${primaryCoverage === "photos" ? "active" : ""}`}
                  style={{ flex: 1, height: 24, fontSize: 11 }}
                  onClick={() => onChangePrimaryFullscreenCoverage("photos")}
                >
                  仅覆盖照片
                </button>
              </div>
              {primaryCoverage === "photos" && filledPhotoCount === 0 && (
                <div style={{ fontSize: 10.5, color: "var(--warning-text, #b45309)", lineHeight: 1.4 }}>
                  添加照片后生效
                </div>
              )}
            </div>
          </div>
        )}

        {/* Fullscreen explicit stack toggle when user already has a primary fullscreen sticker */}
        {activeCategory === "fullscreen" && primaryFullscreenStickerId && (
          <button
            type="button"
            className={`btn btn-sm ${stackMode ? "btn-primary" : "btn-secondary"}`}
            style={{ height: 28, fontSize: 11 }}
            onClick={() => setStackMode((v) => !v)}
            title="开启后点击全屏贴纸将新增独立叠加层，而不是替换现有主全屏装饰"
          >
            <Plus size={12} /> {stackMode ? "叠加模式已开启（点击取消）" : "新增叠加全屏贴纸"}
          </button>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {/* "无" option in Fullscreen tab to remove replaceable user primary overlay */}
          {activeCategory === "fullscreen" && (
            <button
              type="button"
              onClick={() => {
                setStackMode(false);
                onSelectFullscreenSticker(null, "replace");
              }}
              style={{
                position: "relative",
                minWidth: 0,
                width: "100%",
                overflow: "hidden",
                padding: 7,
                borderRadius: "var(--radius-sm)",
                background: isNoneActive ? "var(--accent-soft)" : "var(--bg-elevated)",
                border: isNoneActive
                  ? "1.5px solid var(--accent)"
                  : "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 5,
              }}
              title="移除用户添加的主全屏装饰（保留模板自带装饰）"
            >
              <div
                style={{
                  width: "100%",
                  height: 64,
                  borderRadius: 4,
                  background: "#ffffff",
                  border: "1px dashed var(--border-strong)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: isNoneActive ? "var(--accent)" : "var(--text-muted)",
                }}
              >
                <Ban size={20} />
              </div>
              <span
                style={{
                  fontSize: 11,
                  color: isNoneActive ? "var(--accent)" : "var(--text-secondary)",
                  fontWeight: isNoneActive ? 600 : 400,
                }}
              >
                无
              </span>
            </button>
          )}

          {filteredStickers.map((stk) => {
            if (activeCategory === "normal") {
              const isDrafting = activeNormalDraft?.stickerId === stk.id;
              return (
                <StickerThumbCard
                  key={stk.id}
                  sticker={stk}
                  active={isDrafting}
                  badgeText={isDrafting ? "试用中" : undefined}
                  draggable
                  onSelect={onSelectNormalSticker}
                />
              );
            }

            const isPreviewing =
              activeFullscreenDraft?.mode !== "remove" &&
              activeFullscreenDraft?.sticker?.id === stk.id;
            const isApplied =
              !activeFullscreenDraft && primaryFullscreenStickerId === stk.id;
            return (
              <StickerThumbCard
                key={stk.id}
                sticker={stk}
                active={isPreviewing || isApplied}
                badgeText={isPreviewing ? "预览中" : isApplied ? "当前" : undefined}
                draggable={false}
                onSelect={(meta) =>
                  onSelectFullscreenSticker(meta, stackMode ? "stack" : "replace")
                }
              />
            );
          })}
        </div>
      </div>
    );
  }
);

StickerLibraryPanel.displayName = "StickerLibraryPanel";
