import type { CssIconRect, WidgetAnchor } from "../../shared/types/wallpaper";

export interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ICON_PADDING = 14;
const VIEWPORT_MARGIN = 16;

function intersects(a: Rect2D, b: Rect2D, pad: number): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w > b.x - pad &&
    a.y < b.y + b.h + pad &&
    a.y + a.h > b.y - pad
  );
}

function overlapArea(a: Rect2D, b: Rect2D, pad: number): number {
  const ox = Math.min(a.x + a.w, b.x + b.w + pad) - Math.max(a.x, b.x - pad);
  const oy = Math.min(a.y + a.h, b.y + b.h + pad) - Math.max(a.y, b.y - pad);
  if (ox <= 0 || oy <= 0) return 0;
  return ox * oy;
}

export function anchorTopLeft(
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  anchor: WidgetAnchor,
): { x: number; y: number } {
  switch (anchor) {
    case "center":
      return { x: anchorX - w / 2, y: anchorY - h / 2 };
    case "top-right":
      return { x: anchorX - w, y: anchorY };
    case "bottom-left":
      return { x: anchorX, y: anchorY - h };
    case "bottom-right":
      return { x: anchorX - w, y: anchorY - h };
    case "top-left":
    default:
      return { x: anchorX, y: anchorY };
  }
}

/**
 * 計算小工具避開真實桌面圖示 (SysListView32) 所需的最小位移 (dx, dy)。
 * 若原位置未與任何圖示重疊，直接回傳 { dx: 0, dy: 0 }。
 */
export function computeAvoidanceOffset(
  baseRect: Rect2D,
  icons: CssIconRect[],
  viewportW: number,
  viewportH: number,
): { dx: number; dy: number } {
  if (icons.length === 0 || baseRect.w <= 0 || baseRect.h <= 0) {
    return { dx: 0, dy: 0 };
  }

  const hits = icons.some((icon) => intersects(baseRect, icon, ICON_PADDING));
  if (!hits) {
    return { dx: 0, dy: 0 };
  }

  // 在安全邊界內以同心圓方向搜尋最小位移候選點
  const maxX = Math.max(VIEWPORT_MARGIN, viewportW - baseRect.w - VIEWPORT_MARGIN);
  const maxY = Math.max(
    VIEWPORT_MARGIN,
    viewportH - baseRect.h - VIEWPORT_MARGIN - 48, // 保留工作列高度安全區
  );

  const directions: [number, number][] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestOffset = { dx: 0, dy: 0 };

  for (let dist = 24; dist <= 480; dist += 24) {
    for (const [ux, uy] of directions) {
      const norm = ux !== 0 && uy !== 0 ? Math.SQRT1_2 : 1;
      const candX = Math.min(
        maxX,
        Math.max(VIEWPORT_MARGIN, baseRect.x + ux * norm * dist),
      );
      const candY = Math.min(
        maxY,
        Math.max(VIEWPORT_MARGIN, baseRect.y + uy * norm * dist),
      );

      const candRect: Rect2D = {
        x: candX,
        y: candY,
        w: baseRect.w,
        h: baseRect.h,
      };

      let totalOverlap = 0;
      for (const icon of icons) {
        totalOverlap += overlapArea(candRect, icon, ICON_PADDING);
      }

      const dx = candX - baseRect.x;
      const dy = candY - baseRect.y;

      if (totalOverlap === 0) {
        return { dx, dy };
      }

      const penalty = totalOverlap + Math.hypot(dx, dy) * 2;
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestOffset = { dx, dy };
      }
    }
  }

  return bestOffset;
}
