import type {
  BackgroundPreset,
  FilterMeta,
  StickerCategory,
  StickerMeta,
} from "../../types/zine";
import stickersIndex from "./stickersIndex.json";
import { isFullscreenPatternSticker } from "./fullscreenPattern";

export const STICKER_CATEGORIES: { id: StickerCategory; label: string }[] = [
  { id: "normal", label: "普通贴纸" },
  { id: "fullscreen", label: "全屏贴纸" },
];

export const STICKERS_CATALOG: StickerMeta[] = stickersIndex.stickers as StickerMeta[];

const STICKER_MAP = new Map<string, StickerMeta>(
  STICKERS_CATALOG.map((item) => [item.id, item])
);

export function getStickerMetaById(stickerId?: string): StickerMeta | undefined {
  return stickerId ? STICKER_MAP.get(stickerId) : undefined;
}

export function isFullscreenStickerId(stickerId?: string): boolean {
  if (!stickerId) return false;
  if (isFullscreenPatternSticker(stickerId)) return true;
  return STICKER_MAP.get(stickerId)?.category === "fullscreen";
}

const STICKER_SEARCH_HAYSTACK = new Map<string, string>(
  STICKERS_CATALOG.map((item) => [
    item.id,
    [
      item.name,
      item.nameEn ?? "",
      item.id,
      ...(item.tags ?? []),
      ...(item.aliases ?? []),
    ]
      .join(" ")
      .toLowerCase(),
  ])
);

export function tokenizeStickerQuery(rawQuery: string): string[] {
  return rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function matchesStickerQuery(sticker: StickerMeta, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack =
    STICKER_SEARCH_HAYSTACK.get(sticker.id) ??
    [sticker.name, sticker.nameEn ?? "", sticker.id, ...(sticker.tags ?? []), ...(sticker.aliases ?? [])]
      .join(" ")
      .toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

export const FILTERS_CATALOG: FilterMeta[] = [
  {
    id: "original",
    name: "原图",
    description: "保留原始拍摄或导入色彩",
    license: "Built-in",
  },
  {
    id: "stock_250d",
    name: "250D 胶片",
    description: "暖调通透的柯达 250D 电影胶片感",
    file: "/assets/filters/stock_250d.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
  {
    id: "golden_light",
    name: "暖金日光",
    description: "柔和暖阳与自然肤色",
    file: "/assets/filters/golden_light.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
  {
    id: "clean_bright",
    name: "清透日常",
    description: "干净明亮的日常通透质感",
    file: "/assets/filters/clean_bright.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
  {
    id: "teal_orange",
    name: "青橙电影",
    description: "经典冷暖对比胶片风",
    file: "/assets/filters/teal_orange.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
  {
    id: "nordic_cool",
    name: "北欧冷调",
    description: "低饱和清冷空气感",
    file: "/assets/filters/nordic_cool.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
  {
    id: "mono_silver",
    name: "银盐黑白",
    description: "细腻银盐高反差黑白",
    file: "/assets/filters/mono_silver.cube",
    gridSize: 33,
    inputColorSpace: "Rec.709",
    license: "CC0 1.0 Universal (DAEDAL)",
  },
];

export const MASTERGO_BG_SWATCHES: { id: string; label: string; color: string }[] = [
  { id: "mg_bg_1", label: "排版底色 1", color: "#29AEFF" },
  { id: "mg_bg_2", label: "排版底色 2", color: "#FFF039" },
  { id: "mg_bg_3", label: "排版底色 3", color: "#FF52A1" },
  { id: "mg_bg_4", label: "排版底色 4", color: "#D79FFF" },
  { id: "mg_bg_5", label: "排版底色 5", color: "#B4F22B" },
];

export const BACKGROUND_COLORS: string[] = [
  "#29AEFF",
  "#FFF039",
  "#FF52A1",
  "#D79FFF",
  "#B4F22B",
  "#FFFEEE",
  "#FFFFFF",
  "#14161A",
  "#FC8F24",
  "#156047",
];

export const BACKGROUND_TEXTURES: BackgroundPreset[] = [
  {
    id: "bg_tex_01",
    name: "粗纹棉纸",
    type: "texture",
    color: "#D7BF9E",
    textureUrl: "/assets/backgrounds/bg_tex_01.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_01_thumb.jpg",
    previewCss: "#D7BF9E",
  },
  {
    id: "bg_tex_02",
    name: "浅米再生纸",
    type: "texture",
    color: "#DFCEB6",
    textureUrl: "/assets/backgrounds/bg_tex_02.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_02_thumb.jpg",
    previewCss: "#DFCEB6",
  },
  {
    id: "bg_tex_03",
    name: "原色牛皮纸",
    type: "texture",
    color: "#B99773",
    textureUrl: "/assets/backgrounds/bg_tex_03.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_03_thumb.jpg",
    previewCss: "#B99773",
  },
  {
    id: "bg_tex_04",
    name: "橄榄绿折痕纸",
    type: "texture",
    color: "#B4B56C",
    textureUrl: "/assets/backgrounds/bg_tex_04.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_04_thumb.jpg",
    previewCss: "#B4B56C",
  },
  {
    id: "bg_tex_05",
    name: "轻褶牛皮纸",
    type: "texture",
    color: "#D5BE9F",
    textureUrl: "/assets/backgrounds/bg_tex_05.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_05_thumb.jpg",
    previewCss: "#D5BE9F",
  },
  {
    id: "bg_tex_06",
    name: "柔光羊皮纸",
    type: "texture",
    color: "#D2BC9E",
    textureUrl: "/assets/backgrounds/bg_tex_06.jpg",
    thumbnailUrl: "/assets/backgrounds/bg_tex_06_thumb.jpg",
    previewCss: "#D2BC9E",
  },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "solid_mg_blue",
    name: "Zine 晴蓝 (3:4)",
    type: "solid",
    color: "#29AEFF",
    previewCss: "#29AEFF",
  },
  {
    id: "solid_mg_yellow",
    name: "明黄 (4:3)",
    type: "solid",
    color: "#FFF039",
    previewCss: "#FFF039",
  },
  {
    id: "solid_mg_pink",
    name: "玫粉 (1:1)",
    type: "solid",
    color: "#FF52A1",
    previewCss: "#FF52A1",
  },
  {
    id: "solid_mg_purple",
    name: "香芋紫",
    type: "solid",
    color: "#D79FFF",
    previewCss: "#D79FFF",
  },
  {
    id: "solid_mg_lime",
    name: "荧光绿",
    type: "solid",
    color: "#B4F22B",
    previewCss: "#B4F22B",
  },
  {
    id: "solid_cream",
    name: "杂志米白",
    type: "solid",
    color: "#FFFEEE",
    previewCss: "#FFFEEE",
  },
  {
    id: "paper_grain",
    name: "复古纸张纹理",
    type: "paper",
    color: "#F6F1E3",
    patternId: "paper",
    previewCss: "radial-gradient(#d8ceb8 1px, #F6F1E3 1px)",
  },
  {
    id: "pattern_halftone",
    name: "波点网点底",
    type: "pattern",
    color: "#FFFEEE",
    patternId: "dots",
    previewCss: "radial-gradient(#29AEFF 2px, #FFFEEE 2px)",
  },
  {
    id: "pattern_grid",
    name: "方格手账底",
    type: "pattern",
    color: "#FFFFFF",
    patternId: "grid",
    previewCss: "linear-gradient(to right, #e5e7eb 1px, transparent 1px), linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)",
  },
];

export const FONT_OPTIONS: { id: string; label: string; family: string }[] = [
  { id: "puhuiti", label: "阿里普惠体 / 无衬线", family: "'Alibaba PuHuiTi 3.0', 'AlibabaPuHuiTi', 'PingFang SC', 'Helvetica Neue', Arial, sans-serif" },
  { id: "shuhei", label: "阿里妈妈数黑 / 粗黑标题", family: "'Alimama ShuHeiTi', 'Arial Black', 'PingFang SC', sans-serif" },
  { id: "serif", label: "杂志衬线", family: "Georgia, 'Songti SC', 'Times New Roman', serif" },
  { id: "mono", label: "打字机等宽", family: "'SF Mono', 'Courier New', monospace" },
];
