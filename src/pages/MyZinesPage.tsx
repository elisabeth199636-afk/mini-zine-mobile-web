import React, { useState } from "react";
import {
  BookOpen,
  Clock,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { Zine, ZinePage } from "../types/zine";
import { Modal } from "../components/Modal";

interface MyZinesPageProps {
  zines: Zine[];
  zinePagesMap: Record<string, ZinePage[]>;
  loading: boolean;
  onOpenCreate: () => void;
  onOpenZine: (zineId: string) => void;
  onRenameZine: (zineId: string, newName: string) => Promise<void>;
  onDeleteZine: (zineId: string) => Promise<void>;
  onOpenSettings: () => void;
}

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const MyZinesPage: React.FC<MyZinesPageProps> = ({
  zines,
  zinePagesMap,
  loading,
  onOpenCreate,
  onOpenZine,
  onRenameZine,
  onDeleteZine,
  onOpenSettings,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<Zine | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Zine | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const handleConfirmRename = async () => {
    if (!renameTarget || !renameInput.trim() || busyAction) return;
    setBusyAction(true);
    try {
      await onRenameZine(renameTarget.id, renameInput.trim());
      setRenameTarget(null);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busyAction) return;
    setBusyAction(true);
    try {
      await onDeleteZine(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "var(--bg-app)",
      }}
      onClick={() => {
        if (menuOpenId) setMenuOpenId(null);
      }}
    >
      {/* Top header */}
      <header
        className="apple-glass"
        style={{
          height: 58,
          padding: "0 28px",
          borderBottom: "1px solid var(--border-hairline)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: "#1d1d1f",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: -0.4,
              boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
            }}
          >
            MZ
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: "-0.015em" }}>
              Mini Zine
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              独立影像小杂志工作台
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn btn-ghost btn-pill" onClick={onOpenSettings}>
            <Settings size={15} /> 设置与说明
          </button>
          <button type="button" className="btn btn-primary btn-pill" onClick={onOpenCreate}>
            <Plus size={15} /> 新建画册
          </button>
        </div>
      </header>

      {/* Main content */}
      <main style={{ flex: 1, overflowY: "auto", padding: "32px 36px 48px" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              marginBottom: 26,
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: "-0.025em" }}>
                我的画册
              </h1>
              <p style={{ margin: "5px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                按最近编辑时间排序 · 所有工程保存在本地浏览器中
              </p>
            </div>
            {zines.length > 0 && (
              <span className="badge mono">{zines.length} 本画册</span>
            )}
          </div>

          {loading ? (
            <div
              style={{
                padding: 80,
                textAlign: "center",
                color: "var(--text-secondary)",
                fontSize: 14,
              }}
            >
              正在加载本地画册工程...
            </div>
          ) : zines.length === 0 ? (
            <div
              style={{
                marginTop: 24,
                padding: "76px 24px",
                borderRadius: 20,
                border: "1px dashed var(--border-strong)",
                background: "var(--bg-panel)",
                boxShadow: "var(--shadow-card)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 14,
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <BookOpen size={26} />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em" }}>
                  还没有创作任何画册
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--text-secondary)",
                    marginTop: 6,
                    maxWidth: 440,
                    lineHeight: 1.65,
                  }}
                >
                  选择 4:3、1:1 或 3:4 画幅创建自由页数的独立小杂志，每页可独立套用模板或自由拼贴，可用摄像头拍照或导入照片，随时保存并分多次完成。
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-pill"
                style={{ marginTop: 6, height: 38, padding: "0 20px" }}
                onClick={onOpenCreate}
              >
                <Plus size={16} /> 创建第一本画册
              </button>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(264px, 1fr))",
                gap: 22,
              }}
            >
              {zines.map((zine) => {
                const pages = zinePagesMap[zine.id] ?? [];
                const cover = pages[0];
                const editedCount = pages.filter((p) => p.status === "edited").length;
                const totalCount = pages.length || zine.pageIds.length || 1;
                const spec = ASPECT_SPECS[zine.aspectRatio];
                const pct = Math.min(100, Math.round((editedCount / Math.max(1, totalCount)) * 100));

                return (
                  <div
                    key={zine.id}
                    className="apple-card"
                    style={{
                      borderRadius: "var(--radius-lg)",
                      overflow: "visible",
                      position: "relative",
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    {/* Cover preview clickable */}
                    <div
                      onClick={() => onOpenZine(zine.id)}
                      style={{
                        height: 228,
                        background: "var(--bg-stage)",
                        borderBottom: "1px solid var(--border-subtle)",
                        borderRadius: "var(--radius-lg) var(--radius-lg) 0 0",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 18,
                        cursor: "pointer",
                        overflow: "hidden",
                      }}
                    >
                      {cover?.thumbnailDataUrl ? (
                        <img
                          src={cover.thumbnailDataUrl}
                          alt={zine.name}
                          style={{
                            maxWidth: "100%",
                            maxHeight: "100%",
                            objectFit: "contain",
                            borderRadius: 4,
                            boxShadow: "var(--shadow-paper)",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            aspectRatio: zine.aspectRatio.replace(":", " / "),
                            height: zine.aspectRatio === "4:3" ? 132 : 176,
                            background: cover?.background.color || "#29AEFF",
                            borderRadius: 4,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 12,
                            color: "rgba(29,29,31,0.82)",
                            fontSize: 12,
                            fontWeight: 600,
                            boxShadow: "var(--shadow-paper)",
                          }}
                        >
                          <span className="mono">{spec.shortLabel}</span>
                          <span style={{ fontSize: 11, opacity: 0.72, marginTop: 4 }}>
                            点击打开画册
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Metadata */}
                    <div style={{ padding: "14px 16px 15px", display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <div
                          onClick={() => onOpenZine(zine.id)}
                          style={{
                            fontSize: 15,
                            fontWeight: 600,
                            letterSpacing: "-0.01em",
                            cursor: "pointer",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                          }}
                          title={zine.name}
                        >
                          {zine.name}
                        </div>

                        <div style={{ position: "relative" }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon-sm"
                            aria-label="更多操作"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuOpenId(menuOpenId === zine.id ? null : zine.id);
                            }}
                          >
                            <MoreHorizontal size={16} />
                          </button>

                          {menuOpenId === zine.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                position: "absolute",
                                right: 0,
                                top: "100%",
                                marginTop: 6,
                                width: 140,
                                background: "rgba(255, 255, 255, 0.96)",
                                backdropFilter: "blur(16px)",
                                border: "1px solid var(--border-subtle)",
                                borderRadius: 12,
                                boxShadow: "var(--shadow-popover)",
                                padding: 5,
                                zIndex: 50,
                                display: "flex",
                                flexDirection: "column",
                                gap: 2,
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: "flex-start", color: "var(--text-primary)" }}
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setRenameTarget(zine);
                                  setRenameInput(zine.name);
                                }}
                              >
                                <Pencil size={13} /> 重命名
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: "flex-start", color: "var(--danger-text)" }}
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setDeleteTarget(zine);
                                }}
                              >
                                <Trash2 size={13} /> 删除画册
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: 12,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span className="badge mono">{spec.shortLabel}</span>
                        <span className="mono">
                          共 {totalCount} 页 · 已制作 {editedCount} 页
                        </span>
                      </div>

                      {/* Slim Apple progress track */}
                      <div
                        style={{
                          height: 4,
                          borderRadius: 999,
                          background: "var(--bg-stage)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: pct >= 100 ? "var(--success)" : "var(--accent)",
                            transition: "width 0.25s ease",
                          }}
                        />
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          color: "var(--text-muted)",
                        }}
                      >
                        <Clock size={11} />
                        <span className="mono">最近编辑 {formatDateTime(zine.updatedAt)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Rename Modal */}
      <Modal
        open={!!renameTarget}
        onClose={() => !busyAction && setRenameTarget(null)}
        title="重命名画册"
        maxWidth={420}
        footer={
          <>
            <button
              type="button"
              className="btn"
              onClick={() => setRenameTarget(null)}
              disabled={busyAction}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmRename}
              disabled={busyAction || !renameInput.trim()}
            >
              保存名称
            </button>
          </>
        }
      >
        <input
          className="input"
          value={renameInput}
          onChange={(e) => setRenameInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleConfirmRename();
          }}
          autoFocus
          maxLength={60}
        />
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => !busyAction && setDeleteTarget(null)}
        title="确认删除画册"
        maxWidth={440}
        footer={
          <>
            <button
              type="button"
              className="btn"
              onClick={() => setDeleteTarget(null)}
              disabled={busyAction}
            >
              保留画册
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleConfirmDelete}
              disabled={busyAction}
            >
              {busyAction ? "正在删除..." : "确认永久删除"}
            </button>
          </>
        }
      >
        <div style={{ fontSize: 13, lineHeight: 1.65, color: "var(--text-secondary)" }}>
          确定删除画册{" "}
          <strong style={{ color: "var(--text-primary)" }}>
            「{deleteTarget?.name}」
          </strong>{" "}
          吗？
          <br />
          删除后，浏览器本地保存的工程排版及关联照片将被移除且
          <strong style={{ color: "var(--danger-text)" }}>不可恢复</strong>
          （已导出下载到电脑的图片不受影响）。
        </div>
      </Modal>
    </div>
  );
};
