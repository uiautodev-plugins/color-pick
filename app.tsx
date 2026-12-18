/// <reference path="./plugin-runtime.d.ts" />
import { render } from 'preact';
import { useState, useCallback, useEffect, useRef } from 'preact/hooks';
import { Camera, Check, Copy, Pipette, RefreshCw, Trash2 } from 'lucide-preact';

interface PickedColor {
  r: number;
  g: number;
  b: number;
  hex: string;
  rgb: string;
  x: number;
  y: number;
}

interface HistoryItem {
  hex: string;
  rgb: string;
}

interface HoverState {
  /** 指针相对显示图片左上角的 CSS 像素位置 */
  x: number;
  y: number;
  /** 显示图片的 CSS 尺寸 */
  w: number;
  h: number;
  /** 源图像素坐标 */
  px: number;
  py: number;
  hex: string;
}

const HISTORY_LIMIT = 24;
const LOUPE_PX = 132;
const LOUPE_GRID = 11;
const LOUPE_RADIUS = (LOUPE_GRID - 1) / 2;
const LOUPE_CELL = LOUPE_PX / LOUPE_GRID;

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${part(r)}${part(g)}${part(b)}`;
}

function makeColor(r: number, g: number, b: number, x: number, y: number): PickedColor {
  return { r, g, b, hex: toHex(r, g, b), rgb: `rgb(${r}, ${g}, ${b})`, x, y };
}

function storageKey(): string {
  return `color-pick:history:${$u.deviceId}`;
}

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item): item is HistoryItem =>
        item && typeof item.hex === 'string' && typeof item.rgb === 'string',
    );
  } catch {
    return [];
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

const CHECKER_STYLE = {
  backgroundImage:
    'linear-gradient(45deg, rgba(127,127,127,0.12) 25%, transparent 25%, transparent 75%, rgba(127,127,127,0.12) 75%), linear-gradient(45deg, rgba(127,127,127,0.12) 25%, transparent 25%, transparent 75%, rgba(127,127,127,0.12) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 8px 8px',
};

function CopyButton({
  text,
  copied,
  onCopied,
}: {
  text: string;
  copied: string | null;
  onCopied: (key: string) => void;
}) {
  const done = copied === text;
  return (
    <button
      type="button"
      title={`复制 ${text}`}
      onClick={async () => {
        const ok = await copyText(text);
        if (ok) onCopied(text);
      }}
      class={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
        done
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          : 'border-black/10 text-black/60 hover:bg-black/5 dark:border-white/15 dark:text-white/60 dark:hover:bg-white/10'
      }`}
    >
      {done ? <Check size={12} /> : <Copy size={12} />}
      {done ? '已复制' : '复制'}
    </button>
  );
}

function App() {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickedColor | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<HoverState | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const loupeRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const markCopied = useCallback((key: string) => {
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    setCopied(key);
    copiedTimer.current = window.setTimeout(() => setCopied(null), 1500);
  }, []);

  const capture = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await $u.screenshotAsBase64();
      if (!data) throw new Error('未获取到截图');
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('截图解码失败'));
        img.src = data;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('无法创建画布');
      ctx.drawImage(img, 0, 0);
      canvasRef.current = canvas;
      setDims({ w: canvas.width, h: canvas.height });
      setPicked(null);
      setHover(null);
      setImageSrc(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    capture();
    return () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    };
  }, [capture]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(history));
    } catch {
      // 存储不可用时忽略，历史仅保留在内存中
    }
  }, [history]);

  // 监听截图区域尺寸，按原始宽高比缩放显示
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const disp =
    imageSrc && dims && stage.w > 0 && stage.h > 0
      ? (() => {
          const s = Math.min(stage.w / dims.w, stage.h / dims.h, 1);
          return { w: Math.max(1, Math.round(dims.w * s)), h: Math.max(1, Math.round(dims.h * s)) };
        })()
      : null;

  const sampleAt = useCallback((clientX: number, clientY: number) => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const lx = Math.min(rect.width - 0.001, Math.max(0, clientX - rect.left));
    const ly = Math.min(rect.height - 0.001, Math.max(0, clientY - rect.top));
    const px = Math.min(
      canvas.width - 1,
      Math.max(0, Math.floor((lx / rect.width) * canvas.width)),
    );
    const py = Math.min(
      canvas.height - 1,
      Math.max(0, Math.floor((ly / rect.height) * canvas.height)),
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const d = ctx.getImageData(px, py, 1, 1).data;
    return {
      color: makeColor(d[0], d[1], d[2], px, py),
      alpha: d[3],
      lx,
      ly,
      w: rect.width,
      h: rect.height,
    };
  }, []);

  const commitColor = useCallback((color: PickedColor, alpha: number) => {
    setPicked(color);
    if (alpha === 0) return;
    const item: HistoryItem = { hex: color.hex, rgb: color.rgb };
    setHistory((prev) => [item, ...prev.filter((h) => h.hex !== item.hex)].slice(0, HISTORY_LIMIT));
  }, []);

  const pickAt = useCallback(
    (clientX: number, clientY: number) => {
      const s = sampleAt(clientX, clientY);
      if (!s) return;
      commitColor(s.color, s.alpha);
    },
    [sampleAt, commitColor],
  );

  // 悬停放大镜绘制
  useEffect(() => {
    if (!hover) return;
    const source = canvasRef.current;
    const canvas = loupeRef.current;
    if (!source || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scale = canvas.width / LOUPE_PX;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, LOUPE_PX, LOUPE_PX);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      source,
      hover.px - LOUPE_RADIUS,
      hover.py - LOUPE_RADIUS,
      LOUPE_GRID,
      LOUPE_GRID,
      0,
      0,
      LOUPE_PX,
      LOUPE_PX,
    );
    const c = LOUPE_RADIUS * LOUPE_CELL;
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeRect(c - 1.5, c - 1.5, LOUPE_CELL + 3, LOUPE_CELL + 3);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(c + 0.75, c + 0.75, LOUPE_CELL - 1.5, LOUPE_CELL - 1.5);
  }, [hover]);

  const moveHover = useCallback(
    (clientX: number, clientY: number) => {
      const s = sampleAt(clientX, clientY);
      if (!s) return;
      setHover({
        x: s.lx,
        y: s.ly,
        w: s.w,
        h: s.h,
        px: s.color.x,
        py: s.color.y,
        hex: s.color.hex,
      });
      if (draggingRef.current) commitColor(s.color, s.alpha);
    },
    [sampleAt, commitColor],
  );

  // 放大镜位置：默认在指针右下，靠近边缘时翻转到另一侧
  let loupeLeft = 0;
  let loupeTop = 0;
  if (hover) {
    const gap = 16;
    const boxW = LOUPE_PX + 18;
    const boxH = LOUPE_PX + 34;
    loupeLeft = hover.x + gap;
    if (loupeLeft + boxW > hover.w) loupeLeft = hover.x - gap - boxW;
    loupeLeft = Math.max(4, Math.min(Math.max(4, hover.w - boxW - 4), loupeLeft));
    loupeTop = hover.y + gap;
    if (loupeTop + boxH > hover.h) loupeTop = hover.y - gap - boxH;
    loupeTop = Math.max(4, Math.min(Math.max(4, hover.h - boxH - 4), loupeTop));
  }

  return (
    <div class="flex h-screen min-h-[300px] flex-col overflow-hidden bg-background text-foreground">
      <header class="flex shrink-0 items-center justify-between gap-2 border-b border-black/10 px-4 py-2.5 dark:border-white/10">
        <div class="flex items-center gap-2.5">
          <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Pipette size={16} />
          </span>
          <div class="flex flex-col leading-tight">
            <span class="text-sm font-semibold">取色器</span>
            <span class="text-[11px] text-black/50 dark:text-white/50">
              点击或拖动截图取色，悬停可查看像素放大镜
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={capture}
          disabled={loading}
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
        >
          {loading ? <RefreshCw size={13} class="animate-spin" /> : <Camera size={13} />}
          {loading ? '截屏中...' : '刷新截图'}
        </button>
      </header>

      {error && imageSrc && (
        <div class="mx-3 mt-2 shrink-0 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-500">
          刷新失败：{error}
        </div>
      )}

      <div class="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:flex-row">
        <section
          class="relative min-h-[200px] min-w-0 flex-1 overflow-hidden rounded-xl border border-black/10 dark:border-white/10"
          style={CHECKER_STYLE}
        >
          <div ref={stageRef} class="absolute inset-2 flex items-center justify-center">
            {imageSrc ? (
              <div
                class="relative inline-flex"
                style={
                  disp ? { width: `${disp.w}px`, height: `${disp.h}px` } : { width: 0, height: 0 }
                }
              >
                <img
                  ref={imgRef}
                  src={imageSrc}
                  alt="设备截图"
                  draggable={false}
                  class={`block h-full w-full cursor-crosshair touch-none select-none ${
                    disp ? 'opacity-100' : 'opacity-0'
                  }`}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    e.preventDefault();
                    draggingRef.current = true;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    pickAt(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => moveHover(e.clientX, e.clientY)}
                  onPointerUp={() => {
                    draggingRef.current = false;
                  }}
                  onPointerCancel={() => {
                    draggingRef.current = false;
                    setHover(null);
                  }}
                  onPointerLeave={() => {
                    if (!draggingRef.current) setHover(null);
                  }}
                />
                {picked && dims && (
                  <span
                    class="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{
                      left: `${((picked.x + 0.5) / dims.w) * 100}%`,
                      top: `${((picked.y + 0.5) / dims.h) * 100}%`,
                      backgroundColor: picked.hex,
                      boxShadow:
                        '0 0 0 1px rgba(0,0,0,0.85), 0 0 0 2.5px rgba(255,255,255,0.95), 0 0 0 3.5px rgba(0,0,0,0.6)',
                    }}
                  />
                )}
                {hover && (
                  <div
                    class="pointer-events-none absolute z-10 flex flex-col items-center gap-1 rounded-lg border border-black/15 bg-background/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-white/20"
                    style={{ left: `${loupeLeft}px`, top: `${loupeTop}px` }}
                  >
                    <canvas
                      ref={loupeRef}
                      width={LOUPE_PX * 2}
                      height={LOUPE_PX * 2}
                      class="rounded border border-black/10 dark:border-white/15"
                      style={{ width: `${LOUPE_PX}px`, height: `${LOUPE_PX}px` }}
                    />
                    <span class="font-mono text-[11px] font-semibold leading-none">
                      {hover.hex}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div class="flex flex-col items-center gap-2 px-4 text-center text-xs text-black/50 dark:text-white/50">
                {loading ? (
                  <>
                    <RefreshCw size={18} class="animate-spin" />
                    <span>正在截取设备画面...</span>
                  </>
                ) : (
                  <>
                    <span>{error ? '截屏失败' : '暂无截图'}</span>
                    {error && <span class="max-w-full break-all text-red-500">{error}</span>}
                    <button
                      type="button"
                      onClick={capture}
                      class="mt-1 cursor-pointer rounded-md border border-black/15 px-2.5 py-1 text-[11px] hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
                    >
                      重试
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <aside class="flex min-h-0 w-full shrink-0 flex-col gap-3 sm:w-64 lg:w-72">
          <section class="shrink-0 rounded-xl border border-black/10 p-3 dark:border-white/10">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-medium tracking-wide text-black/45 dark:text-white/45">
                当前颜色
              </span>
              {picked && (
                <span class="font-mono text-[10px] text-black/40 dark:text-white/40">
                  {picked.x}, {picked.y}
                </span>
              )}
            </div>
            <div
              class="mt-2 h-14 w-full rounded-lg border border-black/10 dark:border-white/15 sm:h-20"
              style={picked ? { backgroundColor: picked.hex } : { ...CHECKER_STYLE, opacity: 0.6 }}
            />
            {picked ? (
              <div class="mt-3 flex flex-col gap-1.5">
                <div class="flex items-center gap-2">
                  <span class="w-8 shrink-0 text-[10px] font-medium text-black/40 dark:text-white/40">
                    HEX
                  </span>
                  <span class="min-w-0 flex-1 truncate font-mono text-xs font-semibold">
                    {picked.hex}
                  </span>
                  <CopyButton text={picked.hex} copied={copied} onCopied={markCopied} />
                </div>
                <div class="flex items-center gap-2">
                  <span class="w-8 shrink-0 text-[10px] font-medium text-black/40 dark:text-white/40">
                    RGB
                  </span>
                  <span class="min-w-0 flex-1 truncate font-mono text-[11px] text-black/70 dark:text-white/70">
                    {picked.rgb}
                  </span>
                  <CopyButton text={picked.rgb} copied={copied} onCopied={markCopied} />
                </div>
              </div>
            ) : (
              <p class="mt-3 text-xs text-black/50 dark:text-white/50">
                在左侧截图上点击或拖动选择颜色
              </p>
            )}
          </section>

          <section class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-black/10 dark:border-white/10">
            <div class="flex shrink-0 items-center justify-between px-3 py-2">
              <span class="text-[11px] font-medium tracking-wide text-black/45 dark:text-white/45">
                历史记录
                {history.length > 0 && (
                  <span class="ml-1 text-black/35 dark:text-white/35">({history.length})</span>
                )}
              </span>
              {history.length > 0 && (
                <button
                  type="button"
                  title="清空历史"
                  onClick={() => setHistory([])}
                  class="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-black/45 hover:bg-red-500/10 hover:text-red-500 dark:text-white/45"
                >
                  <Trash2 size={11} />
                  清空
                </button>
              )}
            </div>
            <div class="max-h-40 min-h-0 overflow-y-auto px-2 pb-2 sm:max-h-none sm:flex-1">
              {history.length === 0 ? (
                <div class="flex h-full min-h-[72px] items-center justify-center text-[11px] text-black/35 dark:text-white/35">
                  还没有取过颜色
                </div>
              ) : (
                <ul class="flex flex-col gap-0.5">
                  {history.map((item) => (
                    <li key={item.hex}>
                      <button
                        type="button"
                        title={`点击复制 ${item.hex}`}
                        onClick={async () => {
                          const ok = await copyText(item.hex);
                          if (ok) markCopied(item.hex);
                        }}
                        class="group flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <span
                          class="h-5 w-5 shrink-0 rounded-md border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: item.hex }}
                        />
                        <span class="min-w-0 flex-1 leading-tight">
                          <span class="block font-mono text-xs font-medium">{item.hex}</span>
                          <span class="block truncate font-mono text-[10px] text-black/45 dark:text-white/45">
                            {item.rgb}
                          </span>
                        </span>
                        <span
                          class={`shrink-0 text-[10px] ${
                            copied === item.hex
                              ? 'font-medium text-emerald-600 dark:text-emerald-400'
                              : 'text-black/35 group-hover:text-black/60 dark:text-white/35 dark:group-hover:text-white/60'
                          }`}
                        >
                          {copied === item.hex ? '已复制' : <Copy size={12} />}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
