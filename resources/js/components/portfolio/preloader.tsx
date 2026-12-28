import { drawPal, type PalPose } from '@/components/pixel-pal/sprites';
import { router } from '@inertiajs/react';
import { AnimatePresence, motion } from 'framer-motion';
import { type MutableRefObject, useEffect, useRef, useState } from 'react';

const root = () => document.documentElement;
// never hold the page hostage to a slow font/CDN request
const MAX_MS = 3000;
const EASE = [0.76, 0, 0.24, 1] as const;
// Same areas the blade gate skips: the intro/transition is for the public site only
const PRIVATE_PATH = /^\/(admin|login|register|dashboard|settings|forgot-password|reset-password|verify-email|confirm-password|two-factor-challenge)/;
const INK = '#0D0D0F';

// Sprite box in logical pixels, feet on GROUND (fits every pose drawn by drawPal)
const SPRITE_W = 24;
const SPRITE_H = 26;
const GROUND = 25;

type Phase = 'loading' | 'done' | 'exit';

/** Stepped (pixel) version of the old curved curtain edge. */
const STEP_EDGE = (() => {
    let d = 'M0 0H100';
    for (let x = 100; x > 0; x -= 5) {
        const m = (x - 2.5 - 50) / 50;
        d += `V${Math.round(10 * (1 - m * m))}H${x - 5}`;
    }
    return `${d}V0Z`;
})();

function CurtainEdge({ position }: { position: 'top' | 'bottom' }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            className={`pointer-events-none absolute left-0 h-[9vw] w-full fill-primary ${position === 'top' ? 'bottom-[calc(100%-1px)] rotate-180' : 'top-[calc(100%-1px)]'}`}
        >
            <path d={STEP_EDGE} />
        </svg>
    );
}

/** The pixel Gading, drawn live at an integer scale. */
function PixelSprite({ pose, size }: { pose: PalPose; size: number }) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const ctx = ref.current?.getContext('2d');
        if (!ctx) return;
        let frame = 0;
        const loop = (t: number) => {
            ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
            drawPal(ctx, { x: SPRITE_W / 2, groundY: GROUND, dir: 1, pose, t });
            frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(frame);
    }, [pose]);

    return (
        <canvas
            ref={ref}
            aria-hidden="true"
            width={SPRITE_W}
            height={SPRITE_H}
            style={{ width: size, height: (size * SPRITE_H) / SPRITE_W, imageRendering: 'pixelated' }}
        />
    );
}

/* ───────────────────────── assembling intro ───────────────────────── */

/**
 * How the pixels fly in depends on the visitor's clock, so the intro looks different through the day,
 * and the per-pixel randomness is seeded per load, so no two visits play exactly the same.
 */
type Motion = 'rain' | 'spiral' | 'scatter' | 'fireflies';

const MOTION_LABEL: Record<Motion, string> = {
    rain: 'morning rain',
    spiral: 'afternoon spin',
    scatter: 'evening scatter',
    fireflies: 'night fireflies',
};

function motionForNow(date = new Date()): Motion {
    const h = date.getHours();
    if (h >= 5 && h < 11) return 'rain';
    if (h >= 11 && h < 17) return 'spiral';
    if (h >= 17 && h < 22) return 'scatter';
    return 'fireflies';
}

function seeded(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface Pixel {
    tx: number;
    ty: number;
    color: string;
    r1: number;
    r2: number;
    delay: number;
}

/** Reads the standing sprite back as a list of coloured pixels, each with its own randomness and start delay. */
function spritePixels(motion: Motion): Pixel[] {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_W;
    canvas.height = SPRITE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    drawPal(ctx, { x: SPRITE_W / 2, groundY: GROUND, dir: 1, pose: 'stand', t: 0 });
    const data = ctx.getImageData(0, 0, SPRITE_W, SPRITE_H).data;
    const rnd = seeded(Date.now());
    const pixels: Pixel[] = [];

    for (let y = 0; y < SPRITE_H; y++) {
        for (let x = 0; x < SPRITE_W; x++) {
            const i = (y * SPRITE_W + x) * 4;
            if (data[i + 3] < 128) continue;
            const r1 = rnd();
            const r2 = rnd();
            // 0..0.6: when this pixel starts travelling, as a share of overall progress
            const delay =
                motion === 'rain'
                    ? (x / SPRITE_W) * 0.45 + r2 * 0.15 // sweeps across left to right
                    : motion === 'fireflies'
                      ? ((SPRITE_H - y) / SPRITE_H) * 0.45 + r2 * 0.15 // builds from the feet up
                      : motion === 'spiral'
                        ? (Math.hypot(x - SPRITE_W / 2, y - SPRITE_H / 2) / 16) * 0.6 // core first, then outward
                        : r1 * 0.6;
            pixels.push({ tx: x, ty: y, color: `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`, r1, r2, delay: Math.min(delay, 0.6) });
        }
    }
    return pixels;
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

function PixelAssembly({ progress, motion, settled }: { progress: MutableRefObject<number>; motion: Motion; settled: boolean }) {
    const ref = useRef<HTMLCanvasElement>(null);
    const settledRef = useRef(settled);
    settledRef.current = settled;

    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const pixels = spritePixels(motion);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let W = 0;
        let H = 0;
        let cell = 4;

        const resize = () => {
            W = canvas.clientWidth;
            H = canvas.clientHeight;
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            cell = Math.max(4, Math.floor((Math.min(W, H) * 0.42) / SPRITE_H));
        };
        resize();
        window.addEventListener('resize', resize);

        let frame = 0;
        const draw = (t: number) => {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            const ox = Math.round(W / 2 - (SPRITE_W * cell) / 2);
            const oy = Math.round(H * 0.44 - (SPRITE_H * cell) / 2);

            if (settledRef.current) {
                // assembled: hand over to the live sprite, which waves hello
                ctx.translate(ox, oy);
                ctx.scale(cell, cell);
                drawPal(ctx, { x: SPRITE_W / 2, groundY: GROUND, dir: 1, pose: 'wave', t });
            } else {
                const p = progress.current;
                pixels.forEach((px, i) => {
                    const e = easeOut(Math.min(1, Math.max(0, (p - px.delay) / 0.4)));
                    const tx = ox + px.tx * cell;
                    const ty = oy + px.ty * cell;
                    const left = 1 - e;
                    // pixels still waiting keep drifting, so the screen is never frozen
                    const idle = Math.sin(t / 520 + i) * cell * 0.6 * left;
                    let x = tx;
                    let y = ty;

                    if (motion === 'rain') {
                        x = tx + idle * 0.3;
                        y = ty - left * (ty + cell * 2 + px.r1 * H * 0.5);
                    } else if (motion === 'spiral') {
                        const a = i * 2.39996 + left * 4 + t / 900;
                        const r = left * Math.max(W, H) * (0.35 + px.r1 * 0.35);
                        x = tx + Math.cos(a) * r;
                        y = ty + Math.sin(a) * r;
                    } else if (motion === 'scatter') {
                        x = tx + (px.r1 * W - tx) * left + idle;
                        y = ty + (px.r2 * H - ty) * left + Math.cos(t / 610 + i) * cell * 0.6 * left;
                    } else {
                        x = tx + (px.r1 * W - tx) * left + Math.sin(t / 380 + i * 1.7) * cell * 2 * left;
                        y = ty + (H + px.r2 * H * 0.3 - ty) * left;
                        ctx.globalAlpha = 0.35 + 0.65 * Math.max(e, (Math.sin(t / 240 + i) + 1) / 2);
                    }

                    ctx.fillStyle = px.color;
                    ctx.fillRect(Math.round(x), Math.round(y), cell, cell);
                    ctx.globalAlpha = 1;
                });
            }
            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);

        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', resize);
        };
    }, [motion, progress]);

    return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />;
}

/**
 * Full-screen intro. The gate lives in app.blade.php, which puts `is-loading` on <html>:
 * - first visit of a session: the full version, pixels assemble into the character as loading runs (~2s)
 * - any later hard load or refresh: `is-quick`, a short curtain with the running sprite (~0.6s)
 * Either way the orange curtain lifts and the page eases in underneath.
 */
export function Preloader() {
    const [active] = useState(() => typeof document !== 'undefined' && root().classList.contains('is-loading'));
    const [quick] = useState(() => typeof document !== 'undefined' && root().classList.contains('is-quick'));
    const [motionName] = useState(() => motionForNow());
    const [phase, setPhase] = useState<Phase>('loading');
    const [value, setValue] = useState(0);
    const [gone, setGone] = useState(false);
    const shown = useRef(0);
    const progress = useRef(0);
    const minMs = quick ? 350 : 1500;

    useEffect(() => {
        if (!active) return;
        const start = performance.now();
        let loaded = document.readyState === 'complete';
        const onLoad = () => (loaded = true);
        window.addEventListener('load', onLoad);
        let fontsReady = false;
        document.fonts.ready.then(() => (fontsReady = true));

        let frame = 0;
        let last = start;
        const tick = (now: number) => {
            const elapsed = now - start;
            const dt = now - last;
            last = now;
            // quick variant only covers hydration, so it never waits on fonts or remote images
            const ready = elapsed >= minMs && (quick || (loaded && fontsReady) || elapsed >= MAX_MS);
            if (quick) {
                if (ready) return setPhase('done');
            } else {
                // crawl toward 90 on a clock; only the final stretch waits for real readiness
                const target = ready ? 100 : Math.min(90, (elapsed / minMs) * 90);
                // time-based easing so a throttled (background) tab still finishes on schedule
                shown.current += (target - shown.current) * (1 - Math.exp(-dt / 110));
                if (ready && shown.current > 99.4) shown.current = 100;
                progress.current = shown.current / 100;
                setValue(Math.round(shown.current));
                if (shown.current >= 100) return setPhase('done');
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);

        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('load', onLoad);
        };
    }, [active, quick, minMs]);

    // short beat (the character waves on the full version), then lift the curtain and reveal the page
    useEffect(() => {
        if (phase !== 'done') return;
        const t = setTimeout(
            () => {
                setPhase('exit');
                root().classList.remove('is-loading', 'is-quick');
                root().classList.add(quick ? 'is-revealing-quick' : 'is-revealing');
                try {
                    sessionStorage.setItem('preloaded', '1');
                } catch {
                    /* private mode: the full intro just plays again next visit */
                }
                setTimeout(() => root().classList.remove('is-revealing', 'is-revealing-quick'), 1400);
            },
            quick ? 80 : 650,
        );
        return () => clearTimeout(t);
    }, [phase, quick]);

    if (!active || gone) return null;

    const blocks = 20;
    const filled = Math.round((value / 100) * blocks);

    return (
        <motion.div
            data-preloader
            role="status"
            aria-label="Loading"
            initial={{ y: 0 }}
            animate={{ y: phase === 'exit' ? '-105%' : 0 }}
            transition={{ duration: quick ? 0.6 : 1, ease: EASE }}
            onAnimationComplete={() => phase === 'exit' && setGone(true)}
            className="fixed inset-0 z-100 flex flex-col items-center justify-between bg-primary p-6 text-[#0D0D0F] sm:p-10"
        >
            {quick ? (
                <div className="m-auto flex flex-col items-center gap-4">
                    <PixelSprite pose="wave" size={84} />
                    <span className="font-mono text-xs tracking-[0.14em] uppercase">gading.</span>
                </div>
            ) : (
                <>
                    <PixelAssembly progress={progress} motion={motionName} settled={phase !== 'loading'} />

                    <div className="relative flex w-full items-center justify-between font-mono text-xs tracking-[0.14em] uppercase">
                        <span>gading.</span>
                        <span>{MOTION_LABEL[motionName]}</span>
                    </div>

                    <div className="relative flex w-full items-end justify-between gap-6">
                        <div className="flex flex-1 flex-col gap-3">
                            <p className="font-mono text-xs tracking-[0.14em] uppercase">
                                {phase === 'loading' ? 'Assembling pixels' : 'Hello, world!'}
                            </p>
                            <div className="flex gap-1" aria-hidden="true">
                                {Array.from({ length: blocks }, (_, i) => (
                                    <span key={i} className="h-2.5 flex-1" style={{ background: INK, opacity: i < filled ? 1 : 0.18 }} />
                                ))}
                            </div>
                        </div>
                        <span className="font-mono text-6xl leading-[0.8] font-medium tracking-[-0.06em] tabular-nums sm:text-8xl">
                            {String(value).padStart(3, '0')}
                        </span>
                    </div>
                </>
            )}
            <CurtainEdge position="bottom" />
        </motion.div>
    );
}

/** Quick curtain between pages: slides up over the old page, lifts away once the new one has rendered. */
export function NavLoader() {
    const [show, setShow] = useState(false);
    const startedAt = useRef(0);
    const active = useRef(false);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const offStart = router.on('start', (event) => {
            const { visit } = event.detail;
            // only full page-to-page moves: skip form posts, partial reloads, same-page filters and the admin area
            const eligible =
                visit.method === 'get' &&
                !visit.only.length &&
                !visit.preserveState &&
                visit.url.pathname !== window.location.pathname &&
                !PRIVATE_PATH.test(visit.url.pathname) &&
                !PRIVATE_PATH.test(window.location.pathname);
            if (!eligible) return;
            clearTimeout(timer.current);
            startedAt.current = Date.now();
            active.current = true;
            setShow(true);
        });

        const offFinish = router.on('finish', () => {
            if (!active.current) return;
            const wait = Math.max(0, 220 - (Date.now() - startedAt.current));
            timer.current = setTimeout(() => {
                active.current = false;
                root().classList.add('is-revealing-quick');
                setShow(false);
                setTimeout(() => root().classList.remove('is-revealing-quick'), 800);
            }, wait);
        });

        return () => {
            offStart();
            offFinish();
            clearTimeout(timer.current);
        };
    }, []);

    return (
        <AnimatePresence>
            {show && (
                <motion.div
                    key="nav-loader"
                    role="status"
                    aria-label="Loading page"
                    initial={{ y: '105%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '-105%' }}
                    transition={{ duration: 0.3, ease: EASE }}
                    className="fixed inset-0 z-90 flex items-center justify-center bg-primary"
                >
                    <CurtainEdge position="top" />
                    {/* multiples of SPRITE_W keep every sprite pixel a whole number of screen pixels */}
                    <PixelSprite pose="run" size={window.innerWidth < 640 ? SPRITE_W * 6 : SPRITE_W * 9} />
                    <CurtainEdge position="bottom" />
                </motion.div>
            )}
        </AnimatePresence>
    );
}
