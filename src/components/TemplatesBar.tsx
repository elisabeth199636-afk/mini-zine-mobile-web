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
  onSelectTemplate: (template: PageTemplate) => void;
}

const templateThumbCache = new Map<string, string>();

export const TemplatesBar: React.FC<TemplatesBarProps> = ({
  aspectRatio,
  currentTemplateId,
  isFreeformEdited,
  onSelectTemplate,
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

        // Populate already-cached thumbnails first
        const initial: Record<string, string> = {};
        for (const tpl of list) {
          const cached = templateThumbCache.get(tpl.templateId);
          if (cached) initial[tpl.templateId] = cached;
        }
        if (Object.keys(initial).length > 0) {
          setThumbs((prev) => ({ ...prev, ...initial }));
        }

        // Lazily render real thumbnails for non-blank templates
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
  const thumbH = 44;
  const thumbW = Math.round((spec.logicalWidth / spec.logicalHeight) * thumbH);

  return (
    <div
      className="apple-glass"
      style={{
        height: 82,
        padding: "0 14px",
        borderTop: "1px solid var(--border-hairline)",
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      {/* Section label */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          flexShrink: 0,
          paddingRight: 10,
          borderRight: "1px solid var(--border-hairline)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            fontSize: 12,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          <LayoutTemplate size={13} color="var(--accent)" />
          <span>Templates</span>
        </div>
        <span style={{ fontSize: 10, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
          单页模板 · {spec.ratio}
        </span>
      </div>

      {/* Horizontal scrollable templates strip */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          gap: 8,
          overflowX: "auto",
          padding: "6px 2px",
        }}
      >
        {loading ? (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            正在加载 {spec.ratio} 模板库...
          </span>
        ) : (
          templates.map((tpl) => {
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
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "5px 10px 5px 6px",
                  borderRadius: 10,
                  border: isActive
                    ? "1.5px solid var(--accent)"
                    : "1px solid var(--border-subtle)",
                  background: isActive ? "var(--accent-soft)" : "#ffffff",
                  color: isActive ? "var(--accent)" : "var(--text-primary)",
                  flexShrink: 0,
                  boxShadow: isActive ? "none" : "0 1px 2px rgba(0,0,0,0.03)",
                  transition: "all 0.14s ease",
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    width: thumbW,
                    height: thumbH,
                    borderRadius: 4,
                    overflow: "hidden",
                    background: tpl.isBlank ? "#FFFFFF" : tpl.background.color || "#F5F5F7",
                    border: tpl.isBlank
                      ? "1px dashed var(--border-strong)"
                      : "1px solid rgba(0,0,0,0.1)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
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

                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: isActive ? 600 : 500,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tpl.templateName}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      color: isActive ? "var(--accent)" : "var(--text-muted)",
                      opacity: isActive ? 0.85 : 1,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tpl.isBlank
                      ? isActive && isFreeformEdited
                        ? "自由创作"
                        : "自由空白"
                      : `${tpl.photoSlotCount} 照片位`}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
