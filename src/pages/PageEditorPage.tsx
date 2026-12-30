import { useMobile, usePinch } from "../features/editor/mobile";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  LayoutTemplate,
  Upload,
  Sparkles,
  Sticker,
  StickyNote,
  Type,
  Undo2,
  Redo2,
  Save,
  BookOpen,
  Download,
  Copy,
  FlipHorizontal2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Crop,
  Move,
  Layers,
  Image as ImageIcon,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  Check,
  AlertTriangle,
} from "lucide-react";
import { ASPECT_SPECS } from "../types/zine";
import type {
  AspectDimensions,
  AssetRecord,
  BackgroundConfig,
  BackgroundPreset,
  FullscreenStickerDraft,
  NormalStickerDraft,
  OverlayCoverage,
  PageTemplate,
  PhotoSlotLayer,
  PhotoTransform,
  StickerCategory,
  StickerLayer,
  StickerMeta,
  StickerPreferences,
  TextLayer,
  Zine,
  ZineLayer,
  ZinePage,
} from "../types/zine";
import {
  FONT_OPTIONS,
  getStickerMetaById,
  isFullscreenStickerId,
} from "../features/zine/assetsCatalog";
import { generateId, isSupportedImageFile } from "../features/zine/photoAssets";
import { analyzeTemplateSwitch, applyTemplateToPage } from "../features/zine/templates";
import { renderPageThumbnailDataUrl } from "../features/export/pageRenderer";
import { savePageAndTouchZine } from "../storage/db";
import {
  loadStickerPreferences,
  recordRecentInPreferences,
  saveStickerPreferences,
  STICKER_PREFS_STORAGE_KEY,
  toggleFavoriteInPreferences,
} from "../storage/stickerPreferences";
import { ZineCanvas } from "../features/editor/ZineCanvas";
import {
  clampPhotoTransform,
  computeMinCoverScale,
  DEFAULT_PHOTO_TRANSFORM,
  isLayerEffectivelyLocked,
} from "../features/editor/photoTransformMath";
import { Modal } from "../components/Modal";
import { TemplatesBar } from "../components/TemplatesBar";
import { PagesBar } from "../components/PagesBar";
import { StickerLibraryPanel } from "../components/StickerLibraryPanel";
import { FilterPanel } from "../components/FilterPanel";
import { loadLut } from "../features/filters/lutEngine";
import {
  describeBackground,
  normalizeHexColor,
  PaperPanel,
} from "../components/PaperPanel";
import type { PaperSwitchNotice } from "../components/PaperPanel";

type LeftToolTab = "template" | "photo" | "sticker" | "text" | "paper" | "filter";

function computeInitialNormalStickerSize(meta: StickerMeta, spec: AspectDimensions) {
  const baseTargetMax = Math.min(spec.logicalWidth, spec.logicalHeight) * 0.24;
  const naturalMax = Math.max(1, meta.width, meta.height);
  const targetMax =
    meta.format === "svg"
      ? baseTargetMax
      : Math.min(baseTargetMax, Math.max(116, Math.round(naturalMax * 1.35)));
  const scale = targetMax / naturalMax;
  return {
    width: Math.max(24, Math.round(meta.width * scale)),
    height: Math.max(24, Math.round(meta.height * scale)),
  };
}

function computeSwitchedNormalStickerBox(
  prev: NormalStickerDraft,
  meta: StickerMeta,
  spec: AspectDimensions
) {
  const cx = prev.x + prev.width / 2;
  const cy = prev.y + prev.height / 2;
  const targetArea = Math.max(24 * 24, prev.width * prev.height);
  const aspect = Math.max(0.08, meta.width / Math.max(1, meta.height));
  let width = Math.sqrt(targetArea * aspect);
  let height = Math.sqrt(targetArea / aspect);

  const maxW = spec.logicalWidth * 0.86;
  const maxH = spec.logicalHeight * 0.86;
  if (width > maxW || height > maxH) {
    const shrink = Math.min(maxW / width, maxH / height);
    width *= shrink;
    height *= shrink;
  }
  if (width < 24 || height < 24) {
    const grow = Math.max(24 / width, 24 / height);
    width *= grow;
    height *= grow;
  }

  const w = Math.round(width);
  const h = Math.round(height);
  return {
    width: w,
    height: h,
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
  };
}

/**
 * Locate the user's replaceable primary full-screen decorative sticker on the page:
 * - Never matches template-instantiated (`origin: "template"`) or V0.1.0 legacy (`origin: undefined`) overlays.
 * - Matches explicitly tagged `fullscreenRole: "primary"`.
 * - For V0.2.0 pages with exactly ONE untagged user full-screen sticker, treats it as replaceable primary.
 * - For historical pages with 2+ untagged user full-screen stickers, preserves all of them without auto-merging.
 */
function findPrimaryUserFullscreenSticker(layers: ZineLayer[]): StickerLayer | null {
  const explicit = layers.find(
    (l): l is StickerLayer =>
      l.type === "sticker" &&
      l.origin === "user" &&
      isFullscreenStickerId(l.stickerId) &&
      l.fullscreenRole === "primary"
  );
  if (explicit) return explicit;

  const untaggedUserFs = layers.filter(
    (l): l is StickerLayer =>
      l.type === "sticker" &&
      l.origin === "user" &&
      isFullscreenStickerId(l.stickerId) &&
      !l.fullscreenRole
  );
  if (untaggedUserFs.length === 1) {
    return untaggedUserFs[0];
  }
  return null;
}

interface PageEditorPageProps {
  zine: Zine;
  pages: ZinePage[];
  activePageId: string;
  assets: AssetRecord[];
  onSwitchPage: (pageId: string) => void;
  onAddPage: () => Promise<void>;
  onDuplicatePage: (pageId: string) => Promise<void>;
  onDeletePage: (pageId: string) => Promise<void>;
  onReorderPages: (fromIndex: number, toIndex: number) => Promise<void>;
  onPageUpdated: (page: ZinePage, zineUpdatedAt?: number) => void;
  onApplyBackgroundToAllPages?: (bg: BackgroundConfig) => Promise<void>;
  onDeleteAsset?: (assetId: string) => Promise<void>;
  onImportFiles: (files: File[]) => Promise<AssetRecord[]>;
  onOpenCameraForSlot: (pageId: string, slotId?: string) => void;
  onOpenPreview: (pageIndex: number) => void;
  onOpenExport: (pageId: string) => void;
  onSaveAndExit: () => void;
  notify: (type: "info" | "success" | "warning" | "error", text: string) => void;
}

export const PageEditorPage: React.FC<PageEditorPageProps> = ({
  zine,
  pages,
  activePageId,
  assets,
  onSwitchPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
  onPageUpdated,
  onApplyBackgroundToAllPages,
  onDeleteAsset,
  onImportFiles,
  onOpenCameraForSlot,
  onOpenPreview,
  onOpenExport,
  onSaveAndExit,
  notify,
}) => {
  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0],
    [pages, activePageId]
  );

  const spec = ASPECT_SPECS[zine.aspectRatio];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const [toolTab, setToolTab] = useState<LeftToolTab>(() => {
    const isBlank =
      (!activePage.templateId || activePage.templateId === "blank") &&
      activePage.layers.length === 0 &&
      !activePage.background.customizedByUser;
    return isBlank ? "template" : "photo";
  });
  const [stickerCat, setStickerCat] = useState<StickerCategory>("normal");
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [photoEditMode, setPhotoEditMode] = useState<"content" | "frame">("content");
  const [fineCropSlotId, setFineCropSlotId] = useState<string | null>(null);
  const cropInitialSnapshotRef = useRef<{
    slotId: string;
    page: ZinePage;
    transform: PhotoTransform;
  } | null>(null);
  const mobile = useMobile();
  const [sheet, setSheet] = useState<"tools" | "layers" | null>(null);
  const [mobileInspectorTab, setMobileInspectorTab] = useState<"props" | "layers">("props");
  const [showMobileGeometry, setShowMobileGeometry] = useState<boolean>(false);
  const [stickerSheetExpanded, setStickerSheetExpanded] = useState<boolean>(false);
  const [applyingFilterId, setApplyingFilterId] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const filterApplyTokenRef = useRef<number>(0);
  const [zoom, setZoom] = useState<number>(0.55);
  const [autoFit, setAutoFit] = useState<boolean>(true);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [explicitSaving, setExplicitSaving] = useState<boolean>(false);
  const [emptySlotPromptId, setEmptySlotPromptId] = useState<string | null>(null);
  const [pendingTemplateSwitch, setPendingTemplateSwitch] = useState<{
    template: PageTemplate;
    filledCount: number;
    overflowCount: number;
  } | null>(null);
  const [pendingDeletePage, setPendingDeletePage] = useState<ZinePage | null>(null);
  const [pageActionBusy, setPageActionBusy] = useState<boolean>(false);

  // Ephemeral UI-only sticker trial states (never persisted to IndexedDB or exported)
  const [normalDraft, setNormalDraft] = useState<NormalStickerDraft | null>(null);
  const [fullscreenDraft, setFullscreenDraft] = useState<FullscreenStickerDraft | null>(null);
  const normalDraftRef = useRef<NormalStickerDraft | null>(null);
  const fullscreenDraftRef = useRef<FullscreenStickerDraft | null>(null);
  normalDraftRef.current = normalDraft;
  fullscreenDraftRef.current = fullscreenDraft;
  const draftTokenCounterRef = useRef<number>(0);

  const [pendingDraftGuard, setPendingDraftGuard] = useState<{
    actionLabel: string;
    run: () => void | Promise<void>;
  } | null>(null);

  // Non-silent feedback banner when switching between Solid Color and Paper Material (V0.4.1)
  const [paperSwitchNotice, setPaperSwitchNotice] = useState<PaperSwitchNotice | null>(null);
  const paperNoticeTimerRef = useRef<number | null>(null);
  const paperNoticeIdRef = useRef<number>(0);
  const lastColorPickerCommitRef = useRef<number>(0);

  const clearPaperSwitchNotice = useCallback(() => {
    if (paperNoticeTimerRef.current !== null) {
      window.clearTimeout(paperNoticeTimerRef.current);
      paperNoticeTimerRef.current = null;
    }
    setPaperSwitchNotice(null);
  }, []);

  const showPaperSwitchNotice = useCallback((message: string, undoLabel: string) => {
    if (paperNoticeTimerRef.current !== null) {
      window.clearTimeout(paperNoticeTimerRef.current);
    }
    const id = ++paperNoticeIdRef.current;
    setPaperSwitchNotice({ id, message, undoLabel });
    paperNoticeTimerRef.current = window.setTimeout(() => {
      setPaperSwitchNotice((cur) => (cur?.id === id ? null : cur));
      paperNoticeTimerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (paperNoticeTimerRef.current !== null) {
        window.clearTimeout(paperNoticeTimerRef.current);
      }
    };
  }, []);

  // Global browser-persistent sticker preferences (favorites + recent formal uses, shared across zines, never in Undo history)
  const [stickerPrefs, setStickerPrefs] = useState<StickerPreferences>(() =>
    loadStickerPreferences()
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STICKER_PREFS_STORAGE_KEY) {
        setStickerPrefs(loadStickerPreferences());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggleFavoriteSticker = useCallback((stickerId: string) => {
    setStickerPrefs((prev) => {
      const next = toggleFavoriteInPreferences(prev, stickerId);
      saveStickerPreferences(next);
      return next;
    });
  }, []);

  const recordStickerFormalUse = useCallback((stickerId: string) => {
    setStickerPrefs((prev) => {
      const next = recordRecentInPreferences(prev, stickerId);
      saveStickerPreferences(next);
      return next;
    });
  }, []);

  // Per-session Undo/Redo history for the currently open page
  const [past, setPast] = useState<ZinePage[]>([]);
  const [future, setFuture] = useState<ZinePage[]>([]);
  const pastRef = useRef<ZinePage[]>([]);
  const futureRef = useRef<ZinePage[]>([]);
  const pageRef = useRef<ZinePage>(activePage);
  pageRef.current = activePage;

  const autosaveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const pageRevisionRef = useRef<number>(0);

  // Reset history & selection when switching page
  useEffect(() => {
    pageRevisionRef.current += 1;
    pastRef.current = [];
    futureRef.current = [];
    setPast([]);
    setFuture([]);
    setSelectedLayerId(null);
    setPhotoEditMode("content");
    setFineCropSlotId(null);
    cropInitialSnapshotRef.current = null;
    setNormalDraft(null);
    setFullscreenDraft(null);
    normalDraftRef.current = null;
    fullscreenDraftRef.current = null;
    clearPaperSwitchNotice();
    dirtyRef.current = false;
    // State 1 guidance: opening a fresh blank page defaults smoothly to Templates panel
    const cur = pageRef.current;
    const isBlankUnedited =
      (!cur.templateId || cur.templateId === "blank") &&
      cur.layers.length === 0 &&
      !cur.background.customizedByUser;
    if (isBlankUnedited) {
      setToolTab("template");
    }
  }, [activePageId, clearPaperSwitchNotice]);

  useEffect(() => { setSheet(null); setAutoFit(true); }, [mobile]);
  useEffect(() => {
    if (sheet !== "tools" || toolTab !== "sticker") {
      setStickerSheetExpanded(false);
    }
  }, [sheet, toolTab]);
  useEffect(() => {
    setShowMobileGeometry(false);
  }, [selectedLayerId]);
  useEffect(() => {
    if (sheet === "layers" && mobileInspectorTab === "props" && selectedLayerId) {
      document.querySelector(".editor aside textarea")?.scrollIntoView({block:"center"});
    }
  }, [sheet, mobileInspectorTab, selectedLayerId]);
  const trying = Boolean(normalDraft || fullscreenDraft);
  useEffect(() => { if (trying) setSheet(null); }, [trying]);

  // Fit canvas to viewport automatically (only when autoFit is enabled; never resets manual zoom on tab switches)
  const recomputeFitZoom = useCallback(() => {
    const el = canvasHostRef.current;
    if (!el) return;
    const padW = mobile ? 44 : 96;
    const padH = mobile ? 44 : 96;
    const availW = Math.max(mobile ? 36 : 240, el.clientWidth - padW);
    const availH = Math.max(mobile ? 36 : 240, el.clientHeight - padH);
    const fit = Math.min(availW / spec.logicalWidth, availH / spec.logicalHeight, 1.0);
    setZoom(Math.max(mobile ? 0.04 : 0.2, Math.round(fit * 100) / 100));
  }, [mobile, spec.logicalWidth, spec.logicalHeight]);

  useEffect(() => {
    if (!autoFit) return;
    recomputeFitZoom();
    const onResize = () => recomputeFitZoom();
    window.addEventListener("resize", onResize);
    const host = canvasHostRef.current;
    let observer: ResizeObserver | null = null;
    if (host && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => recomputeFitZoom());
      observer.observe(host);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [autoFit, recomputeFitZoom]);

  const persistPageDraft = useCallback(
    async (pageToSave: ZinePage, updateThumb = false): Promise<boolean> => {
      const saveRevision = pageRevisionRef.current;
      setSaveState("saving");
      try {
        const now = Date.now();
        let finalPage: ZinePage = {
          ...pageToSave,
          status: "edited",
          updatedAt: now,
        };
        if (updateThumb) {
          const thumb = await renderPageThumbnailDataUrl(finalPage, zine.aspectRatio);
          finalPage = { ...finalPage, thumbnailDataUrl: thumb };
        }
        await savePageAndTouchZine(finalPage, zine.id, now);
        // Never overwrite newer in-memory edits if user kept editing while IndexedDB write was in flight
        if (pageRevisionRef.current === saveRevision) {
          onPageUpdated(finalPage, now);
          dirtyRef.current = false;
          setSaveState("saved");
        }
        return true;
      } catch (err) {
        if (pageRevisionRef.current === saveRevision) {
          setSaveState("error");
        }
        notify("error", err instanceof Error ? err.message : "自动保存失败，请检查存储空间");
        return false;
      }
    },
    [zine.id, zine.aspectRatio, onPageUpdated, notify]
  );

  const scheduleAutosave = useCallback(
    (nextPage: ZinePage) => {
      dirtyRef.current = true;
      setSaveState("saving");
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = window.setTimeout(() => {
        autosaveTimerRef.current = null;
        persistPageDraft(nextPage, false);
      }, 450);
    },
    [persistPageDraft]
  );

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  const applyPageChange = useCallback(
    (updater: (cur: ZinePage) => ZinePage, commitHistory = true) => {
      pageRevisionRef.current += 1;
      const current = pageRef.current;
      const next = {
        ...updater(current),
        status: "edited" as const,
        updatedAt: Date.now(),
      };
      if (commitHistory) {
        const nextPast = [...pastRef.current.slice(-39), structuredClone(current)];
        pastRef.current = nextPast;
        futureRef.current = [];
        setPast(nextPast);
        setFuture([]);
      }
      pageRef.current = next;
      onPageUpdated(next);
      scheduleAutosave(next);
    },
    [onPageUpdated, scheduleAutosave]
  );

  const handleUndo = useCallback(() => {
    const curPast = pastRef.current;
    if (curPast.length === 0) return;
    pageRevisionRef.current += 1;
    const prev = curPast[curPast.length - 1];
    const nextPast = curPast.slice(0, -1);
    const nextFuture = [structuredClone(pageRef.current), ...futureRef.current];
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    setPast(nextPast);
    setFuture(nextFuture);
    clearPaperSwitchNotice();
    pageRef.current = prev;
    onPageUpdated(prev);
    scheduleAutosave(prev);
  }, [onPageUpdated, scheduleAutosave, clearPaperSwitchNotice]);

  const handleRedo = useCallback(() => {
    const curFuture = futureRef.current;
    if (curFuture.length === 0) return;
    pageRevisionRef.current += 1;
    const next = curFuture[0];
    const nextFuture = curFuture.slice(1);
    const nextPast = [...pastRef.current, structuredClone(pageRef.current)];
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    setFuture(nextFuture);
    setPast(nextPast);
    clearPaperSwitchNotice();
    pageRef.current = next;
    onPageUpdated(next);
    scheduleAutosave(next);
  }, [onPageUpdated, scheduleAutosave, clearPaperSwitchNotice]);

  // Unified Paper & Template Color handlers (share the exact same underlying page.background config)
  const handleSelectSolidColor = useCallback(
    (rawHex: string, source: "swatch" | "picker") => {
      const nextHex = normalizeHexColor(rawHex);
      const curBg = pageRef.current.background;
      if (curBg.type === "solid" && normalizeHexColor(curBg.color) === nextHex) {
        return;
      }

      const wasNonSolid = curBg.type !== "solid";
      const prevInfo = wasNonSolid ? describeBackground(curBg) : null;
      const now = Date.now();
      const shouldCommitHistory =
        source === "swatch" || wasNonSolid || now - lastColorPickerCommitRef.current > 600;
      if (source === "picker" && shouldCommitHistory) {
        lastColorPickerCommitRef.current = now;
      }

      applyPageChange(
        (cur) => ({
          ...cur,
          background: {
            ...cur.background,
            type: "solid",
            color: nextHex,
            patternId: undefined,
            textureUrl: undefined,
            customizedByUser: true,
          },
        }),
        shouldCommitHistory
      );

      if (prevInfo) {
        showPaperSwitchNotice(
          `已从「${prevInfo.name}」切换为纯色 ${nextHex}`,
          "恢复材质"
        );
      } else {
        clearPaperSwitchNotice();
      }
    },
    [applyPageChange, showPaperSwitchNotice, clearPaperSwitchNotice]
  );

  const handleSelectPaperTexture = useCallback(
    (tex: BackgroundPreset) => {
      const curBg = pageRef.current.background;
      if (curBg.type === "texture" && curBg.textureUrl === tex.textureUrl) {
        return;
      }
      const wasSolid = curBg.type === "solid";
      const prevHex = normalizeHexColor(curBg.color);

      applyPageChange((cur) => ({
        ...cur,
        background: {
          ...cur.background,
          type: "texture",
          color: tex.color,
          patternId: undefined,
          textureUrl: tex.textureUrl,
          customizedByUser: true,
        },
      }));

      if (wasSolid) {
        showPaperSwitchNotice(
          `已切换为材质「${tex.name}」（原纯色 ${prevHex}）`,
          "恢复纯色"
        );
      } else {
        clearPaperSwitchNotice();
      }
    },
    [applyPageChange, showPaperSwitchNotice, clearPaperSwitchNotice]
  );

  const handleSelectPaperPattern = useCallback(
    (preset: BackgroundPreset) => {
      const curBg = pageRef.current.background;
      if (curBg.type === preset.type && curBg.patternId === preset.patternId) {
        return;
      }
      const wasSolid = curBg.type === "solid";
      const prevHex = normalizeHexColor(curBg.color);

      applyPageChange((cur) => ({
        ...cur,
        background: {
          ...cur.background,
          type: preset.type,
          color: preset.color,
          patternId: preset.patternId,
          textureUrl: undefined,
          customizedByUser: true,
        },
      }));

      if (wasSolid) {
        showPaperSwitchNotice(
          `已切换为「${preset.name}」（原纯色 ${prevHex}）`,
          "恢复纯色"
        );
      } else {
        clearPaperSwitchNotice();
      }
    },
    [applyPageChange, showPaperSwitchNotice, clearPaperSwitchNotice]
  );

  const handleResetTemplateBackground = useCallback(() => {
    clearPaperSwitchNotice();
    applyPageChange((cur) => ({
      ...cur,
      background: {
        ...cur.background,
        type: cur.background.defaultTextureUrl
          ? "texture"
          : cur.background.defaultPatternId
            ? "paper"
            : "solid",
        color: cur.background.defaultColor,
        patternId: cur.background.defaultPatternId,
        textureUrl: cur.background.defaultTextureUrl,
        customizedByUser: false,
      },
    }));
  }, [applyPageChange, clearPaperSwitchNotice]);

  const selectedLayer = useMemo(
    () => activePage.layers.find((l) => l.id === selectedLayerId) ?? null,
    [activePage.layers, selectedLayerId]
  );

  const handleUpdateLayer = useCallback(
    (layerId: string, patch: Partial<ZineLayer>, commitHistory = true) => {
      applyPageChange(
        (cur) => ({
          ...cur,
          layers: cur.layers.map((l) =>
            l.id === layerId
              ? ({ ...l, ...patch, modifiedByUser: true } as ZineLayer)
              : l
          ),
        }),
        commitHistory
      );
    },
    [applyPageChange]
  );

  const pinchSlot = mobile && selectedLayer?.type === "photoSlot" &&
    (fineCropSlotId || photoEditMode === "content" || isLayerEffectivelyLocked(selectedLayer))
    ? selectedLayer : null;
  const pinchAsset = pinchSlot && assets.find(asset => asset.id === pinchSlot.assetId);
  const pinchPreview = usePinch(canvasHostRef, mobile, zoom, setZoom, setAutoFit,
    pinchSlot && pinchAsset ? {
      slot: pinchSlot,
      asset: pinchAsset,
      cropping: Boolean(fineCropSlotId),
      commit: photoTransform => handleUpdateLayer(pinchSlot.id, { photoTransform }, !fineCropSlotId),
    } : null);
  const canvasPage = pinchPreview ? {
    ...activePage,
    layers: activePage.layers.map(layer => layer.id === pinchPreview.id ? pinchPreview : layer),
  } : activePage;

  const handleDeleteLayerById = useCallback(
    (layerId: string, viaKeyboard = false) => {
      const target = pageRef.current.layers.find((l) => l.id === layerId);
      if (!target) return;
      if (isLayerEffectivelyLocked(target)) {
        if (viaKeyboard) {
          notify("warning", "已锁定的图层不可通过快捷键删除，请先在图层面板解锁");
        } else {
          notify("warning", "该图层已锁定，请先解锁后再删除");
        }
        return;
      }
      if (target.type === "photoSlot" && target.assetId) {
        applyPageChange((cur) => ({
          ...cur,
          layers: cur.layers.map((l) =>
            l.id === target.id && l.type === "photoSlot"
              ? { ...l, assetId: undefined, filterId: "original", photoTransform: undefined }
              : l
          ),
        }));
        return;
      }
      applyPageChange((cur) => ({
        ...cur,
        layers: cur.layers.filter((l) => l.id !== layerId),
      }));
      if (selectedLayerId === layerId) {
        setSelectedLayerId(null);
      }
    },
    [selectedLayerId, applyPageChange, notify]
  );

  const handleDeleteSelected = useCallback(
    (viaKeyboard = false) => {
      if (!selectedLayerId) return;
      handleDeleteLayerById(selectedLayerId, viaKeyboard);
    },
    [selectedLayerId, handleDeleteLayerById]
  );

  const handleToggleFlipX = useCallback(
    (layerId: string) => {
      const target = pageRef.current.layers.find((l) => l.id === layerId);
      if (!target || target.type !== "sticker" || isLayerEffectivelyLocked(target)) return;
      handleUpdateLayer(layerId, { flipX: !target.flipX } as Partial<StickerLayer>, true);
    },
    [handleUpdateLayer]
  );

  const handleToggleLock = useCallback(
    (layerId: string) => {
      const target = pageRef.current.layers.find((l) => l.id === layerId);
      if (!target) return;
      const currentlyLocked = isLayerEffectivelyLocked(target);
      handleUpdateLayer(layerId, { locked: !currentlyLocked }, true);
    },
    [handleUpdateLayer]
  );

  const handleEnterFineCrop = useCallback((slotId: string) => {
    const slot = pageRef.current.layers.find(
      (l): l is PhotoSlotLayer => l.id === slotId && l.type === "photoSlot" && Boolean(l.assetId)
    );
    if (!slot) return;
    cropInitialSnapshotRef.current = {
      slotId,
      page: structuredClone(pageRef.current),
      transform: structuredClone(slot.photoTransform ?? DEFAULT_PHOTO_TRANSFORM),
    };
    setSelectedLayerId(slotId);
    setPhotoEditMode("content");
    setFineCropSlotId(slotId);
  }, []);

  const handleCancelFineCrop = useCallback(() => {
    const snap = cropInitialSnapshotRef.current;
    if (snap) {
      applyPageChange(
        (cur) => ({
          ...cur,
          layers: cur.layers.map((l) =>
            l.id === snap.slotId && l.type === "photoSlot"
              ? { ...l, photoTransform: structuredClone(snap.transform) }
              : l
          ),
        }),
        false
      );
    }
    cropInitialSnapshotRef.current = null;
    setFineCropSlotId(null);
  }, [applyPageChange]);

  const handleResetFineCrop = useCallback(() => {
    const targetId = fineCropSlotId ?? (selectedLayer?.type === "photoSlot" ? selectedLayer.id : null);
    if (!targetId) return;
    handleUpdateLayer(
      targetId,
      { photoTransform: { ...DEFAULT_PHOTO_TRANSFORM } },
      !fineCropSlotId
    );
  }, [fineCropSlotId, selectedLayer, handleUpdateLayer]);

  const handleCommitFineCrop = useCallback(() => {
    const snap = cropInitialSnapshotRef.current;
    if (snap) {
      const curSlot = pageRef.current.layers.find(
        (l): l is PhotoSlotLayer => l.id === snap.slotId && l.type === "photoSlot"
      );
      const curTf = curSlot?.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
      const changed =
        curTf.offsetX !== snap.transform.offsetX ||
        curTf.offsetY !== snap.transform.offsetY ||
        curTf.scale !== snap.transform.scale ||
        curTf.rotation !== snap.transform.rotation;
      if (changed) {
        const nextPast = [...pastRef.current.slice(-39), snap.page];
        pastRef.current = nextPast;
        futureRef.current = [];
        setPast(nextPast);
        setFuture([]);
        scheduleAutosave(pageRef.current);
      }
    }
    cropInitialSnapshotRef.current = null;
    setFineCropSlotId(null);
  }, [scheduleAutosave]);

  const updateClampedPhotoTransform = useCallback(
    (slot: PhotoSlotLayer, patch: Partial<PhotoTransform>, commitHistory = false) => {
      const asset = assets.find((a) => a.id === slot.assetId);
      const curTf = slot.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
      const nextRaw: PhotoTransform = { ...curTf, ...patch };
      const nextTf = asset
        ? clampPhotoTransform(nextRaw, asset.width, asset.height, slot.width, slot.height)
        : nextRaw;
      handleUpdateLayer(slot.id, { photoTransform: nextTf }, commitHistory);
    },
    [assets, handleUpdateLayer]
  );

  const handleSelectNormalSticker = useCallback(
    (meta: StickerMeta) => {
      // Clear any unconfirmed fullscreen preview only if user explicitly starts a normal sticker trial?
      // Keeping fullscreen preview independent unless user cancels/confirms avoids surprising loss,
      // while normal draft immediately takes focus on canvas.
      const nextToken = ++draftTokenCounterRef.current;
      setSelectedLayerId(null);
      setNormalDraft((prev) => {
        if (prev) {
          const box = computeSwitchedNormalStickerBox(prev, meta, spec);
          const next: NormalStickerDraft = {
            draftToken: nextToken,
            stickerId: meta.id,
            name: meta.name,
            assetUrl: meta.file,
            format: meta.format,
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            rotation: prev.rotation,
            opacity: prev.opacity,
            flipX: prev.flipX,
          };
          normalDraftRef.current = next;
          return next;
        }
        const { width, height } = computeInitialNormalStickerSize(meta, spec);
        const next: NormalStickerDraft = {
          draftToken: nextToken,
          stickerId: meta.id,
          name: meta.name,
          assetUrl: meta.file,
          format: meta.format,
          x: Math.round((spec.logicalWidth - width) / 2),
          y: Math.round((spec.logicalHeight - height) / 2),
          width,
          height,
          rotation: 0,
          opacity: 1,
          flipX: false,
        };
        normalDraftRef.current = next;
        return next;
      });
    },
    [spec]
  );

  const handleUpdateNormalDraft = useCallback((patch: Partial<NormalStickerDraft>) => {
    setNormalDraft((prev) => {
      if (!prev) return null;
      const next = { ...prev, ...patch };
      normalDraftRef.current = next;
      return next;
    });
  }, []);

  const handleConfirmNormalDraft = useCallback(() => {
    const draft = normalDraftRef.current;
    if (!draft) return;
    normalDraftRef.current = null;
    setNormalDraft(null);

    const current = pageRef.current;
    const maxZ = current.layers.reduce((m, l) => Math.max(m, l.zIndex), 20);
    const newId = generateId("lyr");
    const newSticker: StickerLayer = {
      id: newId,
      type: "sticker",
      name: draft.name,
      stickerId: draft.stickerId,
      assetUrl: draft.assetUrl,
      format: draft.format,
      x: draft.x,
      y: draft.y,
      width: draft.width,
      height: draft.height,
      rotation: draft.rotation,
      opacity: draft.opacity,
      flipX: draft.flipX,
      zIndex: maxZ + 1,
      locked: false,
      origin: "user",
      modifiedByUser: true,
    };
    applyPageChange((cur) => ({
      ...cur,
      layers: [...cur.layers, newSticker],
    }));
    recordStickerFormalUse(draft.stickerId);
    setSelectedLayerId(newId);
  }, [applyPageChange, recordStickerFormalUse]);

  const handleCancelNormalDraft = useCallback(() => {
    normalDraftRef.current = null;
    setNormalDraft(null);
  }, []);

  const primaryUserFullscreenLayer = useMemo(
    () => findPrimaryUserFullscreenSticker(activePage.layers),
    [activePage.layers]
  );

  const handleSelectFullscreenSticker = useCallback(
    (meta: StickerMeta | null, mode: "replace" | "stack" = "replace") => {
      const primary = findPrimaryUserFullscreenSticker(pageRef.current.layers);

      if (meta === null) {
        // User selected "无"
        if (!primary) {
          fullscreenDraftRef.current = null;
          setFullscreenDraft(null);
          return;
        }
        const next: FullscreenStickerDraft = {
          mode: "remove",
          sticker: null,
          targetLayerId: primary.id,
          coverage: primary.overlayCoverage === "photos" ? "photos" : "page",
        };
        fullscreenDraftRef.current = next;
        setFullscreenDraft(next);
        setSelectedLayerId(null);
        return;
      }

      const effectiveMode: "replace" | "stack" = mode === "stack" && primary ? "stack" : "replace";
      const prevDraft = fullscreenDraftRef.current;
      const inheritedCoverage: OverlayCoverage =
        effectiveMode === "stack"
          ? prevDraft?.mode === "stack"
            ? prevDraft.coverage
            : "page"
          : prevDraft && prevDraft.mode !== "remove"
            ? prevDraft.coverage
            : primary?.overlayCoverage === "photos"
              ? "photos"
              : "page";
      const next: FullscreenStickerDraft = {
        mode: effectiveMode,
        sticker: meta,
        targetLayerId: effectiveMode === "replace" ? (primary?.id ?? null) : null,
        coverage: inheritedCoverage,
      };
      fullscreenDraftRef.current = next;
      setFullscreenDraft(next);
      setSelectedLayerId(null);
    },
    []
  );

  const handleChangeFullscreenDraftCoverage = useCallback((coverage: OverlayCoverage) => {
    setFullscreenDraft((prev) => {
      if (!prev) return null;
      const next: FullscreenStickerDraft = { ...prev, coverage };
      fullscreenDraftRef.current = next;
      return next;
    });
  }, []);

  const handleChangeLayerCoverage = useCallback(
    (layerId: string, coverage: OverlayCoverage) => {
      const target = pageRef.current.layers.find((l) => l.id === layerId);
      if (!target || target.type !== "sticker" || !isFullscreenStickerId(target.stickerId)) {
        return;
      }
      if (isLayerEffectivelyLocked(target)) {
        notify("warning", "该装饰图层已锁定，请先解锁后再调整覆盖范围");
        return;
      }
      const curCoverage: OverlayCoverage = target.overlayCoverage === "photos" ? "photos" : "page";
      if (curCoverage === coverage) return;
      handleUpdateLayer(layerId, { overlayCoverage: coverage } as Partial<StickerLayer>, true);
    },
    [handleUpdateLayer, notify]
  );

  const commitFullscreenDraftWithMode = useCallback(
    (overrideMode?: "stack") => {
      const draft = fullscreenDraftRef.current;
      if (!draft) return;
      fullscreenDraftRef.current = null;
      setFullscreenDraft(null);

      const mode = overrideMode ?? draft.mode;

      if (mode === "remove") {
        if (!draft.targetLayerId) return;
        applyPageChange((cur) => ({
          ...cur,
          layers: cur.layers.filter((l) => l.id !== draft.targetLayerId),
        }));
        if (selectedLayerId === draft.targetLayerId) {
          setSelectedLayerId(null);
        }
        return;
      }

      if (!draft.sticker) return;
      const meta = draft.sticker;
      const current = pageRef.current;

      if (mode === "replace" && draft.targetLayerId) {
        const targetExists = current.layers.some((l) => l.id === draft.targetLayerId);
        if (targetExists) {
          applyPageChange((cur) => ({
            ...cur,
            layers: cur.layers.map((l) =>
              l.id === draft.targetLayerId && l.type === "sticker"
                ? ({
                    ...l,
                    name: meta.name,
                    stickerId: meta.id,
                    assetUrl: meta.file,
                    format: meta.format,
                    fullscreenRole: "primary",
                    overlayCoverage: draft.coverage,
                    modifiedByUser: true,
                  } as StickerLayer)
                : l
            ),
          }));
          recordStickerFormalUse(meta.id);
          setSelectedLayerId(draft.targetLayerId);
          return;
        }
      }

      const maxZ = current.layers.reduce((m, l) => Math.max(m, l.zIndex), 20);
      const newId = generateId("lyr");
      const newLayer: StickerLayer = {
        id: newId,
        type: "sticker",
        name: meta.name,
        stickerId: meta.id,
        assetUrl: meta.file,
        format: meta.format,
        x: 0,
        y: 0,
        width: spec.logicalWidth,
        height: spec.logicalHeight,
        rotation: 0,
        opacity: 0.92,
        zIndex: maxZ + 1,
        locked: false,
        origin: "user",
        modifiedByUser: true,
        fullscreenRole: mode === "stack" ? "extra" : "primary",
        overlayCoverage: draft.coverage,
      };
      applyPageChange((cur) => ({
        ...cur,
        layers: [...cur.layers, newLayer],
      }));
      recordStickerFormalUse(meta.id);
      setSelectedLayerId(newId);
    },
    [applyPageChange, recordStickerFormalUse, selectedLayerId, spec.logicalWidth, spec.logicalHeight]
  );

  const handleConfirmFullscreenDraft = useCallback(
    () => commitFullscreenDraftWithMode(),
    [commitFullscreenDraftWithMode]
  );

  const handleStackFullscreenDraft = useCallback(
    () => commitFullscreenDraftWithMode("stack"),
    [commitFullscreenDraftWithMode]
  );

  const handleCancelFullscreenDraft = useCallback(() => {
    fullscreenDraftRef.current = null;
    setFullscreenDraft(null);
  }, []);

  const handleDropStickerOnCanvas = useCallback(
    (stickerId: string, logicalX: number, logicalY: number) => {
      const meta = getStickerMetaById(stickerId);
      if (!meta) return;

      // Clear active normal draft so the newly dropped formal sticker becomes immediately selected
      if (normalDraftRef.current) {
        normalDraftRef.current = null;
        setNormalDraft(null);
      }

      if (meta.category === "fullscreen") {
        handleSelectFullscreenSticker(meta, "replace");
        return;
      }

      const { width, height } = computeInitialNormalStickerSize(meta, spec);
      const x = Math.max(
        -Math.round(width * 0.4),
        Math.min(Math.round(spec.logicalWidth - width * 0.6), Math.round(logicalX - width / 2))
      );
      const y = Math.max(
        -Math.round(height * 0.4),
        Math.min(Math.round(spec.logicalHeight - height * 0.6), Math.round(logicalY - height / 2))
      );
      const current = pageRef.current;
      const maxZ = current.layers.reduce((m, l) => Math.max(m, l.zIndex), 20);
      const newId = generateId("lyr");
      const newSticker: StickerLayer = {
        id: newId,
        type: "sticker",
        name: meta.name,
        stickerId: meta.id,
        assetUrl: meta.file,
        format: meta.format,
        x,
        y,
        width,
        height,
        rotation: 0,
        opacity: 1,
        flipX: false,
        zIndex: maxZ + 1,
        locked: false,
        origin: "user",
        modifiedByUser: true,
      };
      applyPageChange((cur) => ({
        ...cur,
        layers: [...cur.layers, newSticker],
      }));
      recordStickerFormalUse(meta.id);
      setSelectedLayerId(newId);
    },
    [spec, applyPageChange, recordStickerFormalUse, handleSelectFullscreenSticker]
  );

  const runWithDraftGuard = useCallback(
    (actionLabel: string, run: () => void | Promise<void>) => {
      if (normalDraftRef.current || fullscreenDraftRef.current) {
        setPendingDraftGuard({ actionLabel, run });
        return;
      }
      void run();
    },
    []
  );

  // Keyboard shortcuts (safe when typing in inputs/textareas; never deletes locked objects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const isEditingInput =
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable);

      if (isEditingInput) return;

      if (fineCropSlotId) {
        if (e.key === "Escape") {
          e.preventDefault();
          handleCancelFineCrop();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          handleCommitFineCrop();
          return;
        }
      }

      if (normalDraftRef.current) {
        if (e.key === "Enter") {
          e.preventDefault();
          handleConfirmNormalDraft();
          return;
        }
        if (e.key === "Escape" || e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          handleCancelNormalDraft();
          return;
        }
      }

      if (fullscreenDraftRef.current) {
        if (e.key === "Enter") {
          e.preventDefault();
          handleConfirmFullscreenDraft();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          handleCancelFullscreenDraft();
          return;
        }
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedLayerId && !fineCropSlotId) {
          e.preventDefault();
          handleDeleteSelected(true);
        }
        return;
      }
      if (e.key === "Escape") {
        setSelectedLayerId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    selectedLayerId,
    fineCropSlotId,
    handleCancelFineCrop,
    handleCommitFineCrop,
    handleConfirmNormalDraft,
    handleCancelNormalDraft,
    handleConfirmFullscreenDraft,
    handleCancelFullscreenDraft,
  ]);

  const flushBeforeNavigate = async (nextAction: () => void | Promise<void>) => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setExplicitSaving(true);
    try {
      if (dirtyRef.current || activePage.status === "edited" || !activePage.thumbnailDataUrl) {
        const ok = await persistPageDraft(pageRef.current, true);
        if (!ok) return;
      }
      await nextAction();
    } finally {
      setExplicitSaving(false);
    }
  };

  const commitTemplateSwitch = useCallback(
    (tpl: PageTemplate) => {
      pageRevisionRef.current += 1;
      const current = pageRef.current;
      const { nextPage, overflowAssetIds } = applyTemplateToPage(current, tpl);
      const nextPast = [...pastRef.current.slice(-39), structuredClone(current)];
      pastRef.current = nextPast;
      futureRef.current = [];
      setPast(nextPast);
      setFuture([]);
      setSelectedLayerId(null);
      setPhotoEditMode("content");
      setFineCropSlotId(null);
      cropInitialSnapshotRef.current = null;
      clearPaperSwitchNotice();
      onPageUpdated(nextPage);
      pageRef.current = nextPage;
      scheduleAutosave(nextPage);

      if (overflowAssetIds.length > 0) {
        notify(
          "warning",
          `已切换至「${tpl.templateName}」，多出的 ${overflowAssetIds.length} 张照片已安全保留在本工程照片池中`
        );
      }
    },
    [onPageUpdated, scheduleAutosave, notify, clearPaperSwitchNotice]
  );

  const handleSelectTemplate = useCallback(
    (tpl: PageTemplate) => {
      runWithDraftGuard(`切换模板「${tpl.templateName}」`, () => {
        const current = pageRef.current;
        const analysis = analyzeTemplateSwitch(current, tpl);
        if (analysis.overflowCount > 0) {
          setPendingTemplateSwitch({
            template: tpl,
            filledCount: analysis.filledPhotos.length,
            overflowCount: analysis.overflowCount,
          });
          return;
        }
        commitTemplateSwitch(tpl);
      });
    },
    [commitTemplateSwitch, runWithDraftGuard]
  );

  const handleRequestDeletePage = useCallback(
    (page: ZinePage) => {
      if (pages.length <= 1) {
        notify("warning", "画册至少需要保留 1 页");
        return;
      }
      const hasContent =
        page.status === "edited" ||
        page.layers.some((l) => l.type !== "photoSlot" || Boolean(l.assetId));
      if (hasContent) {
        setPendingDeletePage(page);
      } else {
        setPageActionBusy(true);
        flushBeforeNavigate(() => onDeletePage(page.id)).finally(() =>
          setPageActionBusy(false)
        );
      }
    },
    [pages.length, notify, onDeletePage]
  );

  // Resolve target photo slot for inserting/replacing photos (prefers an empty slot)
  const targetPhotoSlot = useMemo<PhotoSlotLayer | null>(() => {
    if (selectedLayer?.type === "photoSlot") return selectedLayer;
    const slots = activePage.layers
      .filter((l): l is PhotoSlotLayer => l.type === "photoSlot")
      .sort((a, b) => a.slotIndex - b.slotIndex);
    return slots.find((s) => !s.assetId) ?? slots[0] ?? null;
  }, [selectedLayer, activePage.layers]);

  // Resolve target photo slot for LUT filters (always targets a filled photo)
  const filledPhotoSlots = useMemo<PhotoSlotLayer[]>(() => {
    return activePage.layers
      .filter((l): l is PhotoSlotLayer => l.type === "photoSlot" && Boolean(l.assetId))
      .sort((a, b) => a.slotIndex - b.slotIndex);
  }, [activePage.layers]);

  const filterTargetSlot = useMemo<PhotoSlotLayer | null>(() => {
    if (selectedLayer?.type === "photoSlot" && selectedLayer.assetId) {
      return selectedLayer;
    }
    return filledPhotoSlots[0] ?? null;
  }, [selectedLayer, filledPhotoSlots]);

  const handleSelectPhotoFilter = useCallback(
    async (slotId: string, filterId: string) => {
      const token = ++filterApplyTokenRef.current;
      setFilterError(null);
      setSelectedLayerId(slotId);
      if (filterId && filterId !== "original") {
        setApplyingFilterId(filterId);
        try {
          await loadLut(filterId);
        } catch {
          if (filterApplyTokenRef.current === token) {
            setApplyingFilterId(null);
            setFilterError("滤镜文件加载失败，请检查网络后重试");
            notify("error", "滤镜文件加载失败，请检查网络后重试");
          }
          return;
        }
      }
      if (filterApplyTokenRef.current !== token) return;
      handleUpdateLayer(slotId, {
        filterId,
        filterIntensity: 1.0,
      });
      setApplyingFilterId(null);
    },
    [handleUpdateLayer, notify]
  );

  const assignAssetToSlot = (assetId: string, filterId = "original", explicitSlotId?: string) => {
    const slot = explicitSlotId
      ? (activePage.layers.find((l) => l.id === explicitSlotId) as PhotoSlotLayer | undefined)
      : targetPhotoSlot;

    if (slot) {
      applyPageChange((cur) => ({
        ...cur,
        layers: cur.layers.map((l) =>
          l.id === slot.id && l.type === "photoSlot"
            ? {
                ...l,
                assetId,
                filterId,
                filterIntensity: 1.0,
                photoTransform: { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 },
                modifiedByUser: true,
              }
            : l
        ),
      }));
      setSelectedLayerId(slot.id);
      return;
    }

    // Blank page or page with no photo slot: create a centered freeform PhotoSlot
    const newId = generateId("lyr");
    const maxZ = activePage.layers.reduce((m, l) => Math.max(m, l.zIndex), 10);
    const w = Math.round(spec.logicalWidth * 0.68);
    const h = Math.round(spec.logicalHeight * 0.68);
    const newSlot: PhotoSlotLayer = {
      id: newId,
      type: "photoSlot",
      name: `照片 ${activePage.layers.filter((l) => l.type === "photoSlot").length + 1}`,
      slotIndex: activePage.layers.filter((l) => l.type === "photoSlot").length,
      x: Math.round((spec.logicalWidth - w) / 2),
      y: Math.round((spec.logicalHeight - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      opacity: 1,
      zIndex: maxZ + 1,
      origin: "user",
      modifiedByUser: true,
      assetId,
      filterId,
      filterIntensity: 1.0,
      photoTransform: { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 },
    };
    applyPageChange((cur) => ({
      ...cur,
      layers: [...cur.layers, newSlot],
    }));
    setSelectedLayerId(newId);
  };

  const handleImportFilesHere = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    const valid = arr.filter(isSupportedImageFile);
    if (valid.length === 0) {
      notify("warning", "仅支持 JPG / JPEG / PNG / WebP 格式照片");
      return;
    }
    const saved = await onImportFiles(valid);
    if (saved[0]) {
      setSheet(null);
      assignAssetToSlot(saved[0].id, "original");
      if (saved.length > 1) {
        notify("info", `已插入第 1 张，其余 ${saved.length - 1} 张已存入本页照片池中`);
      }
    }
  };

  const handleAddText = (preset?: {
    content: string;
    fontSize: number;
    fontWeight: "normal" | "bold" | "900";
    fontFamily: string;
  }) => {
    const maxZ = activePage.layers.reduce((m, l) => Math.max(m, l.zIndex), 30);
    const newId = generateId("lyr");
    const w = Math.round(spec.logicalWidth * 0.55);
    const h = 110;
    const newText: TextLayer = {
      id: newId,
      type: "text",
      name: "文字",
      content: preset?.content ?? "双击编辑文字",
      fontFamily: preset?.fontFamily ?? FONT_OPTIONS[0].family,
      fontSize: preset?.fontSize ?? 42,
      color: activePage.background.color === "#14161A" ? "#FFFFFF" : "#111827",
      align: "center",
      fontWeight: preset?.fontWeight ?? "bold",
      lineHeight: 1.25,
      x: Math.round((spec.logicalWidth - w) / 2),
      y: Math.round((spec.logicalHeight - h) / 2),
      width: w,
      height: h,
      rotation: 0,
      opacity: 1,
      zIndex: maxZ + 1,
      origin: "user",
      modifiedByUser: true,
    };
    applyPageChange((cur) => ({
      ...cur,
      layers: [...cur.layers, newText],
    }));
    setSelectedLayerId(newId);
    if (mobile) {
      setMobileInspectorTab("props");
      setSheet("layers");
    }
  };

  const handleDuplicateLayerById = useCallback(
    (layerId: string) => {
      const target = pageRef.current.layers.find((l) => l.id === layerId);
      if (!target || target.type === "photoSlot" || isLayerEffectivelyLocked(target)) return;
      const maxZ = pageRef.current.layers.reduce((m, l) => Math.max(m, l.zIndex), 20);
      const copy: ZineLayer = {
        ...(structuredClone(target) as ZineLayer),
        id: generateId("lyr"),
        name: `${target.name} 副本`,
        x: target.x + 24,
        y: target.y + 24,
        zIndex: maxZ + 1,
        origin: "user",
        modifiedByUser: true,
        ...(target.type === "sticker" && isFullscreenStickerId(target.stickerId)
          ? { fullscreenRole: "extra" as const }
          : {}),
      };
      applyPageChange((cur) => ({
        ...cur,
        layers: [...cur.layers, copy],
      }));
      setSelectedLayerId(copy.id);
    },
    [applyPageChange]
  );

  const handleDuplicateSelected = () => {
    if (!selectedLayerId) return;
    handleDuplicateLayerById(selectedLayerId);
  };

  const moveLayerOrder = (layerId: string, direction: "up" | "down") => {
    const sorted = [...activePage.layers].sort((a, b) => a.zIndex - b.zIndex);
    const idx = sorted.findIndex((l) => l.id === layerId);
    if (idx < 0) return;
    const targetIdx = direction === "up" ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const swapped = [...sorted];
    const [item] = swapped.splice(idx, 1);
    swapped.splice(targetIdx, 0, item);
    const reindexed = swapped.map((l, i) => ({ ...l, zIndex: (i + 1) * 10 }));
    applyPageChange((cur) => ({ ...cur, layers: reindexed }));
  };

  const sortedLayersTopFirst = useMemo(
    () => [...activePage.layers].sort((a, b) => b.zIndex - a.zIndex),
    [activePage.layers]
  );

  const zineAssets = useMemo(() => {
    const ids = new Set(zine.photoPool.map((p) => p.assetId));
    return assets.filter((a) => ids.has(a.id) || a.zineId === zine.id);
  }, [assets, zine.photoPool, zine.id]);

  // Lightweight contextual creation guidance state (never forces workflow)
  const pageGuidance = useMemo(() => {
    const photoSlots = activePage.layers.filter(
      (l): l is PhotoSlotLayer => l.type === "photoSlot"
    );
    const filledPhotoCount = photoSlots.filter((s) => Boolean(s.assetId)).length;
    const emptyPhotoSlotCount = photoSlots.length - filledPhotoCount;
    const hasStickers = activePage.layers.some((l) => l.type === "sticker");
    const isBlankUnedited =
      (!activePage.templateId || activePage.templateId === "blank") &&
      activePage.layers.length === 0 &&
      !activePage.background.customizedByUser;
    return {
      isBlankUnedited,
      photoSlotCount: photoSlots.length,
      filledPhotoCount,
      emptyPhotoSlotCount,
      hasStickers,
    };
  }, [activePage]);

  return (
    <div
      className="editor"
      data-sheet={mobile ? sheet : null}
      data-tool={toolTab}
      data-inspector-tab={mobile ? mobileInspectorTab : null}
      data-sticker-expanded={mobile && stickerSheetExpanded ? "true" : "false"}
      style={{ height: "100%", display: "flex", flexDirection: "column", background: "var(--bg-app)" }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files) handleImportFilesHere(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Top Bar */}
      <header
        className="apple-glass"
        style={{
          height: 52,
          padding: "0 16px",
          borderBottom: "1px solid var(--border-hairline)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexShrink: 0,
          position: "relative",
          zIndex: 20,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <button
            className="btn btn-ghost btn-sm"
            style={{ flexShrink: 0 }}
            disabled={explicitSaving}
            onClick={() => runWithDraftGuard("返回画册总览", () => flushBeforeNavigate(onSaveAndExit))}
          >
            <ArrowLeft size={14} /> {mobile ? "返回" : "返回总览"}
          </button>
          <span style={{ width: 1, height: 16, background: "var(--border-hairline)", flexShrink: 0 }} />
          <span
            style={{
              fontWeight: 600,
              fontSize: 14,
              letterSpacing: "-0.01em",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 180,
            }}
            title={zine.name}
          >
            {zine.name}
          </span>
          <span className="badge badge-accent mono" style={{ flexShrink: 0 }}>
            P{activePage.index + 1} · {activePage.label}
          </span>
        </div>

        {/* Undo / Redo + Save Status */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <button
            className="btn btn-ghost btn-icon-sm"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="撤销 (Cmd/Ctrl + Z)"
          >
            <Undo2 size={15} />
          </button>
          <button
            className="btn btn-ghost btn-icon-sm"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="重做 (Cmd/Ctrl + Shift + Z)"
          >
            <Redo2 size={15} />
          </button>

          <span style={{ width: 1, height: 16, background: "var(--border-hairline)", margin: "0 4px" }} />

          {saveState === "saved" && (
            <span className="badge badge-success">
              <Check size={11} /> 已保存
            </span>
          )}
          {saveState === "saving" && <span className="badge">保存中...</span>}
          {saveState === "error" && <span className="badge badge-warning">保存失败</span>}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className="btn btn-secondary btn-sm btn-pill"
            onClick={() => onOpenCameraForSlot(activePage.id, targetPhotoSlot?.id)}
            title="快速打开相机拍照"
          >
            <Camera size={14} /> 拍照
          </button>
          <button
            className="btn btn-secondary btn-sm btn-pill"
            onClick={() =>
              runWithDraftGuard("进入翻页预览", () =>
                flushBeforeNavigate(() => onOpenPreview(activePage.index))
              )
            }
          >
            <BookOpen size={14} /> 预览
          </button>
          <button
            className="btn btn-secondary btn-sm btn-pill"
            onClick={() =>
              runWithDraftGuard("导出当前页面", () =>
                flushBeforeNavigate(() => onOpenExport(activePage.id))
              )
            }
          >
            <Download size={14} /> {mobile ? "导出" : "导出本页"}
          </button>
          <button
            className="btn btn-primary btn-sm btn-pill"
            disabled={explicitSaving}
            onClick={() => runWithDraftGuard("保存并返回总览", () => flushBeforeNavigate(onSaveAndExit))}
          >
            <Save size={14} /> {explicitSaving ? "保存中..." : "保存并返回"}
          </button>
        </div>
      </header>

      {/* Main 3-Column Editor */}
      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        {/* Left Unified Creation Rail + Material Drawer */}
        <aside
          style={{
            width: 312,
            background: "var(--bg-panel)",
            borderRight: "1px solid var(--border-hairline)",
            display: "flex",
            flexShrink: 0,
            minHeight: 0,
          }}
        >
          {/* 6 primary navigation entries with clear icons + Chinese labels */}
          <div
            style={{
              width: 64,
              background: "var(--bg-app)",
              borderRight: "1px solid var(--border-hairline)",
              padding: "10px 6px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              overflowY: "auto",
              flexShrink: 0,
            }}
          >
            {(
              [
                { id: "template", label: "模板", icon: LayoutTemplate },
                { id: "photo", label: "照片", icon: ImageIcon },
                { id: "sticker", label: "贴纸", icon: Sticker },
                { id: "text", label: "文字", icon: Type },
                { id: "paper", label: "纸张", icon: StickyNote },
                { id: "filter", label: "滤镜", icon: Sparkles },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = toolTab === item.id && (!mobile || sheet === "tools");
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`left-tab-${item.id}`}
                  onClick={() => { setToolTab(item.id); if (mobile) setSheet(active ? null : "tools"); }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                    padding: "9px 4px",
                    borderRadius: 10,
                    border: active ? "1px solid rgba(0,0,0,0.06)" : "1px solid transparent",
                    background: active ? "#ffffff" : "transparent",
                    boxShadow: active ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    fontSize: 11,
                    fontWeight: active ? 600 : 500,
                    transition: "all 0.15s ease",
                  }}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Independently scrollable active material panel */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflowY:
                toolTab === "sticker" || toolTab === "template" || toolTab === "paper"
                  ? "hidden"
                  : "auto",
              display:
                toolTab === "sticker" || toolTab === "template" || toolTab === "paper"
                  ? "flex"
                  : "block",
              flexDirection: "column",
              padding: 12,
            }}
          >
            {toolTab === "template" && (
              <TemplatesBar
                aspectRatio={zine.aspectRatio}
                currentTemplateId={activePage.templateId}
                currentBackground={activePage.background}
                isFreeformEdited={
                  (!activePage.templateId || activePage.templateId === "blank") &&
                  (activePage.layers.length > 0 || Boolean(activePage.background.customizedByUser))
                }
                isBlankUnedited={pageGuidance.isBlankUnedited}
                emptyPhotoSlotCount={pageGuidance.emptyPhotoSlotCount}
                filledPhotoCount={pageGuidance.filledPhotoCount}
                switchNotice={paperSwitchNotice}
                mobile={mobile}
                onSelectTemplate={handleSelectTemplate}
                onSelectColor={handleSelectSolidColor}
                onResetColor={handleResetTemplateBackground}
                onUndoSwitch={handleUndo}
                onDismissNotice={clearPaperSwitchNotice}
                onOpenPaperPanel={() => setToolTab("paper")}
                onSkipToTab={(tab) => setToolTab(tab)}
                onCloseMobileSheet={mobile ? () => setSheet(null) : undefined}
              />
            )}

            {toolTab === "photo" && (
              <div className="photo-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="photo-heading" style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                  {mobile ? "添加照片" : "拍摄与导入照片"}
                  {mobile && <button className="btn btn-ghost" onClick={() => setSheet(null)}>收起</button>}
                </div>
                <div className="photo-actions" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setSheet(null);
                      onOpenCameraForSlot(activePage.id, targetPhotoSlot?.id);
                    }}
                  >
                    <Camera size={mobile ? 25 : 14} /> 相机拍照
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {mobile ? <ImageIcon size={25} /> : <Upload size={14} />} {mobile ? "从相册导入" : "导入照片"}
                  </button>
                </div>

                {/* State 2 contextual guidance: empty slots remaining */}
                {!mobile && pageGuidance.emptyPhotoSlotCount > 0 && (
                  <div
                    style={{
                      padding: 9,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--accent-soft)",
                      border: "1px solid var(--accent-border)",
                      fontSize: 11,
                      color: "var(--accent)",
                      lineHeight: 1.5,
                    }}
                  >
                    当前页还有 <strong>{pageGuidance.emptyPhotoSlotCount}</strong> 个照片位待填充，可直接拍照、导入、点选照片池，或双击画布空位添图。
                  </div>
                )}

                {/* State 3 contextual guidance: photos filled -> lightweight next-step shortcut */}
                {!mobile && pageGuidance.filledPhotoCount > 0 && (
                  <div
                    style={{
                      padding: 9,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                      已填充 {pageGuidance.filledPhotoCount} 张照片，可继续替换或为页面添加装饰：
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ height: 26, fontSize: 11, flex: 1 }}
                        onClick={() => setToolTab("sticker")}
                      >
                        添加贴纸 <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 26, fontSize: 11, padding: "0 9px" }}
                        onClick={() => setToolTab("text")}
                      >
                        文字
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 26, fontSize: 11, padding: "0 9px" }}
                        onClick={() => setToolTab("filter")}
                      >
                        滤镜
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 26, fontSize: 11, padding: "0 9px" }}
                        onClick={() => setToolTab("paper")}
                      >
                        纸张
                      </button>
                    </div>
                  </div>
                )}

                {mobile ? (
                  <div className="photo-hint">
                    {targetPhotoSlot?.assetId ? "选取照片将替换当前图片" : "支持多选，第一张放入画布，其余保存在本画册"}
                  </div>
                ) : targetPhotoSlot ? (
                  <div
                    style={{
                      padding: 8,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      fontSize: 11,
                      color: "var(--text-secondary)",
                    }}
                  >
                    当前目标位：<strong>{targetPhotoSlot.name}</strong>
                    {targetPhotoSlot.assetId ? "（再次选图将替换）" : "（空白待填充）"}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: 8,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      fontSize: 11,
                      color: "var(--text-secondary)",
                      lineHeight: 1.5,
                    }}
                  >
                    当前为空白画布：可直接拍照、导入或点击下方照片池添加照片，也可先在左侧「模板」面板选择单页模板。
                  </div>
                )}

                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginTop: 4 }}>
                  {mobile ? "画册照片" : "本工程照片池（点击填入）"}
                </div>
                {zineAssets.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>
                    {mobile ? "拍摄或导入后，照片会显示在这里" : "暂无已导入照片。可点击上方拍照或导入，也可直接拖拽照片到中间画布。"}
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                    {zineAssets.map((ast) => {
                      const inUse = pages.some((p) =>
                        p.layers.some((l) => l.type === "photoSlot" && l.assetId === ast.id)
                      );
                      return (
                        <div
                          key={ast.id}
                          style={{
                            position: "relative",
                            aspectRatio: "1",
                            borderRadius: 6,
                            overflow: "hidden",
                            border: inUse
                              ? "1.5px solid var(--accent)"
                              : "1px solid var(--border-subtle)",
                            background: "var(--bg-input)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => { assignAssetToSlot(ast.id, "original"); setSheet(null); }}
                            style={{
                              width: "100%",
                              height: "100%",
                              padding: 0,
                              border: "none",
                              background: "transparent",
                              display: "block",
                            }}
                            title="点击填入当前照片位"
                          >
                            <img
                              src={ast.thumbnailDataUrl}
                              alt="素材"
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          </button>

                          {onDeleteAsset && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  inUse &&
                                  !window.confirm(
                                    "这张照片正在画册页面中使用，删除后对应照片位将清空，确定删除吗？"
                                  )
                                ) {
                                  return;
                                }
                                onDeleteAsset(ast.id);
                              }}
                                style={{
                                  position: "absolute",
                                  top: 3,
                                  right: 3,
                                  width: 20,
                                  height: 20,
                                  borderRadius: "50%",
                                  background: "rgba(255, 255, 255, 0.92)",
                                  border: "1px solid rgba(0, 0, 0, 0.1)",
                                  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.14)",
                                  color: "var(--danger-text)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  padding: 0,
                                }}
                              title="删除此照片"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {toolTab === "filter" && (
              <FilterPanel
                targetSlot={filterTargetSlot}
                filledSlots={filledPhotoSlots}
                assets={assets}
                mobile={mobile}
                applyingFilterId={applyingFilterId}
                filterError={filterError}
                onSelectSlot={(slotId) => setSelectedLayerId(slotId)}
                onSelectFilter={handleSelectPhotoFilter}
                onOpenPhotoTab={() => {
                  setToolTab("photo");
                  if (mobile) setSheet("tools");
                }}
                onCloseMobileSheet={mobile ? () => setSheet(null) : undefined}
              />
            )}

            {toolTab === "sticker" && (
              <StickerLibraryPanel
                activeCategory={stickerCat}
                activeNormalDraft={normalDraft}
                activeFullscreenDraft={fullscreenDraft}
                primaryFullscreenLayer={primaryUserFullscreenLayer}
                filledPhotoCount={pageGuidance.filledPhotoCount}
                favoriteIds={stickerPrefs.favoriteIds}
                recentItems={stickerPrefs.recentItems}
                mobile={mobile}
                expanded={stickerSheetExpanded}
                onCategoryChange={setStickerCat}
                onSelectNormalSticker={handleSelectNormalSticker}
                onSelectFullscreenSticker={handleSelectFullscreenSticker}
                onConfirmNormalDraft={handleConfirmNormalDraft}
                onCancelNormalDraft={handleCancelNormalDraft}
                onConfirmFullscreenDraft={handleConfirmFullscreenDraft}
                onCancelFullscreenDraft={handleCancelFullscreenDraft}
                onStackFullscreenDraft={handleStackFullscreenDraft}
                onChangeFullscreenDraftCoverage={handleChangeFullscreenDraftCoverage}
                onChangePrimaryFullscreenCoverage={(cov) => {
                  if (primaryUserFullscreenLayer) {
                    handleChangeLayerCoverage(primaryUserFullscreenLayer.id, cov);
                  }
                }}
                onSelectLayerById={(layerId) => setSelectedLayerId(layerId)}
                onToggleFavorite={handleToggleFavoriteSticker}
                onToggleExpand={() => setStickerSheetExpanded((v) => !v)}
                onCloseMobileSheet={mobile ? () => setSheet(null) : undefined}
              />
            )}

            {toolTab === "paper" && (
              <PaperPanel
                background={activePage.background}
                pageCount={pages.length}
                switchNotice={paperSwitchNotice}
                mobile={mobile}
                onUndoSwitch={handleUndo}
                onDismissNotice={clearPaperSwitchNotice}
                onSelectColor={handleSelectSolidColor}
                onSelectTexture={handleSelectPaperTexture}
                onSelectPattern={handleSelectPaperPattern}
                onApplyToAllPages={
                  onApplyBackgroundToAllPages
                    ? () => onApplyBackgroundToAllPages(activePage.background)
                    : undefined
                }
                onResetToDefault={handleResetTemplateBackground}
                onCloseMobileSheet={mobile ? () => setSheet(null) : undefined}
              />
            )}

            {toolTab === "text" &&
              (mobile ? (
                <div className="mobile-tray text-tray-mobile" data-testid="text-panel">
                  <div className="mobile-tray-head">
                    <span className="mobile-tray-title">添加文字</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSheet(null)}>
                      收起
                    </button>
                  </div>
                  <div className="mobile-text-presets">
                    <button
                      type="button"
                      className="mobile-text-card"
                      onClick={() => handleAddText()}
                    >
                      <span className="mobile-text-glyph">Aa</span>
                      <span className="mobile-text-label">普通文字</span>
                    </button>
                    <button
                      type="button"
                      className="mobile-text-card"
                      onClick={() =>
                        handleAddText({
                          content: "MY ZINE",
                          fontSize: 96,
                          fontWeight: "900",
                          fontFamily: FONT_OPTIONS[1].family,
                        })
                      }
                    >
                      <span className="mobile-text-glyph" style={{ fontWeight: 900, letterSpacing: "-0.04em" }}>
                        MY
                      </span>
                      <span className="mobile-text-label">粗黑大标题</span>
                    </button>
                    <button
                      type="button"
                      className="mobile-text-card"
                      onClick={() =>
                        handleAddText({
                          content: "07:00 AM · NOTES",
                          fontSize: 28,
                          fontWeight: "bold",
                          fontFamily: FONT_OPTIONS[3].family,
                        })
                      }
                    >
                      <span className="mobile-text-glyph mono" style={{ fontSize: 15 }}>
                        07:00
                      </span>
                      <span className="mobile-text-label">等宽注释</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                    文字工具（画布内双击可直接修改）
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleAddText()}
                  >
                    <Type size={14} /> 添加普通文字
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      handleAddText({
                        content: "MY ZINE",
                        fontSize: 96,
                        fontWeight: "900",
                        fontFamily: FONT_OPTIONS[1].family,
                      })
                    }
                  >
                    添加粗黑杂志大标题
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      handleAddText({
                        content: "07:00 AM · NOTES",
                        fontSize: 28,
                        fontWeight: "bold",
                        fontFamily: FONT_OPTIONS[3].family,
                      })
                    }
                  >
                    添加等宽时间戳注释
                  </button>
                </div>
              ))}
          </div>
        </aside>

        {/* Center Canvas Area */}
        <main
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            background: "var(--bg-stage)",
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) handleImportFilesHere(e.dataTransfer.files);
          }}
        >
          {mobile && <div className="mobile-controls">
            <button
              className={`btn btn-sm ${sheet === "layers" ? "btn-primary" : ""}`}
              onClick={() => {
                if (sheet === "layers") {
                  setSheet(null);
                } else {
                  setMobileInspectorTab(selectedLayer ? "props" : "layers");
                  setSheet("layers");
                }
              }}
            >
              属性与图层
            </button>
            <span>{saveState === "error" ? "保存失败" : pinchPreview?.photoTransform
              ? `照片 ${Math.round(pinchPreview.photoTransform.scale * 100)}%`
              : activePage.label}</span>
            <button className="btn btn-sm" onClick={() => { setAutoFit(true); recomputeFitZoom(); }}>{Math.round(zoom*100)}% · 适应</button>
          </div>}
          {/* Floating canvas control bar */}
          <div
            className="apple-glass canvas-controls" hidden={mobile && !fineCropSlotId && (selectedLayer?.type !== "photoSlot" || !selectedLayer.assetId)}
            style={{
              height: 44,
              padding: "0 16px",
              borderBottom: "1px solid var(--border-hairline)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              fontSize: 12,
              flexShrink: 0,
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, overflow: "hidden" }}>
              {fineCropSlotId && selectedLayer?.type === "photoSlot" && selectedLayer.assetId ? (
                (() => {
                  const ast = assets.find((a) => a.id === selectedLayer.assetId);
                  const curTf = pinchPreview?.photoTransform ?? selectedLayer.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
                  const minScale = ast
                    ? computeMinCoverScale(
                        ast.width,
                        ast.height,
                        selectedLayer.width,
                        selectedLayer.height,
                        curTf.rotation
                      )
                    : 1;
                  return (
                    <>
                      <span className="badge badge-accent" style={{ flexShrink: 0 }}>
                        <Crop size={11} /> {mobile ? "裁切" : "精细裁切模式"}
                      </span>
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 11,
                          color: "var(--text-secondary)",
                          flexShrink: 0,
                        }}
                      >
                        <span>缩放</span>
                        <input
                          type="range"
                          min={minScale}
                          max={Math.max(4, minScale + 1)}
                          step={0.02}
                          value={Math.max(minScale, curTf.scale)}
                          onChange={(e) =>
                            updateClampedPhotoTransform(
                              selectedLayer,
                              { scale: Number(e.target.value) },
                              false
                            )
                          }
                          style={{ width: 96 }}
                        />
                        <span className="mono" style={{ width: 38 }}>
                          {Math.round(Math.max(minScale, curTf.scale) * 100)}%
                        </span>
                      </label>
                      <button
                        type="button"
                        className="btn btn-sm btn-pill"
                        style={{ height: 26 }}
                        onClick={handleResetFineCrop}
                      >
                        重置
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm btn-pill"
                        style={{ height: 26 }}
                        onClick={handleCancelFineCrop}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm btn-pill"
                        style={{ height: 26 }}
                        onClick={handleCommitFineCrop}
                      >
                        <Check size={12} /> 完成
                      </button>
                    </>
                  );
                })()
              ) : selectedLayer?.type === "photoSlot" && selectedLayer.assetId ? (
                (() => {
                  const frameLocked = isLayerEffectivelyLocked(selectedLayer);
                  return (
                    <>
                      {!frameLocked ? (
                        <div className="seg-track">
                          <button
                            type="button"
                            className={`seg-btn ${photoEditMode === "content" ? "active" : ""}`}
                            onClick={() => setPhotoEditMode("content")}
                          >
                            <Crop size={12} /> {mobile ? "构图" : "拖动照片构图"}
                          </button>
                          <button
                            type="button"
                            className={`seg-btn ${photoEditMode === "frame" ? "active" : ""}`}
                            onClick={() => setPhotoEditMode("frame")}
                          >
                            <Move size={12} /> {mobile ? "框体" : "移动/缩放框体"}
                          </button>
                        </div>
                      ) : (
                        <span
                          className="badge"
                          style={{ flexShrink: 0 }}
                          title="照片容器已由模板锁定，拖动或滚轮仅调整内部照片构图"
                        >
                          <Lock size={11} /> 仅调构图
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm btn-pill"
                        style={{ height: 26, flexShrink: 0 }}
                        onClick={() => handleEnterFineCrop(selectedLayer.id)}
                      >
                        <Crop size={12} /> 精细裁切
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-pill"
                        style={{ height: 26, flexShrink: 0 }}
                        onClick={() =>
                          handleUpdateLayer(selectedLayer.id, {
                            photoTransform: { ...DEFAULT_PHOTO_TRANSFORM },
                          })
                        }
                      >
                        重置构图
                      </button>
                    </>
                  );
                })()
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, overflow: "hidden" }}>
                  <span
                    style={{
                      color: "var(--text-muted)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    画布 <span className="mono">{spec.logicalWidth}×{spec.logicalHeight}</span>
                    {pageGuidance.isBlankUnedited
                      ? " · 左侧选择模板并可选调整配色，或自由添加照片与贴纸"
                      : pageGuidance.emptyPhotoSlotCount > 0 && pageGuidance.filledPhotoCount === 0
                        ? " · 可选调整模板配色，双击空位或点左侧导入照片"
                        : " · 四角外围拖拽旋转、双击照片精细裁切、双击文字编辑"}
                  </span>
                  {pageGuidance.emptyPhotoSlotCount > 0 &&
                    pageGuidance.filledPhotoCount === 0 &&
                    toolTab === "template" && (
                      <button
                        type="button"
                        className="btn btn-sm btn-pill"
                        style={{
                          height: 24,
                          padding: "0 10px",
                          fontSize: 11,
                          color: "var(--accent)",
                          borderColor: "var(--accent-border)",
                          background: "var(--accent-soft)",
                          flexShrink: 0,
                        }}
                        onClick={() => setToolTab("photo")}
                      >
                        <ImageIcon size={11} /> 添加照片
                      </button>
                    )}
                  {pageGuidance.filledPhotoCount > 0 &&
                    !pageGuidance.hasStickers &&
                    toolTab !== "sticker" && (
                      <button
                        type="button"
                        className="btn btn-sm btn-pill"
                        style={{
                          height: 24,
                          padding: "0 10px",
                          fontSize: 11,
                          color: "var(--accent)",
                          borderColor: "var(--accent-border)",
                          background: "var(--accent-soft)",
                          flexShrink: 0,
                        }}
                        onClick={() => setToolTab("sticker")}
                      >
                        <Sticker size={11} /> 装饰页面
                      </button>
                    )}
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button
                className="btn btn-ghost btn-icon-sm"
                onClick={() => {
                  setAutoFit(false);
                  setZoom((z) => Math.max(0.2, Math.round((z - 0.1) * 100) / 100));
                }}
                title="缩小画布"
              >
                <ZoomOut size={14} />
              </button>
              <span className="mono" style={{ width: 46, textAlign: "center", color: "var(--text-secondary)" }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                className="btn btn-ghost btn-icon-sm"
                onClick={() => {
                  setAutoFit(false);
                  setZoom((z) => Math.min(2.0, Math.round((z + 0.1) * 100) / 100));
                }}
                title="放大画布"
              >
                <ZoomIn size={14} />
              </button>
              <button
                className={`btn btn-sm btn-pill ${autoFit ? "btn-primary" : ""}`}
                style={{ height: 26, padding: "0 10px", fontSize: 11, marginLeft: 4 }}
                onClick={() => {
                  setAutoFit(true);
                  recomputeFitZoom();
                }}
              >
                <Maximize2 size={11} /> 适应窗口
              </button>
            </div>
          </div>

          {/* Stage Viewport */}
          <div
            className="viewport" ref={canvasHostRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflow: "auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
            }}
          >
            <ZineCanvas
              page={canvasPage}
              aspectRatio={zine.aspectRatio}
              zoom={zoom}
              selectedLayerId={selectedLayerId}
              photoEditMode={photoEditMode}
              fineCropSlotId={fineCropSlotId}
              normalDraft={normalDraft}
              fullscreenDraft={fullscreenDraft}
              viewportHostRef={canvasHostRef}
              onEditText={mobile ? id => { setSelectedLayerId(id); setMobileInspectorTab("props"); setSheet("layers"); } : undefined}
              onSelectLayer={(id) => {
                setSelectedLayerId(id);
                if (!id) setPhotoEditMode("content");
              }}
              onUpdateLayer={handleUpdateLayer}
              onEmptySlotClick={(slotId) => {
                setSelectedLayerId(slotId);
                setToolTab("photo");
                if (mobile) setSheet("tools");
                else setEmptySlotPromptId(slotId);
              }}
              onEnterFineCrop={handleEnterFineCrop}
              onExitFineCropCommit={handleCommitFineCrop}
              onUpdateNormalDraft={handleUpdateNormalDraft}
              onConfirmNormalDraft={handleConfirmNormalDraft}
              onCancelNormalDraft={handleCancelNormalDraft}
              onConfirmFullscreenDraft={handleConfirmFullscreenDraft}
              onCancelFullscreenDraft={handleCancelFullscreenDraft}
              onStackFullscreenDraft={handleStackFullscreenDraft}
              onChangeFullscreenDraftCoverage={handleChangeFullscreenDraftCoverage}
              onChangeLayerCoverage={handleChangeLayerCoverage}
              onDuplicateLayer={handleDuplicateLayerById}
              onDeleteLayer={(id) => handleDeleteLayerById(id, false)}
              onMoveLayerOrder={moveLayerOrder}
              onToggleFlipX={handleToggleFlipX}
              onToggleLock={handleToggleLock}
              onDropSticker={handleDropStickerOnCanvas}
            />
          </div>
        </main>

        {/* Right Inspector & Layers */}
        <aside
          className={mobile ? "mobile-inspector-aside" : undefined}
          style={{
            width: 292,
            background: "var(--bg-panel)",
            borderLeft: "1px solid var(--border-hairline)",
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
            minHeight: 0,
          }}
        >
          {mobile && (
            <div className="mobile-inspector-head">
              <div className="seg-track mobile-tray-seg">
                <button
                  type="button"
                  data-testid="mobile-inspector-tab-props"
                  className={`seg-btn ${mobileInspectorTab === "props" ? "active" : ""}`}
                  onClick={() => setMobileInspectorTab("props")}
                >
                  属性
                </button>
                <button
                  type="button"
                  data-testid="mobile-inspector-tab-layers"
                  className={`seg-btn ${mobileInspectorTab === "layers" ? "active" : ""}`}
                  onClick={() => setMobileInspectorTab("layers")}
                >
                  图层 ({activePage.layers.length})
                </button>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSheet(null)}
              >
                收起
              </button>
            </div>
          )}

          {/* Selected Object Properties */}
          <div
            className="inspector-props-section"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: mobile ? "10px 14px 12px" : 14,
              borderBottom: mobile ? "none" : "1px solid var(--border-hairline)",
            }}
          >
            {!mobile && (
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 10 }}>
                对象属性
              </div>
            )}

            {!selectedLayer ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.6 }}>
                点击画布中的照片位、贴纸、文字或装饰元素，即可在此调整位置、尺寸、旋转、透明度与裁切参数。
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <strong style={{ fontSize: 13 }}>{selectedLayer.name}</strong>
                  <div style={{ display: "flex", gap: 4 }}>
                    {selectedLayer.type === "sticker" && !isLayerEffectivelyLocked(selectedLayer) && (
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        onClick={() => handleToggleFlipX(selectedLayer.id)}
                        title="水平翻转"
                        style={{
                          color: selectedLayer.flipX ? "var(--accent)" : undefined,
                          background: selectedLayer.flipX ? "var(--accent-soft)" : undefined,
                        }}
                      >
                        <FlipHorizontal2 size={14} />
                      </button>
                    )}
                    {selectedLayer.type !== "photoSlot" && !isLayerEffectivelyLocked(selectedLayer) && (
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        onClick={handleDuplicateSelected}
                        title="复制对象"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                    <button
                      className="btn btn-ghost btn-icon-sm"
                      disabled={isLayerEffectivelyLocked(selectedLayer)}
                      onClick={() => handleDeleteSelected(false)}
                      title={
                        isLayerEffectivelyLocked(selectedLayer)
                          ? "图层已锁定，请先解锁"
                          : "删除 (Delete)"
                      }
                    >
                      <Trash2 size={14} color="var(--danger-text)" />
                    </button>
                  </div>
                </div>

                {/* Lock notice & toggle */}
                {(() => {
                  const locked = isLayerEffectivelyLocked(selectedLayer);
                  const isFullscreenSticker =
                    selectedLayer.type === "sticker" &&
                    isFullscreenStickerId(selectedLayer.stickerId);
                  if (!locked && !isFullscreenSticker && selectedLayer.type !== "photoSlot") {
                    return null;
                  }
                  return (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "7px 10px",
                        borderRadius: "var(--radius-sm)",
                        background: locked ? "var(--accent-soft)" : "var(--bg-elevated)",
                        fontSize: 11,
                        color: locked ? "var(--accent)" : "var(--text-secondary)",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        {locked ? <Lock size={12} /> : <Unlock size={12} />}
                        {locked
                          ? isFullscreenSticker
                            ? "全屏装饰已锁定（点击穿透）"
                            : selectedLayer.type === "photoSlot"
                              ? "照片容器已锁定（仅调构图）"
                              : "图层已锁定"
                          : isFullscreenSticker
                            ? (selectedLayer as StickerLayer).overlayCoverage === "photos"
                              ? "点图案选贴纸 · 点空隙穿透选照片"
                              : "全屏贴纸可编辑（可锁定穿透）"
                            : selectedLayer.type === "photoSlot"
                              ? "照片容器已解锁"
                              : "图层可自由编辑"}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 22, padding: "0 8px", fontSize: 11 }}
                        onClick={() =>
                          handleUpdateLayer(selectedLayer.id, { locked: !locked })
                        }
                      >
                        {locked ? "解锁" : "锁定"}
                      </button>
                    </div>
                  );
                })()}

                {/* Fullscreen overlay coverage scope control */}
                {selectedLayer.type === "sticker" &&
                  isFullscreenStickerId(selectedLayer.stickerId) && (() => {
                    const locked = isLayerEffectivelyLocked(selectedLayer);
                    const curCoverage: OverlayCoverage =
                      selectedLayer.overlayCoverage === "photos" ? "photos" : "page";
                    return (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: "var(--radius-sm)",
                          background: "var(--bg-elevated)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 7,
                          opacity: locked ? 0.65 : 1,
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 600 }}>覆盖范围</div>
                        <div className="seg-track" style={{ width: "100%" }}>
                          <button
                            type="button"
                            disabled={locked}
                            className={`seg-btn ${curCoverage === "page" ? "active" : ""}`}
                            style={{ flex: 1, height: 26, fontSize: 11 }}
                            onClick={() => handleChangeLayerCoverage(selectedLayer.id, "page")}
                          >
                            整页覆盖
                          </button>
                          <button
                            type="button"
                            disabled={locked}
                            className={`seg-btn ${curCoverage === "photos" ? "active" : ""}`}
                            style={{ flex: 1, height: 26, fontSize: 11 }}
                            onClick={() => handleChangeLayerCoverage(selectedLayer.id, "photos")}
                          >
                            仅覆盖照片
                          </button>
                        </div>
                        {curCoverage === "photos" ? (
                          pageGuidance.filledPhotoCount === 0 ? (
                            <div
                              style={{
                                fontSize: 11,
                                color: "var(--warning-text, #b45309)",
                                lineHeight: 1.45,
                              }}
                            >
                              当前页暂无照片，添加照片后生效（已保留设置）。
                            </div>
                          ) : (
                            <div
                              style={{
                                fontSize: 11,
                                color: "var(--text-secondary)",
                                lineHeight: 1.45,
                              }}
                            >
                              仅渲染在当前页 {pageGuidance.filledPhotoCount} 个已填充照片区域内；点图案可选中贴纸，点空隙直接操作照片（锁定时全穿透）。
                            </div>
                          )
                        ) : (
                          <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.45 }}>
                            整页覆盖照片、背景与模板色块。
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* Coordinates & Size (collapsed by default on mobile for uncluttered live preview) */}
                {(() => {
                  const locked = isLayerEffectivelyLocked(selectedLayer);
                  return (
                    <>
                      {mobile && (
                        <button
                          type="button"
                          data-testid="mobile-geometry-toggle"
                          className="btn btn-secondary btn-sm mobile-geometry-toggle"
                          onClick={() => setShowMobileGeometry((v) => !v)}
                        >
                          <span>精确尺寸与位置（X / Y / 宽 / 高）</span>
                          <span>{showMobileGeometry ? "收起 ▲" : "展开 ▼"}</span>
                        </button>
                      )}
                      {(!mobile || showMobileGeometry) && (
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, opacity: locked ? 0.55 : 1 }}>
                          {(
                            [
                              ["X", "x"],
                              ["Y", "y"],
                              ["宽", "width"],
                              ["高", "height"],
                            ] as const
                          ).map(([lbl, key]) => (
                            <label key={key} style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--text-muted)" }}>
                              <span>{lbl}</span>
                              <input
                                className="input"
                                type="number"
                                disabled={locked}
                                value={Math.round(selectedLayer[key])}
                                onChange={(e) =>
                                  handleUpdateLayer(selectedLayer.id, {
                                    [key]: Number(e.target.value) || 0,
                                  })
                                }
                                style={{ height: 28 }}
                              />
                            </label>
                          ))}
                        </div>
                      )}

                      {/* Rotation (slider + quick buttons) & Opacity */}
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          padding: 10,
                          borderRadius: "var(--radius-sm)",
                          background: "var(--bg-elevated)",
                          opacity: locked ? 0.55 : 1,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            fontSize: 11,
                            color: "var(--text-muted)",
                          }}
                        >
                          <span>
                            {selectedLayer.type === "photoSlot" ? "容器旋转" : "旋转角度"} (
                            {Math.round(selectedLayer.rotation)}°)
                          </span>
                          <input
                            className="input"
                            type="number"
                            disabled={locked}
                            value={Math.round(selectedLayer.rotation)}
                            onChange={(e) =>
                              handleUpdateLayer(selectedLayer.id, {
                                rotation: Number(e.target.value) || 0,
                              })
                            }
                            style={{ width: 64, height: 24, fontSize: 11, padding: "0 6px" }}
                          />
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          disabled={locked}
                          value={Math.max(-180, Math.min(180, Math.round(selectedLayer.rotation)))}
                          onChange={(e) =>
                            handleUpdateLayer(
                              selectedLayer.id,
                              { rotation: Number(e.target.value) },
                              false
                            )
                          }
                          style={{ width: "100%" }}
                        />
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                          {[
                            { label: "-15°", next: selectedLayer.rotation - 15 },
                            { label: "归正 0°", next: 0 },
                            { label: "+15°", next: selectedLayer.rotation + 15 },
                            { label: "+90°", next: selectedLayer.rotation + 90 },
                          ].map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              className="btn btn-sm"
                              disabled={locked}
                              style={{ height: 24, padding: 0, fontSize: 11 }}
                              onClick={() => {
                                const normalized = ((((btn.next + 180) % 360) + 360) % 360) - 180;
                                handleUpdateLayer(selectedLayer.id, { rotation: Math.round(normalized) });
                              }}
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  );
                })()}

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: "var(--text-muted)" }}>
                  <span>透明度 ({Math.round(selectedLayer.opacity * 100)}%)</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedLayer.opacity}
                    onChange={(e) =>
                      handleUpdateLayer(
                        selectedLayer.id,
                        { opacity: Number(e.target.value) },
                        false
                      )
                    }
                  />
                </label>

                {/* PhotoSlot specific crop/replace */}
                {selectedLayer.type === "photoSlot" && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600 }}>照片编辑与裁切</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => onOpenCameraForSlot(activePage.id, selectedLayer.id)}
                      >
                        <Camera size={12} /> 拍照替换
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload size={12} /> {selectedLayer.assetId ? "替换照片" : "选择照片"}
                      </button>
                    </div>

                    {selectedLayer.assetId && (() => {
                      const ast = assets.find((a) => a.id === selectedLayer.assetId);
                      const curTf = pinchPreview?.photoTransform ?? selectedLayer.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
                      const minScale = ast
                        ? computeMinCoverScale(
                            ast.width,
                            ast.height,
                            selectedLayer.width,
                            selectedLayer.height,
                            curTf.rotation
                          )
                        : 1;
                      const effScale = Math.max(minScale, curTf.scale);
                      return (
                        <>
                          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--text-muted)" }}>
                            <span>
                              画面缩放 ({(effScale * 100).toFixed(0)}%)
                            </span>
                            <input
                              type="range"
                              min={minScale}
                              max={Math.max(4, minScale + 1)}
                              step={0.02}
                              value={effScale}
                              onChange={(e) =>
                                updateClampedPhotoTransform(
                                  selectedLayer,
                                  { scale: Number(e.target.value) },
                                  false
                                )
                              }
                            />
                          </label>

                          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--text-muted)" }}>
                            <span>画面旋转 ({curTf.rotation}°)</span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={curTf.rotation}
                              onChange={(e) =>
                                updateClampedPhotoTransform(
                                  selectedLayer,
                                  { rotation: Number(e.target.value) },
                                  false
                                )
                              }
                            />
                          </label>

                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                fineCropSlotId === selectedLayer.id
                                  ? handleCommitFineCrop()
                                  : handleEnterFineCrop(selectedLayer.id)
                              }
                            >
                              <Crop size={12} />{" "}
                              {fineCropSlotId === selectedLayer.id ? "完成裁切" : "精细裁切"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                handleUpdateLayer(
                                  selectedLayer.id,
                                  { photoTransform: { ...DEFAULT_PHOTO_TRANSFORM } },
                                  !fineCropSlotId
                                )
                              }
                            >
                              重置构图
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* Text specific controls */}
                {selectedLayer.type === "text" && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-elevated)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600 }}>文字样式</div>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={selectedLayer.content}
                      onChange={(e) =>
                        handleUpdateLayer(selectedLayer.id, { content: e.target.value })
                      }
                    />
                    <select
                      className="select"
                      value={selectedLayer.fontFamily}
                      onChange={(e) =>
                        handleUpdateLayer(selectedLayer.id, { fontFamily: e.target.value })
                      }
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.family}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        字号
                        <input
                          className="input"
                          type="number"
                          min={12}
                          max={240}
                          value={selectedLayer.fontSize}
                          onChange={(e) =>
                            handleUpdateLayer(selectedLayer.id, {
                              fontSize: Math.max(12, Number(e.target.value) || 24),
                            })
                          }
                          style={{ height: 28, marginTop: 3 }}
                        />
                      </label>
                      <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        颜色
                        <input
                          type="color"
                          value={selectedLayer.color}
                          onChange={(e) =>
                            handleUpdateLayer(selectedLayer.id, { color: e.target.value })
                          }
                          style={{ width: "100%", height: 28, marginTop: 3, border: "none", background: "none" }}
                        />
                      </label>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      {(
                        [
                          ["left", "左对齐"],
                          ["center", "居中"],
                          ["right", "右对齐"],
                        ] as const
                      ).map(([al, lbl]) => (
                        <button
                          key={al}
                          type="button"
                          className={`btn btn-sm ${selectedLayer.align === al ? "btn-primary" : ""}`}
                          style={{ flex: 1, height: 26, fontSize: 11 }}
                          onClick={() => handleUpdateLayer(selectedLayer.id, { align: al })}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Layers Panel */}
          <div
            className="inspector-layers-section"
            style={{
              height: mobile ? undefined : 250,
              flex: mobile ? 1 : undefined,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            {!mobile && (
              <div
                style={{
                  padding: "10px 14px",
                  borderBottom: "1px solid var(--border-subtle)",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                }}
              >
                <Layers size={14} /> 图层顺序（从上到下）
              </div>
            )}

            <div style={{ flex: 1, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              {sortedLayersTopFirst.map((lyr, idx) => {
                const selected = lyr.id === selectedLayerId;
                const locked = isLayerEffectivelyLocked(lyr);
                return (
                  <div
                    key={lyr.id}
                    onClick={() => setSelectedLayerId(lyr.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      padding: "6px 8px",
                      borderRadius: "var(--radius-sm)",
                      background: selected ? "var(--accent-soft)" : "var(--bg-elevated)",
                      border: `1px solid ${selected ? "var(--accent)" : "transparent"}`,
                      cursor: "pointer",
                      fontSize: 12,
                    }}
                  >
                    <span
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        color: selected ? "var(--accent)" : "var(--text-primary)",
                        fontWeight: selected ? 600 : 400,
                      }}
                    >
                      {lyr.type === "photoSlot" ? (
                        <ImageIcon size={12} style={{ flexShrink: 0 }} />
                      ) : lyr.type === "sticker" ? (
                        <Sparkles size={12} style={{ flexShrink: 0 }} />
                      ) : lyr.type === "text" ? (
                        <Type size={12} style={{ flexShrink: 0 }} />
                      ) : (
                        <Layers size={12} style={{ flexShrink: 0 }} />
                      )}
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {lyr.name}
                      </span>
                      {lyr.type === "sticker" &&
                        isFullscreenStickerId(lyr.stickerId) &&
                        lyr.overlayCoverage === "photos" && (
                          <span
                            style={{
                              flexShrink: 0,
                              fontSize: 9.5,
                              padding: "1px 5px",
                              borderRadius: 999,
                              background: "var(--accent-soft)",
                              color: "var(--accent)",
                              fontWeight: 600,
                            }}
                          >
                            仅照片
                          </span>
                        )}
                    </span>
                    <div style={{ display: "flex", gap: 2 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        style={{ color: locked ? "var(--accent)" : "var(--text-muted)" }}
                        onClick={() => handleUpdateLayer(lyr.id, { locked: !locked })}
                        title={locked ? "已锁定（点击解锁）" : "点击锁定"}
                      >
                        {locked ? <Lock size={11} /> : <Unlock size={11} />}
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        disabled={idx === 0}
                        onClick={() => moveLayerOrder(lyr.id, "up")}
                        title="上移一层"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        disabled={idx === sortedLayersTopFirst.length - 1}
                        onClick={() => moveLayerOrder(lyr.id, "down")}
                        title="下移一层"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Locked Paper / Background layer at bottom */}
              {(() => {
                const paperDesc = describeBackground(activePage.background);
                return (
                  <div
                    data-testid="layers-paper-row"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      padding: "6px 8px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-input)",
                      color: "var(--text-muted)",
                      fontSize: 11,
                      marginTop: 2,
                    }}
                    title={`当前页面纸张：${paperDesc.kindLabel}（${paperDesc.name}）`}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                        overflow: "hidden",
                      }}
                    >
                      <StickyNote size={12} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        页面纸张（锁定底层）
                      </span>
                      <span
                        style={{
                          flexShrink: 0,
                          fontSize: 9.5,
                          padding: "1px 5px",
                          borderRadius: 999,
                          background: "rgba(0, 0, 0, 0.05)",
                          color: "var(--text-secondary)",
                          fontWeight: 500,
                        }}
                      >
                        {paperDesc.shortKindLabel}
                      </span>
                    </span>
                    <Lock size={11} style={{ flexShrink: 0 }} />
                  </div>
                );
              })()}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom full-width Pages management bar */}
      <PagesBar
        aspectRatio={zine.aspectRatio}
        pages={pages}
        activePageId={activePage.id}
        busy={explicitSaving || pageActionBusy}
        onSelectPage={(pid) =>
          runWithDraftGuard("切换页面", () => flushBeforeNavigate(() => onSwitchPage(pid)))
        }
        onAddPage={() =>
          runWithDraftGuard("新增空白页面", () => {
            setPageActionBusy(true);
            flushBeforeNavigate(() => onAddPage()).finally(() => setPageActionBusy(false));
          })
        }
        onDuplicatePage={(pid) =>
          runWithDraftGuard("复制页面", () => {
            setPageActionBusy(true);
            flushBeforeNavigate(() => onDuplicatePage(pid)).finally(() =>
              setPageActionBusy(false)
            );
          })
        }
        onRequestDeletePage={(page) =>
          runWithDraftGuard("删除页面", () => handleRequestDeletePage(page))
        }
        onReorderPages={(fromIdx, toIdx) =>
          runWithDraftGuard("调整页面顺序", () => {
            setPageActionBusy(true);
            flushBeforeNavigate(() => onReorderPages(fromIdx, toIdx)).finally(() =>
              setPageActionBusy(false)
            );
          })
        }
      />

      {/* Unconfirmed Sticker Draft Guard Modal */}
      <Modal
        open={Boolean(pendingDraftGuard)}
        onClose={() => setPendingDraftGuard(null)}
        title="存在未确认的试用贴纸"
        maxWidth={450}
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPendingDraftGuard(null)}
            >
              继续编辑
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const action = pendingDraftGuard?.run;
                setPendingDraftGuard(null);
                handleCancelNormalDraft();
                handleCancelFullscreenDraft();
                if (action) void action();
              }}
            >
              放弃试用并继续
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const action = pendingDraftGuard?.run;
                setPendingDraftGuard(null);
                if (normalDraftRef.current) handleConfirmNormalDraft();
                if (fullscreenDraftRef.current) handleConfirmFullscreenDraft();
                if (action) void action();
              }}
            >
              确认添加并继续
            </button>
          </>
        }
      >
        {pendingDraftGuard && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="alert-warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                即将执行「<strong>{pendingDraftGuard.actionLabel}</strong>」，当前画布上还有未确认的试用贴纸
                {normalDraft ? `「${normalDraft.name}」` : ""}
                {fullscreenDraft
                  ? fullscreenDraft.mode === "remove"
                    ? "（移除主全屏装饰预览）"
                    : `「${fullscreenDraft.sticker?.name ?? ""}」`
                  : ""}
                。
              </span>
            </div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              未确认的试用贴纸不会自动保存或进入导出。您可以先将其确认添加为正式图层，或直接放弃本次试用后继续。
            </div>
          </div>
        )}
      </Modal>

      {/* Template switch photo-overflow protection modal */}
      <Modal
        open={Boolean(pendingTemplateSwitch)}
        onClose={() => setPendingTemplateSwitch(null)}
        title="切换模板 · 照片位数量提示"
        maxWidth={460}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPendingTemplateSwitch(null)}
            >
              取消切换
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (!pendingTemplateSwitch) return;
                const tpl = pendingTemplateSwitch.template;
                setPendingTemplateSwitch(null);
                commitTemplateSwitch(tpl);
              }}
            >
              继续切换（保留照片在照片池）
            </button>
          </>
        }
      >
        {pendingTemplateSwitch && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="alert-warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                新模板「<strong>{pendingTemplateSwitch.template.templateName}</strong>」有{" "}
                <strong>{pendingTemplateSwitch.template.photoSlotCount}</strong> 个照片位，当前页已放置{" "}
                <strong>{pendingTemplateSwitch.filledCount}</strong> 张照片。
              </span>
            </div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.65 }}>
              切换后将按顺序保留前 {pendingTemplateSwitch.template.photoSlotCount} 张照片及滤镜；多出的{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {pendingTemplateSwitch.overflowCount} 张照片不会被删除
              </strong>
              ，仍安全保存在本工程的「照片池」中，随时可重新选用。您也可以随时使用{" "}
              <span className="mono">Cmd/Ctrl + Z</span> 撤销本次切换。
            </div>
          </div>
        )}
      </Modal>

      {/* Delete page confirmation modal */}
      <Modal
        open={Boolean(pendingDeletePage)}
        onClose={() => setPendingDeletePage(null)}
        title="确认删除页面"
        maxWidth={420}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPendingDeletePage(null)}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (!pendingDeletePage) return;
                const pid = pendingDeletePage.id;
                setPendingDeletePage(null);
                setPageActionBusy(true);
                flushBeforeNavigate(() => onDeletePage(pid)).finally(() =>
                  setPageActionBusy(false)
                );
              }}
            >
              确认删除
            </button>
          </>
        }
      >
        {pendingDeletePage && (
          <div style={{ fontSize: 13, lineHeight: 1.65, color: "var(--text-secondary)" }}>
            确定删除{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              P{pendingDeletePage.index + 1}（{pendingDeletePage.label}）
            </strong>{" "}
            吗？
            <br />
            该页的排版将被移除，但页面中使用的原始照片仍会保留在当前工程的「照片池」中，不会影响其他页面。
          </div>
        )}
      </Modal>

      {/* Quick photo chooser when clicking an empty photo slot directly on the canvas */}
      <Modal
        open={Boolean(emptySlotPromptId)}
        onClose={() => setEmptySlotPromptId(null)}
        title="添加照片到此容器"
        maxWidth={440}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ height: 44 }}
              onClick={() => {
                const sid = emptySlotPromptId ?? undefined;
                setEmptySlotPromptId(null);
                onOpenCameraForSlot(activePage.id, sid);
              }}
            >
              <Camera size={16} /> 相机拍照
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 44 }}
              onClick={() => {
                setEmptySlotPromptId(null);
                fileInputRef.current?.click();
              }}
            >
              <Upload size={16} /> 本地导入照片
            </button>
          </div>

          {zineAssets.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                或从本工程照片池快速选用：
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 8,
                  maxHeight: 190,
                  overflowY: "auto",
                }}
              >
                {zineAssets.map((ast) => (
                  <button
                    key={ast.id}
                    type="button"
                    onClick={() => {
                      const sid = emptySlotPromptId ?? undefined;
                      setEmptySlotPromptId(null);
                      assignAssetToSlot(ast.id, "original", sid);
                    }}
                    style={{
                      aspectRatio: "1",
                      borderRadius: 6,
                      overflow: "hidden",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-input)",
                      padding: 0,
                    }}
                  >
                    <img
                      src={ast.thumbnailDataUrl}
                      alt="工程照片"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
