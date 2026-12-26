import React, { useEffect, useMemo, useRef, useState } from "react";
import {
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
import { ASPECT_SPECS } from "../../types/zine";
import type {
  AspectRatio,
  BackgroundConfig,
  DecorLayer,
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
  drawFullscreenPatternToContext,
  isFullscreenPatternSticker,
} from "../zine/fullscreenPattern";
import { isFullscreenStickerId } from "../zine/assetsCatalog";
import {
  clampPhotoTransform,
  DEFAULT_PHOTO_TRANSFORM,
  isLayerEffectivelyLocked,
} from "./photoTransformMath";

interface ZineCanvasProps {
  page: ZinePage;
  aspectRatio: AspectRatio;
  zoom: number;
  selectedLayerId: string | null;
  photoEditMode: "content" | "frame";
  fineCropSlotId: string | null;
  onSelectLayer: (layerId: string | null) => void;
  onUpdateLayer: (layerId: string, patch: Partial<ZineLayer>, commitHistory?: boolean) => void;
  onEmptySlotClick: (slotId: string) => void;
  onEnterFineCrop: (slotId: string) => void;
  onExitFineCropCommit: () => void;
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
  locked: boolean;
  onClick: () => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void;
  nodeRef: (node: Konva.Image | null) => void;
}> = ({
  stickerId,
  x,
  y,
  width,
  height,
  rotation,
  opacity,
  locked,
  onClick,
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
    <KonvaImage
      ref={nodeRef}
      image={canvas}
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
      onDragEnd={locked ? undefined : onDragEnd}
      onTransformEnd={locked ? undefined : onTransformEnd}
    />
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
  locked: boolean;
  onClick: () => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void;
  nodeRef: (node: Konva.Image | null) => void;
}> = ({
  url,
  x,
  y,
  width,
  height,
  rotation,
  opacity,
  locked,
  onClick,
  onDragEnd,
  onTransformEnd,
  nodeRef,
}) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let active = true;
    getCachedStaticAssetImage(url)
      .then((loaded) => {
        if (active) setImg(loaded);
      })
      .catch(() => {
        if (active) setImg(null);
      });
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <KonvaImage
      ref={nodeRef}
      image={img ?? undefined}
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
      onDragEnd={locked ? undefined : onDragEnd}
      onTransformEnd={locked ? undefined : onTransformEnd}
    />
  );
};

const PhotoSlotNode: React.FC<{
  layer: PhotoSlotLayer;
  isSelected: boolean;
  isFrameLocked: boolean;
  photoEditMode: "content" | "frame";
  isFineCropTarget: boolean;
  dimmed: boolean;
  onSelect: () => void;
  onEmptyDblClick: () => void;
  onFilledDblClick: () => void;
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
  onSelect,
  onEmptyDblClick,
  onFilledDblClick,
  onUpdateLayer,
  onLiveCropTransform,
  onPhotoCanvasReady,
  nodeRef,
}) => {
  const [filteredCanvas, setFilteredCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    if (!layer.assetId) {
      setFilteredCanvas(null);
      return;
    }
    getFilteredPhotoCanvas(layer.assetId, layer.filterId || "original", 1200)
      .then((c) => {
        if (active) setFilteredCanvas(c);
      })
      .catch(() => {
        if (active) setFilteredCanvas(null);
      });
    return () => {
      active = false;
    };
  }, [layer.assetId, layer.filterId]);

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
  // Content pan mode is the default for all filled photos (always enforced when frame is locked or in fine crop mode)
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
      rotation={layer.rotation}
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
      onDragEnd={(e) => {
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
      onTransformEnd={(e) => {
        if (isFrameLocked) return;
        const node = e.target;
        const sx = node.scaleX();
        const sy = node.scaleY();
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
                // In Fine Crop mode, commit history once when user clicks "完成"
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
  onSelectLayer,
  onUpdateLayer,
  onEmptySlotClick,
  onEnterFineCrop,
  onExitFineCropCommit,
}) => {
  const spec = ASPECT_SPECS[aspectRatio];
  const nodeMapRef = useRef<Map<string, Konva.Node>>(new Map());
  const trRef = useRef<Konva.Transformer | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<string>("");
  const [fineCropCanvas, setFineCropCanvas] = useState<HTMLCanvasElement | null>(null);
  const [liveCropTransform, setLiveCropTransform] = useState<PhotoTransform | null>(null);

  const sortedLayers = useMemo(
    () => [...page.layers].sort((a, b) => a.zIndex - b.zIndex),
    [page.layers]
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

  // Reset live drag override when exiting fine crop or when stored transform updates
  useEffect(() => {
    setLiveCropTransform(null);
  }, [fineCropSlotId, fineCropLayer?.photoTransform]);

  // Attach Konva Transformer ONLY to unlocked non-content-panning layers (and never during Fine Crop Mode)
  const shouldAttachTransformer = useMemo(() => {
    if (!selectedLayer || editingTextId === selectedLayer.id || fineCropSlotId) return false;
    const locked = isLayerEffectivelyLocked(selectedLayer);
    if (locked) return false;
    if (selectedLayer.type === "photoSlot" && selectedLayer.assetId && photoEditMode === "content") {
      return false;
    }
    return true;
  }, [selectedLayer, editingTextId, fineCropSlotId, photoEditMode]);

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    if (!shouldAttachTransformer || !selectedLayerId) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const node = nodeMapRef.current.get(selectedLayerId);
    if (node) {
      tr.nodes([node]);
      tr.getLayer()?.batchDraw();
    } else {
      tr.nodes([]);
    }
  }, [shouldAttachTransformer, selectedLayerId, sortedLayers]);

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

  const keepRatio =
    (selectedLayer?.type === "sticker" &&
      !isFullscreenStickerId(selectedLayer.stickerId)) ||
    (selectedLayer?.type === "decor" && selectedLayer.shape === "svg");

  const STAGE_PAD = 42;
  const artW = spec.logicalWidth * zoom;
  const artH = spec.logicalHeight * zoom;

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

  // Compute Fine Crop overflow preview geometry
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

  // Subtle selection outline for a selected PhotoSlot when Transformer is not attached (locked or content-pan mode)
  const selectedPhotoOutline =
    selectedLayer?.type === "photoSlot" && !shouldAttachTransformer && !fineCropSlotId
      ? selectedLayer
      : null;

  return (
    <div
      ref={stageContainerRef}
      style={{
        position: "relative",
        width: artW + STAGE_PAD * 2,
        height: artH + STAGE_PAD * 2,
        flexShrink: 0,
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
            } else {
              onSelectLayer(null);
            }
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

        {/* Editable Objects Layer (rendered strictly in visual zIndex order) */}
        <KonvaLayer
          clipX={0}
          clipY={0}
          clipWidth={spec.logicalWidth}
          clipHeight={spec.logicalHeight}
        >
          {sortedLayers.map((layer) => {
            const isDimmedByFineCrop = Boolean(fineCropSlotId && layer.id !== fineCropSlotId);
            const effectiveLocked = isLayerEffectivelyLocked(layer);

            if (layer.type === "decor") {
              const dec = layer as DecorLayer;
              const locked = effectiveLocked || Boolean(fineCropSlotId);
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
                    rotation={dec.rotation}
                    opacity={visOpacity}
                    locked={locked}
                    nodeRef={(n) => {
                      if (n) nodeMapRef.current.set(dec.id, n);
                      else nodeMapRef.current.delete(dec.id);
                    }}
                    onClick={() => onSelectLayer(dec.id)}
                    onDragEnd={(e) => {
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
                      const n = e.target;
                      const sx = n.scaleX();
                      const sy = n.scaleY();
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
                  rotation={dec.rotation}
                  opacity={visOpacity}
                  fill={dec.fill}
                  stroke={dec.stroke}
                  strokeWidth={dec.strokeWidth}
                  cornerRadius={dec.cornerRadius ?? 0}
                  listening={!locked}
                  draggable={!locked}
                  onClick={locked ? undefined : () => onSelectLayer(dec.id)}
                  onDragEnd={(e) => {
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
                    const n = e.target;
                    const sx = n.scaleX();
                    const sy = n.scaleY();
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
                  isSelected={selectedLayerId === slot.id}
                  isFrameLocked={effectiveLocked}
                  photoEditMode={photoEditMode}
                  isFineCropTarget={isFineCropTarget}
                  dimmed={isDimmedByFineCrop}
                  nodeRef={(n) => {
                    if (n) nodeMapRef.current.set(slot.id, n);
                    else nodeMapRef.current.delete(slot.id);
                  }}
                  onSelect={() => {
                    if (fineCropSlotId && fineCropSlotId !== slot.id) {
                      onExitFineCropCommit();
                    }
                    onSelectLayer(slot.id);
                  }}
                  onEmptyDblClick={() => onEmptySlotClick(slot.id)}
                  onFilledDblClick={() => onEnterFineCrop(slot.id)}
                  onUpdateLayer={(patch, commit) => onUpdateLayer(slot.id, patch, commit)}
                  onLiveCropTransform={isFineCropTarget ? setLiveCropTransform : undefined}
                  onPhotoCanvasReady={isFineCropTarget ? setFineCropCanvas : undefined}
                />
              );
            }

            if (layer.type === "sticker") {
              const stk = layer as StickerLayer;
              const isFullscreen = isFullscreenPatternSticker(stk.stickerId);
              // Locked fullscreen decorative layers stay above photos visually, while passing pointer hits through!
              const locked = effectiveLocked || Boolean(fineCropSlotId);
              const visOpacity = isDimmedByFineCrop ? stk.opacity * 0.25 : stk.opacity;

              const commonProps = {
                x: stk.x,
                y: stk.y,
                width: stk.width,
                height: stk.height,
                rotation: stk.rotation,
                opacity: visOpacity,
                locked,
                nodeRef: (n: Konva.Image | null) => {
                  if (n) nodeMapRef.current.set(stk.id, n);
                  else nodeMapRef.current.delete(stk.id);
                },
                onClick: () => onSelectLayer(stk.id),
                onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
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
                  const n = e.target;
                  const sx = n.scaleX();
                  const sy = n.scaleY();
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
              if (isFullscreen) {
                return (
                  <FullscreenPatternNode
                    key={stk.id}
                    stickerId={stk.stickerId}
                    {...commonProps}
                  />
                );
              }
              return <StaticUrlImageNode key={stk.id} url={stk.assetUrl} {...commonProps} />;
            }

            if (layer.type === "text") {
              const txt = layer as TextLayer;
              const locked = effectiveLocked || Boolean(fineCropSlotId);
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
                  rotation={txt.rotation}
                  opacity={visOpacity}
                  listening={!locked}
                  draggable={!locked}
                  onClick={locked ? undefined : () => onSelectLayer(txt.id)}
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
                  onDragEnd={(e) => {
                    onUpdateLayer(
                      txt.id,
                      {
                        x: Math.round(e.target.x() - txt.width / 2),
                        y: Math.round(e.target.y() - txt.height / 2),
                      },
                      true
                    );
                  }}
                  onTransformEnd={(e) => {
                    const n = e.target;
                    const sx = n.scaleX();
                    const sy = n.scaleY();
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
        </KonvaLayer>

        {/* UI Overlay Layer: Fine Crop translucent overflow + Rule-of-Thirds + Selection Outline + Transformer (never exported) */}
        <KonvaLayer>
          {/* Fine Crop Mode visual guides */}
          {fineCropOverlay && (
            <Group
              x={fineCropOverlay.layer.x + fineCropOverlay.layer.width / 2}
              y={fineCropOverlay.layer.y + fineCropOverlay.layer.height / 2}
              offsetX={fineCropOverlay.layer.width / 2}
              offsetY={fineCropOverlay.layer.height / 2}
              rotation={fineCropOverlay.layer.rotation}
              listening={false}
            >
              {/* Translucent unclipped overflow photo so user sees cropped-out area */}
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

              {/* Rule-of-thirds composition grid */}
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

              {/* Crisp Photo Frame boundary */}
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

          {/* Subtle selection ring when a locked/content-mode PhotoSlot is selected */}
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

          <Transformer
            ref={trRef}
            keepRatio={Boolean(keepRatio)}
            rotateEnabled
            rotateAnchorOffset={26}
            rotationSnaps={[0, 45, 90, 135, 180, -45, -90, -135]}
            rotationSnapTolerance={4}
            borderStroke="#0071E3"
            borderStrokeWidth={1.5}
            anchorStroke="#0071E3"
            anchorFill="#FFFFFF"
            anchorSize={10}
            anchorCornerRadius={5}
            boundBoxFunc={(oldBox, newBox) => {
              if (newBox.width < 24 || newBox.height < 24) return oldBox;
              return newBox;
            }}
          />
        </KonvaLayer>
      </Stage>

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
