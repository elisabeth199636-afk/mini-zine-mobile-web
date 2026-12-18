import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, LayoutTemplate, Sparkles } from "lucide-react";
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
  const [collapsed, setCollapsed] = useState(false);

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
    <section
      className="apple-glass"
      style={{
        borderTop: "1px solid var(--border-hairline)",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        minWidth: 0,
        background: "rgba(255, 255, 255, 0.88)",
      }}
    >
      {/* Compact Apple Studio header bar */}
      <div
        style={{
          height: 36,
          padding: "0 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          borderBottom: collapsed ? "none" : "1px solid var(--border-subtle)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-primary)",
            }}
          >
            <LayoutTemplate size={13} color="var(--accent)" />
            <span>Templates</span>
          </span>
          <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            单页模板 · {spec.ratio} · 共 {templates.length || 9} 款
          </span>
          {activeTemplate && (
            <span className="badge badge-accent" style={{ height: 20, fontSize: 11 }}>
              当前：{activeTemplate.templateName}
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ height: 24, padding: "0 8px", fontSize: 11, color: "var(--text-secondary)" }}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? (
            <>
              展开模板 <ChevronUp size={13} />
            </>
          ) : (
            <>
              收起 <ChevronDown size={13} />
            </>
          )}
        </button>
      </div>

      {/* Vertically scrollable multi-column gallery grid (no horizontal scroll!) */}
      {!collapsed && (
        <div
          style={{
            maxHeight: 204,
            overflowY: "auto",
            overflowX: "hidden",
            padding: "10px 14px 12px",
          }}
        >
          {loading ? (
            <div style={{ padding: "18px 0", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
              正在加载 {spec.ratio} 单页模板库...
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
                gap: 10,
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
                    {/* Aspect-accurate centered thumbnail stage */}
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

                    {/* Caption */}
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
      )}
    </section>
  );
};
