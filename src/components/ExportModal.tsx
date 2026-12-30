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
  Loader2,
  SlidersHorizontal,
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
type MobileExportStage = "settings" | "generating" | "result";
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
  const mobile = useMobile();
  const defaultScope: ExportScope = currentPageId && pages.length > 1 ? "current" : "all";
  const [scope, setScope] = useState<ExportScope>(defaultScope);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    currentPageId ? [currentPageId] : pages.map((p) => p.id)
  );
  const [format, setFormat] = useState<"png" | "jpg">("png");
  const [packZip, setPackZip] = useState<boolean>(true);
  const [mobileMultiMode, setMobileMultiMode] = useState<MobileMultiSaveMode>("pages");

  // Mobile 3-stage state machine: settings -> generating -> result
  const [mobileStage, setMobileStage] = useState<MobileExportStage>("settings");
  const [exporting, setExporting] = useState<boolean>(false);
  const [packingZip, setPackingZip] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(
    null
  );

  // Cached rendered artifacts (reused for save/download/share/ZIP without re-rendering)
  const [generatedPages, setGeneratedPages] = useState<GeneratedPageItem[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);
  const [generatedZip, setGeneratedZip] = useState<GeneratedZipItem | null>(null);
  const [renderedFingerprint, setRenderedFingerprint] = useState<string | null>(null);
  const [renderedFormat, setRenderedFormat] = useState<"png" | "jpg">("png");

  // Desktop status messages + Mobile single unified save status line
  const [desktopGenMsg, setDesktopGenMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ tone: FeedbackTone; text: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const objectUrlsRef = useRef<string[]>([]);
  const renderJobTokenRef = useRef<number>(0);
  const inAppBrowser = useMemo(() => isLikelyRestrictedInAppBrowser(), []);

  const revokeGeneratedUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  const clearCachedArtifacts = useCallback(() => {
    revokeGeneratedUrls();
    setGeneratedPages([]);
    setActivePreviewIdx(0);
    setGeneratedZip(null);
    setRenderedFingerprint(null);
  }, [revokeGeneratedUrls]);

  useEffect(() => {
    return () => {
      renderJobTokenRef.current += 1;
      revokeGeneratedUrls();
    };
  }, [revokeGeneratedUrls]);

  const spec = ASPECT_SPECS[zine.aspectRatio];
  const editedPages = useMemo(() => pages.filter((p) => p.status === "edited"), [pages]);

  const targetPages = useMemo(() => {
    if (pages.length === 1) return pages;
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

  // Fingerprint of current export configuration + target page content.
  // Save/download/share never invalidate this; only config or zine/page edits do.
  const currentFingerprint = useMemo(() => {
    const pagesSig = targetPages
      .map(
        (p) =>
          `${p.id}:${p.index}:${p.updatedAt}:${p.layers.length}:${p.background.type}:${p.background.color}:${p.background.textureUrl ?? ""}:${p.background.patternId ?? ""}`
      )
      .join("|");
    return `${zine.id}:${zine.updatedAt}:${zine.name}:${zine.aspectRatio}:${format}:${pagesSig}`;
  }, [zine.id, zine.updatedAt, zine.name, zine.aspectRatio, format, targetPages]);

  const hasValidCache =
    generatedPages.length > 0 && renderedFingerprint !== null && renderedFingerprint === currentFingerprint;

  // Desktop mode clears status banner when options change.
  useEffect(() => {
    if (!mobile) {
      setDesktopGenMsg(null);
      setSaveFeedback(null);
      setErrorMsg(null);
    }
  }, [mobile, format, scope, selectedIds, packZip]);

  const toggleSelectPage = (id: string) => {
    if (exporting) return;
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

  // Mobile export entry: reuses cached renders when config & content are unchanged.
  const handleMobileExport = async () => {
    if (targetPages.length === 0 || exporting) return;
    setErrorMsg(null);
    setSaveFeedback(null);

    // Reuse cached files without re-rendering when config & content are unchanged.
    if (hasValidCache) {
      if (generatedPages.length > 1 && mobileMultiMode === "zip" && !generatedZip) {
        setExporting(true);
        setMobileStage("generating");
        setProgress({
          current: generatedPages.length,
          total: generatedPages.length,
          label: "正在打包 ZIP 压缩包...",
        });
        try {
          const zip = await packRenderedPagesToZip(zine, generatedPages);
          setGeneratedZip(zip);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "打包 ZIP 失败，请重试");
          setMobileStage("settings");
          setExporting(false);
          setProgress(null);
          return;
        }
        setExporting(false);
        setProgress(null);
      }
      setMobileStage("result");
      return;
    }

    // Freeze the user's selected pages & options for this render run (never mutate scope/selectedIds).
    const snapshotPages = [...targetPages];
    const snapshotFormat = format;
    const snapshotMultiMode = mobileMultiMode;
    const snapshotFingerprint = currentFingerprint;
    const jobToken = ++renderJobTokenRef.current;

    setExporting(true);
    setMobileStage("generating");
    setProgress({
      current: 1,
      total: snapshotPages.length,
      label: snapshotPages[0]?.label || "第 1 页",
    });

    try {
      const rendered = await renderExportPages({
        zine,
        pages: snapshotPages,
        format: snapshotFormat,
        onProgress: (current, total, label) => {
          if (renderJobTokenRef.current === jobToken) {
            setProgress({ current, total, label });
          }
        },
      });
      if (renderJobTokenRef.current !== jobToken) return;

      let zipResult: GeneratedZipItem | null = null;
      if (rendered.length > 1 && snapshotMultiMode === "zip") {
        setProgress({
          current: rendered.length,
          total: rendered.length,
          label: "正在打包 ZIP 压缩包...",
        });
        zipResult = await packRenderedPagesToZip(zine, rendered);
        if (renderJobTokenRef.current !== jobToken) return;
      }

      // Swap cached object URLs only after new render succeeds
      revokeGeneratedUrls();
      const items: GeneratedPageItem[] = rendered.map((item) => {
        const previewUrl = URL.createObjectURL(item.blob);
        objectUrlsRef.current.push(previewUrl);
        return { ...item, previewUrl };
      });

      setGeneratedPages(items);
      setActivePreviewIdx(0);
      setGeneratedZip(zipResult);
      setRenderedFingerprint(snapshotFingerprint);
      setRenderedFormat(snapshotFormat);
      setMobileStage("result");
    } catch (err) {
      if (renderJobTokenRef.current !== jobToken) return;
      setErrorMsg(err instanceof Error ? err.message : "导出生成失败，请重试");
      setMobileStage("settings");
    } finally {
      if (renderJobTokenRef.current === jobToken) {
        setExporting(false);
        setProgress(null);
      }
    }
  };

  // Desktop export (preserved untouched in behavior)
  const handleDesktopExport = async () => {
    if (targetPages.length === 0 || exporting) return;
    setExporting(true);
    setDesktopGenMsg(null);
    setSaveFeedback(null);
    setErrorMsg(null);
    try {
      const res = await exportZinePages({
        zine,
        pages: targetPages,
        format,
        packZip: targetPages.length > 1 ? packZip : false,
        onProgress: (current, total, label) => setProgress({ current, total, label }),
      });
      setDesktopGenMsg(
        res.mode === "zip"
          ? `已生成包含 ${res.exportedCount} 页高清 ${format.toUpperCase()}（${spec.exportWidth}×${spec.exportHeight} px）的 ZIP 压缩包。`
          : `已生成 ${res.exportedCount} 页高清 ${format.toUpperCase()} 图片（${spec.exportWidth}×${spec.exportHeight} px）。`
      );
      setSaveFeedback({
        tone: "info",
        text: "已向浏览器发起下载，请查看浏览器下载列表（保存位置由浏览器下载设置决定）。",
      });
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
            ? "当前浏览器无法直接下载 ZIP，可逐页长按图片保存或使用系统分享。"
            : "当前浏览器无法直接下载，请长按上方图片保存或点「原图打开」。",
      });
      return;
    }

    if (inAppBrowser) {
      setSaveFeedback({
        tone: "warning",
        text:
          kind === "zip"
            ? "已发起 ZIP 下载请求，但应用内浏览器常会拦截下载；建议长按上方图片逐页保存或用系统浏览器打开。"
            : "已发起下载请求，但应用内浏览器常会拦截下载；推荐直接长按上方图片保存到相册。",
      });
      return;
    }

    setSaveFeedback({
      tone: "info",
      text:
        kind === "zip"
          ? `已向浏览器发起 ZIP 下载请求（尚未确认保存），请留意下载提示；若未开始下载可逐页长按保存。`
          : `已向浏览器发起下载请求（尚未确认写入相册），请留意浏览器下载提示；也可直接长按图片保存。`,
    });
  };

  const handleDownloadOrPackZip = async () => {
    if (generatedPages.length < 2 || packingZip) return;
    if (generatedZip) {
      handleDownloadFile(generatedZip.file, "zip");
      return;
    }
    setPackingZip(true);
    try {
      const zip = await packRenderedPagesToZip(zine, generatedPages);
      setGeneratedZip(zip);
      handleDownloadFile(zip.file, "zip");
    } catch (err) {
      setSaveFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "打包 ZIP 失败，请改用保存当前页。",
      });
    } finally {
      setPackingZip(false);
    }
  };

  const handleShareFiles = async (files: File[], title: string) => {
    if (!canShareFiles(files)) {
      setSaveFeedback({
        tone: "warning",
        text: "当前浏览器不支持系统文件分享，请长按图片保存或点击主按钮下载。",
      });
      return;
    }
    try {
      await navigator.share({ files, title });
      setSaveFeedback({
        tone: "info",
        text:
          files.length > 1
            ? `已打开系统分享面板（${files.length} 张），请在系统菜单选择「存储图像 / 存储到文件」。`
            : "已打开系统分享面板，请在系统菜单选择「存储图像 / 存储到文件」。",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setSaveFeedback({
          tone: "info",
          text: "已取消系统分享，可继续长按图片或点击主按钮保存。",
        });
        return;
      }
      setSaveFeedback({
        tone: "warning",
        text: "系统分享未能完成，请长按上方图片保存或尝试直接下载。",
      });
    }
  };

  const handleOpenImage = (item: GeneratedPageItem) => {
    const win = window.open(item.previewUrl, "_blank", "noopener");
    if (!win) {
      setSaveFeedback({
        tone: "warning",
        text: "浏览器拦截了新窗口弹出，请直接长按上方高清预览图保存。",
      });
      return;
    }
    setSaveFeedback({
      tone: "info",
      text: "已在新窗口打开高清原图，可在新页面长按图片保存。",
    });
  };

  const handleBackToSettings = () => {
    setSaveFeedback(null);
    setErrorMsg(null);
    setMobileStage("settings");
  };

  // =========================================================================
  // MOBILE 3-STAGE MODAL (<= 960px)
  // =========================================================================
  if (mobile) {
    const isMultiResult = generatedPages.length > 1;
    const zipPrimaryInResult = isMultiResult && mobileMultiMode === "zip";
    const progressPct =
      progress && progress.total > 0
        ? Math.min(100, Math.max(12, Math.round((progress.current / progress.total) * 100)))
        : 20;

    const headerTitle =
      mobileStage === "settings"
        ? "导出高清成品"
        : mobileStage === "generating"
          ? "正在生成成品"
          : isMultiResult
            ? zipPrimaryInResult && generatedZip
              ? "ZIP 已生成"
              : `已生成 ${generatedPages.length} 页成品`
            : "图片已生成";

    const headerSubtitle =
      mobileStage === "settings"
        ? `${spec.exportWidth} × ${spec.exportHeight} px`
        : mobileStage === "generating"
          ? `${format.toUpperCase()} · ${spec.exportWidth} × ${spec.exportHeight} px`
          : activePreview
            ? zipPrimaryInResult && generatedZip
              ? `ZIP · ${generatedPages.length} 页 ${renderedFormat.toUpperCase()} · ${formatBytes(generatedZip.blob.size)}`
              : `${renderedFormat.toUpperCase()} · ${activePreview.width} × ${activePreview.height} · ${formatBytes(activePreview.blob.size)}`
            : `${spec.exportWidth} × ${spec.exportHeight} px`;

    const shareActionHandler = () => {
      if (zipPrimaryInResult && generatedZip && canShareZip) {
        void handleShareFiles([generatedZip.file], generatedZip.filename);
      } else if (isMultiResult && canShareAllPages) {
        void handleShareFiles(
          generatedPages.map((item) => item.file),
          `${zine.name || "Mini Zine"} (${generatedPages.length} 页)`
        );
      } else if (activePreview && canShareSingle) {
        void handleShareFiles([activePreview.file], activePreview.filename);
      }
    };

    const showShareLink =
      (zipPrimaryInResult && canShareZip) ||
      (isMultiResult && canShareAllPages) ||
      canShareSingle;

    const shareLinkLabel =
      zipPrimaryInResult && canShareZip
        ? "分享 ZIP"
        : isMultiResult && canShareAllPages
          ? `系统分享(${generatedPages.length}张)`
          : "系统分享";

    return (
      <div className="modal-backdrop" onClick={() => !exporting && onClose()}>
        <div
          className={`modal-card export-modal export-modal-mobile stage-${mobileStage}`}
          data-stage={mobileStage}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Compact Stage Header */}
          <div className="modal-header export-mobile-header">
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="modal-title">{headerTitle}</h2>
              <p className="export-mobile-subtitle" data-testid="export-header-meta">
                {headerSubtitle}
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ flexShrink: 0 }}
              onClick={onClose}
              disabled={exporting}
              aria-label="关闭"
              title="关闭"
            >
              <X size={20} />
            </button>
          </div>

          {/* STAGE 1: SETTINGS */}
          {mobileStage === "settings" && (
            <>
              <div className="modal-body export-mobile-body" data-testid="export-stage-settings">
                <div className="export-section">
                  <div className="export-section-label">导出范围</div>
                  {pages.length === 1 ? (
                    <div className="export-single-scope-pill" data-testid="export-single-scope">
                      整本画册（1页）
                    </div>
                  ) : (
                    <div className="export-scope-group">
                      {currentPageId && (
                        <button
                          type="button"
                          aria-pressed={scope === "current"}
                          className={
                            scope === "current" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"
                          }
                          onClick={() => setScope("current")}
                        >
                          当前页面
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={scope === "selected"}
                        className={
                          scope === "selected" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"
                        }
                        onClick={() => setScope("selected")}
                      >
                        选定页面 ({selectedIds.length})
                      </button>
                      <button
                        type="button"
                        aria-pressed={scope === "edited"}
                        className={
                          scope === "edited" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"
                        }
                        onClick={() => setScope("edited")}
                      >
                        已制作页面 ({editedPages.length})
                      </button>
                      <button
                        type="button"
                        aria-pressed={scope === "all"}
                        className={
                          scope === "all" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"
                        }
                        onClick={() => setScope("all")}
                      >
                        整本画册 ({pages.length}页)
                      </button>
                    </div>
                  )}
                </div>

                {pages.length > 1 && scope === "selected" && (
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
                              color:
                                p.status === "edited" ? "var(--success-text)" : "var(--text-muted)",
                            }}
                          >
                            {p.status === "edited" ? "已编辑" : "空白"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {blankCountInTarget > 0 && (
                  <div className="alert-warning export-compact-alert">
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      包含 <strong>{blankCountInTarget}</strong> 个空白页（导出时将隐藏编辑辅助提示）。
                    </span>
                  </div>
                )}

                <div className="export-section">
                  <div className="export-section-label">图片格式</div>
                  <div className="export-format-group">
                    <button
                      type="button"
                      aria-pressed={format === "png"}
                      className={
                        format === "png" ? "btn btn-primary export-format-btn" : "btn btn-secondary export-format-btn"
                      }
                      onClick={() => setFormat("png")}
                    >
                      <span className="export-format-main">PNG</span>
                      <span className="export-format-sub">无损高清</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={format === "jpg"}
                      className={
                        format === "jpg" ? "btn btn-primary export-format-btn" : "btn btn-secondary export-format-btn"
                      }
                      onClick={() => setFormat("jpg")}
                    >
                      <span className="export-format-main">JPG</span>
                      <span className="export-format-sub">体积更小</span>
                    </button>
                  </div>
                </div>

                {targetPages.length > 1 && (
                  <div className="export-section">
                    <div className="export-section-label">多页保存方式</div>
                    <div className="export-multi-group">
                      <button
                        type="button"
                        aria-pressed={mobileMultiMode === "pages"}
                        className={`export-mode-card ${mobileMultiMode === "pages" ? "active" : ""}`}
                        onClick={() => setMobileMultiMode("pages")}
                      >
                        <span className="export-mode-card-title">
                          <Images size={14} style={{ flexShrink: 0 }} />
                          逐页预览保存（推荐）
                        </span>
                        <span className="export-mode-card-desc">
                          逐页查看高清成品、保存当前页，并支持一键下载 ZIP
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
                          直接打包为 ZIP
                        </span>
                        <span className="export-mode-card-desc">
                          合并为单个 ZIP 文件，同时保留逐页预览和单页保存
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {errorMsg && <div className="alert-danger">{errorMsg}</div>}
              </div>

              <div className="modal-footer export-mobile-footer">
                <button
                  type="button"
                  className="btn btn-primary export-mobile-primary-btn"
                  disabled={targetPages.length === 0}
                  onClick={handleMobileExport}
                >
                  {targetPages.length === 0
                    ? "请先选择导出页面"
                    : hasValidCache
                      ? targetPages.length > 1 && mobileMultiMode === "zip" && !generatedZip
                        ? `打包 ZIP（${targetPages.length} 页）`
                        : "查看已生成结果"
                      : targetPages.length > 1
                        ? mobileMultiMode === "zip"
                          ? `生成 ZIP 成品（${targetPages.length} 页）`
                          : `导出高清图片（${targetPages.length} 页）`
                        : "导出高清图片"}
                </button>
              </div>
            </>
          )}

          {/* STAGE 2: GENERATING */}
          {mobileStage === "generating" && (
            <>
              <div className="modal-body export-mobile-body export-generating-body" data-testid="export-stage-generating">
                <div className="export-generating-spinner" aria-hidden="true">
                  <Loader2 size={28} className="spin-icon" />
                </div>
                <div className="export-generating-title">
                  {progress && progress.total > 1
                    ? progress.label.includes("ZIP")
                      ? "正在打包 ZIP 压缩包..."
                      : `正在渲染第 ${progress.current} / ${progress.total} 页`
                    : "正在渲染高清图片..."}
                </div>
                <div className="export-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="export-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <p className="export-generating-desc">
                  使用原始高清照片重新渲染（{spec.exportWidth} × {spec.exportHeight} px），不会影响本地画册工程
                </p>
              </div>

              <div className="modal-footer export-mobile-footer">
                <button type="button" className="btn btn-primary export-mobile-primary-btn" disabled>
                  <Loader2 size={16} className="spin-icon" />
                  生成中...
                </button>
              </div>
            </>
          )}

          {/* STAGE 3: RESULT */}
          {mobileStage === "result" && activePreview && (
            <>
              <div className="modal-body export-mobile-body export-result-body" data-testid="export-stage-result">
                {isMultiResult && (
                  <div className="export-result-pager">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={activePreviewIdx <= 0}
                      onClick={() => setActivePreviewIdx((idx) => Math.max(0, idx - 1))}
                      aria-label="上一页"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <div className="export-result-page-pills">
                      {generatedPages.map((item, idx) => (
                        <button
                          key={item.pageId}
                          type="button"
                          className={`export-page-dot ${idx === activePreviewIdx ? "active" : ""}`}
                          onClick={() => setActivePreviewIdx(idx)}
                        >
                          P{item.pageIndex + 1}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={activePreviewIdx >= generatedPages.length - 1}
                      onClick={() =>
                        setActivePreviewIdx((idx) => Math.min(generatedPages.length - 1, idx + 1))
                      }
                      aria-label="下一页"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}

                <div className="export-preview-stage" data-testid="export-preview-card">
                  <img
                    src={activePreview.previewUrl}
                    alt={`导出成品 P${activePreview.pageIndex + 1} ${activePreview.label}`}
                    className="export-preview-img"
                  />
                </div>

                {/* Single concise guidance / feedback line (no duplicated status banners) */}
                {saveFeedback ? (
                  <div
                    className={`export-result-feedback tone-${saveFeedback.tone}`}
                    data-testid="export-save-status"
                  >
                    {saveFeedback.text}
                  </div>
                ) : (
                  <div className="export-result-hint" data-testid="export-save-hint">
                    {inAppBrowser
                      ? "长按上方图片可保存到相册（应用内浏览器可能限制直接下载）"
                      : "长按图片也可尝试保存"}
                  </div>
                )}
              </div>

              {/* Sticky bottom primary CTA (48px) + quiet secondary actions */}
              <div className="modal-footer export-mobile-footer">
                {zipPrimaryInResult ? (
                  <button
                    type="button"
                    className="btn btn-primary export-mobile-primary-btn"
                    disabled={packingZip}
                    onClick={handleDownloadOrPackZip}
                    data-testid="export-primary-save-btn"
                  >
                    <FileArchive size={17} />
                    {packingZip
                      ? "正在打包 ZIP..."
                      : `下载 ZIP（${generatedPages.length} 页）`}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary export-mobile-primary-btn"
                    onClick={() => handleDownloadFile(activePreview.file, "image")}
                    data-testid="export-primary-save-btn"
                  >
                    <Download size={17} />
                    {isMultiResult ? `保存当前页（P${activePreview.pageIndex + 1}）` : "保存图片"}
                  </button>
                )}

                <div className="export-secondary-actions">
                  {isMultiResult && !zipPrimaryInResult && (
                    <button
                      type="button"
                      className="export-text-action"
                      disabled={packingZip}
                      onClick={handleDownloadOrPackZip}
                    >
                      <FileArchive size={14} />
                      {packingZip ? "打包中..." : "下载 ZIP"}
                    </button>
                  )}
                  {isMultiResult && zipPrimaryInResult && (
                    <button
                      type="button"
                      className="export-text-action"
                      onClick={() => handleDownloadFile(activePreview.file, "image")}
                    >
                      <Download size={14} />
                      保存当前页
                    </button>
                  )}
                  {showShareLink && (
                    <button
                      type="button"
                      className="export-text-action"
                      onClick={shareActionHandler}
                    >
                      <Share2 size={14} />
                      {shareLinkLabel}
                    </button>
                  )}
                  {!showShareLink && (
                    <button
                      type="button"
                      className="export-text-action"
                      onClick={() => handleOpenImage(activePreview)}
                    >
                      <ExternalLink size={14} />
                      原图打开
                    </button>
                  )}
                  <button
                    type="button"
                    className="export-text-action"
                    onClick={handleBackToSettings}
                    data-testid="export-edit-settings-btn"
                  >
                    <SlidersHorizontal size={14} />
                    修改设置
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP MODAL (> 960px, preserved unchanged)
  // =========================================================================
  const desktopFeedbackClass =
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
            onClick={() => {
              clearCachedArtifacts();
              onClose();
            }}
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
          <div className="export-section">
            <div className="export-section-label">导出范围</div>
            <div className="export-scope-group">
              {currentPageId && (
                <button
                  type="button"
                  disabled={exporting}
                  className={scope === "current" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setScope("current")}
                >
                  当前页面
                </button>
              )}
              <button
                type="button"
                disabled={exporting}
                className={scope === "selected" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("selected")}
              >
                选定页面 ({selectedIds.length})
              </button>
              <button
                type="button"
                disabled={exporting}
                className={scope === "edited" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("edited")}
              >
                已制作页面 ({editedPages.length})
              </button>
              <button
                type="button"
                disabled={exporting}
                className={scope === "all" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                onClick={() => setScope("all")}
              >
                整本画册 ({pages.length}页)
              </button>
            </div>
          </div>

          {scope === "selected" && (
            <div className="export-page-grid">
              {pages.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={exporting}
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

          {blankCountInTarget > 0 && (
            <div className="alert-warning">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ minWidth: 0, wordBreak: "break-word" }}>
                当前选中范围包含 <strong>{blankCountInTarget}</strong> 个空白页（导出时将隐藏编辑辅助提示并按当前背景导出）。如需仅导出已制作页面，可切换上方范围。
              </span>
            </div>
          )}

          <div className="export-options-grid">
            <div className="export-section">
              <div className="export-section-label">图片格式</div>
              <div className="export-format-group">
                <button
                  type="button"
                  disabled={exporting}
                  className={format === "png" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setFormat("png")}
                >
                  PNG（无损高清）
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  className={format === "jpg" ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setFormat("jpg")}
                >
                  JPG（体积更小）
                </button>
              </div>
            </div>

            {targetPages.length > 1 && (
              <div className="export-section">
                <div className="export-section-label">多页下载方式</div>
                <button
                  type="button"
                  disabled={exporting}
                  className={packZip ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                  onClick={() => setPackZip((v) => !v)}
                  style={{ justifyContent: "flex-start" }}
                >
                  <FileArchive size={14} />
                  {packZip ? "打包为 ZIP 下载（推荐）" : "逐张分别下载"}
                </button>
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
              }}
            >
              正在渲染第 {progress.current} / {progress.total} 页（{progress.label}）...
            </div>
          )}

          {desktopGenMsg && (
            <div className="alert-success">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{desktopGenMsg}</span>
            </div>
          )}

          {saveFeedback && (
            <div className={desktopFeedbackClass}>
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{saveFeedback.text}</span>
            </div>
          )}

          {errorMsg && <div className="alert-danger">{errorMsg}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={exporting}>
            关闭
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={targetPages.length === 0 || exporting}
            onClick={handleDesktopExport}
          >
            <Download size={15} />
            {exporting ? "生成中..." : `导出 (${targetPages.length} 页)`}
          </button>
        </div>
      </div>
    </div>
  );
};
