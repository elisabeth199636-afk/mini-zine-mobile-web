import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, LayoutTemplate, Palette, RotateCcw, Sparkles, Undo2, X } from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { AspectRatio, BackgroundConfig, PageTemplate, ZinePage } from "../types/zine";
import { BACKGROUND_COLORS } from "../features/zine/assetsCatalog";
import { loadPageTemplatesForAspect } from "../features/zine/templates";
import { renderPageThumbnailDataUrl } from "../features/export/pageRenderer";
import {
  describeBackground,
  isDarkHexColor,
  normalizeHexColor,
  SolidColorPalette,
} from "./PaperPanel";
import type { PaperSwitchNotice } from "./PaperPanel";

interface TemplatesBarProps {
  aspectRatio: AspectRatio;
  currentTemplateId?: string | null;
  currentBackground: BackgroundConfig;
  isFreeformEdited: boolean;
  isBlankUnedited?: boolean;
  emptyPhotoSlotCount: number;
  filledPhotoCount: number;
  switchNotice: PaperSwitchNotice | null;
  mobile?: boolean;
  onSelectTemplate: (template: PageTemplate) => void;
  onSelectColor: (hex: string, source: "swatch" | "picker") => void;
  onResetColor: () => void;
  onUndoSwitch: () => void;
  onDismissNotice: () => void;
  onOpenPaperPanel: () => void;
  onSkipToTab?: (tab: "photo" | "sticker") => void;
  onCloseMobileSheet?: () => void;
}

const templateThumbCache = new Map<string, string>();
const customThumbCache = new Map<string, string>();
const MAX_CUSTOM_THUMB_CACHE = 48;

function setBoundedCache(cache: Map<string, string>, key: string, value: string) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CUSTOM_THUMB_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function serializeBackgroundSignature(bg: BackgroundConfig): string {
  return [
    bg.type || "solid",
    normalizeHexColor(bg.color),
    bg.patternId || "",
    bg.textureUrl || "",
  ].join("|");
}

function isBackgroundDifferentFromDefault(bg: BackgroundConfig): boolean {
  if (bg.customizedByUser) return true;
  if (normalizeHexColor(bg.color) !== normalizeHexColor(bg.defaultColor)) return true;
  if ((bg.patternId || "") !== (bg.defaultPatternId || "")) return true;
  if ((bg.textureUrl || "") !== (bg.defaultTextureUrl || "")) return true;
  return bg.type !== "solid" && !bg.defaultPatternId && !bg.defaultTextureUrl;
}

/**
 * Single-page Templates Gallery + 「模板配色」 panel (V0.4.1).
 * Uses a pinned header, independently scrollable template grid, and always-visible 「模板配色」 section below
 * so the color controls are immediately discoverable without being obscured by long template lists.
 * Reuses renderPageThumbnailDataUrl dynamically so the active template thumbnail matches the page's actual color/paper.
 */
export const TemplatesBar: React.FC<TemplatesBarProps> = ({
  aspectRatio,
  currentTemplateId,
  currentBackground,
  isFreeformEdited,
  isBlankUnedited,
  emptyPhotoSlotCount,
  filledPhotoCount,
  switchNotice,
  mobile = false,
  onSelectTemplate,
  onSelectColor,
  onResetColor,
  onUndoSwitch,
  onDismissNotice,
  onOpenPaperPanel,
  onSkipToTab,
  onCloseMobileSheet,
}) => {
  const [templates, setTemplates] = useState<PageTemplate[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [activeAdaptedThumb, setActiveAdaptedThumb] = useState<{
    key: string;
    dataUrl: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const spec = ASPECT_SPECS[aspectRatio];

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadPageTemplatesForAspect(aspectRatio)
      .then(async (list) => {
        if (!alive) return;
        setTemplates(list);
        setLoading(false);

        const initial: Record<string, string> = {};
        for (const tpl of list) {
          const cached = templateThumbCache.get(tpl.templateId);
          if (cached) initial[tpl.templateId] = cached;
        }
        if (Object.keys(initial).length > 0) {
          setThumbs((prev) => ({ ...prev, ...initial }));
        }

        for (const tpl of list) {
          if (!alive) break;
          if (tpl.isBlank || templateThumbCache.has(tpl.templateId)) continue;
          try {
            const syntheticPage: ZinePage = {
              id: tpl.templateId,
              zineId: "__tpl_preview__",
              index: 0,
              label: tpl.templateName,
              templateId: tpl.templateId,
              background: tpl.background,
              layers: tpl.layers.map((l, i) => ({
                ...l,
                id: `${tpl.templateId}_lyr_${i}`,
              })) as ZinePage["layers"],
              status: "blank",
              updatedAt: 0,
            };
            const dataUrl = await renderPageThumbnailDataUrl(syntheticPage, aspectRatio);
            templateThumbCache.set(tpl.templateId, dataUrl);
            if (alive) {
              setThumbs((prev) => ({ ...prev, [tpl.templateId]: dataUrl }));
            }
          } catch {
            // Skip failed preview
          }
        }
      })
      .catch(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [aspectRatio]);

  const activeId = currentTemplateId || "blank";
  const activeTemplate = useMemo(
    () => templates.find((t) => t.templateId === activeId) ?? null,
    [templates, activeId]
  );

  const bgSig = useMemo(
    () => serializeBackgroundSignature(currentBackground),
    [currentBackground]
  );
  const currentBgRef = React.useRef<BackgroundConfig>(currentBackground);
  currentBgRef.current = currentBackground;

  const activeCacheKey = activeTemplate
    ? `${aspectRatio}::${activeTemplate.templateId}::${bgSig}`
    : null;

  // Dynamically re-render ONLY the active template thumbnail when currentBackground differs from its default
  useEffect(() => {
    if (!activeTemplate || !activeCacheKey) {
      setActiveAdaptedThumb(null);
      return;
    }

    const bgSnapshot = currentBgRef.current;
    const defaultSig = serializeBackgroundSignature(activeTemplate.background);

    // Default solid blank page or unchanged default template: reuse default thumbnail cleanly
    if (bgSig === defaultSig) {
      setActiveAdaptedThumb(null);
      return;
    }

    // Blank page with solid color renders instantaneously via CSS background without Canvas2D overhead
    if (activeTemplate.isBlank && bgSnapshot.type === "solid") {
      setActiveAdaptedThumb(null);
      return;
    }

    const cached = customThumbCache.get(activeCacheKey);
    if (cached) {
      setActiveAdaptedThumb({ key: activeCacheKey, dataUrl: cached });
      return;
    }

    let alive = true;
    const syntheticPage: ZinePage = {
      id: `${activeTemplate.templateId}__adapted`,
      zineId: "__tpl_preview__",
      index: 0,
      label: activeTemplate.templateName,
      templateId: activeTemplate.templateId,
      background: bgSnapshot,
      layers: activeTemplate.layers.map((l, i) => ({
        ...l,
        id: `${activeTemplate.templateId}_lyr_${i}`,
      })) as ZinePage["layers"],
      status: "blank",
      updatedAt: 0,
    };

    renderPageThumbnailDataUrl(syntheticPage, aspectRatio)
      .then((dataUrl) => {
        setBoundedCache(customThumbCache, activeCacheKey, dataUrl);
        if (alive) {
          setActiveAdaptedThumb({ key: activeCacheKey, dataUrl });
        }
      })
      .catch(() => {
        // Fallback to default thumbnail if rendering fails
      });

    return () => {
      alive = false;
    };
  }, [activeTemplate, activeCacheKey, bgSig, aspectRatio]);

  const bgInfo = describeBackground(currentBackground);
  const canResetColor = isBackgroundDifferentFromDefault(currentBackground);
  const isSolidBg = currentBackground.type === "solid";
  const currentHex = normalizeHexColor(currentBackground.color);

  if (mobile) {
    return (
      <div className="mobile-tray tpl-tray-mobile" data-testid="templates-panel">
        <div className="mobile-tray-head">
          <div className="mobile-tray-title-wrap">
            <span className="mobile-tray-title">
              模板 · {activeTemplate?.templateName ?? "空白页"}
            </span>
          </div>
          <div className="mobile-tray-actions">
            {canResetColor && (
              <button
                type="button"
                data-testid="tpl-color-reset-btn"
                className="btn btn-ghost btn-icon-sm"
                onClick={onResetColor}
                aria-label="恢复模板默认配色"
                title="恢复模板默认配色"
              >
                <RotateCcw size={14} />
              </button>
            )}
            {onCloseMobileSheet && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseMobileSheet}>
                收起
              </button>
            )}
          </div>
        </div>

        {switchNotice && (
          <div className="mobile-inline-notice" data-testid="tpl-switch-notice">
            <span className="mobile-inline-notice-text">{switchNotice.message}</span>
            <button
              type="button"
              data-testid="tpl-switch-undo-btn"
              className="btn btn-sm"
              onClick={onUndoSwitch}
            >
              <Undo2 size={11} /> {switchNotice.undoLabel}
            </button>
            <button
              type="button"
              className="mobile-inline-close"
              aria-label="关闭提示"
              onClick={onDismissNotice}
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Row 1: horizontal template thumbnails */}
        <div className="mobile-tpl-strip" data-testid="template-list-scroll">
          {loading ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 8px" }}>
              正在加载模板...
            </div>
          ) : (
            templates.map((tpl) => {
              const isActive = activeId === tpl.templateId;
              const useAdaptedThumb =
                isActive && activeCacheKey && activeAdaptedThumb?.key === activeCacheKey;
              const thumbUrl = useAdaptedThumb ? activeAdaptedThumb.dataUrl : thumbs[tpl.templateId];
              const activePreviewBg = isActive
                ? currentHex
                : tpl.isBlank
                  ? "#FFFFFF"
                  : tpl.background.color || "#FFFFFF";
              const showBlankImage = tpl.isBlank && isActive && Boolean(useAdaptedThumb && thumbUrl);

              return (
                <button
                  key={tpl.templateId}
                  type="button"
                  data-testid={`template-card-${tpl.templateId}`}
                  data-active={isActive ? "true" : "false"}
                  className={`mobile-tpl-card ${isActive ? "active" : ""}`}
                  onClick={() => onSelectTemplate(tpl)}
                >
                  <div className="mobile-tpl-thumb-wrap">
                    <span
                      className="mobile-tpl-thumb-box"
                      style={{
                        aspectRatio: `${spec.logicalWidth} / ${spec.logicalHeight}`,
                        background: activePreviewBg,
                        border:
                          tpl.isBlank && (!isActive || isSolidBg)
                            ? "1px dashed var(--border-strong)"
                            : "1px solid rgba(0, 0, 0, 0.08)",
                      }}
                    >
                      {tpl.isBlank ? (
                        showBlankImage ? (
                          <img src={thumbUrl} alt={tpl.templateName} />
                        ) : (
                          <Sparkles
                            size={13}
                            color={
                              isActive && isDarkHexColor(activePreviewBg)
                                ? "rgba(255, 255, 255, 0.8)"
                                : "var(--text-muted)"
                            }
                          />
                        )
                      ) : thumbUrl ? (
                        <img src={thumbUrl} alt={tpl.templateName} />
                      ) : (
                        <span style={{ fontSize: 9, color: "rgba(0,0,0,0.45)" }}>
                          {tpl.photoSlotCount}图
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="mobile-tpl-name">{tpl.templateName}</span>
                </button>
              );
            })
          )}
        </div>

        {/* Row 2: compact single-row template color dots (Option A) */}
        <div className="mobile-tpl-colors" data-testid="template-color-section">
          <span className="mobile-tpl-color-label">配色</span>
          <div className="mobile-color-dot-strip">
            {BACKGROUND_COLORS.map((hex) => {
              const active = isSolidBg && currentHex === hex.toUpperCase();
              const isDark = isDarkHexColor(hex);
              return (
                <button
                  key={hex}
                  type="button"
                  data-testid={`tpl-color-swatch-${hex.slice(1).toUpperCase()}`}
                  data-active={active ? "true" : "false"}
                  aria-pressed={active}
                  className={`mobile-color-dot ${active ? "active" : ""}`}
                  style={{
                    background: hex,
                    color: isDark ? "#ffffff" : "#1d1d1f",
                  }}
                  onClick={() => onSelectColor(hex, "swatch")}
                  title={hex}
                >
                  {active && <Check size={12} strokeWidth={3} />}
                </button>
              );
            })}
            <label className="mobile-color-dot mobile-swatch-custom" title="自定义配色">
              <input
                type="color"
                data-testid="tpl-color-custom-input"
                value={currentHex}
                onChange={(e) => onSelectColor(e.target.value, "picker")}
              />
            </label>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="templates-panel"
      style={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {/* Compact pinned top header + lightweight non-blocking guidance */}
      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", gap: 5 }}>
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
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            <LayoutTemplate size={13} color="var(--accent)" />
            <span>单页模板</span>
          </span>
          <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {spec.ratio} · {templates.length || 9} 款
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          {activeTemplate ? (
            <span className="badge badge-accent" style={{ height: 20, fontSize: 10.5 }}>
              当前：{activeTemplate.templateName}
            </span>
          ) : (
            <span />
          )}
          {isBlankUnedited && onSkipToTab && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 22, padding: "0 7px", fontSize: 10.5 }}
                onClick={() => onSkipToTab("photo")}
              >
                直接添图
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 22, padding: "0 7px", fontSize: 10.5 }}
                onClick={() => onSkipToTab("sticker")}
              >
                选贴纸
              </button>
            </div>
          )}
        </div>

        {/* Lightweight contextual next-step cue: optional color tweak -> import/shoot photo */}
        {!isBlankUnedited && emptyPhotoSlotCount > 0 && onSkipToTab ? (
          <button
            type="button"
            data-testid="tpl-next-photo-btn"
            className="btn btn-primary btn-sm"
            style={{
              height: 28,
              fontSize: 11.5,
              justifyContent: "space-between",
              padding: "0 10px",
            }}
            onClick={() => onSkipToTab("photo")}
          >
            <span>下一步：拍照 / 导入照片（{emptyPhotoSlotCount} 空位）</span>
            <ArrowRight size={13} />
          </button>
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-muted)", lineHeight: 1.4 }}>
            {isBlankUnedited
              ? "选择模板排版，可选调整下方配色；也可跳过自由创作。"
              : filledPhotoCount > 0
                ? "切模板自动保护照片与内容；修改下方配色不影响已有构图。"
                : "仅作用于当前页，切换时自动保护已有照片与创作内容。"}
          </div>
        )}
      </div>

      {/* Independently scrollable template thumbnails grid */}
      <div
        data-testid="template-list-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          paddingRight: 2,
        }}
      >
        {loading ? (
          <div
            style={{
              padding: "18px 0",
              textAlign: "center",
              fontSize: 12,
              color: "var(--text-muted)",
            }}
          >
            正在加载 {spec.ratio} 单页模板库...
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 8,
              paddingBottom: 2,
            }}
          >
            {templates.map((tpl) => {
              const isActive = activeId === tpl.templateId;
              const useAdaptedThumb =
                isActive &&
                activeCacheKey &&
                activeAdaptedThumb?.key === activeCacheKey;
              const thumbUrl = useAdaptedThumb
                ? activeAdaptedThumb.dataUrl
                : thumbs[tpl.templateId];

              const activePreviewBg = isActive
                ? normalizeHexColor(currentBackground.color)
                : tpl.isBlank
                  ? "#FFFFFF"
                  : tpl.background.color || "#FFFFFF";

              const showBlankImage = tpl.isBlank && isActive && Boolean(useAdaptedThumb && thumbUrl);

              return (
                <button
                  key={tpl.templateId}
                  type="button"
                  data-testid={`template-card-${tpl.templateId}`}
                  data-active={isActive ? "true" : "false"}
                  data-thumb-bg={isActive ? bgSig : serializeBackgroundSignature(tpl.background)}
                  onClick={() => onSelectTemplate(tpl)}
                  title={
                    tpl.isBlank
                      ? "空白页（保留用户已添加的照片、贴纸与文字）"
                      : `${tpl.templateName}（${tpl.photoSlotCount} 个照片位）`
                  }
                  style={{
                    minWidth: 0,
                    width: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    gap: 5,
                    padding: 5,
                    borderRadius: 10,
                    border: isActive
                      ? "1.5px solid var(--accent)"
                      : "1px solid var(--border-subtle)",
                    background: isActive ? "var(--accent-soft)" : "#ffffff",
                    color: isActive ? "var(--accent)" : "var(--text-primary)",
                    boxShadow: isActive
                      ? "0 0 0 2px rgba(0, 113, 227, 0.12)"
                      : "0 1px 3px rgba(0, 0, 0, 0.03)",
                    transition: "all 0.16s cubic-bezier(0.22, 1, 0.36, 1)",
                    textAlign: "left",
                  }}
                >
                  <div
                    style={{
                      height: 60,
                      borderRadius: 6,
                      background: "var(--bg-stage)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 4,
                      overflow: "hidden",
                    }}
                  >
                    <span
                      data-testid={`template-thumb-box-${tpl.templateId}`}
                      style={{
                        height: "100%",
                        maxWidth: "100%",
                        aspectRatio: `${spec.logicalWidth} / ${spec.logicalHeight}`,
                        borderRadius: 3,
                        overflow: "hidden",
                        background: activePreviewBg,
                        border:
                          tpl.isBlank && (!isActive || currentBackground.type === "solid")
                            ? "1px dashed var(--border-strong)"
                            : "1px solid rgba(0, 0, 0, 0.08)",
                        boxShadow: "0 1px 4px rgba(0, 0, 0, 0.08)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {tpl.isBlank ? (
                        showBlankImage ? (
                          <img
                            src={thumbUrl}
                            alt={tpl.templateName}
                            data-testid={`template-thumb-img-${tpl.templateId}`}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        ) : (
                          <Sparkles
                            size={14}
                            color={
                              isActive && isDarkHexColor(activePreviewBg)
                                ? "rgba(255, 255, 255, 0.78)"
                                : "var(--text-muted)"
                            }
                          />
                        )
                      ) : thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={tpl.templateName}
                          data-testid={`template-thumb-img-${tpl.templateId}`}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                          }}
                        />
                      ) : (
                        <span style={{ fontSize: 9, color: "rgba(0,0,0,0.45)" }}>
                          {tpl.photoSlotCount}图
                        </span>
                      )}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 4,
                      padding: "0 2px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: isActive ? 600 : 500,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tpl.templateName}
                    </span>
                    <span
                      className="mono"
                      style={{
                        fontSize: 10,
                        color: isActive ? "var(--accent)" : "var(--text-muted)",
                        flexShrink: 0,
                      }}
                    >
                      {tpl.isBlank
                        ? isActive && isFreeformEdited
                          ? "自由"
                          : "空白"
                        : `${tpl.photoSlotCount}图`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pinned bottom 「模板配色」 section: always visible below the template list */}
      <section
        data-testid="template-color-section"
        aria-label="模板配色"
        style={{
          flexShrink: 0,
          paddingTop: 10,
          borderTop: "1px solid var(--border-hairline)",
          display: "flex",
          flexDirection: "column",
          gap: 7,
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
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            <Palette size={13} color="var(--accent)" />
            <span>模板配色</span>
          </span>

          <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span
              data-testid="tpl-color-mode-pill"
              style={{
                fontSize: 10,
                padding: "1px 6px",
                borderRadius: 999,
                background:
                  bgInfo.kind === "solid" ? "var(--bg-elevated)" : "rgba(245, 158, 11, 0.12)",
                color: bgInfo.kind === "solid" ? "var(--text-secondary)" : "#92400e",
                border:
                  bgInfo.kind === "solid"
                    ? "1px solid var(--border-subtle)"
                    : "1px solid rgba(245, 158, 11, 0.28)",
                fontWeight: 500,
                maxWidth: 106,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={`${bgInfo.kindLabel}：${bgInfo.name}`}
            >
              {bgInfo.kind === "solid" ? bgInfo.color : `${bgInfo.shortKindLabel} · ${bgInfo.name}`}
            </span>

            {canResetColor && (
              <button
                type="button"
                data-testid="tpl-color-reset-btn"
                className="btn btn-ghost btn-icon-sm"
                style={{ width: 22, height: 22 }}
                onClick={onResetColor}
                title="恢复模板默认配色"
              >
                <RotateCcw size={11} />
              </button>
            )}
          </div>
        </div>

        {/* Non-silent feedback after switching from material -> solid, OR active material warning before switching */}
        {switchNotice ? (
          <div
            data-testid="tpl-switch-notice"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 5,
              padding: "5px 7px",
              borderRadius: "var(--radius-sm)",
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              fontSize: 10.5,
              color: "var(--accent)",
              lineHeight: 1.35,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>{switchNotice.message}</span>
            <button
              type="button"
              data-testid="tpl-switch-undo-btn"
              className="btn btn-sm"
              style={{
                height: 20,
                padding: "0 6px",
                fontSize: 10,
                color: "var(--accent)",
                borderColor: "var(--accent-border)",
                background: "#ffffff",
                flexShrink: 0,
              }}
              onClick={onUndoSwitch}
            >
              <Undo2 size={9.5} /> {switchNotice.undoLabel}
            </button>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={onDismissNotice}
              style={{
                width: 16,
                height: 16,
                borderRadius: 4,
                border: "none",
                background: "transparent",
                color: "var(--accent)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
                flexShrink: 0,
              }}
            >
              <X size={10} />
            </button>
          </div>
        ) : bgInfo.kind !== "solid" ? (
          <div
            data-testid="tpl-material-active-hint"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              padding: "5px 7px",
              borderRadius: "var(--radius-sm)",
              background: "rgba(245, 158, 11, 0.08)",
              border: "1px solid rgba(245, 158, 11, 0.25)",
              fontSize: 10.5,
              color: "#92400e",
              lineHeight: 1.35,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              当前为纸张材质，选色将切为纯色
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{
                height: 20,
                padding: "0 6px",
                fontSize: 10,
                flexShrink: 0,
              }}
              onClick={onOpenPaperPanel}
            >
              去纸张
            </button>
          </div>
        ) : null}

        <SolidColorPalette
          background={currentBackground}
          onSelectColor={onSelectColor}
          compact
          testIdPrefix="tpl-color"
        />
      </section>
    </div>
  );
};
