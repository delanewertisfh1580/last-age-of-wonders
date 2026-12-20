/**
 * Изометрическая проекция и камера (VD-02, VD-03).
 * Мир описывается в тайлах (i, j); экран — ромбы 2:1 (tileW × tileH) с высотой blockH.
 */

export interface Camera {
  /** Фокус камеры в тайлах. */
  fi: number;
  fj: number;
  zoom: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface TileGeometry {
  readonly tileW: number;
  readonly tileH: number;
  readonly blockH: number;
  readonly tiles: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.2;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Тайл → экранные координаты центра ромба (h — высота в «блоках», поднимает точку вверх). */
export function tileToScreen(
  i: number,
  j: number,
  h: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
): ScreenPoint {
  const k = cam.zoom;
  return {
    x: ((i - j) - (cam.fi - cam.fj)) * (geo.tileW / 2) * k + vp.width / 2,
    y: ((i + j - (cam.fi + cam.fj)) * (geo.tileH / 2) - h * geo.blockH) * k + vp.height / 2,
  };
}

/** Экран → тайл на плоскости моря (h = 0). */
export function screenToTile(
  x: number,
  y: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
): { i: number; j: number } {
  const k = cam.zoom;
  const a = (x - vp.width / 2) / ((geo.tileW / 2) * k) + (cam.fi - cam.fj);
  const b = (y - vp.height / 2) / ((geo.tileH / 2) * k) + (cam.fi + cam.fj);
  return { i: (a + b) / 2, j: (b - a) / 2 };
}

/** Границы камеры: фокус не уводит за пределы сетки (с запасом под зум). */
export function clampCamera(cam: Camera, vp: Viewport, geo: TileGeometry): Camera {
  const marginTiles = Math.max(2, (vp.width / (geo.tileW * cam.zoom)) * 0.35);
  const lo = -marginTiles;
  const hi = geo.tiles + marginTiles;
  return {
    fi: Math.min(hi, Math.max(lo, cam.fi)),
    fj: Math.min(hi, Math.max(lo, cam.fj)),
    zoom: clampZoom(cam.zoom),
  };
}

/** Плавное преследование цели (демпфер 0..1 за кадр при 60 fps). */
export function followCamera(cam: Camera, targetI: number, targetJ: number, dt: number): Camera {
  const t = 1 - Math.exp(-4.2 * Math.max(0, dt));
  return {
    fi: cam.fi + (targetI - cam.fi) * t,
    fj: cam.fj + (targetJ - cam.fj) * t,
    zoom: cam.zoom,
  };
}

/** Диапазон видимых тайлов для отсечения рендера. */
export function visibleTileRange(
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
): { i0: number; i1: number; j0: number; j1: number } {
  const corners = [
    screenToTile(0, 0, cam, vp, geo),
    screenToTile(vp.width, 0, cam, vp, geo),
    screenToTile(0, vp.height, cam, vp, geo),
    screenToTile(vp.width, vp.height, cam, vp, geo),
  ];
  const is = corners.map((c) => c.i);
  const js = corners.map((c) => c.j);
  const pad = 1;
  return {
    i0: Math.floor(Math.min(...is)) - pad,
    i1: Math.ceil(Math.max(...is)) + pad,
    j0: Math.floor(Math.min(...js)) - pad,
    j1: Math.ceil(Math.max(...js)) + pad,
  };
}
