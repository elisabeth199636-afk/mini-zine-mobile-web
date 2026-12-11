import React, { useState } from "react";
import { X, Check, Lock } from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { AspectRatio } from "../types/zine";

interface CreateZineModalProps {
  defaultName: string;
  onClose: () => void;
  onCreate: (params: {
    aspectRatio: AspectRatio;
    name: string;
  }) => Promise<void>;
}

const ASPECT_ORDER: AspectRatio[] = ["3:4", "1:1", "4:3"];

export const CreateZineModal: React.FC<CreateZineModalProps> = ({
  defaultName,
  onClose,
  onCreate,
}) => {
  const [selectedRatio, setSelectedRatio] = useState<AspectRatio>("3:4");
  const [name, setName] = useState(defaultName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        aspectRatio: selectedRatio,
        name: name.trim() || defaultName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建画册失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !submitting && onClose()}>
      <div
        className="modal-card"
        style={{ width: 720 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">新建画册 · 选择画幅</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
              默认创建 1 张空白页并直接进入编辑器，可在编辑时按需新增页面及为每页独立选择模板
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={submitting} title="关闭">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 14,
              }}
            >
              {ASPECT_ORDER.map((ratio) => {
                const spec = ASPECT_SPECS[ratio];
                const active = selectedRatio === ratio;
                const boxW = ratio === "4:3" ? 96 : ratio === "1:1" ? 78 : 64;
                const boxH = ratio === "4:3" ? 72 : ratio === "1:1" ? 78 : 85;
                return (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setSelectedRatio(ratio)}
                    style={{
                      textAlign: "left",
                      padding: 16,
                      borderRadius: "var(--radius-md)",
                      background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                      border: `1.5px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                      position: "relative",
                      transition: "all 0.15s",
                    }}
                  >
                    {active && (
                      <span
                        style={{
                          position: "absolute",
                          top: 10,
                          right: 10,
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: "var(--accent)",
                          color: "#fff",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Check size={13} />
                      </span>
                    )}

                    {/* Aspect ratio schematic preview */}
                    <div
                      style={{
                        height: 112,
                        borderRadius: 10,
                        background: "var(--bg-stage)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 10,
                      }}
                    >
                      <div
                        style={{
                          width: boxW,
                          height: boxH,
                          borderRadius: 4,
                          background: "#FFFFFF",
                          border: active
                            ? "2px solid var(--accent)"
                            : "1.5px solid var(--border-strong)",
                          boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 3,
                        }}
                      >
                        <span
                          className="mono"
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {ratio}
                        </span>
                        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                          空白画布
                        </span>
                      </div>
                    </div>

                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontWeight: 600, fontSize: 15 }}>{spec.label}</span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
                        逻辑 {spec.logicalWidth}×{spec.logicalHeight} · 导出 {spec.exportWidth}×
                        {spec.exportHeight}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--text-secondary)",
                          marginTop: 6,
                          lineHeight: 1.45,
                        }}
                      >
                        {spec.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                画册名称（工程名称与页面文字相互独立，之后可随时修改）
              </label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：Untitled Zine 01"
                style={{ padding: "9px 12px", fontSize: 14 }}
                maxLength={60}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12,
                color: "var(--text-secondary)",
                padding: "9px 12px",
                borderRadius: "var(--radius-sm)",
                background: "var(--bg-elevated)",
              }}
            >
              <Lock size={14} color="var(--accent)" />
              <span>
                画幅创建后固定为 <strong>{ASPECT_SPECS[selectedRatio].label}</strong>，不可更改；整本画册可自由增减页数，每页独立套用模板或自由创作。
              </span>
            </div>

            {error && <div className="alert-danger">{error}</div>}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "正在创建..." : "创建并开始编辑"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
