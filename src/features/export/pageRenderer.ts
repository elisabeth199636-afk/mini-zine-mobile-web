import JSZip from "jszip";
import { ASPECT_SPECS } from "../../types/zine";
import type {
  AspectRatio,
  BackgroundConfig,
  DecorLayer,
  PhotoSlotLayer,
  StickerLayer,
  TextLayer,
  Zine,
  ZineLayer,
  ZinePage,
} from "../../types/zine";
import {
  getCachedStaticAssetImage,
  getFilteredPhotoCanvas,
} from "../zine/photoAssets";
import {
  drawFullscreenPatternToContext,
  isFullscreenPatternSticker,
} from "../zine/fullscreenPattern";
import {
  appendPhotoSlotsUnionClipPath,
  getFilledPhotoSlots,
  getVisualRenderOrder,
  isPhotoCoveredFullscreenSticker,
} from "../editor/overlayMask";

export function drawBackgroundToContext(
  ctx: CanvasRenderingContext2D,
  bg: BackgroundConfig,
  width: number,
  height: number,
  textureImage?: HTMLImageElement | null
) {
  ctx.save();
  ctx.fillStyle = bg.color || "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  if (bg.type === "texture" && textureImage && textureImage.naturalWidth > 0 && textureImage.naturalHeight > 0) {
    // Whole-page Cover fit: proportional scaling & center crop, no tiling, no stretching
    const scale = computeCoverFitScale(
      textureImage.naturalWidth,
      textureImage.naturalHeight,
      width,
      height
    );
    const drawW = textureImage.naturalWidth * scale;
    const drawH = textureImage.naturalHeight * scale;
    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;
    ctx.drawImage(textureImage, dx, dy, drawW, drawH);
    ctx.restore();
    return;
  }

  if (bg.type === "paper" || bg.patternId === "paper") {
    // Subtle organic paper speckles (deterministic pseudo-random grid)
    ctx.fillStyle = "rgba(120, 100, 75, 0.06)";
    const step = 28;
    for (let y = 10; y < height; y += step) {
      for (let x = 10; x < width; x += step) {
        const jx = ((x * 37 + y * 17) % 13) - 6;
        const jy = ((x * 19 + y * 43) % 13) - 6;
        ctx.fillRect(x + jx, y + jy, 2, 2);
      }
    }
  } else if (bg.patternId === "dots" || bg.patternId === "dots_light") {
    ctx.fillStyle =
      bg.patternId === "dots_light"
        ? "rgba(255, 255, 255, 0.28)"
        : "rgba(39, 158, 255, 0.25)";
    const gap = 36;
    for (let y = gap / 2; y < height; y += gap) {
      for (let x = gap / 2; x < width; x += gap) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (bg.patternId === "grid") {
    ctx.strokeStyle = "rgba(0, 0, 0, 0.07)";
    ctx.lineWidth = 1.5;
    const gap = 48;
    ctx.beginPath();
    for (let x = 0; x <= width; x += gap) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 0; y <= height; y += gap) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function computeCoverFitScale(
  imgW: number,
  imgH: number,
  slotW: number,
  slotH: number
): number {
  return Math.max(slotW / Math.max(1, imgW), slotH / Math.max(1, imgH));
}

async function drawDecorLayer(ctx: CanvasRenderingContext2D, layer: DecorLayer) {
  ctx.save();
  ctx.globalAlpha = layer.opacity ?? 1;
  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  ctx.translate(cx, cy);
  ctx.rotate(((layer.rotation ?? 0) * Math.PI) / 180);
  const lx = -layer.width / 2;
  const ly = -layer.height / 2;

  if (layer.shape === "svg" && layer.assetUrl) {
    try {
      const img = await getCachedStaticAssetImage(layer.assetUrl);
      ctx.drawImage(img, lx, ly, layer.width, layer.height);
    } catch {
      // Ignore missing decor svg
    }
  } else if (layer.shape === "circle") {
    ctx.beginPath();
    ctx.ellipse(0, 0, layer.width / 2, layer.height / 2, 0, 0, Math.PI * 2);
    if (layer.fill) {
      ctx.fillStyle = layer.fill;
      ctx.fill();
    }
    if (layer.stroke && (layer.strokeWidth ?? 0) > 0) {
      ctx.strokeStyle = layer.stroke;
      ctx.lineWidth = layer.strokeWidth!;
      ctx.stroke();
    }
  } else {
    drawRoundedRectPath(ctx, lx, ly, layer.width, layer.height, layer.cornerRadius ?? 0);
    if (layer.fill) {
      ctx.fillStyle = layer.fill;
      ctx.fill();
    }
    if (layer.stroke && (layer.strokeWidth ?? 0) > 0) {
      ctx.strokeStyle = layer.stroke;
      ctx.lineWidth = layer.strokeWidth!;
      ctx.stroke();
    }
  }
  ctx.restore();
}

async function drawPhotoSlotLayer(
  ctx: CanvasRenderingContext2D,
  layer: PhotoSlotLayer,
  options: { showEmptyPlaceholder: boolean; maxPhotoDim?: number }
) {
  ctx.save();
  ctx.globalAlpha = layer.opacity ?? 1;

  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  ctx.translate(cx, cy);
  ctx.rotate(((layer.rotation ?? 0) * Math.PI) / 180);

  const lx = -layer.width / 2;
  const ly = -layer.height / 2;

  drawRoundedRectPath(ctx, lx, ly, layer.width, layer.height, layer.cornerRadius ?? 0);

  if (!layer.assetId) {
    ctx.fillStyle = "#E5E7EB";
    ctx.fill();
    if (options.showEmptyPlaceholder) {
      ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#64748B";
      ctx.font = "600 22px 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(layer.placeholderLabel || "照片位", 0, 0);
    }
    ctx.restore();
    return;
  }

  ctx.clip();
  ctx.fillStyle = "#111318";
  ctx.fillRect(lx, ly, layer.width, layer.height);

  const photoCanvas = await getFilteredPhotoCanvas(
    layer.assetId,
    layer.filterId || "original",
    options.maxPhotoDim
  );

  if (photoCanvas) {
    const tf = layer.photoTransform ?? { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
    const baseScale = computeCoverFitScale(
      photoCanvas.width,
      photoCanvas.height,
      layer.width,
      layer.height
    );
    const drawW = photoCanvas.width * baseScale * tf.scale;
    const drawH = photoCanvas.height * baseScale * tf.scale;

    ctx.save();
    ctx.translate(tf.offsetX, tf.offsetY);
    ctx.rotate((tf.rotation * Math.PI) / 180);
    ctx.drawImage(photoCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    if (!options.maxPhotoDim) {
      photoCanvas.width = 0;
      photoCanvas.height = 0;
    }
    ctx.restore();
  }

  ctx.restore();
}

async function drawStickerLayer(ctx: CanvasRenderingContext2D, layer: StickerLayer) {
  if (isFullscreenPatternSticker(layer.stickerId)) {
    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    const cx = layer.x + layer.width / 2;
    const cy = layer.y + layer.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate(((layer.rotation ?? 0) * Math.PI) / 180);
    if (layer.flipX) ctx.scale(-1, 1);
    ctx.translate(-layer.width / 2, -layer.height / 2);
    drawFullscreenPatternToContext(ctx, layer.stickerId, layer.width, layer.height);
    ctx.restore();
    return;
  }
  try {
    const img = await getCachedStaticAssetImage(layer.assetUrl);
    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    const cx = layer.x + layer.width / 2;
    const cy = layer.y + layer.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate(((layer.rotation ?? 0) * Math.PI) / 180);
    if (layer.flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
    ctx.restore();
  } catch {
    // Ignore unloaded sticker in export fallback
  }
}

function drawTextLayer(ctx: CanvasRenderingContext2D, layer: TextLayer) {
  ctx.save();
  ctx.globalAlpha = layer.opacity ?? 1;
  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  ctx.translate(cx, cy);
  ctx.rotate(((layer.rotation ?? 0) * Math.PI) / 180);

  const weight = layer.fontWeight === "900" ? "900" : layer.fontWeight === "bold" ? "700" : "400";
  ctx.font = `${weight} ${layer.fontSize}px ${layer.fontFamily}`;
  ctx.fillStyle = layer.color;
  ctx.textBaseline = "top";
  ctx.textAlign = layer.align;

  const lines = (layer.content || "").split("\n");
  const lineH = layer.fontSize * (layer.lineHeight ?? 1.2);
  const startX =
    layer.align === "center"
      ? 0
      : layer.align === "right"
        ? layer.width / 2
        : -layer.width / 2;
  const startY = -layer.height / 2;

  lines.forEach((line, idx) => {
    ctx.fillText(line, startX, startY + idx * lineH);
  });

  ctx.restore();
}

export interface RenderPageOptions {
  /** Output pixel scale relative to logical dimensions (e.g. 2.0 for high-res export, 0.28 for thumbnail) */
  pixelRatio: number;
  /** Whether to show dashed label on empty photo slots (true in editor/overview thumbnail, false in preview/export) */
  showEmptyPlaceholder: boolean;
  /** Max photo dimension passed to LUT engine; undefined = full original resolution */
  maxPhotoDim?: number;
}

export async function renderPageToCanvas(
  page: ZinePage,
  aspectRatio: AspectRatio,
  options: RenderPageOptions
): Promise<HTMLCanvasElement> {
  const spec = ASPECT_SPECS[aspectRatio];
  const outW = Math.round(spec.logicalWidth * options.pixelRatio);
  const outH = Math.round(spec.logicalHeight * options.pixelRatio);

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(options.pixelRatio, options.pixelRatio);

  let bgTextureImage: HTMLImageElement | null = null;
  if (page.background.type === "texture" && page.background.textureUrl) {
    try {
      bgTextureImage = await getCachedStaticAssetImage(page.background.textureUrl);
    } catch {
      bgTextureImage = null;
    }
  }
  drawBackgroundToContext(
    ctx,
    page.background,
    spec.logicalWidth,
    spec.logicalHeight,
    bgTextureImage
  );

  const filledPhotoSlots = getFilledPhotoSlots(page.layers);
  const renderLayers: ZineLayer[] = getVisualRenderOrder(page.layers);
  for (const layer of renderLayers) {
    if (layer.type === "decor") {
      await drawDecorLayer(ctx, layer);
    } else if (layer.type === "photoSlot") {
      await drawPhotoSlotLayer(ctx, layer, {
        showEmptyPlaceholder: options.showEmptyPlaceholder,
        maxPhotoDim: options.maxPhotoDim,
      });
    } else if (layer.type === "sticker") {
      if (isPhotoCoveredFullscreenSticker(layer)) {
        if (filledPhotoSlots.length > 0) {
          ctx.save();
          appendPhotoSlotsUnionClipPath(ctx, filledPhotoSlots);
          ctx.clip();
          await drawStickerLayer(ctx, layer);
          ctx.restore();
        }
      } else {
        await drawStickerLayer(ctx, layer);
      }
    } else if (layer.type === "text") {
      drawTextLayer(ctx, layer);
    }
  }

  return canvas;
}

export async function renderPageThumbnailDataUrl(
  page: ZinePage,
  aspectRatio: AspectRatio
): Promise<string> {
  const canvas = await renderPageToCanvas(page, aspectRatio, {
    pixelRatio: 0.3,
    showEmptyPlaceholder: true,
    maxPhotoDim: 600,
  });
  return canvas.toDataURL("image/jpeg", 0.82);
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: "png" | "jpg",
  quality = 0.94
): Promise<Blob> {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("生成导出图片失败"));
      },
      mime,
      format === "jpg" ? quality : undefined
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Keep object URL alive long enough for mobile browsers (e.g. Safari download prompt).
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch {
    return false;
  }
}

export function canShareFiles(files: File[]): boolean {
  if (files.length === 0 || typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files });
  } catch {
    return false;
  }
}

export function isLikelyRestrictedInAppBrowser(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /MicroMessenger|QQ\/|Weibo|DingTalk|Aweme|BytedanceWebview|XiaoHongShu|xhs/i.test(ua);
}

export interface RenderedExportPage {
  pageId: string;
  pageIndex: number;
  label: string;
  filename: string;
  blob: Blob;
  file: File;
  mimeType: string;
  width: number;
  height: number;
}

export async function renderExportPages(params: {
  zine: Zine;
  pages: ZinePage[];
  format: "png" | "jpg";
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<RenderedExportPage[]> {
  const { zine, pages, format, onProgress } = params;
  const safeName = (zine.name || "mini-zine").replace(/[\\/:*?"<>|]+/g, "_");
  const ext = format === "png" ? "png" : "jpg";
  const mimeType = format === "png" ? "image/png" : "image/jpeg";
  const spec = ASPECT_SPECS[zine.aspectRatio];
  const rendered: RenderedExportPage[] = [];

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    onProgress?.(i + 1, pages.length, p.label);
    const canvas = await renderPageToCanvas(p, zine.aspectRatio, {
      pixelRatio: 2.0,
      showEmptyPlaceholder: false,
    });
    const width = canvas.width || spec.exportWidth;
    const height = canvas.height || spec.exportHeight;
    const blob = await canvasToBlob(canvas, format);
    canvas.width = 0;
    canvas.height = 0;

    const num = pages.length === 1 ? String(p.index + 1) : String(p.index + 1).padStart(2, "0");
    const filename = `${safeName}_P${num}_${p.label}.${ext}`;
    const typedBlob = blob.type ? blob : new Blob([blob], { type: mimeType });
    const file = new File([typedBlob], filename, { type: mimeType });

    rendered.push({
      pageId: p.id,
      pageIndex: p.index,
      label: p.label,
      filename,
      blob: typedBlob,
      file,
      mimeType,
      width,
      height,
    });
  }

  return rendered;
}

export async function packRenderedPagesToZip(
  zine: Zine,
  items: RenderedExportPage[]
): Promise<{ blob: Blob; file: File; filename: string }> {
  const safeName = (zine.name || "mini-zine").replace(/[\\/:*?"<>|]+/g, "_");
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.filename, item.blob);
  }
  const zipBlob = await zip.generateAsync({ type: "blob", mimeType: "application/zip" });
  const typedBlob = zipBlob.type ? zipBlob : new Blob([zipBlob], { type: "application/zip" });
  const filename = `${safeName}_${items.length}pages.zip`;
  const file = new File([typedBlob], filename, { type: "application/zip" });
  return { blob: typedBlob, file, filename };
}

export async function exportZinePages(params: {
  zine: Zine;
  pages: ZinePage[];
  format: "png" | "jpg";
  packZip: boolean;
  onFile?: (file: File) => void;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<{ exportedCount: number; mode: "single" | "zip" | "multi" }> {
  const { zine, pages, format, packZip, onProgress } = params;
  const safeName = (zine.name || "mini-zine").replace(/[\\/:*?"<>|]+/g, "_");
  const ext = format === "png" ? "png" : "jpg";
  const mimeType = format === "png" ? "image/png" : "image/jpeg";

  function deliver(blob: Blob, name: string, fallbackType: string) {
    const type = blob.type || fallbackType;
    if (params.onFile) params.onFile(new File([blob], name, { type }));
    else triggerBlobDownload(blob, name);
  }
  if (pages.length === 1 && !packZip) {
    const p = pages[0];
    onProgress?.(1, 1, p.label);
    const canvas = await renderPageToCanvas(p, zine.aspectRatio, {
      pixelRatio: 2.0,
      showEmptyPlaceholder: false,
    });
    const blob = await canvasToBlob(canvas, format);
    canvas.width = 0;
    canvas.height = 0;
    deliver(blob, `${safeName}_P${p.index + 1}_${p.label}.${ext}`, mimeType);
    return { exportedCount: 1, mode: "single" };
  }

  if (packZip) {
    const zip = new JSZip();
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      onProgress?.(i + 1, pages.length, p.label);
      const canvas = await renderPageToCanvas(p, zine.aspectRatio, {
        pixelRatio: 2.0,
        showEmptyPlaceholder: false,
      });
      const blob = await canvasToBlob(canvas, format);
      canvas.width = 0;
      canvas.height = 0;
      const num = String(p.index + 1).padStart(2, "0");
      zip.file(`${safeName}_P${num}_${p.label}.${ext}`, blob);
    }
    const zipBlob = await zip.generateAsync({ type: "blob", mimeType: "application/zip" });
    deliver(zipBlob, `${safeName}_${pages.length}pages.zip`, "application/zip");
    return { exportedCount: pages.length, mode: "zip" };
  }

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    onProgress?.(i + 1, pages.length, p.label);
    const canvas = await renderPageToCanvas(p, zine.aspectRatio, {
      pixelRatio: 2.0,
      showEmptyPlaceholder: false,
    });
    const blob = await canvasToBlob(canvas, format);
    canvas.width = 0;
    canvas.height = 0;
    const num = String(p.index + 1).padStart(2, "0");
    deliver(blob, `${safeName}_P${num}_${p.label}.${ext}`, mimeType);
    await new Promise((r) => setTimeout(r, 180));
  }
  return { exportedCount: pages.length, mode: "multi" };
}
