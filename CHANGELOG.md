# Changelog

All notable changes to **Mini Zine (`mini-zine-web`)** are documented in this file.

## [0.2.0] - 2026-12-11

### Added
- **Template Layer Click-Through & Photo Frame Separation**:
  - Full-screen decorative pattern overlays (`deco_polka_vivid`, `deco_dots_stars_*`) now default to locked (`listening={false}`), staying visually above photos while passing clicks, drags, wheel zoom, and double-clicks directly through to the photo frame underneath.
  - Template photo frames default to locked layout (`X / Y / W / H / Rotation` protected); dragging or scrolling on a filled photo edits internal composition (`offsetX / offsetY / scale / rotation`) with rotation-aware Cover-fit clamping (`photoTransformMath.ts`) to prevent white gaps.
  - **Fine Crop Mode (`精细裁切`)**: Double-click any filled photo (or click `精细裁切`) to dim decorative overlays without altering z-order, reveal the translucent unclipped photo overflow and rule-of-thirds composition grid, and apply/cancel/reset cleanly as a single Undo/Redo step.
  - Added per-layer Lock/Unlock toggles in the Layers panel and Inspector so full-screen decorative overlays and frames remain inspectable and unlockable on demand.
- **Freeform Zine & Single-Page Templates System**: Decoupled aspect ratio (`4:3`, `1:1`, `3:4`), single-page templates, and actual page count.
- **Single-Page Template Library (`TemplatesBar`)**: Split existing 3 aspect-ratio template sets into 8 reusable single-page templates per aspect ratio plus a `空白页` option, rendered with real Canvas2D preview thumbnails below the center canvas.
- **Template Switch Content Protection**: Switching templates preserves user photos, LUT filters, user-added/modified stickers and text, and custom backgrounds; prompts with cancel/keep-in-pool confirmation when target template has fewer photo slots; supports full Undo/Redo (`Cmd/Ctrl + Z`).
- **Pages Management Bar (`PagesBar`)**: Full-width bottom page strip with page thumbnails, page numbers, `+ 新增页面`, independent page duplication (new page & layer IDs with safe shared image assets), confirmed deletion (enforcing >= 1 page), and drag-and-drop reordering synced across overview, preview, export, and IndexedDB.
- **Blank Page Direct Creation**: New zines create 1 blank page and open directly in Page Editor; blank pages accept direct photo import, camera capture, stickers, text, and background customization without requiring a template first.
- **Flexible Preview Modes**: Added `双页展开` / `单页浏览` toggle in `ZinePreviewModal` supporting 1-page, odd-page, and even-page zines without hardcoded cover/back roles or auto-generated extra pages.
- **Project Documentation**: Added formal `PRD.md` (V0.2.0) and `CHANGELOG.md`.

### Changed
- **Create Zine Flow**: Simplified `CreateZineModal` to aspect ratio and zine name only (removed theme/background swatches, template set, and fixed 8-page assumptions).
- **Data Schema (`SCHEMA_VERSION = 2`)**: Added `PageTemplate`, `BaseLayer.origin` (`"template" | "user"`), `BaseLayer.modifiedByUser`, `BackgroundConfig.customizedByUser`, and `ZinePage.templateId`; preserved backwards compatibility with V0.1.0 zines (`schemaVersion: 1`).
- **Zine Overview & Export**: Adapted `MyZinesPage`, `ZineOverviewPage` (added `+ 新增空白页` card), and `ExportModal` to dynamic page counts and actual page order.

### Fixed
- Prevented top-bar Undo/Redo controls and canvas info bar from wrapping or overlapping on narrower desktop viewports.
- Enabled single-shot camera capture to create a centered photo frame automatically when invoked on a blank page with 0 photo slots.

---

## [0.1.x] - 2026-12-05 ~ 2026-12-10

- Redesigned editor UI to Apple Studio White light mode (`84a59ad`).
- Added unclipped canvas rotation handle with 45°/90° angle snapping and right-inspector rotation slider (`b89418e`).
- Added photo deletion from project photo pool & IndexedDB (`71230e8`).
- Added MasterGo 5 background color swatches with apply-to-all pages (`5e9aa95`).
- Configured GitHub Pages subpath asset resolution and auto-deploy workflow (`72f5806`).
- Expanded stickers catalog to 37 items with official PNG stamps/labels and pixel shapes (`814ef08`, `a826161`).
- Added direct empty photo slot chooser modal and top-bar quick camera button (`c223b34`).

## [0.1.0] - 2026-12-05

- Initial PC Web MVP release (`f4f2cba`): 3 aspect ratios (`4:3`, `1:1`, `3:4`), fixed 8-page templates, Konva canvas editor, WebGL 3D LUT filters (6 CC0 LUTs), adaptive full-screen pattern stickers, camera modal, flipbook preview, 2× high-res PNG/JPG/ZIP export, and IndexedDB local persistence.
