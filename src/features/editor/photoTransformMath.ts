import type { PhotoTransform, ZineLayer } from "../../types/zine";
import { computeCoverFitScale } from "../export/pageRenderer";
import { isFullscreenStickerId } from "../zine/assetsCatalog";

/**
 * Resolve effective lock state with V0.1/V0.2 backwards compatibility:
 * - Template/legacy full-screen decorative overlays default to locked (click-through).
 * - User-added stickers (both normal and full-screen) default to unlocked & editable.
 * - Template/legacy photo frames default to locked (composition-only editing).
 * - User-added text and freeform blank-page frames default to unlocked.
 */
export function isLayerEffectivelyLocked(layer: ZineLayer): boolean {
  if (layer.type === "sticker" && isFullscreenStickerId(layer.stickerId)) {
    return layer.locked ?? layer.origin !== "user";
  }
  if (layer.type === "photoSlot") {
    return layer.locked ?? layer.origin !== "user";
  }
  return Boolean(layer.locked);
}

export const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotation: 0,
};

/**
 * Compute the minimum scale multiplier (>= 1) needed so that an image rotated by
 * `rotationDeg` completely covers a container of size `(slotW, slotH)` with zero white gaps.
 */
export function computeMinCoverScale(
  imgW: number,
  imgH: number,
  slotW: number,
  slotH: number,
  rotationDeg = 0
): number {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const safeSlotW = Math.max(1, slotW);
  const safeSlotH = Math.max(1, slotH);

  const baseScale = computeCoverFitScale(safeImgW, safeImgH, safeSlotW, safeSlotH);
  const baseW = safeImgW * baseScale;
  const baseH = safeImgH * baseScale;

  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));

  const needW = safeSlotW * c + safeSlotH * s;
  const needH = safeSlotW * s + safeSlotH * c;

  return Math.max(1, needW / baseW, needH / baseH);
}

/**
 * Clamp `PhotoTransform` (`scale`, `offsetX`, `offsetY`) so the image always covers
 * the entire photo frame `(slotW, slotH)` without exposing any empty background gaps,
 * even when rotated.
 */
export function clampPhotoTransform(
  tf: PhotoTransform,
  imgW: number,
  imgH: number,
  slotW: number,
  slotH: number,
  maxScale = 4
): PhotoTransform {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const safeSlotW = Math.max(1, slotW);
  const safeSlotH = Math.max(1, slotH);

  const rotation = Number.isFinite(tf.rotation) ? tf.rotation : 0;
  const minScale = computeMinCoverScale(safeImgW, safeImgH, safeSlotW, safeSlotH, rotation);
  const scale = Math.min(Math.max(minScale, tf.scale || 1), Math.max(maxScale, minScale));

  const baseScale = computeCoverFitScale(safeImgW, safeImgH, safeSlotW, safeSlotH);
  const drawW = safeImgW * baseScale * scale;
  const drawH = safeImgH * baseScale * scale;

  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const absCos = Math.abs(cos);
  const absSin = Math.abs(sin);

  const needHalfW = (safeSlotW / 2) * absCos + (safeSlotH / 2) * absSin;
  const needHalfH = (safeSlotW / 2) * absSin + (safeSlotH / 2) * absCos;

  const maxU = Math.max(0, drawW / 2 - needHalfW);
  const maxV = Math.max(0, drawH / 2 - needHalfH);

  // Project (offsetX, offsetY) into the rotated image's local axes (u, v)
  const rawX = Number.isFinite(tf.offsetX) ? tf.offsetX : 0;
  const rawY = Number.isFinite(tf.offsetY) ? tf.offsetY : 0;
  const u = rawX * cos + rawY * sin;
  const v = -rawX * sin + rawY * cos;

  const clampedU = Math.max(-maxU, Math.min(maxU, u));
  const clampedV = Math.max(-maxV, Math.min(maxV, v));

  // Rotate clamped (u, v) back into the slot's coordinate frame
  const offsetX = Math.round((clampedU * cos - clampedV * sin) * 10) / 10;
  const offsetY = Math.round((clampedU * sin + clampedV * cos) * 10) / 10;

  return {
    offsetX: Math.abs(offsetX) < 0.05 ? 0 : offsetX,
    offsetY: Math.abs(offsetY) < 0.05 ? 0 : offsetY,
    scale: Math.round(scale * 1000) / 1000,
    rotation,
  };
}
