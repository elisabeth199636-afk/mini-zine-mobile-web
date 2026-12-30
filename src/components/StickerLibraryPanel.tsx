import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Check, Heart, Layers, Maximize2, Minimize2, Plus, Search, X } from "lucide-react";
import type {
  FullscreenStickerDraft,
  NormalStickerDraft,
  OverlayCoverage,
  RecentStickerItem,
  StickerCategory,
  StickerLayer,
  StickerMeta,
} from "../types/zine";
import {
  getStickerMetaById,
  matchesStickerQuery,
  STICKERS_CATALOG,
  STICKER_CATEGORIES,
  tokenizeStickerQuery,
} from "../features/zine/assetsCatalog";
import { resolvePublicAssetUrl } from "../features/zine/photoAssets";

const loadedThumbCache = new Set<string>();

type StickerSubFilter = "all" | "recent" | "favorites";

interface StickerThumbCardProps {
  sticker: StickerMeta;
  active?: boolean;
  badgeText?: string;
  draggable?: boolean;
  compact?: boolean;
  isFavorite: boolean;
  onSelect: (meta: StickerMeta) => void;
  onToggleFavorite: (stickerId: string) => void;
}

const StickerThumbCard: React.FC<StickerThumbCardProps> = memo(
  ({ sticker, active, badgeText, draggable, compact, isFavorite, onSelect, onToggleFavorite }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const resolvedThumbUrl = resolvePublicAssetUrl(sticker.thumbnail);
    const alreadyLoaded = loadedThumbCache.has(resolvedThumbUrl);
    const [shouldLoad, setShouldLoad] = useState<boolean>(
      alreadyLoaded || typeof IntersectionObserver === "undefined"
    );
    const [loaded, setLoaded] = useState<boolean>(alreadyLoaded);
    const [hovered, setHovered] = useState<boolean>(false);
    const [heartFocused, setHeartFocused] = useState<boolean>(false);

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
    const showHeart = isFavorite || hovered || heartFocused;

    return (
      <div
        ref={cardRef}
        role="button"
        tabIndex={0}
        data-sticker-id={sticker.id}
        draggable={Boolean(draggable)}
        onDragStart={(e) => {
          if (!draggable) return;
          e.dataTransfer.setData("application/x-minizine-sticker", sticker.id);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => onSelect(sticker)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(sticker);
          }
        }}
        style={{
          position: "relative",
          minWidth: 0,
          width: "100%",
          overflow: "hidden",
          padding: compact ? 4 : 7,
          borderRadius: "var(--radius-sm)",
          background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
          border: active ? "1.5px solid var(--accent)" : "1px solid var(--border-subtle)",
          boxShadow: active ? "0 0 0 2px rgba(0, 113, 227, 0.12)" : "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: compact ? 3 : 5,
          cursor: "pointer",
          userSelect: "none",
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
              left: 4,
              zIndex: 2,
              padding: "1px 5px",
              borderRadius: 999,
              background: "var(--accent)",
              color: "#ffffff",
              fontSize: 9,
              fontWeight: 600,
              lineHeight: 1.4,
              pointerEvents: "none",
            }}
          >
            {badgeText}
          </span>
        )}

        {/* Favorite Heart button — click strictly isolated from card select/trial */}
        <button
          type="button"
          data-testid={`fav-btn-${sticker.id}`}
          aria-label={isFavorite ? `取消收藏 ${sticker.name}` : `收藏 ${sticker.name}`}
          aria-pressed={isFavorite}
          draggable={false}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleFavorite(sticker.id);
          }}
          onFocus={() => setHeartFocused(true)}
          onBlur={() => setHeartFocused(false)}
          title={isFavorite ? "取消收藏" : "收藏贴纸"}
          style={{
            position: "absolute",
            top: 4,
            right: 4,
            zIndex: 3,
            width: 22,
            height: 22,
            borderRadius: "50%",
            border: "1px solid rgba(0, 0, 0, 0.08)",
            background: "rgba(255, 255, 255, 0.92)",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 0,
            opacity: showHeart ? 1 : 0,
            transition: "opacity 0.12s ease, transform 0.12s ease",
            cursor: "pointer",
          }}
        >
          <Heart
            size={12}
            fill={isFavorite ? "#FF3B30" : "none"}
            color={isFavorite ? "#FF3B30" : "#6E6E73"}
            strokeWidth={2.1}
          />
        </button>

        <div
          className="checkerboard-bg"
          style={{
            width: "100%",
            height: compact ? 48 : 64,
            borderRadius: 4,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: compact ? 4 : 6,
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
      </div>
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
  favoriteIds: string[];
  recentItems: RecentStickerItem[];
  mobile?: boolean;
  expanded?: boolean;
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
  onToggleFavorite: (stickerId: string) => void;
  onToggleExpand?: () => void;
  onCloseMobileSheet?: () => void;
}

export const StickerLibraryPanel: React.FC<StickerLibraryPanelProps> = memo(
  ({
    activeCategory,
    activeNormalDraft,
    activeFullscreenDraft,
    primaryFullscreenLayer,
    filledPhotoCount,
    favoriteIds,
    recentItems,
    mobile = false,
    expanded = false,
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
    onToggleFavorite,
    onToggleExpand,
    onCloseMobileSheet,
  }) => {
    const [stackMode, setStackMode] = useState<boolean>(false);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [searchOpen, setSearchOpen] = useState<boolean>(false);
    const [subFilter, setSubFilter] = useState<StickerSubFilter>("all");

    const primaryFullscreenStickerId = primaryFullscreenLayer?.stickerId ?? null;
    const primaryCoverage: OverlayCoverage =
      primaryFullscreenLayer?.overlayCoverage === "photos" ? "photos" : "page";

    // Exit stack mode when leaving fullscreen tab
    useEffect(() => {
      if (activeCategory !== "fullscreen") {
        setStackMode(false);
      }
    }, [activeCategory]);

    const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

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

    const categoryStickers = useMemo(
      () => STICKERS_CATALOG.filter((s) => s.category === activeCategory),
      [activeCategory]
    );

    const categoryRecentStickers = useMemo(() => {
      const list: StickerMeta[] = [];
      for (const rec of recentItems) {
        const meta = getStickerMetaById(rec.stickerId);
        if (meta && meta.category === activeCategory) {
          list.push(meta);
        }
      }
      return list;
    }, [recentItems, activeCategory]);

    const categoryFavoriteStickers = useMemo(() => {
      const list: StickerMeta[] = [];
      for (const id of favoriteIds) {
        const meta = getStickerMetaById(id);
        if (meta && meta.category === activeCategory) {
          list.push(meta);
        }
      }
      return list;
    }, [favoriteIds, activeCategory]);

    const queryTokens = useMemo(() => tokenizeStickerQuery(searchQuery), [searchQuery]);
    const hasSearchQuery = queryTokens.length > 0;

    const displayedStickers = useMemo(() => {
      const source =
        subFilter === "recent"
          ? categoryRecentStickers
          : subFilter === "favorites"
            ? categoryFavoriteStickers
            : categoryStickers;
      if (queryTokens.length === 0) return source;
      return source.filter((stk) => matchesStickerQuery(stk, queryTokens));
    }, [
      subFilter,
      categoryStickers,
      categoryRecentStickers,
      categoryFavoriteStickers,
      queryTokens,
    ]);

    const showNoneOption =
      activeCategory === "fullscreen" &&
      subFilter === "all" &&
      (!hasSearchQuery || queryTokens.every((t) => "无 none 清空 移除".includes(t)));

    const isNoneActive =
      activeFullscreenDraft?.mode === "remove" ||
      (!activeFullscreenDraft && !primaryFullscreenStickerId);

    const activeCatLabel = activeCategory === "normal" ? "普通贴纸" : "全屏贴纸";

    return (
      <div
        className={mobile ? "sticker-panel-mobile" : undefined}
        style={{
          height: "100%",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: mobile ? 6 : 8,
        }}
      >
        {/* Pinned Library Controls Header */}
        <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", gap: mobile ? 6 : 8 }}>
          {mobile ? (
            <div className="mobile-tray-head">
              <div className="seg-track mobile-tray-seg">
                {STICKER_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`seg-btn ${activeCategory === cat.id ? "active" : ""}`}
                    onClick={() => onCategoryChange(cat.id)}
                  >
                    {cat.id === "normal" ? "普通" : "全屏"} ({countsByCategory[cat.id]})
                  </button>
                ))}
              </div>
              <div className="mobile-tray-actions">
                <button
                  type="button"
                  data-testid="sticker-search-toggle"
                  className={`btn btn-ghost btn-icon-sm ${searchOpen || hasSearchQuery ? "active-icon-btn" : ""}`}
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label="搜索贴纸"
                  title="搜索贴纸"
                >
                  <Search size={14} />
                </button>
                {onToggleExpand && (
                  <button
                    type="button"
                    data-testid="sticker-expand-toggle"
                    className="btn btn-ghost btn-icon-sm"
                    onClick={onToggleExpand}
                    aria-label={expanded ? "恢复半屏高度" : "展开贴纸库"}
                    title={expanded ? "恢复半屏高度" : "展开贴纸库"}
                  >
                    {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                )}
                {onCloseMobileSheet && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseMobileSheet}>
                    收起
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* 1. Title */}
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                  贴纸素材库
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.4 }}>
                  {activeCategory === "normal"
                    ? "单击试用并切换素材，确认后添加；也可直接拖拽到画布"
                    : "单击实时预览并替换主全屏装饰，支持切换覆盖范围"}
                </div>
              </div>

              {/* 2. Primary Category Switch: 普通贴纸 / 全屏贴纸 */}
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
            </>
          )}

          {/* 3. Search Input: always shown on desktop, collapsible on mobile */}
          {(!mobile || searchOpen || hasSearchQuery) && (
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <Search
                size={13}
                color="var(--text-muted)"
                style={{ position: "absolute", left: 9, pointerEvents: "none" }}
              />
              <input
                type="text"
                className="input"
                aria-label="搜索贴纸"
                data-testid="sticker-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchQuery) {
                    e.stopPropagation();
                    setSearchQuery("");
                  }
                }}
                placeholder="搜索贴纸（名称 / 标签 / 英文）"
                style={{
                  width: "100%",
                  height: mobile ? 34 : 30,
                  paddingLeft: 28,
                  paddingRight: searchQuery ? 26 : 9,
                  fontSize: 11.5,
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  data-testid="sticker-search-clear"
                  onClick={() => setSearchQuery("")}
                  title="清空搜索"
                  style={{
                    position: "absolute",
                    right: 5,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(0, 0, 0, 0.06)",
                    color: "var(--text-secondary)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                    cursor: "pointer",
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}

          {/* 4. Sub-filters: 全部 / 最近使用 / 收藏 */}
          <div className="seg-track" style={{ width: "100%" }}>
            {(
              [
                { id: "all", label: "全部", count: null },
                {
                  id: "recent",
                  label: "最近使用",
                  count: categoryRecentStickers.length,
                },
                {
                  id: "favorites",
                  label: "收藏",
                  count: categoryFavoriteStickers.length,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`sticker-filter-${tab.id}`}
                className={`seg-btn ${subFilter === tab.id ? "active" : ""}`}
                onClick={() => setSubFilter(tab.id)}
                style={{
                  flex: tab.id === "recent" ? 1.25 : 1,
                  height: 25,
                  padding: "0 4px",
                  fontSize: 11,
                  whiteSpace: "nowrap",
                  gap: 3,
                }}
              >
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className="mono"
                    style={{
                      fontSize: 10,
                      opacity: subFilter === tab.id ? 0.85 : 0.65,
                    }}
                  >
                    {tab.count}
                  </span>
                )}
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
                    <div
                      style={{
                        fontSize: 10.5,
                        color: "var(--warning-text, #b45309)",
                        lineHeight: 1.4,
                      }}
                    >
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
                  <div
                    style={{
                      fontSize: 10.5,
                      color: "var(--warning-text, #b45309)",
                      lineHeight: 1.4,
                    }}
                  >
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
        </div>

        {/* 5. Independently Scrollable Thumbnail List */}
        <div
          data-testid="sticker-list-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            paddingRight: 2,
            paddingBottom: 6,
          }}
        >
          {displayedStickers.length === 0 && !showNoneOption ? (
            <div
              data-testid="sticker-empty-state"
              style={{
                padding: "28px 12px",
                borderRadius: "var(--radius-sm)",
                background: "var(--bg-elevated)",
                border: "1px dashed var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                {hasSearchQuery
                  ? "未找到匹配的贴纸"
                  : subFilter === "recent"
                    ? `暂无最近使用的${activeCatLabel}`
                    : `暂无收藏的${activeCatLabel}`}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>
                {hasSearchQuery
                  ? "可尝试更换中文、英文关键词或标签（如：扣子、兔子、button、star）"
                  : subFilter === "recent"
                    ? "确认添加或应用贴纸后，将自动记录在此处（最多保留 30 个）"
                    : "将鼠标移至任意贴纸右上角，点击爱心即可收藏"}
              </div>
              {hasSearchQuery && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 26, fontSize: 11, marginTop: 2 }}
                  onClick={() => setSearchQuery("")}
                >
                  清空搜索
                </button>
              )}
            </div>
          ) : (
            <div
              className={mobile ? "sticker-grid-mobile" : undefined}
              style={
                mobile
                  ? undefined
                  : {
                      display: "grid",
                      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      gap: 8,
                    }
              }
            >
              {/* "无" option in Fullscreen tab to remove replaceable user primary overlay */}
              {showNoneOption && (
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
                    padding: mobile ? 4 : 7,
                    borderRadius: "var(--radius-sm)",
                    background: isNoneActive ? "var(--accent-soft)" : "var(--bg-elevated)",
                    border: isNoneActive
                      ? "1.5px solid var(--accent)"
                      : "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: mobile ? 3 : 5,
                  }}
                  title="移除用户添加的主全屏装饰（保留模板自带装饰）"
                >
                  <div
                    style={{
                      width: "100%",
                      height: mobile ? 48 : 64,
                      borderRadius: 4,
                      background: "#ffffff",
                      border: "1px dashed var(--border-strong)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: isNoneActive ? "var(--accent)" : "var(--text-muted)",
                    }}
                  >
                    <Ban size={mobile ? 16 : 20} />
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

              {displayedStickers.map((stk) => {
                const isFavorite = favoriteSet.has(stk.id);
                if (activeCategory === "normal") {
                  const isDrafting = activeNormalDraft?.stickerId === stk.id;
                  return (
                    <StickerThumbCard
                      key={stk.id}
                      sticker={stk}
                      active={isDrafting}
                      badgeText={isDrafting ? "试用中" : undefined}
                      draggable={!mobile}
                      compact={mobile}
                      isFavorite={isFavorite}
                      onSelect={onSelectNormalSticker}
                      onToggleFavorite={onToggleFavorite}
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
                    compact={mobile}
                    isFavorite={isFavorite}
                    onSelect={(meta) =>
                      onSelectFullscreenSticker(meta, stackMode ? "stack" : "replace")
                    }
                    onToggleFavorite={onToggleFavorite}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }
);

StickerLibraryPanel.displayName = "StickerLibraryPanel";
