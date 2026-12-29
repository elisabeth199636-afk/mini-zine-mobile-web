import React, { useState } from "react";
import { useMobile } from "../features/editor/mobile";
import { ChevronLeft, ChevronRight, Copy, GripVertical, Plus, Trash2, Layers } from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { AspectRatio, ZinePage } from "../types/zine";

interface PagesBarProps {
  aspectRatio: AspectRatio;
  pages: ZinePage[];
  activePageId: string;
  busy?: boolean;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (pageId: string) => void;
  onRequestDeletePage: (page: ZinePage) => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
}

export const PagesBar: React.FC<PagesBarProps> = ({
  aspectRatio,
  pages,
  activePageId,
  busy = false,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onRequestDeletePage,
  onReorderPages,
}) => {
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const spec = ASPECT_SPECS[aspectRatio];
  const mobile = useMobile();
  const activeRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (mobile) {
      activeRef.current?.scrollIntoView({block:"nearest", inline:"nearest"});
    }
  }, [activePageId, mobile, pages.length]);
  const thumbH = 38;
  const thumbW = Math.round((spec.logicalWidth / spec.logicalHeight) * thumbH);

  return (
    <footer
      className="apple-glass"
      style={{
        height: 76,
        padding: "0 16px",
        borderTop: "1px solid var(--border-hairline)",
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexShrink: 0,
        minWidth: 0,
        background: "var(--bg-panel)",
      }}
    >
      {/* Left title */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          flexShrink: 0,
          paddingRight: 12,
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
          <Layers size={13} color="var(--accent)" />
          <span>Pages</span>
        </div>
        <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
          共 {pages.length} 页 · 可拖拽排序
        </span>
      </div>

      {/* Scrollable actual pages list */}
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
        {pages.map((p, idx) => {
          const active = p.id === activePageId;
          const isDragging = dragFromIdx === idx;
          const isDragTarget = dragOverIdx === idx && dragFromIdx !== null && dragFromIdx !== idx;
          const pageNum = String(idx + 1).padStart(2, "0");

          return (
            <div
              key={p.id}
              ref={active ? activeRef : undefined}
              aria-current={active ? "page" : undefined}
              draggable={!busy && !mobile}
              onDragStart={(e) => {
                setDragFromIdx(idx);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(idx));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverIdx !== idx) setDragOverIdx(idx);
              }}
              onDragLeave={() => {
                if (dragOverIdx === idx) setDragOverIdx(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragFromIdx;
                setDragFromIdx(null);
                setDragOverIdx(null);
                if (from !== null && from !== idx) {
                  onReorderPages(from, idx);
                }
              }}
              onDragEnd={() => {
                setDragFromIdx(null);
                setDragOverIdx(null);
              }}
              onClick={() => {
                if (!active && !busy) onSelectPage(p.id);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "5px 8px 5px 5px",
                borderRadius: 10,
                border: active
                  ? "1.5px solid var(--accent)"
                  : isDragTarget
                    ? "1.5px dashed var(--accent)"
                    : "1px solid var(--border-subtle)",
                background: active ? "var(--accent-soft)" : "#ffffff",
                color: active ? "var(--accent)" : "var(--text-primary)",
                opacity: isDragging ? 0.45 : 1,
                cursor: "pointer",
                flexShrink: 0,
                boxShadow: active ? "none" : "0 1px 2px rgba(0,0,0,0.03)",
                transition: "border-color 0.14s, background 0.14s, opacity 0.14s",
                userSelect: "none",
              }}
              title={`第 ${idx + 1} 页（点击切换，拖拽可调整顺序）`}
            >
              <GripVertical
                size={12}
                style={{ color: "var(--text-muted)", cursor: "grab", flexShrink: 0 }}
              />

              {/* Page thumbnail */}
              <span
                style={{
                  width: thumbW,
                  height: thumbH,
                  borderRadius: 3,
                  overflow: "hidden",
                  background: p.background.color || "#ffffff",
                  border: "1px solid rgba(0,0,0,0.12)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {p.thumbnailDataUrl ? (
                  <img
                    src={p.thumbnailDataUrl}
                    alt={`P${idx + 1}`}
                    draggable={false}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  <span className="mono" style={{ fontSize: 9, color: "rgba(0,0,0,0.45)" }}>
                    {pageNum}
                  </span>
                )}
              </span>

              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>
                  P{pageNum}
                </span>
                <span style={{ fontSize: 10, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                  {p.status === "edited" ? "已编辑" : "空白"}
                </span>
              </div>

              {/* Quick actions: duplicate & delete */}
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  marginLeft: 2,
                  paddingLeft: 4,
                  borderLeft: "1px solid var(--border-subtle)",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {mobile && active && idx > 0 && (
                  <button className="btn btn-ghost btn-icon-sm" disabled={busy}
                    aria-label="前移此页" onClick={() => onReorderPages(idx, idx - 1)}>
                    <ChevronLeft size={15} />
                  </button>
                )}
                {mobile && active && idx < pages.length - 1 && (
                  <button className="btn btn-ghost btn-icon-sm" disabled={busy}
                    aria-label="后移此页" onClick={() => onReorderPages(idx, idx + 1)}>
                    <ChevronRight size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-icon-sm"
                  style={{ width: 22, height: 22 }}
                  disabled={busy}
                  onClick={() => onDuplicatePage(p.id)}
                  title="复制此页"
                >
                  <Copy size={11} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon-sm"
                  style={{
                    width: 22,
                    height: 22,
                    color: pages.length <= 1 ? "var(--text-muted)" : "var(--danger-text)",
                    opacity: pages.length <= 1 ? 0.35 : 1,
                  }}
                  disabled={busy || pages.length <= 1}
                  onClick={() => onRequestDeletePage(p)}
                  title={pages.length <= 1 ? "画册至少保留 1 页" : "删除此页"}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Persistent "+ 新增页面" button on the right */}
      <button
        type="button"
        className="btn btn-primary btn-sm btn-pill"
        disabled={busy}
        onClick={onAddPage}
        style={{ flexShrink: 0, height: 34, padding: "0 14px" }}
      >
        <Plus size={14} /> 新增页面
      </button>
    </footer>
  );
};
