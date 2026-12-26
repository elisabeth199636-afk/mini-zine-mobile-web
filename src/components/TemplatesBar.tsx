import React, { useEffect, useState } from "react";
import { LayoutTemplate, Sparkles } from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { AspectRatio, PageTemplate, ZinePage } from "../types/zine";
import { loadPageTemplatesForAspect } from "../features/zine/templates";
import { renderPageThumbnailDataUrl } from "../features/export/pageRenderer";

interface TemplatesBarProps {
  aspectRatio: AspectRatio;
  currentTemplateId?: string | null;
  isFreeformEdited: boolean;
  isBlankUnedited?: boolean;
  onSelectTemplate: (template: PageTemplate) => void;
  onSkipToTab?: (tab: "photo" | "sticker") => void;
}

const templateThumbCache = new Map<string, string>();

/**
 * Single-page Templates Gallery (migrated into the unified left creation panel in V0.3.0).
 * Preserves aspect-accurate Canvas2D thumbnails, active highlight, and content protection.
 */
export const TemplatesBar: React.FC<TemplatesBarProps> = ({
  aspectRatio,
  currentTemplateId,
  isFreeformEdited,
  isBlankUnedited,
  onSelectTemplate,
  onSkipToTab,
}) => {
  const [templates, setTemplates] = useState<PageTemplate[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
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
  const activeTemplate = templates.find((t) => t.templateId === activeId);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

        {activeTemplate && (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="badge badge-accent" style={{ height: 20, fontSize: 10.5 }}>
              当前：{activeTemplate.templateName}
            </span>
          </div>
        )}

        <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.45 }}>
          {isBlankUnedited
            ? "选择模板快速开始排版，也可跳过模板自由创作。"
            : "仅作用于当前页，切换时自动保护已有照片与创作内容。"}
        </div>
      </div>

      {/* Lightweight non-blocking skip shortcuts for blank pages */}
      {isBlankUnedited && onSkipToTab && (
        <div
          style={{
            padding: 8,
            borderRadius: "var(--radius-sm)",
            background: "var(--bg-elevated)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
            不想用模板？也可以直接自由拼贴：
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 26, fontSize: 11 }}
              onClick={() => onSkipToTab("photo")}
            >
              直接添图
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 26, fontSize: 11 }}
              onClick={() => onSkipToTab("sticker")}
            >
              选贴纸
            </button>
          </div>
        </div>
      )}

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
          }}
        >
          {templates.map((tpl) => {
            const isActive = activeId === tpl.templateId;
            const thumbUrl = thumbs[tpl.templateId];
            return (
              <button
                key={tpl.templateId}
                type="button"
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
                  gap: 6,
                  padding: 6,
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
                    height: 64,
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
                    style={{
                      height: "100%",
                      maxWidth: "100%",
                      aspectRatio: `${spec.logicalWidth} / ${spec.logicalHeight}`,
                      borderRadius: 3,
                      overflow: "hidden",
                      background: tpl.isBlank ? "#FFFFFF" : tpl.background.color || "#FFFFFF",
                      border: tpl.isBlank
                        ? "1px dashed var(--border-strong)"
                        : "1px solid rgba(0, 0, 0, 0.08)",
                      boxShadow: "0 1px 4px rgba(0, 0, 0, 0.08)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {tpl.isBlank ? (
                      <Sparkles size={14} color="var(--text-muted)" />
                    ) : thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={tpl.templateName}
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
  );
};
