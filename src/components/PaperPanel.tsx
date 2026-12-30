import React, { useEffect, useState } from "react";
import { Check, RotateCcw, StickyNote, Undo2, X } from "lucide-react";
import type { BackgroundConfig, BackgroundPreset } from "../types/zine";
import {
  BACKGROUND_COLORS,
  BACKGROUND_PRESETS,
  BACKGROUND_TEXTURES,
  MASTERGO_BG_SWATCHES,
} from "../features/zine/assetsCatalog";
import { resolvePublicAssetUrl } from "../features/zine/photoAssets";

export interface PaperSwitchNotice {
  id: number;
  message: string;
  undoLabel: string;
}

export interface BackgroundDescription {
  kind: "solid" | "texture" | "pattern";
  kindLabel: string;
  shortKindLabel: string;
  name: string;
  detail: string;
  color: string;
  thumbnailUrl?: string;
  previewCss?: string;
}

const SOLID_COLOR_NAMES: Record<string, string> = {
  "#29AEFF": "晴空蓝",
  "#FFF039": "明黄",
  "#FF52A1": "玫粉",
  "#D79FFF": "香芋紫",
  "#B4F22B": "荧光绿",
  "#FFFEEE": "杂志米白",
  "#FFFFFF": "纯白",
  "#14161A": "曜石黑",
  "#FC8F24": "活力橙",
  "#156047": "墨绿",
};

export function normalizeHexColor(raw?: string): string {
  const s = (raw || "#FFFFFF").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const r = s[1];
    const g = s[2];
    const b = s[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return "#FFFFFF";
}

export function isDarkHexColor(raw?: string): boolean {
  const hex = normalizeHexColor(raw);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 142;
}

export function describeBackground(bg: BackgroundConfig): BackgroundDescription {
  const hex = normalizeHexColor(bg.color);
  if (bg.type === "texture") {
    const match = BACKGROUND_TEXTURES.find((t) => t.textureUrl === bg.textureUrl);
    return {
      kind: "texture",
      kindLabel: "纸张材质",
      shortKindLabel: "材质",
      name: match?.name ?? "整页纸张材质",
      detail: "整页等比覆盖 · 与纯色互斥",
      color: hex,
      thumbnailUrl: match?.thumbnailUrl ?? bg.textureUrl,
    };
  }
  if (bg.type === "paper" || bg.type === "pattern") {
    const match = BACKGROUND_PRESETS.find(
      (p) =>
        p.type !== "solid" &&
        (p.patternId === bg.patternId || (bg.type === "paper" && p.type === "paper"))
    );
    return {
      kind: "pattern",
      kindLabel: "程序化底纹",
      shortKindLabel: "底纹",
      name: match?.name ?? "纸面底纹",
      detail: "纸面底纹 · 与纯色互斥",
      color: hex,
      previewCss: match?.previewCss,
    };
  }
  const friendly = SOLID_COLOR_NAMES[hex];
  return {
    kind: "solid",
    kindLabel: "纯色纸张",
    shortKindLabel: "纯色",
    name: friendly ? `${friendly} ${hex}` : hex,
    detail: "与「模板配色」实时同步",
    color: hex,
  };
}

interface SolidColorPaletteProps {
  background: BackgroundConfig;
  onSelectColor: (hex: string, source: "swatch" | "picker") => void;
  compact?: boolean;
  testIdPrefix?: string;
}

/**
 * Shared solid-color swatch grid + custom color picker.
 * Reused by both 「模板配色」 and 「纸张 · 纯色」 so both entry points stay 100% synced.
 */
export const SolidColorPalette: React.FC<SolidColorPaletteProps> = ({
  background,
  onSelectColor,
  compact = false,
  testIdPrefix = "color",
}) => {
  const isSolid = background.type === "solid";
  const currentHex = normalizeHexColor(background.color);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 7 : 10 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: compact ? 6 : 8,
        }}
      >
        {BACKGROUND_COLORS.map((hex) => {
          const active = isSolid && currentHex === hex.toUpperCase();
          const mgMatch = MASTERGO_BG_SWATCHES.find(
            (s) => s.color.toUpperCase() === hex.toUpperCase()
          );
          const friendly = SOLID_COLOR_NAMES[hex.toUpperCase()];
          const isDark = isDarkHexColor(hex);
          const label = friendly ? `${friendly} (${hex})` : mgMatch ? `${mgMatch.label} (${hex})` : hex;

          return (
            <button
              key={hex}
              type="button"
              data-testid={`${testIdPrefix}-swatch-${hex.slice(1).toUpperCase()}`}
              data-active={active ? "true" : "false"}
              aria-pressed={active}
              onClick={() => onSelectColor(hex, "swatch")}
              style={{
                height: compact ? 26 : 32,
                borderRadius: compact ? 7 : 8,
                background: hex,
                border: active
                  ? "2px solid #ffffff"
                  : "1px solid rgba(0, 0, 0, 0.14)",
                boxShadow: active ? "0 0 0 2px var(--accent)" : "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: isDark ? "#ffffff" : "#1d1d1f",
                transition: "transform 0.12s ease, box-shadow 0.12s ease",
              }}
              title={label}
            >
              {active && <Check size={compact ? 12 : 13} strokeWidth={2.6} />}
            </button>
          );
        })}
      </div>

      <label
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: compact ? 11.5 : 12,
          color: "var(--text-secondary)",
          padding: compact ? "2px 1px 0" : "4px 2px",
        }}
      >
        <span>{compact ? "自定义配色" : "自定义颜色"}</span>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            className="mono"
            data-testid={`${testIdPrefix}-hex-label`}
            style={{
              fontSize: 11,
              color: isSolid ? "var(--text-secondary)" : "var(--text-muted)",
              fontWeight: isSolid ? 500 : 400,
            }}
          >
            {isSolid ? currentHex : "未启用纯色"}
          </span>
          <input
            type="color"
            data-testid={`${testIdPrefix}-custom-input`}
            value={currentHex}
            onChange={(e) => onSelectColor(e.target.value, "picker")}
            style={{
              width: compact ? 28 : 32,
              height: compact ? 22 : 24,
              border: "none",
              background: "none",
              cursor: "pointer",
              padding: 0,
            }}
            title="选择自定义纯色"
          />
        </div>
      </label>
    </div>
  );
};

interface PaperPanelProps {
  background: BackgroundConfig;
  pageCount: number;
  switchNotice: PaperSwitchNotice | null;
  mobile?: boolean;
  onUndoSwitch: () => void;
  onDismissNotice: () => void;
  onSelectColor: (hex: string, source: "swatch" | "picker") => void;
  onSelectTexture: (tex: BackgroundPreset) => void;
  onSelectPattern: (preset: BackgroundPreset) => void;
  onApplyToAllPages?: () => void | Promise<void>;
  onResetToDefault: () => void;
  onCloseMobileSheet?: () => void;
}

/**
 * 「纸张（Paper）」module (V0.4.1, renamed from 「背景」).
 * Clearly separates 「纯色」 (shared with 「模板配色」) and 「材质」 (whole-page paper textures + procedural patterns),
 * displays current background type explicitly, and provides non-silent switching feedback.
 */
export const PaperPanel: React.FC<PaperPanelProps> = ({
  background,
  pageCount,
  switchNotice,
  mobile = false,
  onUndoSwitch,
  onDismissNotice,
  onSelectColor,
  onSelectTexture,
  onSelectPattern,
  onApplyToAllPages,
  onResetToDefault,
  onCloseMobileSheet,
}) => {
  const [subTab, setSubTab] = useState<"solid" | "material">(() =>
    background.type === "solid" ? "solid" : "material"
  );
  const [appliedAllFeedback, setAppliedAllFeedback] = useState(false);

  // Follow external background-type switches (e.g. Undo/Redo or template switch) so active state stays intuitive
  const bgKind = background.type === "solid" ? "solid" : "material";
  useEffect(() => {
    setSubTab(bgKind);
  }, [bgKind]);

  const bgInfo = describeBackground(background);
  const proceduralPresets = BACKGROUND_PRESETS.filter((p) => p.type !== "solid");
  const isSolid = background.type === "solid";
  const currentHex = normalizeHexColor(background.color);

  if (mobile) {
    return (
      <div className="mobile-tray paper-tray-mobile" data-testid="paper-panel">
        <div className="mobile-tray-head">
          <div className="seg-track mobile-tray-seg">
            <button
              type="button"
              data-testid="paper-tab-solid"
              className={`seg-btn ${subTab === "solid" ? "active" : ""}`}
              onClick={() => setSubTab("solid")}
            >
              <span>纯色</span>
              {bgInfo.kind === "solid" && <span className="mobile-seg-dot" />}
            </button>
            <button
              type="button"
              data-testid="paper-tab-material"
              className={`seg-btn ${subTab === "material" ? "active" : ""}`}
              onClick={() => setSubTab("material")}
            >
              <span>材质</span>
              {bgInfo.kind !== "solid" && <span className="mobile-seg-dot" />}
            </button>
          </div>
          <div className="mobile-tray-actions">
            {onApplyToAllPages && (
              <button
                type="button"
                data-testid="paper-apply-all-btn"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  await onApplyToAllPages();
                  setAppliedAllFeedback(true);
                  window.setTimeout(() => setAppliedAllFeedback(false), 2000);
                }}
              >
                {appliedAllFeedback ? (
                  <>
                    <Check size={12} /> 已应用
                  </>
                ) : (
                  "整本"
                )}
              </button>
            )}
            <button
              type="button"
              data-testid="paper-reset-default-btn"
              className="btn btn-ghost btn-icon-sm"
              onClick={onResetToDefault}
              aria-label="恢复默认纸张"
              title="恢复模板默认配色"
            >
              <RotateCcw size={14} />
            </button>
            {onCloseMobileSheet && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseMobileSheet}>
                收起
              </button>
            )}
          </div>
        </div>

        {switchNotice && (
          <div className="mobile-inline-notice" data-testid="paper-switch-notice">
            <span className="mobile-inline-notice-text">{switchNotice.message}</span>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="paper-switch-undo-btn"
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

        {subTab === "solid" ? (
          <div className="mobile-swatch-strip" data-testid="paper-list-scroll">
            {BACKGROUND_COLORS.map((hex) => {
              const active = isSolid && currentHex === hex.toUpperCase();
              const isDark = isDarkHexColor(hex);
              const friendly = SOLID_COLOR_NAMES[hex.toUpperCase()] ?? hex;
              return (
                <button
                  key={hex}
                  type="button"
                  data-testid={`paper-color-swatch-${hex.slice(1).toUpperCase()}`}
                  data-active={active ? "true" : "false"}
                  aria-pressed={active}
                  className={`mobile-swatch-item ${active ? "active" : ""}`}
                  onClick={() => onSelectColor(hex, "swatch")}
                  title={friendly}
                >
                  <span
                    className="mobile-swatch-circle"
                    style={{
                      background: hex,
                      color: isDark ? "#ffffff" : "#1d1d1f",
                    }}
                  >
                    {active && <Check size={15} strokeWidth={2.8} />}
                  </span>
                  <span className="mobile-swatch-label">{friendly}</span>
                </button>
              );
            })}
            <label className="mobile-swatch-item" title="自定义纯色">
              <span className="mobile-swatch-circle mobile-swatch-custom">
                <input
                  type="color"
                  data-testid="paper-color-custom-input"
                  value={currentHex}
                  onChange={(e) => onSelectColor(e.target.value, "picker")}
                />
              </span>
              <span className="mobile-swatch-label">自定义</span>
            </label>
          </div>
        ) : (
          <div className="mobile-material-strip" data-testid="paper-list-scroll">
            {BACKGROUND_TEXTURES.map((tex) => {
              const active =
                background.type === "texture" && background.textureUrl === tex.textureUrl;
              return (
                <button
                  key={tex.id}
                  type="button"
                  data-testid={`paper-texture-${tex.id}`}
                  data-active={active ? "true" : "false"}
                  className={`mobile-material-card ${active ? "active" : ""}`}
                  onClick={() => onSelectTexture(tex)}
                >
                  <div className="mobile-material-thumb" style={{ background: tex.color }}>
                    {tex.thumbnailUrl && (
                      <img src={resolvePublicAssetUrl(tex.thumbnailUrl)} alt={tex.name} />
                    )}
                    {active && (
                      <span className="filter-card-badge active" aria-hidden="true">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span className="mobile-material-name">{tex.name}</span>
                </button>
              );
            })}
            {proceduralPresets.map((preset) => {
              const active =
                background.type === preset.type && background.patternId === preset.patternId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`paper-pattern-${preset.id}`}
                  data-active={active ? "true" : "false"}
                  className={`mobile-material-card ${active ? "active" : ""}`}
                  onClick={() => onSelectPattern(preset)}
                >
                  <div
                    className="mobile-material-thumb"
                    style={{
                      backgroundColor: preset.color,
                      backgroundImage: preset.previewCss,
                      backgroundSize: "12px 12px",
                    }}
                  >
                    {active && (
                      <span className="filter-card-badge active" aria-hidden="true">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span className="mobile-material-name">{preset.name}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mobile-tray-caption">
          当前：{bgInfo.kindLabel} · {bgInfo.name}
          {bgInfo.kind !== "solid" && subTab === "solid" ? "（点选纯色将切换）" : ""}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="paper-panel"
      style={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {/* Pinned header: title + active paper status + switch feedback + Solid/Material segmented tabs */}
      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", gap: 8 }}>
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
            <StickyNote size={13} color="var(--accent)" />
            <span>页面纸张</span>
          </span>
          <span className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
            Paper
          </span>
        </div>

        {/* Explicit current background type card */}
        <div
          data-testid="paper-status-card"
          data-bg-kind={bgInfo.kind}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "7px 9px",
            borderRadius: "var(--radius-sm)",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 6,
              flexShrink: 0,
              overflow: "hidden",
              border: "1px solid rgba(0, 0, 0, 0.12)",
              backgroundColor: bgInfo.color,
              backgroundImage:
                bgInfo.kind === "pattern" && bgInfo.previewCss ? bgInfo.previewCss : "none",
              backgroundSize: "10px 10px",
              display: "inline-block",
            }}
          >
            {bgInfo.kind === "texture" && bgInfo.thumbnailUrl && (
              <img
                src={resolvePublicAssetUrl(bgInfo.thumbnailUrl)}
                alt={bgInfo.name}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            )}
          </span>
          <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 1 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontSize: 11.5,
                fontWeight: 600,
                color: "var(--text-primary)",
                overflow: "hidden",
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  padding: "1px 5px",
                  borderRadius: 999,
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                  fontWeight: 600,
                  flexShrink: 0,
                }}
              >
                {bgInfo.kindLabel}
              </span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {bgInfo.name}
              </span>
            </div>
            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{bgInfo.detail}</div>
          </div>
        </div>

        {/* Non-silent feedback banner when switching between Solid Color and Paper Material */}
        {switchNotice && (
          <div
            data-testid="paper-switch-notice"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              padding: "6px 8px",
              borderRadius: "var(--radius-sm)",
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-border)",
              fontSize: 11,
              color: "var(--accent)",
              lineHeight: 1.4,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>{switchNotice.message}</span>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-sm"
                data-testid="paper-switch-undo-btn"
                style={{
                  height: 22,
                  padding: "0 7px",
                  fontSize: 10.5,
                  color: "var(--accent)",
                  borderColor: "var(--accent-border)",
                  background: "#ffffff",
                }}
                onClick={onUndoSwitch}
              >
                <Undo2 size={10} /> {switchNotice.undoLabel}
              </button>
              <button
                type="button"
                aria-label="关闭提示"
                onClick={onDismissNotice}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  border: "none",
                  background: "transparent",
                  color: "var(--accent)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 0,
                }}
              >
                <X size={11} />
              </button>
            </div>
          </div>
        )}

        {/* Clear 「纯色」 vs 「材质」 segmented control */}
        <div className="seg-track" style={{ width: "100%" }}>
          <button
            type="button"
            data-testid="paper-tab-solid"
            className={`seg-btn ${subTab === "solid" ? "active" : ""}`}
            style={{ flex: 1, height: 28, fontSize: 11.5 }}
            onClick={() => setSubTab("solid")}
          >
            <span>纯色</span>
            {bgInfo.kind === "solid" && (
              <span
                title="当前生效"
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: "50%",
                  background: "var(--accent)",
                  display: "inline-block",
                }}
              />
            )}
          </button>
          <button
            type="button"
            data-testid="paper-tab-material"
            className={`seg-btn ${subTab === "material" ? "active" : ""}`}
            style={{ flex: 1, height: 28, fontSize: 11.5 }}
            onClick={() => setSubTab("material")}
          >
            <span>材质</span>
            {bgInfo.kind !== "solid" && (
              <span
                title="当前生效"
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: "50%",
                  background: "var(--accent)",
                  display: "inline-block",
                }}
              />
            )}
          </button>
        </div>
      </div>

      {/* Independently scrollable content area */}
      <div
        data-testid="paper-list-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          paddingRight: 2,
        }}
      >
        {subTab === "solid" ? (
          <>
            {bgInfo.kind !== "solid" && (
              <div
                data-testid="paper-solid-mutex-hint"
                style={{
                  padding: "7px 9px",
                  borderRadius: "var(--radius-sm)",
                  background: "rgba(245, 158, 11, 0.08)",
                  border: "1px solid rgba(245, 158, 11, 0.28)",
                  fontSize: 11,
                  color: "#92400e",
                  lineHeight: 1.45,
                }}
              >
                当前页面正使用「<strong>{bgInfo.name}</strong>」{bgInfo.kindLabel}；点选纯色将切换为纯色纸张（可随时撤销恢复）。
              </div>
            )}

            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)" }}>
              页面底色（预设色板）
            </div>

            <SolidColorPalette
              background={background}
              onSelectColor={onSelectColor}
              testIdPrefix="paper-color"
            />

            <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>
              页面底色与左侧「模板配色」共用同一底层颜色，在任意一处修改均实时同步，不影响已有照片、贴纸与文字。
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.45 }}>
              用于替换页面底层纸张质感，不等同于覆盖在画面前景的「全屏贴纸」。
            </div>

            {bgInfo.kind === "solid" && (
              <div
                data-testid="paper-material-mutex-hint"
                style={{
                  padding: "7px 9px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: 11,
                  color: "var(--text-secondary)",
                  lineHeight: 1.45,
                }}
              >
                当前为纯色纸张（{bgInfo.name}）；选择下方材质将替换纯色作为底层纸张（支持随时切回纯色或撤销）。
              </div>
            )}

            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)" }}>
              整页纸张材质（{BACKGROUND_TEXTURES.length} 款 · 等比覆盖）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
              {BACKGROUND_TEXTURES.map((tex) => {
                const active =
                  background.type === "texture" && background.textureUrl === tex.textureUrl;
                return (
                  <button
                    key={tex.id}
                    type="button"
                    data-testid={`paper-texture-${tex.id}`}
                    data-active={active ? "true" : "false"}
                    onClick={() => onSelectTexture(tex)}
                    style={{
                      padding: 6,
                      borderRadius: "var(--radius-sm)",
                      background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                      border: active
                        ? "1.5px solid var(--accent)"
                        : "1px solid var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: 50,
                        borderRadius: 6,
                        overflow: "hidden",
                        background: tex.color,
                        border: "1px solid rgba(0, 0, 0, 0.08)",
                      }}
                    >
                      {tex.thumbnailUrl && (
                        <img
                          src={resolvePublicAssetUrl(tex.thumbnailUrl)}
                          alt={tex.name}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                          }}
                        />
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: active ? 600 : 500,
                        color: active ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {tex.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: "var(--text-secondary)",
                marginTop: 4,
              }}
            >
              程序化纸面底纹（{proceduralPresets.length} 款）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
              {proceduralPresets.map((preset) => {
                const active =
                  background.type === preset.type && background.patternId === preset.patternId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`paper-pattern-${preset.id}`}
                    data-active={active ? "true" : "false"}
                    onClick={() => onSelectPattern(preset)}
                    style={{
                      padding: 6,
                      borderRadius: "var(--radius-sm)",
                      background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                      border: active
                        ? "1.5px solid var(--accent)"
                        : "1px solid var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: 42,
                        borderRadius: 6,
                        backgroundColor: preset.color,
                        backgroundImage: preset.previewCss,
                        backgroundSize: "14px 14px",
                        border: "1px solid rgba(0, 0, 0, 0.08)",
                      }}
                    />
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: active ? 600 : 400,
                        color: active ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Pinned bottom actions */}
      <div
        style={{
          flexShrink: 0,
          paddingTop: 8,
          borderTop: "1px solid var(--border-hairline)",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {onApplyToAllPages && (
          <button
            type="button"
            data-testid="paper-apply-all-btn"
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              await onApplyToAllPages();
              setAppliedAllFeedback(true);
              window.setTimeout(() => setAppliedAllFeedback(false), 2200);
            }}
          >
            {appliedAllFeedback ? (
              <>
                <Check size={13} /> 已应用到整本 {pageCount} 页
              </>
            ) : (
              <>将当前纸张应用到整本 {pageCount} 页</>
            )}
          </button>
        )}
        <button
          type="button"
          data-testid="paper-reset-default-btn"
          className="btn btn-sm"
          onClick={onResetToDefault}
        >
          <RotateCcw size={13} /> 恢复模板默认配色
        </button>
      </div>
    </div>
  );
};
