# Mini Zine · PC Web (v0.2.0)

独立小杂志（Zine）创意影像网页工具 — **V0.2.0 自由画册与单页模板系统**。

> 详细产品需求见 [PRD.md](./PRD.md)，变更记录见 [CHANGELOG.md](./CHANGELOG.md)。

## 核心特性（V0.2.0）

- **自由画册结构**：画幅（`4:3` / `1:1` / `3:4`）、单页模板与实际页数完全解耦；新建画册仅选画幅，默认创建 1 张空白页并直接进入单页编辑器。
- **单页模板栏（Templates）**：三种画幅各自独立拥有 8 个可复用单页模板 + 空白页选项，实时生成预览缩略图；切换模板时自动保护用户照片、滤镜、贴纸、文字与自定义背景，照片位不足时提示并保留原图在照片池，完整支持撤销/重做。
- **页面管理栏（Pages）**：支持自由新增空白页、独立复制页面、删除确认（至少保留 1 页）与拖拽排序，实时同步至画册总览、翻页预览、高清导出与 IndexedDB。
- **完整本地创作闭环**：摄像头拍照、本地批量导入、WebGL 3D LUT（6 款 CC0 胶片滤镜）、65 款贴纸素材（普通贴纸 62 款 + 全屏贴纸 3 款，WebP 缩略图按需加载、画布编辑与导出使用原图）、6 款整页纸张底纹材质、无裁切旋转手柄与角度滑块、精细裁切模式、单/双页翻阅预览、2× 高清 PNG/JPG/ZIP 导出，纯本地 IndexedDB 持久化并无损兼容 V0.1.0 旧工程。

## 启动方式

```bash
npm install
npm run dev
```

生产构建验证：

```bash
npm run build
```

## 目录结构

- `PRD.md` / `CHANGELOG.md`：V0.2.0 产品需求文档与版本变更记录
- `src/components/`：画幅创建弹窗、Templates 单页模板栏、Pages 页面管理栏、相机工作台、翻页预览、导出与设置说明
- `src/pages/`：我的画册（My Zines）、画册总览（Zine Overview）、单页编辑器（Page Editor）
- `src/features/editor/`：基于 Konva.js 的画布编辑组件
- `src/features/filters/`：WebGL 3D LUT（`.cube`）解析与 GPU 渲染引擎
- `src/features/zine/`：单页模板拆分与切换保护引擎、素材清单、照片读取与缓存管理
- `src/features/export/`：统一 Canvas 2× 高清重渲染与单页/多页 ZIP 导出
- `src/storage/`：IndexedDB 本地工程与原图 Blob 持久化（`SCHEMA_VERSION = 2`，兼容 `v1`）
- `public/assets/`：65 个贴纸素材（含 55 张 WebP 缩略图与统一 `manifest.json` 索引）、6 款整页纸张底纹材质、6 款 CC0 LUT 滤镜及三种画幅模板 JSON 配置
- `docs/references/`：宠物 Zine 成品样板参考
