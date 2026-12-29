import {
  SCHEMA_VERSION,
  TEMPLATE_VERSION,
} from "../../types/zine";
import type {
  AspectRatio,
  BackgroundConfig,
  PageTemplate,
  PhotoSlotLayer,
  StickerLayer,
  TemplateSpec,
  Zine,
  ZineLayer,
  ZinePage,
} from "../../types/zine";
import { generateId, resolvePublicAssetUrl } from "./photoAssets";
import { isFullscreenStickerId } from "./assetsCatalog";

const TEMPLATE_URLS: Record<AspectRatio, string> = {
  "4:3": "/assets/templates/landscape_4x3.json",
  "1:1": "/assets/templates/square_1x1.json",
  "3:4": "/assets/templates/portrait_3x4.json",
};

const TEMPLATE_NAMES: Record<AspectRatio, string[]> = {
  "4:3": [
    "留边主图",
    "经典单图",
    "四宫格拼贴",
    "杂志标题",
    "极简留白",
    "图文日记",
    "双语注记",
    "尾页留边",
  ],
  "1:1": [
    "方形主图",
    "拍立得注记",
    "六格拼贴",
    "极简单图",
    "编辑部文字",
    "留白单图",
    "双语排版",
    "简约收尾",
  ],
  "3:4": [
    "竖版主图",
    "上下双图",
    "杂志图文",
    "居中单图",
    "错落双图",
    "标题主图",
    "对角双图",
    "注记尾页",
  ],
};

const rawSpecCache = new Map<AspectRatio, TemplateSpec>();
const pageTemplatesCache = new Map<AspectRatio, PageTemplate[]>();

export async function loadTemplateForAspect(
  aspectRatio: AspectRatio
): Promise<TemplateSpec> {
  const cached = rawSpecCache.get(aspectRatio);
  if (cached) return cached;

  const url = resolvePublicAssetUrl(TEMPLATE_URLS[aspectRatio]);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`加载模板配置失败 (${aspectRatio}): ${res.status}`);
  }
  const spec = (await res.json()) as TemplateSpec;
  rawSpecCache.set(aspectRatio, spec);
  return spec;
}

export function createBlankPageTemplate(aspectRatio: AspectRatio): PageTemplate {
  return {
    templateId: "blank",
    templateName: "空白页",
    aspectRatio,
    templateVersion: TEMPLATE_VERSION,
    isBlank: true,
    background: {
      type: "solid",
      color: "#FFFFFF",
      defaultColor: "#FFFFFF",
    },
    layers: [],
    photoSlotCount: 0,
  };
}

/**
 * Split existing 3 aspect-ratio template sets into independent, reusable single-page templates.
 * Prepends the "blank" template option.
 */
export async function loadPageTemplatesForAspect(
  aspectRatio: AspectRatio
): Promise<PageTemplate[]> {
  const cached = pageTemplatesCache.get(aspectRatio);
  if (cached) return cached;

  const raw = await loadTemplateForAspect(aspectRatio);
  const ratioSlug = aspectRatio.replace(":", "x");
  const names = TEMPLATE_NAMES[aspectRatio] ?? [];

  const singleTemplates: PageTemplate[] = raw.pages.map((pSpec, idx) => {
    // Strip preset stickers so templates contain pure layout (photo slots, text, decor) only
    const layoutLayers = structuredClone(
      pSpec.layers.filter((l) => l.type !== "sticker")
    );
    const slotCount = layoutLayers.filter((l) => l.type === "photoSlot").length;
    const defaultName = names[idx] || `模板 ${String(idx + 1).padStart(2, "0")}`;
    return {
      templateId: `tpl_${ratioSlug}_${String(idx + 1).padStart(2, "0")}`,
      templateName: defaultName,
      aspectRatio,
      templateVersion: raw.version || TEMPLATE_VERSION,
      isBlank: false,
      background: {
        ...pSpec.background,
        defaultColor: pSpec.background.defaultColor || pSpec.background.color,
      },
      layers: layoutLayers,
      photoSlotCount: slotCount,
    };
  });

  const list = [createBlankPageTemplate(aspectRatio), ...singleTemplates];
  pageTemplatesCache.set(aspectRatio, list);
  return list;
}

/**
 * Create a single blank ZinePage (V0.2.0 default for new zines and "+ 新增页面").
 */
export function createBlankPage(zineId: string, index: number): ZinePage {
  const now = Date.now();
  return {
    id: generateId("page"),
    zineId,
    index,
    label: `第 ${index + 1} 页`,
    templateId: "blank",
    templateVersion: TEMPLATE_VERSION,
    background: {
      type: "solid",
      color: "#FFFFFF",
      defaultColor: "#FFFFFF",
      customizedByUser: false,
    },
    layers: [],
    status: "blank",
    updatedAt: now,
  };
}

/**
 * Create a new V0.2.0 freeform Zine with exactly 1 blank page.
 */
export function createFreeformZine(params: {
  aspectRatio: AspectRatio;
  name: string;
}): { zine: Zine; pages: ZinePage[] } {
  const now = Date.now();
  const zineId = generateId("zine");
  const firstPage = createBlankPage(zineId, 0);

  const zine: Zine = {
    id: zineId,
    name: params.name,
    aspectRatio: params.aspectRatio,
    templateVersion: TEMPLATE_VERSION,
    pageIds: [firstPage.id],
    photoPool: [],
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };

  return { zine, pages: [firstPage] };
}

/**
 * Deep-clone an existing page with brand new page ID & layer IDs.
 * Safely shares assetId references so editing the copy never mutates the original.
 */
export function duplicatePageInstance(
  sourcePage: ZinePage,
  newIndex: number
): ZinePage {
  const now = Date.now();
  const clonedLayers: ZineLayer[] = sourcePage.layers.map((lyr) => ({
    ...(structuredClone(lyr) as ZineLayer),
    id: generateId("lyr"),
  }));

  return {
    ...structuredClone(sourcePage),
    id: generateId("page"),
    index: newIndex,
    role: undefined,
    label: `第 ${newIndex + 1} 页`,
    layers: clonedLayers,
    updatedAt: now,
  };
}

/**
 * Re-index pages after add / duplicate / delete / reorder.
 */
export function reindexPages(pages: ZinePage[]): ZinePage[] {
  return pages.map((p, idx) => ({
    ...p,
    index: idx,
    label: `第 ${idx + 1} 页`,
  }));
}

export interface TemplateSwitchAnalysis {
  filledPhotos: PhotoSlotLayer[];
  overflowCount: number;
  overflowAssetIds: string[];
  hasUserBackground: boolean;
  preservedUserLayersCount: number;
  willReplaceTemplateLayers: boolean;
}

function isUserCustomizedBackground(bg: BackgroundConfig): boolean {
  if (bg.customizedByUser) return true;
  if (bg.color.toUpperCase() !== (bg.defaultColor || "#FFFFFF").toUpperCase()) return true;
  if ((bg.patternId || "") !== (bg.defaultPatternId || "")) return true;
  if ((bg.textureUrl || "") !== (bg.defaultTextureUrl || "")) return true;
  if (bg.type !== "solid" && !bg.defaultPatternId && !bg.defaultTextureUrl) return true;
  return false;
}

function isProtectedUserLayer(layer: ZineLayer): boolean {
  if (layer.type === "photoSlot") return false;
  if (layer.origin === "user") return true;
  if (layer.modifiedByUser) return true;
  // Legacy V0.1.0 layers have origin === undefined; treat non-template-tagged text/sticker edits safely
  if (layer.origin === undefined) {
    return layer.type === "text";
  }
  return false;
}

export function analyzeTemplateSwitch(
  page: ZinePage,
  targetTemplate: PageTemplate
): TemplateSwitchAnalysis {
  const filledPhotos = page.layers
    .filter((l): l is PhotoSlotLayer => l.type === "photoSlot" && Boolean(l.assetId))
    .sort((a, b) => a.slotIndex - b.slotIndex || a.zIndex - b.zIndex);

  const hasUserBackground = isUserCustomizedBackground(page.background);
  const preservedUserLayers = page.layers.filter(isProtectedUserLayer);
  const templateDefaultLayers = page.layers.filter(
    (l) => l.type !== "photoSlot" && !isProtectedUserLayer(l)
  );

  // When switching to "blank", we keep all filled photos as freeform photo layers (0 overflow)
  const overflowCount = targetTemplate.isBlank
    ? 0
    : Math.max(0, filledPhotos.length - targetTemplate.photoSlotCount);
  const overflowAssetIds =
    overflowCount > 0
      ? filledPhotos
          .slice(targetTemplate.photoSlotCount)
          .map((p) => p.assetId!)
          .filter(Boolean)
      : [];

  return {
    filledPhotos,
    overflowCount,
    overflowAssetIds,
    hasUserBackground,
    preservedUserLayersCount: preservedUserLayers.length,
    willReplaceTemplateLayers: templateDefaultLayers.length > 0,
  };
}

/**
 * Apply a single-page template (or blank template) to the current page while protecting
 * user photos, filters, user-added/modified stickers & text, and custom backgrounds.
 */
export function applyTemplateToPage(
  page: ZinePage,
  targetTemplate: PageTemplate
): { nextPage: ZinePage; overflowAssetIds: string[] } {
  const analysis = analyzeTemplateSwitch(page, targetTemplate);
  const preservedUserLayers = page.layers
    .filter(isProtectedUserLayer)
    .map((l) => structuredClone(l));

  let nextLayers: ZineLayer[] = [];

  if (targetTemplate.isBlank) {
    // Switching to blank: keep all filled photos as freeform photo layers + all protected user layers.
    // Remove unmodified template default stickers/decor/empty slots.
    const keptPhotos: PhotoSlotLayer[] = analysis.filledPhotos.map((p, idx) => ({
      ...structuredClone(p),
      slotIndex: idx,
      origin: "user",
      modifiedByUser: true,
    }));
    nextLayers = [...keptPhotos, ...preservedUserLayers].sort(
      (a, b) => a.zIndex - b.zIndex
    );
  } else {
    // Instantiate template layers with fresh IDs and origin: "template".
    // Template photo frames and template full-screen overlays default to locked.
    const instantiated: ZineLayer[] = targetTemplate.layers.map((specLayer) => ({
      ...(structuredClone(specLayer) as Omit<ZineLayer, "id">),
      id: generateId("lyr"),
      origin: "template",
      modifiedByUser: false,
      ...(specLayer.type === "photoSlot" ? { locked: true } : {}),
      ...(specLayer.type === "sticker" &&
      isFullscreenStickerId((specLayer as Omit<StickerLayer, "id">).stickerId)
        ? { locked: true }
        : {}),
    })) as ZineLayer[];

    // Map existing filled photos in stable order into new template photo slots
    const targetSlots = instantiated
      .filter((l): l is PhotoSlotLayer => l.type === "photoSlot")
      .sort((a, b) => a.slotIndex - b.slotIndex || a.zIndex - b.zIndex);

    for (let i = 0; i < Math.min(analysis.filledPhotos.length, targetSlots.length); i++) {
      const src = analysis.filledPhotos[i];
      const dst = targetSlots[i];
      dst.assetId = src.assetId;
      dst.filterId = src.filterId || "original";
      dst.filterIntensity = src.filterIntensity ?? 1.0;
      dst.photoTransform = { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
      dst.modifiedByUser = true;
    }

    // Place preserved user layers cleanly above template layers
    const maxTemplateZ = instantiated.reduce((m, l) => Math.max(m, l.zIndex), 20);
    const reindexedUserLayers = preservedUserLayers.map((l, idx) => ({
      ...l,
      zIndex: maxTemplateZ + (idx + 1) * 10,
    }));

    nextLayers = [...instantiated, ...reindexedUserLayers];
  }

  // Preserve custom background if user explicitly customized it; otherwise adopt template's background
  const nextBackground: BackgroundConfig = analysis.hasUserBackground
    ? {
        ...page.background,
        defaultColor: targetTemplate.background.defaultColor || targetTemplate.background.color,
        defaultPatternId: targetTemplate.background.defaultPatternId,
        customizedByUser: true,
      }
    : {
        ...structuredClone(targetTemplate.background),
        defaultColor: targetTemplate.background.defaultColor || targetTemplate.background.color,
        customizedByUser: false,
      };

  const hasAnyContent =
    nextLayers.some((l) => l.type !== "photoSlot" || Boolean(l.assetId)) ||
    Boolean(nextBackground.customizedByUser) ||
    !targetTemplate.isBlank;

  const nextPage: ZinePage = {
    ...page,
    templateId: targetTemplate.templateId,
    templateVersion: targetTemplate.templateVersion,
    background: nextBackground,
    layers: nextLayers,
    status: hasAnyContent ? "edited" : "blank",
    updatedAt: Date.now(),
  };

  return {
    nextPage,
    overflowAssetIds: analysis.overflowAssetIds,
  };
}

export function getNextDefaultZineName(existingZines: Zine[]): string {
  const existingNames = new Set(existingZines.map((z) => z.name.trim().toLowerCase()));
  for (let i = 1; i <= 999; i++) {
    const candidate = `Untitled Zine ${String(i).padStart(2, "0")}`;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `Untitled Zine ${Date.now()}`;
}
