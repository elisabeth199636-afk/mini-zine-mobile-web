import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Download,
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  Share2,
  ExternalLink,
  Images,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type { Zine, ZinePage } from "../types/zine";
import { useMobile } from "../features/editor/mobile";
import {
  canShareFiles,
  exportZinePages,
  isLikelyRestrictedInAppBrowser,
  packRenderedPagesToZip,
  renderExportPages,
  triggerBlobDownload,
  type RenderedExportPage,
} from "../features/export/pageRenderer";

type ExportScope = "current" | "selected" | "edited" | "all";
type MobileMultiSaveMode = "pages" | "zip";
type FeedbackTone = "info" | "success" | "warning" | "error";

interface GeneratedPageItem extends RenderedExportPage {
  previewUrl: string;
}

interface GeneratedZipItem {
  blob: Blob;
  file: File;
  filename: string;
}

interface ExportModalProps {
  zine: Zine;
  pages: ZinePage[];
  currentPageId?: string;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  zine,
  pages,
  currentPageId,
  onClose,
}) => {
  const defaultScope: ExportScope = currentPageId ? "current" : "all";
  const [scope, setScope] = useState<ExportScope>(defaultScope);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    currentPageId ? [currentPageId] : pages.map((p) => p.id)
  );
  const [format, setFormat] = useState<"png" | "jpg">("png");
  const [packZip, setPackZip] = useState<boolean>(true);
  const [mobileMultiMode, setMobileMultiMode] = useState<MobileMultiSaveMode>("pages");
  const [exporting, setExporting] = useState<boolean>(false);
  const [packingZip, setPackingZip] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(
    null
  );
  const mobile = useMobile();

  const [generatedPages, setGeneratedPages] = useState<GeneratedPageItem[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);
  const [generatedZip, setGeneratedZip] = useState<GeneratedZipItem | null>(null);
  const [showPerPageInZipMode, setShowPerPageInZipMode] = useState<boolean>(false);

  // Separate generation status from save/download operation status.
  const [generationMsg, setGenerationMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ tone: FeedbackTone; text: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const objectUrlsRef = useRef<string[]>([]);
  const resultSectionRef = useRef<HTMLDivElement>(null);
  const saveFeedbackRef = useRef<HTMLDivElement>(null);
  const inAppBrowser = useMemo(() => isLikelyRestrictedInAppBrowser(), []);

  const revokeGeneratedUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  const resetResults = useCallback(() => {
    revokeGeneratedUrls();
    setGeneratedPages([]);
    setActivePreviewIdx(0);
    setGeneratedZip(null);
    setShowPerPageInZipMode(false);
    setGenerationMsg(null);
    setSaveFeedback(null);
    setErrorMsg(null);
  }, [revokeGeneratedUrls]);

  useEffect(() => {
    return () => revokeGeneratedUrls();
  }, [revokeGeneratedUrls]);

  useEffect(() => {
    resetResults();
  }, [format, scope, selectedIds, mobileMultiMode, packZip, mobile, resetResults]);

  useEffect(() => {
    if (generatedPages.length > 0 || generatedZip) {
      resultSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [generatedPages.length, generatedZip]);

  useEffect(() => {
    if (saveFeedback) {
      saveFeedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [saveFeedback]);

  const spec = ASPECT_SPECS[zine.aspectRatio];
  const editedPages = useMemo(() => pages.filter((p) => p.status === "edited"), [pages]);

  const targetPages = useMemo(() => {
    if (scope === "current" && currentPageId) {
      return pages.filter((p) => p.id === currentPageId);
    }
    if (scope === "selected") {
      return pages.filter((p) => selectedIds.includes(p.id));
    }
    if (scope === "edited") {
      return editedPages;
    }
    return pages;
  }, [scope, currentPageId, pages, selectedIds, editedPages]);

  const blankCountInTarget = targetPages.filter((p) => p.status === "blank").length;

  const toggleSelectPage = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const activePreview =
    generatedPages.length > 0
      ? generatedPages[Math.min(activePreviewIdx, generatedPages.length - 1)]
      : null;

  const canShareSingle = useMemo(
    () => (activePreview ? canShareFiles([activePreview.file]) : false),
    [activePreview]
  );
  const canShareAllPages = useMemo(
    () =>
      generatedPages.length > 1 ? canShareFiles(generatedPages.map((item) => item.file)) : false,
    [generatedPages]
  );
  const canShareZip = useMemo(
    () => (generatedZip ? canShareFiles([generatedZip.file]) : false),
    [generatedZip]
  );

  const handleExport = async () => {
    if (targetPages.length === 0 || exporting) return;
    setExporting(true);
    resetResults();
    try {
      if (!mobile) {
        const res = await exportZinePages({
          zine,
          pages: targetPages,
          format,
          packZip: targetPages.length > 1 ? packZip : false,
          onProgress: (current, total, label) => setProgress({ current, total, label }),
        });
        setGenerationMsg(
          res.mode === "zip"
            ? `已生成包含 ${res.exportedCount} 页高清 ${format.toUpperCase()}（${spec.exportWidth}×${spec.exportHeight} px）的 ZIP 压缩包。`
            : `已生成 ${res.exportedCount} 页高清 ${format.toUpperCase()} 图片（${spec.exportWidth}×${spec.exportHeight} px）。`
        );
        setSaveFeedback({
          tone: "info",
          text: "已向浏览器发起下载，请查看浏览器下载列表（保存位置由浏览器下载设置决定）。",
        });
        return;
      }

      const rendered = await renderExportPages({
        zine,
        pages: targetPages,
        format,
        onProgress: (current, total, label) => setProgress({ current, total, label }),
      });

      const items: GeneratedPageItem[] = rendered.map((item) => {
        const previewUrl = URL.createObjectURL(item.blob);
        objectUrlsRef.current.push(previewUrl);
        return { ...item, previewUrl };
      });
      setGeneratedPages(items);
      setActivePreviewIdx(0);

      if (items.length === 1) {
        const first = items[0];
        setGenerationMsg(
          `已生成高清 ${format.toUpperCase()} 图片（${first.width}×${first.height} px · ${formatBytes(first.blob.size)}）。尚未自动保存到相册，请在下方长按预览图、系统分享或下载。`
        );
      } else if (mobileMultiMode === "zip") {
        setProgress({
          current: items.length,
          total: items.length,
          label: "正在打包 ZIP 压缩包...",
        });
        const zip = await packRenderedPagesToZip(zine, items);
        setGeneratedZip(zip);
        setShowPerPageInZipMode(false);
        setGenerationMsg(
          `已生成 ${items.length} 页高清 ${format.toUpperCase()} 并打包为 ZIP（${formatBytes(zip.blob.size)}）。尚未自动下载，请点击下方保存或展开逐页保存。`
        );
      } else {
        setGenerationMsg(
          `已生成 ${items.length} 页高清 ${format.toUpperCase()}（每页 ${spec.exportWidth}×${spec.exportHeight} px）。尚未自动保存到相册，可在下方逐页长按保存、系统分享，或补充打包 ZIP。`
        );
      }

      if (inAppBrowser) {
        setSaveFeedback({
          tone: "warning",
          text: "检测到当前可能为应用内浏览器，直接下载文件可能会被拦截。建议直接长按下方高清预览图保存到相册，或用系统浏览器打开。",
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "导出失败，请重试");
    } finally {
      setExporting(false);
      setProgress(null);
    }
  };

  const handleDownloadFile = (file: File, kind: "image" | "zip") => {
    const ok = triggerBlobDownload(file, file.name);
    if (!ok) {
      setSaveFeedback({
        tone: "warning",
        text:
          kind === "zip"
            ? "当前浏览器无法直接触发 ZIP 下载。请改用「系统分享 ZIP」，或使用下方「逐页图片保存」长按存相册。"
            : "当前浏览器无法直接触发文件下载。请直接长按上方高清预览图保存到相册，或点击「新窗口打开原图」。",
      });
      return;
    }

    if (inAppBrowser) {
      setSaveFeedback({
        tone: "warning",
        text:
          kind === "zip"
            ? `已向当前浏览器发起「${file.name}」下载，但应用内浏览器通常会拦截 ZIP 下载。建议点下方「展开逐页预览与保存」长按存图，或右上角用系统浏览器打开。`
            : `已向当前浏览器发起「${file.name}」下载，但应用内浏览器可能会拦截直接下载。建议直接长按上方高清预览图保存到相册。`,
      });
      return;
    }

    setSaveFeedback({
      tone: "info",
      text:
        kind === "zip"
          ? `已向浏览器发起「${file.name}」下载请求，请确认浏览器的下载提示。若未弹出下载，请改用「系统分享 ZIP」或展开下方「逐页图片保存」。`
          : `已向浏览器发起「${file.name}」下载请求，请确认浏览器的下载提示。若未开始下载或未进入相册，请直接长按上方高清预览图保存，或点击「新窗口打开原图」。`,
    });
  };

  const handleShareFiles = async (files: File[], title: string) => {
    if (!canShareFiles(files)) {
      setSaveFeedback({
        tone: "warning",
        text: "当前浏览器暂不支持系统文件分享，请长按预览图保存或点击下载按钮。",
      });
      return;
    }
    try {
      await navigator.share({ files, title });
      setSaveFeedback({
        tone: "success",
        text:
          files.length > 1
            ? `已调起系统分享（共 ${files.length} 张图片），请在系统菜单中选择「存储 ${files.length} 张图像」或「存储到文件」。`
            : "已调起系统分享面板，请在系统菜单中选择「存储图像」或「存储到文件」完成保存。",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setSaveFeedback({
          tone: "info",
          text: "已取消系统分享，可继续长按上方预览图保存或点击下载。",
        });
        return;
      }
      setSaveFeedback({
        tone: "warning",
        text: "当前浏览器无法完成系统文件分享，请直接长按上方高清预览图保存，或尝试「下载」/「新窗口打开原图」。",
      });
    }
  };

  const handleOpenImage = (item: GeneratedPageItem) => {
    const win = window.open(item.previewUrl, "_blank", "noopener");
    if (!win) {
      setSaveFeedback({
        tone: "warning",
        text: "浏览器拦截了新窗口弹出，请直接长按上方高清预览图保存到相册。",
      });
      return;
    }
    setSaveFeedback({
      tone: "info",
      text: `已在新窗口打开第 ${item.pageIndex + 1} 页高清原图，可在新页面长按图片保存到相册。`,
    });
  };

  const handlePackZipSupplement = async () => {
    if (generatedPages.length < 2 || packingZip) return;
    setPackingZip(true);
    try {
      const zip = await packRenderedPagesToZip(zine, generatedPages);
      setGeneratedZip(zip);
      setSaveFeedback({
        tone: "info",
        text: `已补充生成 ZIP 压缩包「${zip.filename}」（${formatBytes(zip.blob.size)}），尚未自动下载，请点击「下载 ZIP」或「系统分享 ZIP」。`,
      });
    } catch (err) {
      setSaveFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "打包 ZIP 失败，请改用逐页保存。",
      });
    } finally {
      setPackingZip(false);
    }
  };

  const showPerPageSection =
    mobile &&
    generatedPages.length > 0 &&
    (generatedPages.length === 1 || mobileMultiMode === "pages" || showPerPageInZipMode);

  const feedbackClass =
    saveFeedback?.tone === "success"
      ? "alert-success"
      : saveFeedback?.tone === "warning"
        ? "alert-warning"
        : saveFeedback?.tone === "error"
          ? "alert-danger"
          : "alert-info";

  return (
    <div className="modal-backdrop" onClick={() => !exporting && onClose()}>
      <div
        className="modal-card export-modal"
        style={{ width: "100%", maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 className="modal-title">导出高清成品</h2>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 12,
                color: "var(--text-secondary)",
                lineHeight: 1.45,
                wordBreak: "break-word",
              }}
            >
              使用原始高清照片及当前排版重新渲染（{spec.exportWidth}×{spec.exportHeight} px），不影响本地工程
            </p>
          </div>
          <button
            className="icon-btn"
            style={{ flexShrink: 0 }}
            onClick={onClose}
            disabled={exporting}
            title="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            minHeight: 0,
            flex: 1,
            overflowX: "hidden",
          }}
        >
          {/* Scope */}
          <div className="export-section">
            <div className="export-section-label">导出范围</div>
            <div className="export-scope-group">
              {currentPageId && (
                <button
                  type="button"
                  className={scope === "current" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setScope("current")}
                >
                  当前页面
                </button>
              )}
              <button
                type="button"
                className={scope === "selected" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("selected")}
              >
                选定页面 ({selectedIds.length})
              </button>
              <button
                type="button"
                className={scope === "edited" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("edited")}
              >
                已制作页面 ({editedPages.length})
              </button>
              <button
                type="button"
                className={scope === "all" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("all")}
              >
                整本画册 ({pages.length}页)
              </button>
            </div>
          </div>

          {/* Page checkboxes when scope === 'selected' */}
          {scope === "selected" && (
            <div className="export-page-grid">
              {pages.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={checked}
                    className={`export-page-chip ${checked ? "active" : ""}`}
                    onClick={() => toggleSelectPage(p.id)}
                  >
                    <span className="export-page-chip-title">
                      P{p.index + 1} {p.label}
                    </span>
                    <span
                      className="export-page-chip-status"
                      style={{
                        color: p.status === "edited" ? "var(--success-text)" : "var(--text-muted)",
                      }}
                    >
                      {p.status === "edited" ? "已编辑" : "空白"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Blank page warning */}
          {blankCountInTarget > 0 && (
            <div className="alert-warning">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ minWidth: 0, wordBreak: "break-word" }}>
                当前选中范围包含 <strong>{blankCountInTarget}</strong> 个空白页（导出时将隐藏编辑辅助提示并按当前背景导出）。如需仅导出已制作页面，可切换上方范围。
              </span>
            </div>
          )}

          {/* Format + Multi-page mode */}
          <div className="export-options-grid">
            <div className="export-section">
              <div className="export-section-label">图片格式</div>
              <div className="export-format-group">
                <button
                  type="button"
                  className={format === "png" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setFormat("png")}
                >
                  PNG（无损高清）
                </button>
                <button
                  type="button"
                  className={format === "jpg" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setFormat("jpg")}
                >
                  JPG（体积更小）
                </button>
              </div>
            </div>

            {targetPages.length > 1 && (
              <div className="export-section">
                <div className="export-section-label">多页保存方式</div>
                {mobile ? (
                  <div className="export-multi-group">
                    <button
                      type="button"
                      aria-pressed={mobileMultiMode === "pages"}
                      className={`export-mode-card ${mobileMultiMode === "pages" ? "active" : ""}`}
                      onClick={() => setMobileMultiMode("pages")}
                    >
                      <span className="export-mode-card-title">
                        <Images size={14} style={{ flexShrink: 0 }} />
                        逐页图片保存（推荐）
                      </span>
                      <span className="export-mode-card-desc">
                        生成高清原图，支持逐页长按存相册、系统分享，并可按需补充打包 ZIP
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={mobileMultiMode === "zip"}
                      className={`export-mode-card ${mobileMultiMode === "zip" ? "active" : ""}`}
                      onClick={() => setMobileMultiMode("zip")}
                    >
                      <span className="export-mode-card-title">
                        <FileArchive size={14} style={{ flexShrink: 0 }} />
                        打包为 ZIP（补充方式）
                      </span>
                      <span className="export-mode-card-desc">
                        打包成单个压缩包下载或分享，同时保留逐页图片预览备用
                      </span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={packZip ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                    onClick={() => setPackZip((v) => !v)}
                    style={{ justifyContent: "flex-start" }}
                  >
                    <FileArchive size={14} />
                    {packZip ? "打包为 ZIP 下载（推荐）" : "逐张分别下载"}
                  </button>
                )}
              </div>
            )}
          </div>

          {exporting && progress && (
            <div
              style={{
                padding: 12,
                borderRadius: "var(--radius-sm)",
                background: "var(--bg-elevated)",
                fontSize: 13,
                wordBreak: "break-word",
              }}
            >
              正在渲染第 {progress.current} / {progress.total} 页（{progress.label}）...
            </div>
          )}

          {/* Generation status */}
          {generationMsg && (
            <div className="alert-success" ref={resultSectionRef} data-testid="export-generation-status">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span style={{ minWidth: 0, wordBreak: "break-word" }}>{generationMsg}</span>
            </div>
          )}

          {/* Save / Download operation status (strictly distinct from generation status) */}
          {saveFeedback && (
            <div
              className={feedbackClass}
              ref={saveFeedbackRef}
              data-testid="export-save-status"
            >
              {saveFeedback.tone === "success" ? (
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              ) : saveFeedback.tone === "warning" ? (
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              ) : (
                <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              )}
              <span style={{ minWidth: 0, wordBreak: "break-word" }}>{saveFeedback.text}</span>
            </div>
          )}

          {/* Mobile Result & Save Area */}
          {mobile && (generatedPages.length > 0 || generatedZip) && (
            <div className="export-mobile-results" data-testid="export-mobile-results">
              {/* ZIP card when ZIP has been built */}
              {generatedZip && (
                <div className="export-result-card">
                  <div className="export-result-card-head">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, wordBreak: "break-all" }}>
                        {generatedZip.filename}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
                        包含 {generatedPages.length} 页高清 {format.toUpperCase()} · {formatBytes(generatedZip.blob.size)}
                      </div>
                    </div>
                  </div>
                  <div className="mobile-save">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleDownloadFile(generatedZip.file, "zip")}
                    >
                      <Download size={15} /> 下载 ZIP
                    </button>
                    {canShareZip && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleShareFiles([generatedZip.file], generatedZip.filename)}
                      >
                        <Share2 size={15} /> 系统分享 ZIP
                      </button>
                    )}
                    {mobileMultiMode === "zip" && generatedPages.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setShowPerPageInZipMode((v) => !v)}
                      >
                        <Images size={15} />
                        {showPerPageInZipMode ? "收起逐页预览" : "展开逐页预览与保存"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Per-page high-res preview & save controls */}
              {showPerPageSection && activePreview && (
                <div className="export-result-card" data-testid="export-preview-card">
                  {generatedPages.length > 1 && (
                    <div className="export-pager">
                      <div className="export-pager-nav">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={activePreviewIdx <= 0}
                          onClick={() => setActivePreviewIdx((idx) => Math.max(0, idx - 1))}
                        >
                          <ChevronLeft size={14} /> 上一页
                        </button>
                        <span className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          第 {activePreviewIdx + 1} / {generatedPages.length} 页
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={activePreviewIdx >= generatedPages.length - 1}
                          onClick={() =>
                            setActivePreviewIdx((idx) => Math.min(generatedPages.length - 1, idx + 1))
                          }
                        >
                          下一页 <ChevronRight size={14} />
                        </button>
                      </div>
                      <div className="export-pager-chips">
                        {generatedPages.map((item, idx) => (
                          <button
                            key={item.pageId}
                            type="button"
                            className={`btn btn-sm ${idx === activePreviewIdx ? "btn-primary" : "btn-secondary"}`}
                            onClick={() => setActivePreviewIdx(idx)}
                          >
                            P{item.pageIndex + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="export-preview-tip">
                    长按下方高清图片可直接「存储到照片」（P{activePreview.pageIndex + 1} · {activePreview.width}×{activePreview.height} · {formatBytes(activePreview.blob.size)}）
                  </div>

                  <div className="export-preview-frame">
                    <img
                      src={activePreview.previewUrl}
                      alt={`导出成品 P${activePreview.pageIndex + 1} ${activePreview.label}`}
                      className="export-preview-img"
                    />
                  </div>

                  <div className="mobile-save">
                    {canShareSingle && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleShareFiles([activePreview.file], activePreview.filename)}
                      >
                        <Share2 size={15} />
                        {generatedPages.length > 1 ? "系统分享本页" : "系统分享 / 存相册"}
                      </button>
                    )}
                    <button
                      type="button"
                      className={canShareSingle ? "btn btn-secondary" : "btn btn-primary"}
                      onClick={() => handleDownloadFile(activePreview.file, "image")}
                    >
                      <Download size={15} />
                      {generatedPages.length > 1 ? `下载第 ${activePreview.pageIndex + 1} 页` : "下载图片"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleOpenImage(activePreview)}
                    >
                      <ExternalLink size={15} /> 新窗口打开原图
                    </button>
                  </div>

                  {generatedPages.length > 1 && (
                    <div className="export-batch-actions">
                      {canShareAllPages && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() =>
                            handleShareFiles(
                              generatedPages.map((item) => item.file),
                              `${zine.name || "Mini Zine"} (${generatedPages.length} 页)`
                            )
                          }
                        >
                          <Share2 size={15} /> 系统分享全部 {generatedPages.length} 张图片
                        </button>
                      )}
                      {!generatedZip && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={packingZip}
                          onClick={handlePackZipSupplement}
                        >
                          <FileArchive size={15} />
                          {packingZip ? "正在打包 ZIP..." : "补充：打包为 ZIP 下载"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {errorMsg && <div className="alert-danger">{errorMsg}</div>}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={exporting || packingZip}
          >
            关闭
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={targetPages.length === 0 || exporting || packingZip}
            onClick={handleExport}
          >
            <Download size={15} />
            {exporting
              ? "生成中..."
              : mobile
                ? generatedPages.length > 0
                  ? `重新生成 (${targetPages.length} 页)`
                  : `生成高清成品 (${targetPages.length} 页)`
                : `导出 (${targetPages.length} 页)`}
          </button>
        </div>
      </div>
    </div>
  );
};
