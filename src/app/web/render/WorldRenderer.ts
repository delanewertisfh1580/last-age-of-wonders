/**
 * Изометрический рендерер «Моря Латуни и Эфира» (VD-01…VD-10).
 * Canvas2D, без внешних зависимостей: тайловое море, острова с рельефом,
 * фракционные силуэты портов, живой трафик, чайки, облака и сигналы на горизонте.
 */
import {
  WORLD,
  ISLAND_BY_ID,
  WORLD_PORT_BY_ID,
  portTile,
  type FactionVisual,
  type IslandDef,
  type PortDef,
} from '../world/config.js';
import {
  tileToScreen,
  visibleTileRange,
  type Camera,
  type TileGeometry,
  type Viewport,
} from '../world/iso.js';
import {
  gullTile,
  type CloudShadow,
  type WorldState,
} from '../world/sim.js';
import type { BattleShot } from '../battle/BattleSim.js';

export const GEO: TileGeometry = {
  tileW: WORLD.grid.tileW,
  tileH: WORLD.grid.tileH,
  blockH: WORLD.grid.blockH,
  tiles: WORLD.grid.tiles,
};

export interface BattleView {
  readonly player: { readonly x: number; readonly y: number; readonly heading: number; readonly hp: number; readonly maxHp: number; readonly reload01: number };
  readonly enemy: { readonly x: number; readonly y: number; readonly heading: number; readonly hp: number; readonly maxHp: number; readonly reload01: number };
  readonly shots: readonly BattleShot[];
}

export interface RenderState {
  readonly world: WorldState;
  readonly mode: 'world' | 'battle';
  /** Игрок в тайлах (null на стартовом экране). */
  readonly player: { readonly i: number; readonly j: number; readonly heading: number } | null;
  readonly portId: string;
  readonly selectedPort: string | null;
  readonly destinationPicking: boolean;
  readonly battle: BattleView | null;
}

interface Drawable {
  depth: number;
  draw: () => void;
}

/** Детерминированный псевдошум по координатам тайла. */
function hash2(i: number, j: number): number {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function makePath2D(): Path2D {
  if (typeof Path2D !== 'undefined') return new Path2D();
  // Заглушка для node-тестов: рендер-вызовы фиксируются, геометрия не нужна.
  const stub = {
    moveTo() {},
    lineTo() {},
    closePath() {},
    quadraticCurveTo() {},
  };
  return stub as unknown as Path2D;
}

function withAlpha(hex: string, alpha: number): string {
  const p = parseInt(hex.slice(1), 16);
  return `rgba(${(p >> 16) & 255}, ${(p >> 8) & 255}, ${p & 255}, ${alpha})`;
}

export class WorldRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;
  private dpr = 1;
  private width = 0;
  private height = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D недоступен');
    this.ctx = ctx;
  }

  viewport(): Viewport {
    return { width: this.width, height: this.height };
  }

  private resize(): void {
    const dpr = Math.min(2, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1);
    const width = this.canvas.clientWidth || 960;
    const height = this.canvas.clientHeight || 600;
    if (dpr !== this.dpr || width !== this.width || height !== this.height) {
      this.dpr = dpr;
      this.width = width;
      this.height = height;
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }
  }

  draw(state: RenderState, cam: Camera, now: number): void {
    this.resize();
    const ctx = this.ctx;
    const vp = this.viewport();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.drawBackground(cam, now);
    this.drawClouds(state.world.clouds, cam, vp, now);

    const range = visibleTileRange(cam, vp, GEO);
    this.drawSea(range, cam, vp, now);
    this.drawShallowHalos(cam, vp);

    const drawables: Drawable[] = [];
    for (const isle of WORLD.islands) {
      drawables.push({
        depth: isle.cx + isle.cy,
        draw: () => this.drawIsland(isle, cam, vp),
      });
    }
    for (const port of WORLD.ports) {
      const tile = portTile(port);
      drawables.push({
        depth: tile.i + tile.j + 0.12,
        draw: () => this.drawPort(port, cam, vp, now),
      });
    }
    for (const signal of WORLD.signals) {
      if (signal.type === 'boom') continue;
      const i = signal.i ?? 0;
      const j = signal.j ?? 0;
      drawables.push({
        depth: i + j,
        draw: () => (signal.type === 'cataclysm' ? this.drawRift(i, j, cam, vp, now, signal.label) : this.drawBattleSmoke(i, j, cam, vp, now, signal.label)),
      });
    }
    if (state.mode === 'world') {
      for (const ship of state.world.ships) {
        drawables.push({
          depth: ship.i + ship.j + 0.2,
          draw: () => this.drawShip(ship.i, ship.j, ship.heading, cam, vp, now, false, ship.name),
        });
      }
      if (state.player) {
        const p = state.player;
        drawables.push({
          depth: p.i + p.j + 0.25,
          draw: () => this.drawShip(p.i, p.j, p.heading, cam, vp, now, true, null),
        });
      }
    }
    drawables.sort((a, b) => a.depth - b.depth);
    for (const item of drawables) item.draw();

    this.drawGulls(state.world, cam, vp, now);
    if (state.mode === 'world') {
      this.drawLabels(state, cam, vp);
    } else if (state.battle) {
      this.drawBattle(state.battle, cam, vp, now);
    }
    this.drawVignette(vp);
  }

  // ── фон и море ──────────────────────────────────────────────────────────

  private drawBackground(cam: Camera, now: number): void {
    const ctx = this.ctx;
    const { width, height } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, mixHex(WORLD.palette.horizon, '#ffffff', 0.12));
    grad.addColorStop(0.18, WORLD.palette.horizon);
    grad.addColorStop(0.5, WORLD.palette.seaMid);
    grad.addColorStop(1, WORLD.palette.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Тёплое зарево на «горизонте» — смещается от фокуса камеры.
    const glowX = width / 2 - (cam.fi - cam.fj) * 4;
    const glow = ctx.createRadialGradient(glowX, height * 0.12, 10, glowX, height * 0.12, width * 0.55);
    glow.addColorStop(0, withAlpha(WORLD.palette.seaCrest, 0.28 + Math.sin(now * 0.3) * 0.04));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  private drawSea(
    range: { i0: number; i1: number; j0: number; j1: number },
    cam: Camera,
    vp: Viewport,
    now: number,
  ): void {
    const ctx = this.ctx;
    const { tileW, tileH } = GEO;
    for (let j = Math.max(0, range.j0); j <= Math.min(GEO.tiles, range.j1); j += 1) {
      for (let i = Math.max(0, range.i0); i <= Math.min(GEO.tiles, range.i1); i += 1) {
        const c = tileToScreen(i, j, 0, cam, vp, GEO);
        const k = cam.zoom;
        const hw = (tileW / 2) * k;
        const hh = (tileH / 2) * k;
        const n = hash2(i, j);
        const shimmer = Math.sin(now * 1.1 + n * 6.28 + (i + j) * 0.35);
        const depth = 0.5 + 0.5 * Math.sin(n * 6.28 + (i - j) * 0.12);
        const base = depth > 0.72 ? WORLD.palette.seaShallow : depth > 0.4 ? WORLD.palette.seaMid : WORLD.palette.seaDeep;
        ctx.fillStyle = base;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh);
        ctx.lineTo(c.x + hw, c.y);
        ctx.lineTo(c.x, c.y + hh);
        ctx.lineTo(c.x - hw, c.y);
        ctx.closePath();
        ctx.fill();

        if (shimmer > 0.86) {
          // Блик-барашек.
          ctx.strokeStyle = withAlpha(WORLD.palette.seaFoam, 0.16 + (shimmer - 0.86) * 2.2);
          ctx.lineWidth = Math.max(1, 1.4 * k);
          ctx.beginPath();
          ctx.moveTo(c.x - hw * 0.3, c.y + hh * 0.1);
          ctx.lineTo(c.x + hw * 0.12, c.y - hh * 0.12);
          ctx.stroke();
        } else if (n > 0.93) {
          // Тёплый искристый блик «латуни».
          ctx.fillStyle = withAlpha(WORLD.palette.seaCrest, 0.1 + shimmer * 0.08);
          ctx.fillRect(c.x - k, c.y - k * 0.5, k * 2, k);
        }
      }
    }
  }

  private drawShallowHalos(cam: Camera, vp: Viewport): void {
    const ctx = this.ctx;
    for (const isle of WORLD.islands) {
      const c = tileToScreen(isle.cx, isle.cy, 0, cam, vp, GEO);
      const r = isle.r * GEO.tileW * 0.72 * cam.zoom;
      const halo = ctx.createRadialGradient(c.x, c.y, r * 0.42, c.x, c.y, r);
      halo.addColorStop(0, withAlpha(WORLD.palette.seaFoam, 0.22));
      halo.addColorStop(0.55, withAlpha(WORLD.palette.seaShallow, 0.16));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(c.x - r, c.y - r * 0.75, r * 2, r * 1.5);
    }
  }

  // ── острова ─────────────────────────────────────────────────────────────

  private islandPath(isle: IslandDef, cam: Camera, vp: Viewport, scale = 1, drop = 0): Path2D {
    const path = makePath2D();
    const steps = 26;
    for (let s = 0; s <= steps; s += 1) {
      const angle = (s / steps) * Math.PI * 2;
      const wobble = 1 + Math.sin(angle * 3 + isle.seed) * isle.wobble + Math.sin(angle * 5 + isle.seed * 1.7) * isle.wobble * 0.5;
      const i = isle.cx + Math.cos(angle) * isle.r * wobble * scale;
      const j = isle.cy + Math.sin(angle) * isle.r * wobble * scale * 0.82;
      const c = tileToScreen(i, j, drop, cam, vp, GEO);
      if (s === 0) path.moveTo(c.x, c.y);
      else path.lineTo(c.x, c.y);
    }
    path.closePath();
    return path;
  }

  private drawIsland(isle: IslandDef, cam: Camera, vp: Viewport): void {
    const ctx = this.ctx;
    const center = tileToScreen(isle.cx, isle.cy, 0, cam, vp, GEO);
    const onScreen = center.x > -400 && center.x < vp.width + 400 && center.y > -400 && center.y < vp.height + 400;
    if (!onScreen) return;

    // Скала/склон (вытянутая вниз «юбка»).
    const skirt = this.islandPath(isle, cam, vp, 1.02, -1.15);
    const top = this.islandPath(isle, cam, vp, 1, 0);
    const rim = this.islandPath(isle, cam, vp, 1.06, -0.12);

    ctx.fillStyle = '#2c2018';
    ctx.fill(skirt);

    // Песчаная кромка.
    ctx.fillStyle = isle.tone === 'bone' ? '#6d7268' : isle.tone === 'crystal' ? '#7e93b8' : '#c8b287';
    ctx.fill(rim);

    // Верхняя поверхность по тону.
    const tones: Record<string, [string, string]> = {
      rock: ['#5e7a58', '#41583f'],
      crystal: ['#5c6fa8', '#42507f'],
      metal: ['#8a7a5e', '#6b5c42'],
      field: ['#8fae5c', '#6c8a44'],
      bone: ['#66705f', '#475044'],
    };
    const [topA, topB] = tones[isle.tone] ?? tones.rock;
    const grad = ctx.createLinearGradient(center.x, center.y - 60, center.x, center.y + 60);
    grad.addColorStop(0, topA);
    grad.addColorStop(1, topB);
    ctx.fillStyle = grad;
    ctx.fill(top);

    // Фактура: детерминированные пятна/складки.
    for (let s = 0; s < 9; s += 1) {
      const n1 = hash2(isle.seed, s * 3);
      const n2 = hash2(s * 7, isle.seed);
      const angle = n1 * Math.PI * 2;
      const dist = n2 * isle.r * 0.62;
      const i = isle.cx + Math.cos(angle) * dist;
      const j = isle.cy + Math.sin(angle) * dist * 0.82;
      const c = tileToScreen(i, j, 0.06, cam, vp, GEO);
      ctx.fillStyle = withAlpha(n1 > 0.5 ? '#ffffff' : '#000000', 0.05 + n2 * 0.05);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, (8 + n1 * 16) * cam.zoom, (3 + n2 * 6) * cam.zoom, n1 * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── порты и фракционные силуэты (VD-07) ─────────────────────────────────

  private drawPort(port: PortDef, cam: Camera, vp: Viewport, now: number): void {
    const tile = portTile(port);
    const base = tileToScreen(tile.i, tile.j, 0.18, cam, vp, GEO);
    if (base.x < -160 || base.x > vp.width + 160 || base.y < -200 || base.y > vp.height + 160) return;
    const k = cam.zoom;
    const faction = WORLD.factions[port.faction];
    const capital = port.size === 'capital';
    const scale = (capital ? 1.28 : 1) * k;

    this.ctx.save();
    this.ctx.translate(base.x, base.y);

    // Пирс в воду.
    this.ctx.strokeStyle = '#3a2c1c';
    this.ctx.lineWidth = 3 * k;
    this.ctx.beginPath();
    this.ctx.moveTo(14 * scale, 8 * scale);
    this.ctx.lineTo(40 * scale, 22 * scale);
    this.ctx.stroke();

    switch (port.faction) {
      case 'industrial-steam':
        this.drawIndustrial(scale, now, faction, capital);
        break;
      case 'ancient-arcane':
        this.drawArcane(scale, now, faction, capital);
        break;
      case 'necromantic-corpse':
        this.drawNecro(scale, now, faction, capital);
        break;
      case 'living-artifact':
        this.drawArtifact(scale, now, faction, capital);
        break;
    }
    this.ctx.restore();
  }

  private drawIndustrial(s: number, now: number, f: FactionVisual, capital: boolean): void {
    const ctx = this.ctx;
    // Главный корпус.
    ctx.fillStyle = f.wall;
    ctx.fillRect(-26 * s, -26 * s, 40 * s, 30 * s);
    ctx.fillStyle = f.roof;
    ctx.fillRect(-28 * s, -31 * s, 44 * s, 7 * s);
    // Окна.
    ctx.fillStyle = withAlpha(f.glow, 0.85);
    for (let w = 0; w < 3; w += 1) ctx.fillRect((-20 + w * 12) * s, -20 * s, 6 * s, 7 * s);
    // Трубы с дымом.
    const chimneys = capital ? 3 : 2;
    for (let c = 0; c < chimneys; c += 1) {
      const cx = (-16 + c * 16) * s;
      ctx.fillStyle = '#4d3a28';
      ctx.fillRect(cx, -52 * s, 8 * s, 24 * s);
      ctx.fillStyle = f.accent2;
      ctx.fillRect(cx - 1 * s, -54 * s, 10 * s, 4 * s);
      for (let p = 0; p < 4; p += 1) {
        const t = (now * 0.22 + p * 0.25 + c * 0.13) % 1;
        const alpha = (1 - t) * 0.42;
        ctx.fillStyle = `rgba(214, 202, 188, ${alpha})`;
        ctx.beginPath();
        ctx.arc(cx + 4 * s + Math.sin(now + p * 2 + c) * 5 * s, (-58 - t * 34) * s, (4 + t * 7) * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Кран.
    ctx.strokeStyle = f.accent;
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(30 * s, -6 * s);
    ctx.lineTo(30 * s, -44 * s);
    ctx.lineTo(52 * s, -44 * s);
    ctx.stroke();
    const hook = Math.sin(now * 0.8) * 6;
    ctx.beginPath();
    ctx.moveTo(52 * s, -44 * s);
    ctx.lineTo(52 * s, (-18 + hook) * s);
    ctx.stroke();
    // Шестерня.
    this.drawGear(38 * s, -30 * s, 8 * s, now * 0.6, f.accent);
  }

  private drawGear(x: number, y: number, r: number, angle: number, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let t = 0; t < 8; t += 1) {
      const a0 = (t / 8) * Math.PI * 2;
      ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a0 + 0.22) * r * 1.32, Math.sin(a0 + 0.22) * r * 1.32);
      ctx.lineTo(Math.cos(a0 + 0.42) * r, Math.sin(a0 + 0.42) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawArcane(s: number, now: number, f: FactionVisual, capital: boolean): void {
    const ctx = this.ctx;
    // Шпили.
    const spires = capital ? 3 : 2;
    for (let t = 0; t < spires; t += 1) {
      const x = (-18 + t * 20) * s;
      const h = (46 + (t % 2) * 16) * s;
      const grad = ctx.createLinearGradient(x, -h, x, 0);
      grad.addColorStop(0, f.accent);
      grad.addColorStop(1, f.wall);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, -h);
      ctx.lineTo(x + 11 * s, -14 * s);
      ctx.lineTo(x - 11 * s, -14 * s);
      ctx.closePath();
      ctx.fill();
      // Руна на шпиле.
      ctx.fillStyle = withAlpha(f.glow, 0.75 + Math.sin(now * 1.6 + t) * 0.2);
      ctx.beginPath();
      ctx.arc(x, -h * 0.72, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // Парящий кристалл.
    const bob = Math.sin(now * 1.1) * 5 * s;
    const cx = 26 * s;
    const cy = -52 * s + bob;
    ctx.fillStyle = f.glow;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14 * s);
    ctx.lineTo(cx + 8 * s, cy);
    ctx.lineTo(cx, cy + 12 * s);
    ctx.lineTo(cx - 8 * s, cy);
    ctx.closePath();
    ctx.fill();
    const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26 * s);
    halo.addColorStop(0, withAlpha(f.glow, 0.4));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - 26 * s, cy - 26 * s, 52 * s, 52 * s);
    // Лей-круг.
    ctx.strokeStyle = withAlpha(f.accent, 0.5 + Math.sin(now * 1.3) * 0.18);
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.ellipse(2 * s, 2 * s, 34 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawNecro(s: number, now: number, f: FactionVisual, capital: boolean): void {
    const ctx = this.ctx;
    // Кривые костяные мачты.
    const masts = capital ? 3 : 2;
    for (let t = 0; t < masts; t += 1) {
      const x = (-16 + t * 18) * s;
      ctx.strokeStyle = '#cfc8b4';
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(x, 2 * s);
      ctx.quadraticCurveTo(x + 8 * s, -26 * s, x - 4 * s, -48 * s);
      ctx.stroke();
      // Череп-маяк.
      ctx.fillStyle = '#d8d2be';
      ctx.beginPath();
      ctx.arc(x - 4 * s, -52 * s, 5.4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = withAlpha(f.glow, 0.8 + Math.sin(now * 2 + t) * 0.18);
      ctx.fillRect(x - 6.4 * s, -53.6 * s, 2.2 * s, 2.6 * s);
      ctx.fillRect(x - 2.2 * s, -53.6 * s, 2.2 * s, 2.6 * s);
    }
    // Надгробия.
    ctx.fillStyle = '#5c6459';
    for (let g = 0; g < 4; g += 1) {
      const x = (-26 + g * 14) * s;
      ctx.fillRect(x, -12 * s, 7 * s, 12 * s);
      ctx.beginPath();
      ctx.arc(x + 3.5 * s, -12 * s, 3.5 * s, Math.PI, 0);
      ctx.fill();
    }
    // Стелющийся туман.
    for (let fog = 0; fog < 3; fog += 1) {
      const t = (now * 0.1 + fog * 0.33) % 1;
      ctx.fillStyle = f.fog.replace(/[\d.]+\)$/, `${0.22 - t * 0.14})`);
      ctx.beginPath();
      ctx.ellipse((-20 + t * 56) * s, (-2 - fog * 5) * s, 26 * s, 8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Трупные огоньки.
    for (let w = 0; w < 3; w += 1) {
      const a = now * 0.7 + w * 2.1;
      ctx.fillStyle = withAlpha(f.glow, 0.5 + Math.sin(a * 2) * 0.2);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 30 * s, -18 * s + Math.sin(a * 1.7) * 10 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawArtifact(s: number, now: number, f: FactionVisual, capital: boolean): void {
    const ctx = this.ctx;
    // Купола из полированного металла.
    const domes = capital ? 3 : 2;
    for (let d = 0; d < domes; d += 1) {
      const x = (-18 + d * 22) * s;
      const r = (13 + (d % 2) * 5) * s;
      const grad = ctx.createLinearGradient(x, -r * 2, x, 0);
      grad.addColorStop(0, f.wall);
      grad.addColorStop(1, f.roof);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, -2 * s, r, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x - r, -2 * s, r * 2, 2 * s);
      // Пульсирующий янтарь в центре купола.
      const pulse = 0.5 + Math.sin(now * 1.8 + d) * 0.3;
      ctx.fillStyle = withAlpha(f.glow, pulse);
      ctx.beginPath();
      ctx.arc(x, -r * 0.72, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    // Вращающееся кольцо-конструкт.
    const cx = 30 * s;
    const cy = -34 * s;
    ctx.strokeStyle = f.accent;
    ctx.lineWidth = 2.2 * s;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(now * 0.5);
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * s, 5.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // Волны перестройки по земле.
    const wave = (now * 0.35) % 1;
    ctx.strokeStyle = withAlpha(f.glow, 0.3 * (1 - wave));
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.ellipse(0, 0, (12 + wave * 40) * s, (5 + wave * 16) * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ── корабли (VD-08) ─────────────────────────────────────────────────────

  private drawShip(
    i: number,
    j: number,
    heading: number,
    cam: Camera,
    vp: Viewport,
    now: number,
    isPlayer: boolean,
    name: string | null,
  ): void {
    const ctx = this.ctx;
    const c = tileToScreen(i, j, 0, cam, vp, GEO);
    if (c.x < -120 || c.x > vp.width + 120 || c.y < -120 || c.y > vp.height + 120) return;
    const k = cam.zoom;
    const bob = Math.sin(now * 1.4 + i * 3 + j * 7) * 1.6 * k;

    // Кильватер.
    const back = tileToScreen(i - Math.cos(heading) * 2.4, j - Math.sin(heading) * 2.4, 0, cam, vp, GEO);
    const dx = c.x - back.x;
    const dy = c.y - back.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let w = 1; w <= 3; w += 1) {
      const t = w / 4;
      const wx = c.x - dx * t * 1.6;
      const wy = c.y - dy * t * 1.6;
      const spread = (3 + w * 3.2) * k;
      ctx.strokeStyle = `rgba(210, 236, 232, ${0.26 - w * 0.06})`;
      ctx.lineWidth = 1.6 * k;
      ctx.beginPath();
      ctx.moveTo(wx + nx * spread, wy + ny * spread);
      ctx.lineTo(wx - nx * spread, wy - ny * spread);
      ctx.stroke();
    }

    const screenAngle = Math.atan2(
      Math.sin(heading) * GEO.tileH + Math.cos(heading) * GEO.tileH,
      (Math.cos(heading) - Math.sin(heading)) * GEO.tileW * 0.5,
    );

    ctx.save();
    ctx.translate(c.x, c.y + bob);
    ctx.rotate(screenAngle);

    // Корпус.
    ctx.fillStyle = isPlayer ? '#7a4a28' : '#4c3d2c';
    ctx.beginPath();
    ctx.moveTo(16 * k, 0);
    ctx.lineTo(6 * k, 6.5 * k);
    ctx.lineTo(-13 * k, 6 * k);
    ctx.lineTo(-15 * k, 0);
    ctx.lineTo(-13 * k, -6 * k);
    ctx.lineTo(6 * k, -6.5 * k);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isPlayer ? '#d8b072' : '#8a7457';
    ctx.lineWidth = 1.2 * k;
    ctx.stroke();

    // Мачта и парус.
    ctx.strokeStyle = '#3a2c1c';
    ctx.lineWidth = 1.8 * k;
    ctx.beginPath();
    ctx.moveTo(0, -2 * k);
    ctx.lineTo(0, -20 * k);
    ctx.stroke();
    const sailFlare = 1 + Math.sin(now * 1.2 + i + j) * 0.08;
    ctx.fillStyle = isPlayer ? '#f2e3c2' : '#c9c0a6';
    ctx.beginPath();
    ctx.moveTo(0, -19 * k);
    ctx.quadraticCurveTo(11 * k * sailFlare, -11 * k, 2 * k, -3 * k);
    ctx.lineTo(0, -3 * k);
    ctx.closePath();
    ctx.fill();
    if (isPlayer) {
      ctx.fillStyle = '#c96f2e';
      ctx.fillRect(-1.4 * k, -19 * k, 2.8 * k, 15 * k);
    }
    ctx.restore();

    if (isPlayer) {
      // Маркер игрока.
      ctx.fillStyle = 'rgba(242, 227, 194, 0.9)';
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 30 * k);
      ctx.lineTo(c.x - 5 * k, c.y - 38 * k);
      ctx.lineTo(c.x + 5 * k, c.y - 38 * k);
      ctx.closePath();
      ctx.fill();
    } else if (name && cam.zoom > 0.8) {
      ctx.font = `${Math.round(10 * k)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(246, 236, 216, 0.55)';
      ctx.fillText(name, c.x, c.y - 26 * k);
    }
  }

  // ── окружение (VD-09) ───────────────────────────────────────────────────

  private drawGulls(world: WorldState, cam: Camera, vp: Viewport, now: number): void {
    const ctx = this.ctx;
    for (const gull of world.gulls) {
      const t = gullTile(gull, now);
      const c = tileToScreen(t.i, t.j, t.h, cam, vp, GEO);
      if (c.x < -40 || c.x > vp.width + 40 || c.y < -40 || c.y > vp.height + 40) continue;
      const k = cam.zoom;
      const flap = 2.2 + t.flap * 1.8;
      ctx.strokeStyle = 'rgba(246, 240, 228, 0.78)';
      ctx.lineWidth = 1.3 * k;
      ctx.beginPath();
      ctx.moveTo(c.x - 5 * k, c.y - flap * k);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(c.x + 5 * k, c.y - flap * k);
      ctx.stroke();
    }
  }

  private drawClouds(clouds: readonly CloudShadow[], cam: Camera, vp: Viewport, now: number): void {
    const ctx = this.ctx;
    for (const cloud of clouds) {
      const c = tileToScreen(cloud.i, cloud.j, 0, cam, vp, GEO);
      const rx = cloud.ri * GEO.tileW * 0.5 * cam.zoom;
      const ry = cloud.rj * GEO.tileH * 0.5 * cam.zoom;
      const grad = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, rx);
      grad.addColorStop(0, `rgba(8, 24, 34, ${0.14 + Math.sin(now * 0.2 + cloud.id) * 0.02})`);
      grad.addColorStop(1, 'rgba(8, 24, 34, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── сигналы на горизонте (VD-10) ────────────────────────────────────────

  private drawRift(i: number, j: number, cam: Camera, vp: Viewport, now: number, label: string): void {
    const ctx = this.ctx;
    const c = tileToScreen(i, j, 0, cam, vp, GEO);
    const k = cam.zoom;
    const pulse = 0.6 + Math.sin(now * 1.4) * 0.25;

    const glow = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, 120 * k);
    glow.addColorStop(0, `rgba(122, 255, 158, ${0.3 * pulse})`);
    glow.addColorStop(0.5, `rgba(94, 66, 180, ${0.24 * pulse})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.x - 130 * k, c.y - 130 * k, 260 * k, 260 * k);

    // Вертикальная трещина.
    ctx.strokeStyle = `rgba(158, 255, 190, ${0.75 * pulse})`;
    ctx.lineWidth = 3.2 * k;
    ctx.beginPath();
    ctx.moveTo(c.x - 6 * k, c.y - 62 * k);
    ctx.quadraticCurveTo(c.x + 8 * k, c.y - 20 * k, c.x - 2 * k, c.y + 8 * k);
    ctx.stroke();

    for (let p = 0; p < 6; p += 1) {
      const t = (now * 0.3 + p / 6) % 1;
      ctx.fillStyle = `rgba(122, 255, 158, ${(1 - t) * 0.5})`;
      ctx.beginPath();
      ctx.arc(c.x + Math.sin(p * 2.4 + now) * 18 * k, c.y - t * 70 * k, (2 + t * 3) * k, 0, Math.PI * 2);
      ctx.fill();
    }
    this.signalLabel(c.x, c.y - 84 * k, label, '#9effbe', k);
  }

  private drawBattleSmoke(i: number, j: number, cam: Camera, vp: Viewport, now: number, label: string): void {
    const ctx = this.ctx;
    const c = tileToScreen(i, j, 0, cam, vp, GEO);
    const k = cam.zoom;
    for (let p = 0; p < 8; p += 1) {
      const t = (now * 0.16 + p / 8) % 1;
      const alpha = (1 - t) * 0.34;
      ctx.fillStyle = `rgba(58, 50, 46, ${alpha})`;
      ctx.beginPath();
      ctx.arc(c.x + Math.sin(p * 1.7 + now * 0.6) * 14 * k, c.y - t * 110 * k, (7 + t * 16) * k, 0, Math.PI * 2);
      ctx.fill();
    }
    // Вспышки залпов у основания.
    const flash = Math.max(0, Math.sin(now * 2.2));
    if (flash > 0.72) {
      const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 34 * k);
      glow.addColorStop(0, `rgba(255, 176, 92, ${(flash - 0.72) * 1.6})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(c.x - 36 * k, c.y - 36 * k, 72 * k, 72 * k);
    }
    this.signalLabel(c.x, c.y - 128 * k, label, '#ffb05c', k);
  }

  private signalLabel(x: number, y: number, text: string, color: string, k: number): void {
    const ctx = this.ctx;
    ctx.font = `${Math.round(11 * k)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 14 * k;
    ctx.fillStyle = 'rgba(8, 20, 30, 0.66)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 11 * k, w, 18 * k, 6 * k);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 2 * k);
  }

  // ── подписи портов (VD-06) ──────────────────────────────────────────────

  private drawLabels(state: RenderState, cam: Camera, vp: Viewport): void {
    const ctx = this.ctx;
    const k = Math.max(0.8, cam.zoom);
    for (const port of WORLD.ports) {
      const tile = portTile(port);
      const c = tileToScreen(tile.i, tile.j, port.size === 'capital' ? 2.9 : 2.3, cam, vp, GEO);
      if (c.x < -140 || c.x > vp.width + 140 || c.y < -60 || c.y > vp.height + 60) continue;
      const faction = WORLD.factions[port.faction];
      const current = port.id === state.portId;
      const selected = port.id === state.selectedPort;

      ctx.font = `600 ${Math.round(12 * k)}px system-ui, sans-serif`;
      const text = port.name;
      const w = ctx.measureText(text).width + 16 * k;
      const h = 20 * k;

      if (state.destinationPicking && !current) {
        ctx.strokeStyle = withAlpha(faction.accent, 0.85);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 26 * k, 26 * k, 11 * k, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = WORLD.palette.labelShadow;
      ctx.beginPath();
      ctx.roundRect(c.x - w / 2, c.y - h / 2, w, h, 6 * k);
      ctx.fill();

      ctx.fillStyle = faction.accent;
      ctx.fillRect(c.x - w / 2, c.y + h / 2 - 2.4 * k, w, 2.4 * k);

      ctx.fillStyle = WORLD.palette.label;
      ctx.textAlign = 'center';
      ctx.fillText(text, c.x, c.y + 4.4 * k);

      if (current) {
        ctx.fillStyle = withAlpha(faction.accent, 0.95);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - h / 2 - 4 * k);
        ctx.lineTo(c.x - 5 * k, c.y - h / 2 - 12 * k);
        ctx.lineTo(c.x + 5 * k, c.y - h / 2 - 12 * k);
        ctx.closePath();
        ctx.fill();
      }
      if (selected) {
        ctx.strokeStyle = WORLD.palette.seaCrest;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(c.x - w / 2 - 3, c.y - h / 2 - 3, w + 6, h + 6, 8 * k);
        ctx.stroke();
      }
    }
  }

  // ── бой (поверх того же моря) ───────────────────────────────────────────

  private battleTile(x: number, y: number, cam: Camera): { i: number; j: number } {
    // Арена BattleSim (1000×660) ложится на изоплоскость вокруг фокуса камеры.
    return {
      i: cam.fi + (x - 500) / 62,
      j: cam.fj + (y - 330) / 62,
    };
  }

  private drawBattle(battle: BattleView, cam: Camera, vp: Viewport, now: number): void {
    const ctx = this.ctx;
    for (const shot of battle.shots) {
      const a = this.battleTile(shot.x1, shot.y1, cam);
      const b = this.battleTile(shot.x2, shot.y2, cam);
      const pa = tileToScreen(a.i, a.j, 0.5, cam, vp, GEO);
      const pb = tileToScreen(b.i, b.j, 0.5, cam, vp, GEO);
      const grad = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
      grad.addColorStop(0, shot.from === 'player' ? 'rgba(255, 214, 140, 0.95)' : 'rgba(255, 122, 92, 0.95)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      if (shot.hit) {
        const glow = ctx.createRadialGradient(pb.x, pb.y, 1, pb.x, pb.y, 18);
        glow.addColorStop(0, 'rgba(255, 190, 110, 0.8)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(pb.x - 20, pb.y - 20, 40, 40);
      }
    }

    const p = this.battleTile(battle.player.x, battle.player.y, cam);
    const e = this.battleTile(battle.enemy.x, battle.enemy.y, cam);
    const headingP = Math.atan2(Math.sin(battle.player.heading), Math.cos(battle.player.heading));
    const headingE = Math.atan2(Math.sin(battle.enemy.heading), Math.cos(battle.enemy.heading));
    this.drawShip(p.i, p.j, headingP, cam, vp, now, true, null);
    this.drawShip(e.i, e.j, headingE, cam, vp, now, false, null);

    this.hpBar(battle.player.hp, battle.player.maxHp, tileToScreen(p.i, p.j, 1.6, cam, vp, GEO), '#7fd2a8');
    this.hpBar(battle.enemy.hp, battle.enemy.maxHp, tileToScreen(e.i, e.j, 1.6, cam, vp, GEO), '#e88a72');

    // Дуга готовности бортового залпа.
    const ready = battle.player.reload01;
    ctx.strokeStyle = ready >= 1 ? 'rgba(255, 214, 140, 0.95)' : 'rgba(246, 236, 216, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const pc = tileToScreen(p.i, p.j, 0, cam, vp, GEO);
    ctx.arc(pc.x, pc.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ready);
    ctx.stroke();
  }

  private hpBar(hp: number, maxHp: number, at: { x: number; y: number }, color: string): void {
    const ctx = this.ctx;
    const w = 44;
    const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
    ctx.fillStyle = 'rgba(8, 20, 30, 0.72)';
    ctx.fillRect(at.x - w / 2, at.y, w, 6);
    ctx.fillStyle = color;
    ctx.fillRect(at.x - w / 2 + 1, at.y + 1, (w - 2) * ratio, 4);
  }

  private drawVignette(vp: Viewport): void {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(
      vp.width / 2, vp.height / 2, Math.min(vp.width, vp.height) * 0.42,
      vp.width / 2, vp.height / 2, Math.max(vp.width, vp.height) * 0.78,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, withAlpha(WORLD.palette.vignette, 0.52));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }
}

/** Якорь для HTML-карточек: экранная точка над портом. */
export function portAnchor(
  portId: string,
  cam: Camera,
  vp: Viewport,
): { x: number; y: number } | null {
  const port = WORLD_PORT_BY_ID[portId];
  const isle = port ? ISLAND_BY_ID[port.island] : undefined;
  if (!port || !isle) return null;
  const tile = portTile(port);
  return tileToScreen(tile.i, tile.j, 2.2, cam, vp, GEO);
}
