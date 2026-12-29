const FULLSCREEN_PATTERN_IDS = new Set([
  "deco_dots_stars_vivid",
  "deco_dots_stars_pastel",
  "deco_polka_vivid",
]);

export function isFullscreenPatternSticker(stickerId?: string): boolean {
  return Boolean(stickerId && FULLSCREEN_PATTERN_IDS.has(stickerId));
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws an adaptive full-screen dot/star overlay that adds or removes elements
 * according to the exact target (width x height) without distorting shapes.
 * Colors and rhythm match the user's Illustrator & MasterGo full-screen stickers.
 */
export function drawFullscreenPatternToContext(
  ctx: CanvasRenderingContext2D,
  stickerId: string,
  width: number,
  height: number
) {
  if (width <= 0 || height <= 0) return;

  ctx.save();

  if (stickerId === "deco_polka_vivid") {
    const step = 108;
    const radius = 16;
    const palette = ["#FF5C74", "#FCE61A", "#06D6FF", "#F6C5FF", "#4FEDCE", "#29AEFF"];
    const cols = Math.max(1, Math.floor((width - 48) / step) + 1);
    const rows = Math.max(1, Math.floor((height - 48) / step) + 1);
    const startX = (width - (cols - 1) * step) / 2;
    const startY = (height - (rows - 1) * step) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = startX + c * step;
        const cy = startY + r * step;
        ctx.fillStyle = palette[(c + r * 2) % palette.length];
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  const isPastel = stickerId === "deco_dots_stars_pastel";
  const stepX = 96;
  const stepY = 128;
  const dotR = isPastel ? 6.5 : 7.5;
  const starOuter = isPastel ? 8 : 9;
  const starInner = starOuter * 0.45;

  const vividColors = ["#06D6FF", "#FCE61A", "#4FEDCE", "#F6C5FF", "#FF5C74", "#FCE61A"];
  const pastelColors = [
    "rgba(6, 214, 255, 0.72)",
    "rgba(252, 230, 26, 0.78)",
    "rgba(79, 237, 206, 0.72)",
    "rgba(246, 197, 255, 0.78)",
    "rgba(255, 180, 196, 0.75)",
  ];
  const colors = isPastel ? pastelColors : vividColors;

  const cols = Math.max(1, Math.floor((width - 56) / stepX) + 1);
  const rows = Math.max(1, Math.floor((height - 56) / stepY) + 1);
  const startX = (width - (cols - 1) * stepX) / 2;
  const startY = (height - (rows - 1) * stepY) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = startX + c * stepX;
      const cy = startY + r * stepY;
      ctx.fillStyle = colors[(c + r) % colors.length];
      if ((c + r) % 2 === 1) {
        drawFivePointStar(ctx, cx, cy, starOuter, starInner);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

/** Minimal Konva hit-context interface for pattern-accurate hit testing */
export interface PatternHitContext {
  beginPath: () => void;
  moveTo: (x: number, y: number) => void;
  arc: (x: number, y: number, r: number, startAngle: number, endAngle: number) => void;
  closePath: () => void;
  fillShape: (shape: unknown) => void;
}

/**
 * Draws ONLY the visible dot/star hit regions onto Konva's hit canvas (with a small
 * usability padding) so clicking a visible pattern element selects the overlay while
 * clicking transparent gaps between dots passes straight through to photos/layers below.
 */
export function drawFullscreenPatternHitToContext(
  ctx: PatternHitContext,
  shape: unknown,
  stickerId: string,
  width: number,
  height: number
) {
  if (width <= 0 || height <= 0) return;

  ctx.beginPath();

  if (stickerId === "deco_polka_vivid") {
    const step = 108;
    const hitR = 20; // visual radius 16 + 4px comfort padding
    const cols = Math.max(1, Math.floor((width - 48) / step) + 1);
    const rows = Math.max(1, Math.floor((height - 48) / step) + 1);
    const startX = (width - (cols - 1) * step) / 2;
    const startY = (height - (rows - 1) * step) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = startX + c * step;
        const cy = startY + r * step;
        ctx.moveTo(cx + hitR, cy);
        ctx.arc(cx, cy, hitR, 0, Math.PI * 2);
      }
    }
    ctx.fillShape(shape);
    return;
  }

  const isPastel = stickerId === "deco_dots_stars_pastel";
  const stepX = 96;
  const stepY = 128;
  const dotHitR = (isPastel ? 6.5 : 7.5) + 6;
  const starHitR = (isPastel ? 8 : 9) + 6;

  const cols = Math.max(1, Math.floor((width - 56) / stepX) + 1);
  const rows = Math.max(1, Math.floor((height - 56) / stepY) + 1);
  const startX = (width - (cols - 1) * stepX) / 2;
  const startY = (height - (rows - 1) * stepY) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = startX + c * stepX;
      const cy = startY + r * stepY;
      const hitR = (c + r) % 2 === 1 ? starHitR : dotHitR;
      ctx.moveTo(cx + hitR, cy);
      ctx.arc(cx, cy, hitR, 0, Math.PI * 2);
    }
  }

  ctx.fillShape(shape);
}
