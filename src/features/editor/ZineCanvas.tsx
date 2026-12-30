import { MOBILE_STAGE_PAD, useMobile } from "./mobile";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Line,
  Rect,
  Stage,
  Text as KonvaText,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FlipHorizontal2,
  Layers,
  Lock,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { ASPECT_SPECS } from "../../types/zine";
import type {
  AspectRatio,
  BackgroundConfig,
  DecorLayer,
  FullscreenStickerDraft,
  NormalStickerDraft,
  OverlayCoverage,
  PhotoSlotLayer,
  PhotoTransform,
  StickerLayer,
  TextLayer,
  ZineLayer,
  ZinePage,
} from "../../types/zine";
import {
  computeCoverFitScale,
  drawBackgroundToContext,
} from "../export/pageRenderer";
import {
  getCachedStaticAssetImage,
  getFilteredPhotoCanvas,
} from "../zine/photoAssets";
import {
  drawFullscreenPatternHitToContext,
  drawFullscreenPatternToContext,
  isFullscreenPatternSticker,
} from "../zine/fullscreenPattern";
import { isFullscreenStickerId } from "../zine/assetsCatalog";
import {
  clampPhotoTransform,
  DEFAULT_PHOTO_TRANSFORM,
  isLayerEffectivelyLocked,
} from "./photoTransformMath";
import {
  appendPhotoSlotsUnionClipPath,
  getEffectiveOverlayCoverage,
  getFilledPhotoSlots,
  getVisualRenderOrder,
  isPhotoCoveredFullscreenSticker,
} from "./overlayMask";

const NORMAL_DRAFT_NODE_ID = "__normal_sticker_draft__";

/** Crisp curved rotate cursor centered at (12, 12) */
const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%231d1d1f' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-3-6.7L21 8'/%3E%3Cpath d='M21 3v5h-5'/%3E%3C/svg%3E") 12 12, grab`;

const ROTATE_ACTIVE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%230071e3' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-3-6.7L21 8'/%3E%3Cpath d='M21 3v5h-5'/%3E%3C/svg%3E") 12 12, grabbing`;

function normalizeAngleDeg(deg: number): number {
  let n = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (n <= -180) n = 180;
  return Math.round(n * 10) / 10;
}

interface ActiveRotationState {
  targetId: string;
  rotation: number;
  shiftSnap: boolean;
  clientX: number;
  clientY: number;
}

interface ZineCanvasProps {
  page: ZinePage;
  aspectRatio: AspectRatio;
  zoom: number;
  selectedLayerId: string | null;
  photoEditMode: "content" | "frame";
  fineCropSlotId: string | null;
  normalDraft: NormalStickerDraft | null;
  fullscreenDraft: FullscreenStickerDraft | null;
  viewportHostRef?: React.RefObject<HTMLDivElement | null>;
  onEditText?: (id: string) => void;
  onSelectLayer: (layerId: string | null) => void;
  onUpdateLayer: (layerId: string, patch: Partial<ZineLayer>, commitHistory?: boolean) => void;
  onEmptySlotClick: (slotId: string) => void;
  onEnterFineCrop: (slotId: string) => void;
  onExitFineCropCommit: () => void;
  onUpdateNormalDraft: (patch: Partial<NormalStickerDraft>) => void;
  onConfirmNormalDraft: () => void;
  onCancelNormalDraft: () => void;
  onConfirmFullscreenDraft: () => void;
  onCancelFullscreenDraft: () => void;
  onStackFullscreenDraft?: () => void;
  onChangeFullscreenDraftCoverage?: (coverage: OverlayCoverage) => void;
  onChangeLayerCoverage?: (layerId: string, coverage: OverlayCoverage) => void;
  onDuplicateLayer: (layerId: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onMoveLayerOrder: (layerId: string, dir: "up" | "down") => void;
  onToggleFlipX: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  onDropSticker?: (stickerId: string, logicalX: number, logicalY: number) => void;
}

const BackgroundCanvasNode: React.FC<{
  bg: BackgroundConfig;
  width: number;
  height: number;
}> = ({ bg, width, height }) => {
  const [textureImg, setTextureImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let active = true;
    if (bg.type !== "texture" || !bg.textureUrl) {
      setTextureImg(null);
      return;
    }
    getCachedStaticAssetImage(bg.textureUrl)
      .then((img) => {
        if (active) setTextureImg(img);
      })
      .catch(() => {
        if (active) setTextureImg(null);
      });
    return () => {
      active = false;
    };
  }, [bg.type, bg.textureUrl]);

  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d")!;
    drawBackgroundToContext(ctx, bg, width, height, textureImg);
    return c;
  }, [bg.type, bg.color, bg.patternId, bg.textureUrl, textureImg, width, height]);

  return <KonvaImage image={canvas} x={0} y={0} width={width} height={height} listening={false} />;
};

const FullscreenPatternNode: React.FC<{
  stickerId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  flipX?: boolean;
  locked: boolean;
  onClick: () => void;
  onInteractStart?: () => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void;
  nodeRef: (node: Konva.Group | null) => void;
}> = ({
  stickerId,
  x,
  y,
  width,
  height,
  rotation,
  opacity,
  flipX,
  locked,
  onClick,
  onInteractStart,
  onDragEnd,
  onTransformEnd,
  nodeRef,
}) => {
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    const ctx = c.getContext("2d")!;
    drawFullscreenPatternToContext(ctx, stickerId, c.width, c.height);
    return c;
  }, [stickerId, width, height]);

  return (
    <Group
      ref={nodeRef}
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      width={width}
      height={height}
      rotation={rotation}
      opacity={opacity}
      listening={!locked}
      draggable={!locked}
      onMouseDown={
        locked
          ? undefined
          : (e) => {
              e.cancelBubble = true;
              onClick();
            }
      }
      onClick={
        locked
          ? undefined
          : (e) => {
              e.cancelBubble = true;
              onClick();
            }
      }
      onTap={
        locked
          ? undefined
          : (e) => {
              e.cancelBubble = true;
              onClick();
            }
      }
      onDragStart={locked ? undefined : onInteractStart}
      onDragEnd={locked ? undefined : onDragEnd}
      onTransformStart={locked ? undefined : onInteractStart}
      onTransformEnd={locked ? undefined : onTransformEnd}
    >
      <KonvaImage
        image={canvas}
        x={width / 2}
        y={height / 2}
        offsetX={width / 2}
        offsetY={height / 2}
        width={width}
        height={height}
        scaleX={flipX ? -1 : 1}
        scaleY={1}
        hitFunc={
          locked
            ? undefined
            : (ctx, shape) => {
                drawFullscreenPatternHitToContext(
                  ctx as unknown as Parameters<typeof drawFullscreenPatternHitToContext>[0],
                  shape,
                  stickerId,
                  width,
                  height
                );
              }
        }
      />
    </Group>
  );
};

const StaticUrlImageNode: React.FC<{
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  flipX?: boolean;
  locked: boolean;
  isDraft?: boolean;
  onClick: () => void;
  onInteractStart?: () => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void;
  nodeRef: (node: Konva.Group | null) => void;
}> = ({
  url,
  x,
  y,
  width,
  height,
  rotation,
  opacity,
  flipX,
  locked,
  isDraft,
  onClick,
  onInteractStart,
  onDragEnd,
  onTransformEnd,
  nodeRef,
}) => {
  // Tag image with its source URL to eliminate async race-condition flashes when rapidly switching stickers
  const [loaded, setLoaded] = useState<{ url: string; img: HTMLImageElement } | null>(null);

  useEffect(() => {
    let active = true;
    getCachedStaticAssetImage(url)
      .then((img) => {
        if (active) setLoaded({ url, img });
      })
      .catch(() => {
        if (active) setLoaded(null);
      });
    return () => {
      active = false;
    };
  }, [url]);

  const currentImg = loaded && loaded.url === url ? loaded.img : undefined;

  return (
    <Group
      ref={nodeRef}
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      width={width}
      height={height}
      rotation={rotation}
      opacity={opacity}
      listening={!locked}
      draggable={!locked}
      onClick={locked ? undefined : onClick}
      onTap={locked ? undefined : onClick}
      onDragStart={locked ? undefined : onInteractStart}
      onDragEnd={locked ? undefined : onDragEnd}
      onTransformStart={locked ? undefined : onInteractStart}
      onTransformEnd={locked ? undefined : onTransformEnd}
    >
      {isDraft && !currentImg && (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill="rgba(0, 113, 227, 0.08)"
          stroke="#0071E3"
          strokeWidth={1.5}
          dash={[6, 4]}
          cornerRadius={6}
        />
      )}
      <KonvaImage
        image={currentImg}
        x={width / 2}
        y={height / 2}
        offsetX={width / 2}
        offsetY={height / 2}
        width={width}
        height={height}
        scaleX={flipX ? -1 : 1}
        scaleY={1}
      />
    </Group>
  );
};

const PhotoSlotNode: React.FC<{
  layer: PhotoSlotLayer;
  isSelected: boolean;
  isFrameLocked: boolean;
  photoEditMode: "content" | "frame";
  isFineCropTarget: boolean;
  dimmed: boolean;
  overrideRotation?: number;
  onSelect: () => void;
  onEmptyDblClick: () => void;
  onFilledDblClick: () => void;
  onInteractStart?: () => void;
  onInteractEnd?: () => void;
  onUpdateLayer: (patch: Partial<PhotoSlotLayer>, commitHistory?: boolean) => void;
  onLiveCropTransform?: (tf: PhotoTransform | null) => void;
  onPhotoCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  nodeRef: (node: Konva.Group | null) => void;
}> = ({
  layer,
  isSelected,
  isFrameLocked,
  photoEditMode,
  isFineCropTarget,
  dimmed,
  overrideRotation,
  onSelect,
  onEmptyDblClick,
  onFilledDblClick,
  onInteractStart,
  onInteractEnd,
  onUpdateLayer,
  onLiveCropTransform,
  onPhotoCanvasReady,
  nodeRef,
}) => {
  const [filteredState, setFilteredState] = useState<{
    assetId: string;
    canvas: HTMLCanvasElement;
  } | null>(null);
  const konvaImageRef = useRef<Konva.Image | null>(null);

  const filteredCanvas =
    filteredState && filteredState.assetId === layer.assetId ? filteredState.canvas : null;

  useEffect(() => {
    let active = true;
    const assetId = layer.assetId;
    if (!assetId) {
      setFilteredState(null);
      return;
    }
    const filterId = layer.filterId || "original";
    getFilteredPhotoCanvas(assetId, filterId, 1200)
      .then((c) => {
        if (active && c) setFilteredState({ assetId, canvas: c });
      })
      .catch(async () => {
        if (!active) return;
        if (filterId !== "original") {
          try {
            const fallback = await getFilteredPhotoCanvas(assetId, "original", 1200);
            if (active && fallback) {
              setFilteredState({ assetId, canvas: fallback });
              return;
            }
          } catch {
            // Keep existing canvas if fallback also fails
          }
        }
      });
    return () => {
      active = false;
    };
  }, [layer.assetId, layer.filterId]);

  useEffect(() => {
    konvaImageRef.current?.getLayer()?.batchDraw();
  }, [filteredCanvas]);

  useEffect(() => {
    if (isFineCropTarget) {
      onPhotoCanvasReady?.(filteredCanvas);
    }
  }, [isFineCropTarget, filteredCanvas, onPhotoCanvasReady]);

  const rawTf = layer.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
  const tf = useMemo(() => {
    if (!filteredCanvas) return rawTf;
    return clampPhotoTransform(
      rawTf,
      filteredCanvas.width,
      filteredCanvas.height,
      layer.width,
      layer.height
    );
  }, [rawTf, filteredCanvas, layer.width, layer.height]);

  const hasPhoto = Boolean(layer.assetId);
  const contentPanActive =
    hasPhoto && (isFineCropTarget || isFrameLocked || photoEditMode === "content");
  const frameDraggable = !isFrameLocked && !contentPanActive && !isFineCropTarget;

  let drawW = layer.width;
  let drawH = layer.height;
  if (filteredCanvas) {
    const baseScale = computeCoverFitScale(
      filteredCanvas.width,
      filteredCanvas.height,
      layer.width,
      layer.height
    );
    drawW = filteredCanvas.width * baseScale;
    drawH = filteredCanvas.height * baseScale;
  }

  return (
    <Group
      ref={nodeRef}
      x={layer.x + layer.width / 2}
      y={layer.y + layer.height / 2}
      offsetX={layer.width / 2}
      offsetY={layer.height / 2}
      width={layer.width}
      height={layer.height}
      rotation={overrideRotation ?? layer.rotation}
      opacity={dimmed ? layer.opacity * 0.28 : layer.opacity}
      draggable={frameDraggable}
      clipFunc={(ctx) => {
        const r = Math.max(
          0,
          Math.min(layer.cornerRadius ?? 0, layer.width / 2, layer.height / 2)
        );
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(layer.width - r, 0);
        ctx.quadraticCurveTo(layer.width, 0, layer.width, r);
        ctx.lineTo(layer.width, layer.height - r);
        ctx.quadraticCurveTo(layer.width, layer.height, layer.width - r, layer.height);
        ctx.lineTo(r, layer.height);
        ctx.quadraticCurveTo(0, layer.height, 0, layer.height - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
      }}
      onMouseDown={(e) => {
        e.cancelBubble = true;
        if (!isSelected) onSelect();
      }}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect();
      }}
      onDblClick={(e) => {
        e.cancelBubble = true;
        onSelect();
        if (hasPhoto) onFilledDblClick();
        else onEmptyDblClick();
      }}
      onTap={onSelect}
      onDblTap={(e) => {
        e.cancelBubble = true;
        onSelect();
        if (hasPhoto) onFilledDblClick();
        else onEmptyDblClick();
      }}
      onWheel={(e) => {
        if (!hasPhoto || !filteredCanvas || (!isSelected && !isFineCropTarget)) return;
        e.evt.preventDefault();
        e.cancelBubble = true;
        const factor = e.evt.deltaY < 0 ? 1.07 : 1 / 1.07;
        const nextTf = clampPhotoTransform(
          {
            ...tf,
            scale: tf.scale * factor,
          },
          filteredCanvas.width,
          filteredCanvas.height,
          layer.width,
          layer.height
        );
        if (isFineCropTarget) onLiveCropTransform?.(nextTf);
        onUpdateLayer({ photoTransform: nextTf }, false);
      }}
      onDragStart={() => {
        if (frameDraggable) onInteractStart?.();
      }}
      onDragEnd={(e) => {
        onInteractEnd?.();
        if (!frameDraggable) return;
        const node = e.target;
        onUpdateLayer(
          {
            x: Math.round(node.x() - layer.width / 2),
            y: Math.round(node.y() - layer.height / 2),
          },
          true
        );
      }}
      onTransformStart={() => {
        if (!isFrameLocked) onInteractStart?.();
      }}
      onTransformEnd={(e) => {
        onInteractEnd?.();
        if (isFrameLocked) return;
        const node = e.target;
        const sx = Math.abs(node.scaleX());
        const sy = Math.abs(node.scaleY());
        node.scaleX(1);
        node.scaleY(1);
        const nextW = Math.max(40, Math.round(layer.width * sx));
        const nextH = Math.max(40, Math.round(layer.height * sy));
        const nextTf = filteredCanvas
          ? clampPhotoTransform(tf, filteredCanvas.width, filteredCanvas.height, nextW, nextH)
          : tf;
        onUpdateLayer(
          {
            width: nextW,
            height: nextH,
            x: Math.round(node.x() - nextW / 2),
            y: Math.round(node.y() - nextH / 2),
            rotation: Math.round(node.rotation() * 10) / 10,
            ...(hasPhoto ? { photoTransform: nextTf } : {}),
          },
          true
        );
      }}
    >
      {!hasPhoto ? (
        <>
          <Rect
            x={0}
            y={0}
            width={layer.width}
            height={layer.height}
            fill="#F2F2F7"
            stroke="#AEAEB2"
            strokeWidth={2}
            dash={[12, 8]}
            cornerRadius={layer.cornerRadius ?? 0}
          />
          <KonvaText
            x={0}
            y={layer.height / 2 - 18}
            width={layer.width}
            text={`+ ${(layer.placeholderLabel || "双击添加照片").replace(/^点击/, "双击")}`}
            fontSize={28}
            fontStyle="bold"
            fill="#6E6E73"
            align="center"
          />
        </>
      ) : (
        <>
          <Rect x={0} y={0} width={layer.width} height={layer.height} fill="#111318" />
          {filteredCanvas && (
            <KonvaImage
              ref={konvaImageRef}
              image={filteredCanvas}
              x={layer.width / 2 + tf.offsetX}
              y={layer.height / 2 + tf.offsetY}
              offsetX={drawW / 2}
              offsetY={drawH / 2}
              width={drawW}
              height={drawH}
              scaleX={tf.scale}
              scaleY={tf.scale}
              rotation={tf.rotation}
              draggable={contentPanActive}
              onDragStart={(e) => {
                e.cancelBubble = true;
                if (!isSelected) onSelect();
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const imgNode = e.target;
                const candidate: PhotoTransform = {
                  ...tf,
                  offsetX: imgNode.x() - layer.width / 2,
                  offsetY: imgNode.y() - layer.height / 2,
                };
                const clamped = clampPhotoTransform(
                  candidate,
                  filteredCanvas.width,
                  filteredCanvas.height,
                  layer.width,
                  layer.height
                );
                imgNode.x(layer.width / 2 + clamped.offsetX);
                imgNode.y(layer.height / 2 + clamped.offsetY);
                if (isFineCropTarget) {
                  onLiveCropTransform?.(clamped);
                }
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                const imgNode = e.target;
                const candidate: PhotoTransform = {
                  ...tf,
                  offsetX: imgNode.x() - layer.width / 2,
                  offsetY: imgNode.y() - layer.height / 2,
                };
                const clamped = clampPhotoTransform(
                  candidate,
                  filteredCanvas.width,
                  filteredCanvas.height,
                  layer.width,
                  layer.height
                );
                imgNode.x(layer.width / 2 + clamped.offsetX);
                imgNode.y(layer.height / 2 + clamped.offsetY);
                if (isFineCropTarget) {
                  onLiveCropTransform?.(clamped);
                }
                onUpdateLayer({ photoTransform: clamped }, !isFineCropTarget);
              }}
            />
          )}
        </>
      )}
    </Group>
  );
};

export const ZineCanvas: React.FC<ZineCanvasProps> = ({
  page,
  aspectRatio,
  zoom,
  selectedLayerId,
  photoEditMode,
  fineCropSlotId,
  normalDraft,
  fullscreenDraft,
  viewportHostRef,
  onEditText,
  onSelectLayer: selectLayer,
  onUpdateLayer,
  onEmptySlotClick,
  onEnterFineCrop,
  onExitFineCropCommit,
  onUpdateNormalDraft,
  onConfirmNormalDraft,
  onCancelNormalDraft,
  onConfirmFullscreenDraft,
  onCancelFullscreenDraft,
  onStackFullscreenDraft,
  onChangeFullscreenDraftCoverage,
  onChangeLayerCoverage,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerOrder,
  onToggleFlipX,
  onToggleLock,
  onDropSticker,
}) => {
  const spec = ASPECT_SPECS[aspectRatio];
  const nodeMapRef = useRef<Map<string, Konva.Node>>(new Map());
  const stageRef = useRef<Konva.Stage | null>(null);
  const trRef = useRef<Konva.Transformer | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<string>("");
  const [fineCropCanvas, setFineCropCanvas] = useState<HTMLCanvasElement | null>(null);
  const [liveCropTransform, setLiveCropTransform] = useState<PhotoTransform | null>(null);
  const [isInteracting, setIsInteracting] = useState<boolean>(false);
  const [activeRotation, setActiveRotation] = useState<ActiveRotationState | null>(null);
  const [viewportTick, setViewportTick] = useState<number>(0);

  // Re-clamp floating toolbar on host viewport scroll/resize
  useEffect(() => {
    const host = viewportHostRef?.current;
    if (!host) return;
    const onScrollOrResize = () => setViewportTick((t) => t + 1);
    host.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      host.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [viewportHostRef]);

  const sortedLayers = useMemo(
    () => [...page.layers].sort((a, b) => a.zIndex - b.zIndex),
    [page.layers]
  );

  // Build visual display list with ephemeral fullscreen preview merged in-place without mutating page.layers
  const displayLayers = useMemo(() => {
    if (!fullscreenDraft) return sortedLayers;

    if (fullscreenDraft.mode === "remove" && fullscreenDraft.targetLayerId) {
      return sortedLayers.filter((l) => l.id !== fullscreenDraft.targetLayerId);
    }

    if (fullscreenDraft.mode === "replace" && fullscreenDraft.sticker) {
      if (fullscreenDraft.targetLayerId) {
        return sortedLayers.map((l) => {
          if (l.id !== fullscreenDraft.targetLayerId || l.type !== "sticker") return l;
          return {
            ...l,
            name: fullscreenDraft.sticker!.name,
            stickerId: fullscreenDraft.sticker!.id,
            assetUrl: fullscreenDraft.sticker!.file,
            format: fullscreenDraft.sticker!.format,
            overlayCoverage: fullscreenDraft.coverage,
            locked: true, // Non-interactive during ephemeral preview
          } as StickerLayer;
        });
      }
      const maxZ = sortedLayers.reduce((m, l) => Math.max(m, l.zIndex), 20);
      const previewLayer: StickerLayer = {
        id: "__fullscreen_preview__",
        type: "sticker",
        name: fullscreenDraft.sticker.name,
        stickerId: fullscreenDraft.sticker.id,
        assetUrl: fullscreenDraft.sticker.file,
        format: fullscreenDraft.sticker.format,
        x: 0,
        y: 0,
        width: spec.logicalWidth,
        height: spec.logicalHeight,
        rotation: 0,
        opacity: 0.92,
        zIndex: maxZ + 1,
        locked: true,
        origin: "user",
        fullscreenRole: "primary",
        overlayCoverage: fullscreenDraft.coverage,
      };
      return [...sortedLayers, previewLayer];
    }

    if (fullscreenDraft.mode === "stack" && fullscreenDraft.sticker) {
      const maxZ = sortedLayers.reduce((m, l) => Math.max(m, l.zIndex), 20);
      const previewLayer: StickerLayer = {
        id: "__fullscreen_preview__",
        type: "sticker",
        name: fullscreenDraft.sticker.name,
        stickerId: fullscreenDraft.sticker.id,
        assetUrl: fullscreenDraft.sticker.file,
        format: fullscreenDraft.sticker.format,
        x: 0,
        y: 0,
        width: spec.logicalWidth,
        height: spec.logicalHeight,
        rotation: 0,
        opacity: 0.92,
        zIndex: maxZ + 1,
        locked: true,
        origin: "user",
        fullscreenRole: "extra",
        overlayCoverage: fullscreenDraft.coverage,
      };
      return [...sortedLayers, previewLayer];
    }

    return sortedLayers;
  }, [sortedLayers, fullscreenDraft, spec.logicalWidth, spec.logicalHeight]);

  const filledPhotoSlots = useMemo(
    () => getFilledPhotoSlots(displayLayers),
    [displayLayers]
  );

  const renderLayers = useMemo(
    () => getVisualRenderOrder(displayLayers),
    [displayLayers]
  );

  const selectedLayer = useMemo(
    () => page.layers.find((l) => l.id === selectedLayerId) ?? null,
    [page.layers, selectedLayerId]
  );

  const fineCropLayer = useMemo(
    () =>
      fineCropSlotId
        ? (page.layers.find(
            (l) => l.id === fineCropSlotId && l.type === "photoSlot" && Boolean(l.assetId)
          ) as PhotoSlotLayer | undefined)
        : undefined,
    [fineCropSlotId, page.layers]
  );

  useEffect(() => {
    setLiveCropTransform(null);
  }, [fineCropSlotId, fineCropLayer?.photoTransform]);

  // Active transformable target: either normalDraft (takes priority) or selected unlocked formal layer
  const transformTarget = useMemo<{
    id: string;
    isDraft: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    keepRatio: boolean;
    anchors: string[];
  } | null>(() => {
    if (fineCropSlotId) return null;

    if (normalDraft) {
      const rot =
        activeRotation && activeRotation.targetId === NORMAL_DRAFT_NODE_ID
          ? activeRotation.rotation
          : normalDraft.rotation;
      return {
        id: NORMAL_DRAFT_NODE_ID,
        isDraft: true,
        x: normalDraft.x,
        y: normalDraft.y,
        width: normalDraft.width,
        height: normalDraft.height,
        rotation: rot,
        keepRatio: true,
        anchors: ["top-left", "top-right", "bottom-left", "bottom-right"],
      };
    }

    if (!selectedLayer || editingTextId === selectedLayer.id) return null;
    if (isLayerEffectivelyLocked(selectedLayer)) return null;
    if (selectedLayer.type === "photoSlot" && selectedLayer.assetId && photoEditMode === "content") {
      return null;
    }

    const isNormalSticker =
      selectedLayer.type === "sticker" && !isFullscreenStickerId(selectedLayer.stickerId);
    const isSvgDecor = selectedLayer.type === "decor" && selectedLayer.shape === "svg";
    const keepRatio = isNormalSticker || isSvgDecor;
    const anchors = keepRatio
      ? ["top-left", "top-right", "bottom-left", "bottom-right"]
      : selectedLayer.type === "text"
        ? ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right"]
        : [
            "top-left",
            "top-center",
            "top-right",
            "middle-right",
            "bottom-right",
            "bottom-center",
            "bottom-left",
            "middle-left",
          ];

    const rot =
      activeRotation && activeRotation.targetId === selectedLayer.id
        ? activeRotation.rotation
        : selectedLayer.rotation;

    return {
      id: selectedLayer.id,
      isDraft: false,
      x: selectedLayer.x,
      y: selectedLayer.y,
      width: selectedLayer.width,
      height: selectedLayer.height,
      rotation: rot,
      keepRatio,
      anchors,
    };
  }, [normalDraft, selectedLayer, editingTextId, fineCropSlotId, photoEditMode, activeRotation]);

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    if (!transformTarget) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const node = nodeMapRef.current.get(transformTarget.id);
    if (node) {
      tr.nodes([node]);
      tr.forceUpdate();
      tr.getLayer()?.batchDraw();
    } else {
      tr.nodes([]);
    }
  }, [transformTarget, displayLayers, normalDraft]);

  const editingTextLayer = useMemo(
    () =>
      editingTextId
        ? (page.layers.find((l) => l.id === editingTextId && l.type === "text") as
            | TextLayer
            | undefined)
        : undefined,
    [editingTextId, page.layers]
  );

  const commitTextEdit = () => {
    if (!editingTextLayer) return;
    onUpdateLayer(editingTextLayer.id, { content: textDraft }, true);
    setEditingTextId(null);
  };

  const mobile = useMobile();
  const STAGE_PAD = mobile ? MOBILE_STAGE_PAD : 42;
  function onSelectLayer(id: string | null) {
    if (!viewportHostRef?.current?.dataset.pinching) selectLayer(id);
  }
  const artW = spec.logicalWidth * zoom;
  const artH = spec.logicalHeight * zoom;

  const startCornerRotation = (
    e: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
    target: NonNullable<typeof transformTarget>
  ) => {
    e.cancelBubble = true;
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.container().getBoundingClientRect();
    const centerClientX = rect.left + STAGE_PAD + (target.x + target.width / 2) * zoom;
    const centerClientY = rect.top + STAGE_PAD + (target.y + target.height / 2) * zoom;

    const getPointerXY = (evt: MouseEvent | TouchEvent) => {
      if ("touches" in evt && evt.touches.length > 0) {
        return { x: evt.touches[0].clientX, y: evt.touches[0].clientY };
      }
      if ("changedTouches" in evt && evt.changedTouches.length > 0) {
        return { x: evt.changedTouches[0].clientX, y: evt.changedTouches[0].clientY };
      }
      const me = evt as MouseEvent;
      return { x: me.clientX, y: me.clientY };
    };

    const startPt = getPointerXY(e.evt);
    const startAngle =
      (Math.atan2(startPt.y - centerClientY, startPt.x - centerClientX) * 180) / Math.PI;
    const initialRotation = target.rotation || 0;
    let latestRotation = initialRotation;
    let didMove = false;

    document.body.style.cursor = ROTATE_ACTIVE_CURSOR;
    stage.container().style.cursor = ROTATE_ACTIVE_CURSOR;

    setActiveRotation({
      targetId: target.id,
      rotation: initialRotation,
      shiftSnap: "shiftKey" in e.evt ? Boolean(e.evt.shiftKey) : false,
      clientX: startPt.x,
      clientY: startPt.y,
    });

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      const pt = getPointerXY(ev);
      const curAngle = (Math.atan2(pt.y - centerClientY, pt.x - centerClientX) * 180) / Math.PI;
      let nextRot = normalizeAngleDeg(initialRotation + (curAngle - startAngle));
      const shift = "shiftKey" in ev ? Boolean(ev.shiftKey) : false;
      if (shift) {
        nextRot = normalizeAngleDeg(Math.round(nextRot / 15) * 15);
      }
      latestRotation = nextRot;
      didMove = true;
      setActiveRotation({
        targetId: target.id,
        rotation: nextRot,
        shiftSnap: shift,
        clientX: pt.x,
        clientY: pt.y,
      });
    };

    const handleEnd = () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("touchmove", handleMove);
      window.removeEventListener("touchend", handleEnd);
      document.body.style.cursor = "";
      if (stageRef.current) {
        stageRef.current.container().style.cursor = "default";
      }
      setActiveRotation(null);

      if (didMove && Math.abs(latestRotation - initialRotation) >= 0.05) {
        if (target.isDraft) {
          onUpdateNormalDraft({ rotation: latestRotation });
        } else {
          onUpdateLayer(target.id, { rotation: latestRotation }, true);
        }
      }
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleEnd);
    window.addEventListener("touchmove", handleMove, { passive: false });
    window.addEventListener("touchend", handleEnd);
  };

  const findPhotoSlotAtLogicalPoint = (lx: number, ly: number): PhotoSlotLayer | null => {
    const slots = [...sortedLayers]
      .reverse()
      .filter((l): l is PhotoSlotLayer => l.type === "photoSlot");
    for (const slot of slots) {
      const cx = slot.x + slot.width / 2;
      const cy = slot.y + slot.height / 2;
      const rad = (-(slot.rotation ?? 0) * Math.PI) / 180;
      const dx = lx - cx;
      const dy = ly - cy;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(rx) <= slot.width / 2 && Math.abs(ry) <= slot.height / 2) {
        return slot;
      }
    }
    return null;
  };

  const handleStageDoubleClick = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (normalDraft || viewportHostRef?.current?.dataset.pinching) return;
    const stage = e.target.getStage();
    const ptr = stage?.getPointerPosition();
    if (!ptr) return;
    const lx = (ptr.x - STAGE_PAD) / zoom;
    const ly = (ptr.y - STAGE_PAD) / zoom;
    const hitSlot = findPhotoSlotAtLogicalPoint(lx, ly);
    if (hitSlot) {
      onSelectLayer(hitSlot.id);
      if (hitSlot.assetId) onEnterFineCrop(hitSlot.id);
      else onEmptySlotClick(hitSlot.id);
    }
  };

  const fineCropOverlay = useMemo(() => {
    if (!fineCropLayer || !fineCropCanvas) return null;
    const raw = liveCropTransform ?? fineCropLayer.photoTransform ?? DEFAULT_PHOTO_TRANSFORM;
    const tf = clampPhotoTransform(
      raw,
      fineCropCanvas.width,
      fineCropCanvas.height,
      fineCropLayer.width,
      fineCropLayer.height
    );
    const baseScale = computeCoverFitScale(
      fineCropCanvas.width,
      fineCropCanvas.height,
      fineCropLayer.width,
      fineCropLayer.height
    );
    return {
      layer: fineCropLayer,
      canvas: fineCropCanvas,
      tf,
      drawW: fineCropCanvas.width * baseScale,
      drawH: fineCropCanvas.height * baseScale,
    };
  }, [fineCropLayer, fineCropCanvas, liveCropTransform]);

  const selectedPhotoOutline =
    selectedLayer?.type === "photoSlot" && !transformTarget && !fineCropSlotId && !normalDraft
      ? selectedLayer
      : null;

  // Compute clamped floating toolbar coordinates (in stageContainerRef pixel space)
  const computeClampedFloatingPos = (
    box: { x: number; y: number; width: number; height: number; rotation: number },
    estBarW: number,
    estBarH = 38
  ): { left: number; top: number } => {
    const rad = ((box.rotation ?? 0) * Math.PI) / 180;
    const absCos = Math.abs(Math.cos(rad));
    const absSin = Math.abs(Math.sin(rad));
    const halfH = ((box.width * absSin + box.height * absCos) / 2) * zoom;
    const cx = STAGE_PAD + (box.x + box.width / 2) * zoom;
    const cy = STAGE_PAD + (box.y + box.height / 2) * zoom;

    const totalW = artW + STAGE_PAD * 2;
    const totalH = artH + STAGE_PAD * 2;

    // Leave generous 38px clearance above/below AABB so outer corner rotation zones (~30px) are never obstructed
    const CLEARANCE = 38;
    let desiredTop = cy - halfH - CLEARANCE - estBarH;
    let minLeft = estBarW / 2 + 8;
    let maxLeft = totalW - estBarW / 2 - 8;
    let minTop = 8;
    let maxTop = totalH - estBarH - 8;

    const host = viewportHostRef?.current;
    const stageEl = stageContainerRef.current;
    if (host && stageEl) {
      const hostRect = host.getBoundingClientRect();
      const stageRect = stageEl.getBoundingClientRect();
      const visLeft = hostRect.left - stageRect.left;
      const visTop = hostRect.top - stageRect.top;
      const visRight = visLeft + hostRect.width;
      const visBottom = visTop + hostRect.height;

      minLeft = Math.max(8, visLeft + estBarW / 2 + 12);
      maxLeft = Math.min(totalW - 8, visRight - estBarW / 2 - 12);
      minTop = visTop + 10;
      maxTop = visBottom - estBarH - 10;

      if (desiredTop < minTop) {
        const belowTop = cy + halfH + CLEARANCE;
        if (belowTop <= maxTop) {
          desiredTop = belowTop;
        } else {
          desiredTop = minTop;
        }
      }
    } else if (desiredTop < 8) {
      desiredTop = Math.min(totalH - estBarH - 8, cy + halfH + CLEARANCE);
    }

    const clampedLeft =
      minLeft <= maxLeft ? Math.max(minLeft, Math.min(maxLeft, cx)) : totalW / 2;
    const clampedTop = Math.max(minTop, Math.min(maxTop, desiredTop));
    return { left: clampedLeft, top: clampedTop };
  };

  // Floating toolbar model (formal selected object OR draft confirmation bar)
  const floatingToolbar = useMemo(() => {
    void viewportTick;
    if (isInteracting || activeRotation || fineCropSlotId || editingTextId) return null;

    if (normalDraft) {
      const pos = computeClampedFloatingPos(normalDraft, 260, 38);
      return { kind: "normalDraft" as const, ...pos };
    }

    if (fullscreenDraft) {
      const totalW = artW + STAGE_PAD * 2;
      let top = STAGE_PAD + 12;
      let left = totalW / 2;
      const host = viewportHostRef?.current;
      const stageEl = stageContainerRef.current;
      if (host && stageEl) {
        const hostRect = host.getBoundingClientRect();
        const stageRect = stageEl.getBoundingClientRect();
        top = Math.max(10, hostRect.top - stageRect.top + 12);
        left = hostRect.left - stageRect.left + hostRect.width / 2;
      }
      return { kind: "fullscreenDraft" as const, left, top };
    }

    if (
      selectedLayer &&
      (selectedLayer.type === "sticker" ||
        selectedLayer.type === "text" ||
        selectedLayer.type === "decor")
    ) {
      const locked = isLayerEffectivelyLocked(selectedLayer);
      const isFullscreenStk =
        selectedLayer.type === "sticker" && isFullscreenStickerId(selectedLayer.stickerId);
      const estW = locked
        ? 132
        : isFullscreenStk
          ? 340
          : selectedLayer.type === "sticker"
            ? 234
            : 204;
      const pos = computeClampedFloatingPos(selectedLayer, estW, 38);
      return { kind: "formalLayer" as const, layer: selectedLayer, locked, ...pos };
    }

    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewportTick,
    isInteracting,
    activeRotation,
    fineCropSlotId,
    editingTextId,
    normalDraft,
    fullscreenDraft,
    selectedLayer,
    zoom,
    artW,
    artH,
  ]);

  const selectedLayerOrderInfo = useMemo(() => {
    if (!selectedLayer) return { canUp: false, canDown: false };
    const idx = sortedLayers.findIndex((l) => l.id === selectedLayer.id);
    return {
      canUp: idx >= 0 && idx < sortedLayers.length - 1,
      canDown: idx > 0,
    };
  }, [selectedLayer, sortedLayers]);

  // Zoom-invariant logical unit for 1 screen px
  const invZoom = 1 / Math.max(0.15, zoom);

  return (
    <div
      ref={stageContainerRef}
      style={{
        position: "relative",
        width: artW + STAGE_PAD * 2,
        height: artH + STAGE_PAD * 2,
        flexShrink: 0,
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-minizine-sticker")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        const stickerId = e.dataTransfer.getData("application/x-minizine-sticker");
        if (!stickerId || !onDropSticker) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = stageContainerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const lx = (e.clientX - rect.left - STAGE_PAD) / zoom;
        const ly = (e.clientY - rect.top - STAGE_PAD) / zoom;
        onDropSticker(stickerId, lx, ly);
      }}
    >
      {/* Visual shadow behind the Zine artboard */}
      <div
        style={{
          position: "absolute",
          left: STAGE_PAD,
          top: STAGE_PAD,
          width: artW,
          height: artH,
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.06), 0 18px 42px rgba(0, 0, 0, 0.12)",
          borderRadius: 3,
          pointerEvents: "none",
          background: "#fff",
        }}
      />

      <Stage
        ref={stageRef}
        width={artW + STAGE_PAD * 2}
        height={artH + STAGE_PAD * 2}
        x={STAGE_PAD}
        y={STAGE_PAD}
        scaleX={zoom}
        scaleY={zoom}
        onMouseDown={(e) => {
          if (e.target === e.target.getStage()) {
            if (editingTextLayer) commitTextEdit();
            if (fineCropSlotId) {
              onExitFineCropCommit();
            } else if (!normalDraft) {
              onSelectLayer(null);
            }
          }
        }}
        onTap={(e) => {
          if (e.target === e.target.getStage() && !viewportHostRef?.current?.dataset.pinching) {
            if (fineCropSlotId) onExitFineCropCommit();
            else if (!normalDraft) onSelectLayer(null);
          }
        }}
        onDblClick={handleStageDoubleClick}
        onDblTap={handleStageDoubleClick}
      >
        {/* Background Layer (locked bottom) */}
        <KonvaLayer
          listening={false}
          clipX={0}
          clipY={0}
          clipWidth={spec.logicalWidth}
          clipHeight={spec.logicalHeight}
        >
          <BackgroundCanvasNode
            bg={page.background}
            width={spec.logicalWidth}
            height={spec.logicalHeight}
          />
        </KonvaLayer>

        {/* Formal Objects Layer (plus in-place fullscreen preview, rendered with shared photo-mask ordering) */}
        <KonvaLayer
          clipX={0}
          clipY={0}
          clipWidth={spec.logicalWidth}
          clipHeight={spec.logicalHeight}
        >
          {renderLayers.map((layer) => {
            const isDimmedByFineCrop = Boolean(fineCropSlotId && layer.id !== fineCropSlotId);
            const effectiveLocked = isLayerEffectivelyLocked(layer);
            const liveRot =
              activeRotation && activeRotation.targetId === layer.id
                ? activeRotation.rotation
                : layer.rotation;

            if (layer.type === "decor") {
              const dec = layer as DecorLayer;
              const locked = effectiveLocked || Boolean(fineCropSlotId) || Boolean(normalDraft);
              const visOpacity = isDimmedByFineCrop ? dec.opacity * 0.28 : dec.opacity;
              if (dec.shape === "svg" && dec.assetUrl) {
                return (
                  <StaticUrlImageNode
                    key={dec.id}
                    url={dec.assetUrl}
                    x={dec.x}
                    y={dec.y}
                    width={dec.width}
                    height={dec.height}
                    rotation={liveRot}
                    opacity={visOpacity}
                    locked={locked}
                    nodeRef={(n) => {
                      if (n) nodeMapRef.current.set(dec.id, n);
                      else nodeMapRef.current.delete(dec.id);
                    }}
                    onClick={() => onSelectLayer(dec.id)}
                    onInteractStart={() => setIsInteracting(true)}
                    onDragEnd={(e) => {
                      setIsInteracting(false);
                      onUpdateLayer(
                        dec.id,
                        {
                          x: Math.round(e.target.x() - dec.width / 2),
                          y: Math.round(e.target.y() - dec.height / 2),
                        },
                        true
                      );
                    }}
                    onTransformEnd={(e) => {
                      setIsInteracting(false);
                      const n = e.target;
                      const sx = Math.abs(n.scaleX());
                      const sy = Math.abs(n.scaleY());
                      n.scaleX(1);
                      n.scaleY(1);
                      const nw = Math.max(20, Math.round(dec.width * sx));
                      const nh = Math.max(20, Math.round(dec.height * sy));
                      onUpdateLayer(
                        dec.id,
                        {
                          width: nw,
                          height: nh,
                          x: Math.round(n.x() - nw / 2),
                          y: Math.round(n.y() - nh / 2),
                          rotation: Math.round(n.rotation() * 10) / 10,
                        },
                        true
                      );
                    }}
                  />
                );
              }
              return (
                <Rect
                  key={dec.id}
                  ref={(n) => {
                    if (n) nodeMapRef.current.set(dec.id, n);
                    else nodeMapRef.current.delete(dec.id);
                  }}
                  x={dec.x + dec.width / 2}
                  y={dec.y + dec.height / 2}
                  offsetX={dec.width / 2}
                  offsetY={dec.height / 2}
                  width={dec.width}
                  height={dec.height}
                  rotation={liveRot}
                  opacity={visOpacity}
                  fill={dec.fill}
                  stroke={dec.stroke}
                  strokeWidth={dec.strokeWidth}
                  cornerRadius={dec.cornerRadius ?? 0}
                  listening={!locked}
                  draggable={!locked}
                  onTap={locked ? undefined : () => onSelectLayer(dec.id)}
                  onClick={locked ? undefined : () => onSelectLayer(dec.id)}
                  onDragStart={locked ? undefined : () => setIsInteracting(true)}
                  onDragEnd={(e) => {
                    setIsInteracting(false);
                    onUpdateLayer(
                      dec.id,
                      {
                        x: Math.round(e.target.x() - dec.width / 2),
                        y: Math.round(e.target.y() - dec.height / 2),
                      },
                      true
                    );
                  }}
                  onTransformStart={locked ? undefined : () => setIsInteracting(true)}
                  onTransformEnd={(e) => {
                    setIsInteracting(false);
                    const n = e.target;
                    const sx = Math.abs(n.scaleX());
                    const sy = Math.abs(n.scaleY());
                    n.scaleX(1);
                    n.scaleY(1);
                    const nw = Math.max(20, Math.round(dec.width * sx));
                    const nh = Math.max(20, Math.round(dec.height * sy));
                    onUpdateLayer(
                      dec.id,
                      {
                        width: nw,
                        height: nh,
                        x: Math.round(n.x() - nw / 2),
                        y: Math.round(n.y() - nh / 2),
                        rotation: Math.round(n.rotation() * 10) / 10,
                      },
                      true
                    );
                  }}
                />
              );
            }

            if (layer.type === "photoSlot") {
              const slot = layer as PhotoSlotLayer;
              const isFineCropTarget = fineCropSlotId === slot.id;
              return (
                <PhotoSlotNode
                  key={slot.id}
                  layer={slot}
                  isSelected={selectedLayerId === slot.id && !normalDraft}
                  isFrameLocked={effectiveLocked || Boolean(normalDraft)}
                  photoEditMode={photoEditMode}
                  isFineCropTarget={isFineCropTarget}
                  dimmed={isDimmedByFineCrop}
                  overrideRotation={liveRot}
                  nodeRef={(n) => {
                    if (n) nodeMapRef.current.set(slot.id, n);
                    else nodeMapRef.current.delete(slot.id);
                  }}
                  onSelect={() => {
                    if (normalDraft || viewportHostRef?.current?.dataset.pinching) return;
                    if (fineCropSlotId && fineCropSlotId !== slot.id) {
                      onExitFineCropCommit();
                    }
                    onSelectLayer(slot.id);
                  }}
                  onEmptyDblClick={() => !viewportHostRef?.current?.dataset.pinching && onEmptySlotClick(slot.id)}
                  onFilledDblClick={() => !viewportHostRef?.current?.dataset.pinching && onEnterFineCrop(slot.id)}
                  onInteractStart={() => setIsInteracting(true)}
                  onInteractEnd={() => setIsInteracting(false)}
                  onUpdateLayer={(patch, commit) => onUpdateLayer(slot.id, patch, commit)}
                  onLiveCropTransform={isFineCropTarget ? setLiveCropTransform : undefined}
                  onPhotoCanvasReady={isFineCropTarget ? setFineCropCanvas : undefined}
                />
              );
            }

            if (layer.type === "sticker") {
              const stk = layer as StickerLayer;
              const isFullscreenPattern = isFullscreenPatternSticker(stk.stickerId);
              const isPhotoCovered = isPhotoCoveredFullscreenSticker(stk);
              const locked =
                effectiveLocked || Boolean(fineCropSlotId) || Boolean(normalDraft);
              const visOpacity = isDimmedByFineCrop ? stk.opacity * 0.25 : stk.opacity;

              if (isPhotoCovered && filledPhotoSlots.length === 0) {
                return null;
              }

              const commonProps = {
                x: stk.x,
                y: stk.y,
                width: stk.width,
                height: stk.height,
                rotation: liveRot,
                opacity: visOpacity,
                flipX: stk.flipX,
                locked,
                nodeRef: (n: Konva.Group | null) => {
                  if (n) nodeMapRef.current.set(stk.id, n);
                  else nodeMapRef.current.delete(stk.id);
                },
                onClick: () => onSelectLayer(stk.id),
                onInteractStart: () => setIsInteracting(true),
                onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
                  setIsInteracting(false);
                  onUpdateLayer(
                    stk.id,
                    {
                      x: Math.round(e.target.x() - stk.width / 2),
                      y: Math.round(e.target.y() - stk.height / 2),
                    },
                    true
                  );
                },
                onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
                  setIsInteracting(false);
                  const n = e.target;
                  const sx = Math.abs(n.scaleX());
                  const sy = Math.abs(n.scaleY());
                  n.scaleX(1);
                  n.scaleY(1);
                  const nw = Math.max(24, Math.round(stk.width * sx));
                  const nh = Math.max(24, Math.round(stk.height * sy));
                  onUpdateLayer(
                    stk.id,
                    {
                      width: nw,
                      height: nh,
                      x: Math.round(n.x() - nw / 2),
                      y: Math.round(n.y() - nh / 2),
                      rotation: Math.round(n.rotation() * 10) / 10,
                    },
                    true
                  );
                },
              };

              const stickerNode = isFullscreenPattern ? (
                <FullscreenPatternNode
                  key={stk.id}
                  stickerId={stk.stickerId}
                  {...commonProps}
                />
              ) : (
                <StaticUrlImageNode key={stk.id} url={stk.assetUrl} {...commonProps} />
              );

              if (isPhotoCovered) {
                return (
                  <Group
                    key={stk.id}
                    x={0}
                    y={0}
                    listening={!locked}
                    clipFunc={(ctx) => appendPhotoSlotsUnionClipPath(ctx, filledPhotoSlots)}
                  >
                    {stickerNode}
                  </Group>
                );
              }
              return stickerNode;
            }

            if (layer.type === "text") {
              const txt = layer as TextLayer;
              const locked = effectiveLocked || Boolean(fineCropSlotId) || Boolean(normalDraft);
              const visOpacity = isDimmedByFineCrop ? txt.opacity * 0.28 : txt.opacity;
              const fontStyle =
                txt.fontWeight === "900"
                  ? "900"
                  : txt.fontWeight === "bold"
                    ? "bold"
                    : "normal";
              return (
                <KonvaText
                  key={txt.id}
                  ref={(n) => {
                    if (n) nodeMapRef.current.set(txt.id, n);
                    else nodeMapRef.current.delete(txt.id);
                  }}
                  visible={editingTextId !== txt.id}
                  x={txt.x + txt.width / 2}
                  y={txt.y + txt.height / 2}
                  offsetX={txt.width / 2}
                  offsetY={txt.height / 2}
                  width={txt.width}
                  height={txt.height}
                  text={txt.content}
                  fontFamily={txt.fontFamily}
                  fontSize={txt.fontSize}
                  fontStyle={fontStyle}
                  fill={txt.color}
                  align={txt.align}
                  lineHeight={txt.lineHeight ?? 1.2}
                  rotation={liveRot}
                  opacity={visOpacity}
                  listening={!locked}
                  draggable={!locked}
                  onTap={locked ? undefined : () => onSelectLayer(txt.id)}
                  onClick={locked ? undefined : () => onSelectLayer(txt.id)}
                  onDblTap={locked ? undefined : (e) => {
                    e.cancelBubble = true;
                    if (!viewportHostRef?.current?.dataset.pinching) onEditText?.(txt.id);
                  }}
                  onDblClick={
                    locked
                      ? undefined
                      : (e) => {
                          e.cancelBubble = true;
                          onSelectLayer(txt.id);
                          setEditingTextId(txt.id);
                          setTextDraft(txt.content);
                        }
                  }
                  onDragStart={locked ? undefined : () => setIsInteracting(true)}
                  onDragEnd={(e) => {
                    setIsInteracting(false);
                    onUpdateLayer(
                      txt.id,
                      {
                        x: Math.round(e.target.x() - txt.width / 2),
                        y: Math.round(e.target.y() - txt.height / 2),
                      },
                      true
                    );
                  }}
                  onTransformStart={locked ? undefined : () => setIsInteracting(true)}
                  onTransformEnd={(e) => {
                    setIsInteracting(false);
                    const n = e.target;
                    const sx = Math.abs(n.scaleX());
                    const sy = Math.abs(n.scaleY());
                    n.scaleX(1);
                    n.scaleY(1);
                    const avgScale = (sx + sy) / 2;
                    const nw = Math.max(60, Math.round(txt.width * sx));
                    const nh = Math.max(30, Math.round(txt.height * sy));
                    onUpdateLayer(
                      txt.id,
                      {
                        width: nw,
                        height: nh,
                        fontSize: Math.max(12, Math.round(txt.fontSize * avgScale)),
                        x: Math.round(n.x() - nw / 2),
                        y: Math.round(n.y() - nh / 2),
                        rotation: Math.round(n.rotation() * 10) / 10,
                      },
                      true
                    );
                  }}
                />
              );
            }
            return null;
          })}

          {/* Ephemeral Normal Sticker Draft (movable, scalable, rotatable; never persisted or exported) */}
          {normalDraft && !fineCropSlotId && (
            <StaticUrlImageNode
              key="normal-sticker-draft"
              url={normalDraft.assetUrl}
              x={normalDraft.x}
              y={normalDraft.y}
              width={normalDraft.width}
              height={normalDraft.height}
              rotation={
                activeRotation && activeRotation.targetId === NORMAL_DRAFT_NODE_ID
                  ? activeRotation.rotation
                  : normalDraft.rotation
              }
              opacity={normalDraft.opacity}
              flipX={normalDraft.flipX}
              locked={false}
              isDraft
              nodeRef={(n) => {
                if (n) nodeMapRef.current.set(NORMAL_DRAFT_NODE_ID, n);
                else nodeMapRef.current.delete(NORMAL_DRAFT_NODE_ID);
              }}
              onClick={() => {
                // Draft stays selected
              }}
              onInteractStart={() => setIsInteracting(true)}
              onDragEnd={(e) => {
                setIsInteracting(false);
                onUpdateNormalDraft({
                  x: Math.round(e.target.x() - normalDraft.width / 2),
                  y: Math.round(e.target.y() - normalDraft.height / 2),
                });
              }}
              onTransformEnd={(e) => {
                setIsInteracting(false);
                const n = e.target;
                const sx = Math.abs(n.scaleX());
                const sy = Math.abs(n.scaleY());
                n.scaleX(1);
                n.scaleY(1);
                const nw = Math.max(24, Math.round(normalDraft.width * sx));
                const nh = Math.max(24, Math.round(normalDraft.height * sy));
                onUpdateNormalDraft({
                  width: nw,
                  height: nh,
                  x: Math.round(n.x() - nw / 2),
                  y: Math.round(n.y() - nh / 2),
                  rotation: Math.round(n.rotation() * 10) / 10,
                });
              }}
            />
          )}
        </KonvaLayer>

        {/* UI Overlay Layer: Fine Crop guides + Outer Corner Rotation Zones + Transformer (never exported) */}
        <KonvaLayer>
          {fineCropOverlay && (
            <Group
              x={fineCropOverlay.layer.x + fineCropOverlay.layer.width / 2}
              y={fineCropOverlay.layer.y + fineCropOverlay.layer.height / 2}
              offsetX={fineCropOverlay.layer.width / 2}
              offsetY={fineCropOverlay.layer.height / 2}
              rotation={fineCropOverlay.layer.rotation}
              listening={false}
            >
              <KonvaImage
                image={fineCropOverlay.canvas}
                x={fineCropOverlay.layer.width / 2 + fineCropOverlay.tf.offsetX}
                y={fineCropOverlay.layer.height / 2 + fineCropOverlay.tf.offsetY}
                offsetX={fineCropOverlay.drawW / 2}
                offsetY={fineCropOverlay.drawH / 2}
                width={fineCropOverlay.drawW}
                height={fineCropOverlay.drawH}
                scaleX={fineCropOverlay.tf.scale}
                scaleY={fineCropOverlay.tf.scale}
                rotation={fineCropOverlay.tf.rotation}
                opacity={0.32}
                listening={false}
              />
              {[1 / 3, 2 / 3].map((ratio) => (
                <React.Fragment key={ratio}>
                  <Line
                    points={[
                      fineCropOverlay.layer.width * ratio,
                      0,
                      fineCropOverlay.layer.width * ratio,
                      fineCropOverlay.layer.height,
                    ]}
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth={1.4 / zoom}
                    shadowColor="rgba(0,0,0,0.45)"
                    shadowBlur={2}
                    listening={false}
                  />
                  <Line
                    points={[
                      0,
                      fineCropOverlay.layer.height * ratio,
                      fineCropOverlay.layer.width,
                      fineCropOverlay.layer.height * ratio,
                    ]}
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth={1.4 / zoom}
                    shadowColor="rgba(0,0,0,0.45)"
                    shadowBlur={2}
                    listening={false}
                  />
                </React.Fragment>
              ))}
              <Rect
                x={0}
                y={0}
                width={fineCropOverlay.layer.width}
                height={fineCropOverlay.layer.height}
                cornerRadius={fineCropOverlay.layer.cornerRadius ?? 0}
                stroke="#0071E3"
                strokeWidth={2.5 / zoom}
                shadowColor="rgba(255,255,255,0.9)"
                shadowBlur={2}
                listening={false}
              />
            </Group>
          )}

          {selectedPhotoOutline && (
            <Group
              x={selectedPhotoOutline.x + selectedPhotoOutline.width / 2}
              y={selectedPhotoOutline.y + selectedPhotoOutline.height / 2}
              offsetX={selectedPhotoOutline.width / 2}
              offsetY={selectedPhotoOutline.height / 2}
              rotation={selectedPhotoOutline.rotation}
              listening={false}
            >
              <Rect
                x={0}
                y={0}
                width={selectedPhotoOutline.width}
                height={selectedPhotoOutline.height}
                cornerRadius={selectedPhotoOutline.cornerRadius ?? 0}
                stroke="#0071E3"
                strokeWidth={2 / zoom}
                dash={[8 / zoom, 5 / zoom]}
                listening={false}
              />
            </Group>
          )}

          {/* Zoom-invariant 4-corner OUTER rotation hit zones (placed BEFORE Transformer so corner scale handles stay on top) */}
          {!mobile && transformTarget && !isInteracting && (
            <Group
              x={transformTarget.x + transformTarget.width / 2}
              y={transformTarget.y + transformTarget.height / 2}
              rotation={transformTarget.rotation}
            >
              {(
                [
                  [-1, -1],
                  [1, -1],
                  [1, 1],
                  [-1, 1],
                ] as const
              ).map(([sx, sy]) => (
                <Circle
                  key={`${sx}_${sy}`}
                  name={`rotate-zone-${sx}_${sy}`}
                  x={sx * (transformTarget.width / 2 + 15 * invZoom)}
                  y={sy * (transformTarget.height / 2 + 15 * invZoom)}
                  radius={14 * invZoom}
                  fill="rgba(0, 113, 227, 0.001)"
                  listening
                  onMouseEnter={(e) => {
                    const container = e.target.getStage()?.container();
                    if (container) container.style.cursor = ROTATE_CURSOR;
                  }}
                  onMouseLeave={(e) => {
                    if (activeRotation) return;
                    const container = e.target.getStage()?.container();
                    if (container) container.style.cursor = "default";
                  }}
                  onMouseDown={(e) => startCornerRotation(e, transformTarget)}
                  onTouchStart={(e) => startCornerRotation(e, transformTarget)}
                />
              ))}
            </Group>
          )}

          <Transformer
            ref={trRef}
            keepRatio={Boolean(transformTarget?.keepRatio)}
            enabledAnchors={
              transformTarget?.anchors ?? [
                "top-left",
                "top-right",
                "bottom-left",
                "bottom-right",
              ]
            }
            rotateEnabled={mobile} rotateAnchorOffset={28}
            flipEnabled={false}
            borderStroke={transformTarget?.isDraft ? "#0071E3" : "#0071E3"}
            borderStrokeWidth={1.5}
            borderDash={transformTarget?.isDraft ? [5, 4] : undefined}
            anchorStroke="#0071E3"
            anchorFill="#FFFFFF"
            anchorSize={mobile ? 16 : 10}
            anchorCornerRadius={5}
            boundBoxFunc={(oldBox, newBox) => {
              if (newBox.width < 24 || newBox.height < 24) return oldBox;
              return newBox;
            }}
          />
        </KonvaLayer>
      </Stage>

      {/* Live Rotation Angle HUD pill while actively rotating via corner outer zones */}
      {activeRotation && (
        <div
          style={{
            position: "fixed",
            left: activeRotation.clientX + 16,
            top: activeRotation.clientY - 34,
            zIndex: 1500,
            pointerEvents: "none",
            padding: "4px 9px",
            borderRadius: 999,
            background: "rgba(29, 29, 31, 0.88)",
            color: "#ffffff",
            fontSize: 11,
            fontWeight: 600,
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.2)",
            whiteSpace: "nowrap",
          }}
          className="mono"
        >
          {Math.round(activeRotation.rotation)}°
          {activeRotation.shiftSnap ? " · 15°吸附" : ""}
        </div>
      )}

      {/* Floating Quick Toolbar / Draft Confirmation Bar (HTML overlay, never exported) */}
      {floatingToolbar && (
        <div
          data-testid="floating-object-toolbar"
          className="apple-glass"
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: floatingToolbar.left,
            top: floatingToolbar.top,
            transform: "translateX(-50%)",
            zIndex: 40,
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "5px 7px",
            borderRadius: 12,
            border: "1px solid rgba(0, 0, 0, 0.1)",
            boxShadow: "var(--shadow-popover)",
            whiteSpace: "nowrap",
          }}
        >
          {floatingToolbar.kind === "normalDraft" && normalDraft && (
            <>
              <span
                className="badge badge-accent"
                style={{ height: 24, fontSize: 11, padding: "0 8px" }}
              >
                试用中 · {normalDraft.name}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-icon-sm"
                title="水平翻转"
                onClick={() => onUpdateNormalDraft({ flipX: !normalDraft.flipX })}
                style={{
                  color: normalDraft.flipX ? "var(--accent)" : undefined,
                  background: normalDraft.flipX ? "var(--accent-soft)" : undefined,
                }}
              >
                <FlipHorizontal2 size={14} />
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                onClick={onConfirmNormalDraft}
              >
                <Check size={12} /> 确认添加
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 26, padding: "0 9px", fontSize: 11 }}
                onClick={onCancelNormalDraft}
              >
                <X size={12} /> 取消
              </button>
            </>
          )}

          {floatingToolbar.kind === "fullscreenDraft" && fullscreenDraft && (
            <>
              <span
                className="badge badge-accent"
                style={{ height: 24, fontSize: 11, padding: "0 8px" }}
              >
                {fullscreenDraft.mode === "remove"
                  ? "预览移除主全屏贴纸"
                  : fullscreenDraft.mode === "stack"
                    ? `叠加预览 · ${fullscreenDraft.sticker?.name ?? ""}`
                    : `全屏预览 · ${fullscreenDraft.sticker?.name ?? ""}`}
              </span>
              {fullscreenDraft.mode !== "remove" && onChangeFullscreenDraftCoverage && (
                <div className="seg-track" style={{ height: 26, padding: 2 }}>
                  <button
                    type="button"
                    className={`seg-btn ${fullscreenDraft.coverage === "page" ? "active" : ""}`}
                    style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                    onClick={() => onChangeFullscreenDraftCoverage("page")}
                  >
                    整页
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${fullscreenDraft.coverage === "photos" ? "active" : ""}`}
                    style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                    onClick={() => onChangeFullscreenDraftCoverage("photos")}
                  >
                    仅照片
                  </button>
                </div>
              )}
              {fullscreenDraft.mode !== "remove" &&
                fullscreenDraft.coverage === "photos" &&
                filledPhotoSlots.length === 0 && (
                  <span
                    className="badge badge-warning"
                    style={{ height: 24, fontSize: 10.5, padding: "0 7px" }}
                  >
                    添加照片后生效
                  </span>
                )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                onClick={onConfirmFullscreenDraft}
              >
                <Check size={12} />{" "}
                {fullscreenDraft.mode === "remove"
                  ? "确认移除"
                  : fullscreenDraft.mode === "stack"
                    ? "确认叠加"
                    : fullscreenDraft.targetLayerId
                      ? "确认替换"
                      : "确认应用"}
              </button>
              {fullscreenDraft.mode === "replace" &&
                fullscreenDraft.targetLayerId &&
                fullscreenDraft.sticker &&
                onStackFullscreenDraft && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: 26, padding: "0 9px", fontSize: 11 }}
                    onClick={onStackFullscreenDraft}
                    title="保留现有主全屏贴纸，并将当前预览作为独立叠加层新增"
                  >
                    <Layers size={12} /> 新增叠加
                  </button>
                )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 26, padding: "0 9px", fontSize: 11 }}
                onClick={onCancelFullscreenDraft}
              >
                <X size={12} /> 取消
              </button>
            </>
          )}

          {floatingToolbar.kind === "formalLayer" && (
            <>
              {floatingToolbar.locked ? (
                <>
                  <span style={{ fontSize: 11, color: "var(--text-secondary)", padding: "0 4px" }}>
                    已锁定
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                    onClick={() => onToggleLock(floatingToolbar.layer.id)}
                  >
                    <Unlock size={12} /> 解锁
                  </button>
                </>
              ) : (
                <>
                  {floatingToolbar.layer.type === "sticker" &&
                    isFullscreenStickerId((floatingToolbar.layer as StickerLayer).stickerId) &&
                    onChangeLayerCoverage && (
                      <>
                        <div className="seg-track" style={{ height: 24, padding: 2 }}>
                          <button
                            type="button"
                            className={`seg-btn ${
                              getEffectiveOverlayCoverage(floatingToolbar.layer as StickerLayer) ===
                              "page"
                                ? "active"
                                : ""
                            }`}
                            style={{ height: 20, padding: "0 7px", fontSize: 11 }}
                            onClick={() => onChangeLayerCoverage(floatingToolbar.layer.id, "page")}
                          >
                            整页
                          </button>
                          <button
                            type="button"
                            className={`seg-btn ${
                              getEffectiveOverlayCoverage(floatingToolbar.layer as StickerLayer) ===
                              "photos"
                                ? "active"
                                : ""
                            }`}
                            style={{ height: 20, padding: "0 7px", fontSize: 11 }}
                            onClick={() =>
                              onChangeLayerCoverage(floatingToolbar.layer.id, "photos")
                            }
                          >
                            仅照片
                          </button>
                        </div>
                        <span
                          style={{
                            width: 1,
                            height: 16,
                            background: "var(--border-hairline)",
                            margin: "0 2px",
                          }}
                        />
                      </>
                    )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon-sm"
                    title="复制对象"
                    onClick={() => onDuplicateLayer(floatingToolbar.layer.id)}
                  >
                    <Copy size={14} />
                  </button>
                  {floatingToolbar.layer.type === "sticker" && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon-sm"
                      title="水平翻转"
                      onClick={() => onToggleFlipX(floatingToolbar.layer.id)}
                      style={{
                        color: (floatingToolbar.layer as StickerLayer).flipX
                          ? "var(--accent)"
                          : undefined,
                        background: (floatingToolbar.layer as StickerLayer).flipX
                          ? "var(--accent-soft)"
                          : undefined,
                      }}
                    >
                      <FlipHorizontal2 size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon-sm"
                    title="上移一层"
                    disabled={!selectedLayerOrderInfo.canUp}
                    onClick={() => onMoveLayerOrder(floatingToolbar.layer.id, "up")}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon-sm"
                    title="下移一层"
                    disabled={!selectedLayerOrderInfo.canDown}
                    onClick={() => onMoveLayerOrder(floatingToolbar.layer.id, "down")}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon-sm"
                    title="锁定图层"
                    onClick={() => onToggleLock(floatingToolbar.layer.id)}
                  >
                    <Lock size={13} />
                  </button>
                  <span
                    style={{
                      width: 1,
                      height: 16,
                      background: "var(--border-hairline)",
                      margin: "0 2px",
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon-sm"
                    title="删除 (Delete)"
                    onClick={() => onDeleteLayer(floatingToolbar.layer.id)}
                    style={{ color: "var(--danger-text)" }}
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Inline Text Editing Overlay */}
      {editingTextLayer && (
        <textarea
          autoFocus
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          onBlur={commitTextEdit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setEditingTextId(null);
            } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              commitTextEdit();
            }
            e.stopPropagation();
          }}
          style={{
            position: "absolute",
            left: STAGE_PAD + editingTextLayer.x * zoom,
            top: STAGE_PAD + editingTextLayer.y * zoom,
            width: Math.max(120, editingTextLayer.width * zoom),
            height: Math.max(50, editingTextLayer.height * zoom),
            transform: `rotate(${editingTextLayer.rotation}deg)`,
            transformOrigin: "center center",
            fontFamily: editingTextLayer.fontFamily,
            fontSize: editingTextLayer.fontSize * zoom,
            fontWeight: editingTextLayer.fontWeight === "900" ? 900 : editingTextLayer.fontWeight,
            color: editingTextLayer.color,
            textAlign: editingTextLayer.align,
            lineHeight: editingTextLayer.lineHeight ?? 1.2,
            background: "rgba(255, 255, 255, 0.72)",
            border: "1.5px dashed #0071E3",
            borderRadius: 4,
            padding: 2,
            resize: "none",
            outline: "none",
            overflow: "hidden",
          }}
        />
      )}
    </div>
  );
};
