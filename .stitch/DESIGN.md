# Design System: Mini Zine · Apple Studio White

## 1. Visual Theme & Atmosphere
An ultra-clean, gallery-airy minimalist white creative studio inspired by Apple's macOS creative apps (Photos, Keynote, and Freeform). The interface stays quiet, luminous, and optically balanced so vibrant photography, film LUT color grades, playful pixel stickers, and Zine layouts remain the unmistakable hero. Surfaces rely on crisp tonal separation between pure white and Apple alabaster gray, frosted translucent glass toolbars, hairline 1px dividers, and whisper-soft diffused elevation shadows rather than heavy borders or dark chrome.

## 2. Color Palette & Roles
- **Pure Studio White** (`#FFFFFF`) — Elevated cards, inspector panels, floating popovers, active segmented controls, and primary content tiles.
- **Apple Alabaster** (`#F5F5F7`) — Primary application canvas background, sidebar chrome, recessed trays, and subtle hover surfaces.
- **Stage Neutral Gray** (`#ECECEF`) — Editor viewport stage behind the active Zine artboard, providing calm neutral contrast so white or cream paper Zine pages lift cleanly off the workspace.
- **Frosted Toolbar Glass** (`rgba(255, 255, 255, 0.84)`) — Sticky top navigation bars and floating canvas control pills with subtle frosted backdrop blur.
- **Apple Ink Charcoal** (`#1D1D1F`) — Primary headings, Zine titles, active labels, and high-contrast body text (never pure `#000000`).
- **Secondary Slate** (`#6E6E73`) — Subtitles, helper descriptions, inactive tool icons, and secondary metadata.
- **Tertiary Mist** (`#86868B`) — Timestamps, subtle counters, and muted hints.
- **Hairline Divider** (`#E5E5EA`) — Crisp 1px structural panel separators, subtle card borders, and input outlines.
- **Apple System Blue** (`#0071E3`) — Singular primary accent for hero CTAs, active tabs, selected canvas bounds, progress fills, and focus rings (Hover: `#0077ED`; Soft Selection Tint: `#E8F3FF`).
- **Studio Green** (`#28CD41` / Tint `#EAF9EE`) — Saved indicator dots and edited page completion badges.
- **Warning Amber** (`#FF9F0A` / Tint `#FFF6E5`) — Gentle alert highlights and storage notices.
- **System Crimson** (`#FF3B30` / Tint `#FFECEB`) — Destructive delete actions only.

## 3. Typography Rules
- **Display & Headlines:** `SF Pro Display`, `PingFang SC`, `-apple-system`, `Plus Jakarta Sans` — Refined medium to semibold weights (`500`–`600`), tight optical letter-spacing (`-0.02em`), calm hierarchy driven by weight, contrast, and whitespace rather than oversized text.
- **Body & UI Controls:** `SF Pro Text`, `PingFang SC`, `-apple-system`, `Plus Jakarta Sans` — Clean `13px`–`14px` interface copy with relaxed line height (`1.45`–`1.55`) and clear contrast between `#1D1D1F` and `#6E6E73`.
- **Technical & Numeric Metadata:** `SF Mono`, `JetBrains Mono` with tabular numerals — Exclusively for canvas coordinates (`X`, `Y`, `W`, `H`), zoom level (`65%`), rotation angles (`0°`), page numbers (`P1`–`P8`), and aspect ratio pills (`4:3`, `1:1`, `3:4`).

## 4. Component Stylings
- **Buttons:** Pill-shaped (`999px`) for primary top-level CTAs (`新建画册`, `导出`, `保存并返回`) filled in Apple System Blue (`#0071E3`) with pure white text and zero outer neon glow; subtle tinted alabaster (`#F5F5F7`) or crisp bordered white secondary buttons with softly rounded corners (`8px`–`10px`) for dense editor controls; tactile press feedback (`scale(0.98)`).
- **Segmented Controls & Tool Rails:** Recessed `#ECECEF` tracks with floating pure white (`#FFFFFF`) active segments and whisper-soft shadow (`0 1px 3px rgba(0,0,0,0.08)`).
- **Cards & Page Tiles:** Pure white (`#FFFFFF`) containers with generously rounded corners (`16px` for Zine gallery cards, `12px` for overview page tiles), 1px hairline stroke (`rgba(0,0,0,0.06)`), and whisper-soft diffused shadows (`0 2px 8px rgba(0,0,0,0.04), 0 12px 28px rgba(0,0,0,0.05)`) that gently lift on hover.
- **Zine Artboard Preview:** Physical print-paper presentation with realistic soft contact shadow (`0 10px 30px rgba(0,0,0,0.10)`), clean uncropped aspect ratio (`4:3`, `1:1`, `3:4`), and external metadata captions so badges never obscure the artwork.
- **Inputs & Sliders:** Softly rounded (`8px`) recessed alabaster fields (`#F5F5F7`) with hairline borders, crisp blue focus ring (`0 0 0 3px rgba(0,113,227,0.16)`), and sleek Apple-style thin track sliders with pure white circular thumbs.
- **Floating Control Pills:** Frosted translucent white capsules (`999px`) hovering cleanly over the editor stage for zoom, crop/frame switching, and quick page navigation.

## 5. Layout Principles
- **Desktop-First Creative Studio Grid:** Clean max-width `1320px` centered container with generous breathing room (`32px`–`48px` outer margins) for Library and Overview views; full-viewport 3-column precision workspace (`280px` left tool drawer + fluid `#ECECEF` center stage + `280px` right inspector) for the Page Editor.
- **Clean Spatial Separation:** Artwork and photography are never cluttered with heavy opaque overlays. Labels, page numbers, and quick actions sit neatly in dedicated metadata bars or appear smoothly on hover.
- **Visual Hierarchy:** One primary blue CTA per view; secondary actions grouped cleanly in frosted macOS-style toolbars with clear visual breathing space.

## 6. Motion & Interaction
- Crisp Apple-style spring transitions (`cubic-bezier(0.22, 1, 0.36, 1)`) for card hover lifts, segmented control slides, popover reveals, and page switching.
- Hardware-accelerated `transform` and `opacity` transitions only; subtle active press states on buttons and thumbnails.

## 7. Anti-Patterns (Banned)
- No dark mode chrome, no pure black (`#000000`), and no neon blue/purple glows or gradients.
- No heavy thick borders, noisy drop shadows, or opaque dark badges pasted on top of Zine artwork thumbnails.
- No generic AI filler stats, fake metrics, emojis, or overcrowded toolbars.
