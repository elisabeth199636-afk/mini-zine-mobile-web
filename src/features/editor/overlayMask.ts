import type {
  OverlayCoverage,
  PhotoSlotLayer,
  StickerLayer,
  ZineLayer,
} from "../../types/zine";
import { isFullscreenStickerId } from "../zine/assetsCatalog";

/** Minimal Canvas2D path interface shared by HTML5 CanvasRenderingContext2D and Konva SceneContext */
export interface ClipPathContext {
  beginPath: () => void;
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => void;
  closePath: () => void;
}

export function getEffectiveOverlayCoverage(layer: StickerLayer): OverlayCoverage {
  return layer.overlayCoverage === "photos" ? "photos" : "page";
}

export function isPhotoCoveredFullscreenSticker(layer: ZineLayer): boolean {
  return (
    layer.type === "sticker" &&
    isFullscreenStickerId(layer.stickerId) &&
    layer.overlayCoverage === "photos"
  );
}

export function getFilledPhotoSlots(layers: ZineLayer[]): PhotoSlotLayer[] {
  return layers.filter(
    (l): l is PhotoSlotLayer => l.type === "photoSlot" && Boolean(l.assetId)
  );
}

/**
 * Compute deterministic visual rendering order shared by Konva canvas and Canvas2D export/preview:
 * - Stored `zIndex` values are NEVER mutated.
 * - Full-screen overlays with `overlayCoverage === "photos"` render immediately above the highest
 *   filled PhotoSlot (in their own relative zIndex order) so they sit cleanly over photo content
 *   without covering foreground text, normal stickers, or page-level decorations, AND are strictly
 *   masked by `appendPhotoSlotsUnionClipPath`.
 * - All other layers (including `overlayCoverage === "page"` overlays) keep exact `zIndex` order.
 */
export function getVisualRenderOrder(layers: ZineLayer[]): ZineLayer[] {
  const sorted = [...layers].sort((a, b) => a.zIndex - b.zIndex);
  const photoOverlays: ZineLayer[] = [];
  const otherLayers: ZineLayer[] = [];

  for (const lyr of sorted) {
    if (isPhotoCoveredFullscreenSticker(lyr)) {
      photoOverlays.push(lyr);
    } else {
      otherLayers.push(lyr);
    }
  }

  if (photoOverlays.length === 0) {
    return sorted;
  }

  let lastFilledSlotIdx = -1;
  for (let i = 0; i < otherLayers.length; i++) {
    const lyr = otherLayers[i];
    if (lyr.type === "photoSlot" && Boolean(lyr.assetId)) {
      lastFilledSlotIdx = i;
    }
  }

  if (lastFilledSlotIdx < 0) {
    return [...otherLayers, ...photoOverlays];
  }

  const result = [...otherLayers];
  result.splice(lastFilledSlotIdx + 1, 0, ...photoOverlays);
  return result;
}

/**
 * Build a single clockwise compound path representing the exact geometric UNION of all filled
 * Photo Frame containers (supporting arbitrary x, y, width, height, rotation, and cornerRadius)
 * in unified logical page coordinates.
 *
 * Because every subpath is traced clockwise, Canvas2D's default `nonzero` clip rule forms the
 * exact union of overlapping containers so a semi-transparent overlay is painted ONCE per pixel
 * with zero double-darkening in overlap zones and zero bleed outside filled photos.
 */
export function appendPhotoSlotsUnionClipPath(
  ctx: ClipPathContext,
  slots: PhotoSlotLayer[]
): void {
  ctx.beginPath();
  for (const slot of slots) {
    const w = slot.width;
    const h = slot.height;
    if (w <= 0 || h <= 0) continue;

    const r = Math.max(0, Math.min(slot.cornerRadius ?? 0, w / 2, h / 2));
    const cx = slot.x + w / 2;
    const cy = slot.y + h / 2;
    const rad = ((slot.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const tx = (lx: number, ly: number) => cx + lx * cos - ly * sin;
    const ty = (lx: number, ly: number) => cy + lx * sin + ly * cos;

    const x0 = -w / 2;
    const y0 = -h / 2;
    const x1 = w / 2;
    const y1 = h / 2;

    // Clockwise perimeter in screen Y-down coordinates
    ctx.moveTo(tx(x0 + r, y0), ty(x0 + r, y0));
    ctx.lineTo(tx(x1 - r, y0), ty(x1 - r, y0));
    if (r > 0) {
      ctx.quadraticCurveTo(tx(x1, y0), ty(x1, y0), tx(x1, y0 + r), ty(x1, y0 + r));
    }
    ctx.lineTo(tx(x1, y1 - r), ty(x1, y1 - r));
    if (r > 0) {
      ctx.quadraticCurveTo(tx(x1, y1), ty(x1, y1), tx(x1 - r, y1), ty(x1 - r, y1));
    }
    ctx.lineTo(tx(x0 + r, y1), ty(x0 + r, y1));
    if (r > 0) {
      ctx.quadraticCurveTo(tx(x0, y1), ty(x0, y1), tx(x0, y1 - r), ty(x0, y1 - r));
    }
    ctx.lineTo(tx(x0, y0 + r), ty(x0, y0 + r));
    if (r > 0) {
      ctx.quadraticCurveTo(tx(x0, y0), ty(x0, y0), tx(x0 + r, y0), ty(x0 + r, y0));
    }
    ctx.closePath();
  }
}
