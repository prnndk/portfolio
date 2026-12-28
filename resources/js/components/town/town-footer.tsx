import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Town, type TownState } from './town';
import { ARMS, BODY, BUGS, HEAD, type Pixel, TOWN, phaseAt } from './world';

const SIGNS = ['Workshop', 'Home', 'Hall of Favorites', 'Library', 'Campfire', 'Tool shed', 'Post office'];

const TRAVEL = [
    { label: 'About', href: '/about' },
    { label: 'Projects', href: '/projects' },
    { label: 'Activities', href: '/activities' },
    { label: 'Favorites', href: '/favorites' },
    { label: 'Blog', href: '/blog' },
    { label: 'Tools', href: '/tools' },
    { label: 'Contact', href: '/contact' },
    { label: 'Site directory', href: '/site-map' },
];

const SOCIALS = [
    { label: 'GitHub', href: 'https://github.com/prnndk' },
    { label: 'LinkedIn', href: 'https://linkedin.com/in/aryagading' },
    { label: 'Instagram', href: 'https://instagram.com/gadingprinandika' },
    { label: 'Email', href: 'mailto:me@aryagading.com' },
];

const focusCls = 'focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[#c5bafd]';
const linkCls = cn('text-[15px] leading-[44px] font-semibold hover:text-[#ff6d33]', focusCls);
const goCls = cn(
    'bg-[#ff6d33] px-6 font-mono text-[17px] leading-[56px] font-bold text-[#0b0b0d] hover:bg-[#efeeea] focus-visible:bg-[#efeeea]',
    focusCls,
);

const two = (v: number) => String(v).padStart(2, '0');

function FooterLinks({ label, onPin }: { label: string; onPin?: (href: string) => void }) {
    return (
        <>
            <nav aria-label={label} className="flex flex-wrap items-center gap-x-5">
                {onPin && <span className="text-[15px] leading-[44px] text-[#a9a9b1]">{label}</span>}
                {TRAVEL.map(({ label, href }) => (
                    <Link
                        key={href}
                        href={href}
                        className={linkCls}
                        onPointerEnter={() => onPin?.(href)}
                        onFocus={() => onPin?.(href)}
                        onPointerLeave={() => onPin?.('')}
                        onBlur={() => onPin?.('')}
                    >
                        {label}
                    </Link>
                ))}
            </nav>
            <div className="flex flex-wrap items-center gap-x-5">
                {SOCIALS.map(({ label, href }) => (
                    <a
                        key={label}
                        href={href}
                        target={href.startsWith('http') ? '_blank' : undefined}
                        rel="me noopener noreferrer"
                        className={linkCls}
                    >
                        {label}
                    </a>
                ))}
            </div>
        </>
    );
}

// two trees, Gading and the cat, standing on y = 22; same pixels as the town
const tree = (x: number): Pixel[] => [
    [x + 6, 16, 3, 6, '#6b4329'],
    [x, 6, 15, 9, '#2f7a4a'],
    [x + 2, 2, 11, 15, '#2f7a4a'],
    [x + 2, 4, 8, 6, '#44975a'],
    [x + 4, 3, 4, 3, '#62b56c'],
];
const GADING: Pixel[] = [...BODY, ...HEAD, ...ARMS, [2, 12, 4, 1, '#cbb58d'], [2, 13, 4, 1, '#3a2e22']];
const CORNER: Pixel[] = [
    ...tree(0),
    ...tree(13),
    ...GADING.map(([x, y, w, h, c]): Pixel => [x + 10, y + 8, w, h, c]),
    [32, 19, 6, 3, '#ff8a4d'],
    [36, 16, 4, 3, '#ff8a4d'],
    [36, 15, 1, 1, '#ff8a4d'],
    [39, 15, 1, 1, '#ff8a4d'],
    [37, 17, 1, 1, '#17171b'],
    [39, 17, 1, 1, '#17171b'],
    [31, 16, 1, 4, '#ff8a4d'],
];

/** Quiet footer for the tool pages, where people come to finish a task. Follows the site theme; nothing moves. */
export function SimpleFooter() {
    return (
        <footer className="font-sans">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <svg aria-hidden="true" viewBox="0 0 40 22" width={120} height={66} shapeRendering="crispEdges" className="block">
                    {CORNER.map(([x, y, width, height, fill], i) => (
                        <rect key={i} x={x} y={y} width={width} height={height} fill={fill} />
                    ))}
                </svg>
            </div>
            <div className="h-1.5 bg-[#6fae62]" />
            <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-x-16 gap-y-6 px-4 pt-8 pb-10 sm:px-6">
                <div>
                    <Link href="/" className={cn('font-heading text-4xl leading-10 font-extrabold tracking-[-1.5px]', focusCls)}>
                        gading<span className="text-[#ff6d33]">.</span>
                    </Link>
                    <p className="mt-2 font-mono text-[13px] leading-5 text-muted-foreground">© {new Date().getFullYear()} Arya Gading Prinandika</p>
                </div>
                <div className="max-w-2xl">
                    <FooterLinks label="Footer" />
                </div>
            </div>
        </footer>
    );
}

const EDGE_COLS = 32;
const EDGE_STEPS = 8;

/** Rows of pixels that get denser downwards, so one flat colour fades into the next. */
function PixelEdge({ color, rows, id }: { color: string; rows: number; id: string }) {
    const steps = Array<string>(EDGE_STEPS + 1).fill('');
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < EDGE_COLS; x++) {
            // fixed pseudo-random jitter: the server and the browser must draw the same pixels
            const jitter = ((x * 13 + y * 7 + ((x * y * 5) % 11)) % EDGE_COLS) / EDGE_COLS - 0.5;
            const step = Math.round(((y + 0.5) / rows + jitter * 0.3) * EDGE_STEPS);
            steps[Math.max(0, Math.min(EDGE_STEPS, step))] += `M${x} ${y}h1v1h-1z`;
        }
    }

    return (
        <svg aria-hidden="true" width="100%" height={rows * 9} shapeRendering="crispEdges" className="block">
            <pattern id={id} width={EDGE_COLS * 9} height={rows * 9} patternUnits="userSpaceOnUse">
                {steps.map((d, i) => (
                    <path key={i} d={d} fill={color} fillOpacity={i / EDGE_STEPS} transform="scale(9)" />
                ))}
            </pattern>
            <rect width="100%" height="100%" fill={`url(#${id})`} />
        </svg>
    );
}

/** The site footer: a small pixel town where every building is a page. Dark in both themes, as designed. */
export function TownFooter() {
    const scene = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const signs = useRef<HTMLDivElement>(null);
    const go = useRef<HTMLElement | null>(null);
    const town = useRef<Town | null>(null);
    // null on the server and for the first paint: the clock and greeting depend on the current time
    const [state, setState] = useState<TownState | null>(null);

    useEffect(() => {
        const t = new Town({
            scene: scene.current!,
            canvas: canvas.current!,
            signs: signs.current!,
            onState: setState,
            onEnter: () => go.current?.click(),
        });
        town.current = t;

        return () => {
            t.destroy();
            town.current = null;
        };
    }, []);

    const pin = (href: string) => {
        if (town.current) town.current.pin = TOWN.findIndex((b) => b.href === href);
    };
    const toTop = () => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    const place = state?.place;

    return (
        <footer className="overflow-hidden font-sans text-[#efeeea]">
            <PixelEdge id="edge-night" color="#0b0b0d" rows={16} />
            <div className="bg-[#0b0b0d]">
                <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-5 pt-6 pb-3 md:px-10">
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                        <h2 className="font-heading text-4xl leading-10 font-extrabold tracking-[-1.5px]">Gading Town</h2>
                        <p className="text-base leading-6 text-[#a9a9b1]">Population: 1 developer, 1 cat, too many bugs.</p>
                    </div>
                    <div className="flex min-h-6 flex-wrap gap-x-7 gap-y-1 font-mono text-[15px] leading-6 font-bold">
                        {state && (
                            <>
                                <p className="text-[#ffd36b]">
                                    {two(Math.floor(state.min / 60))}:{two(state.min % 60)} {phaseAt(state.min).toUpperCase()}
                                </p>
                                <p className="text-[#c5bafd]">
                                    {state.bugs === BUGS.length ? 'BUGS 5/5. SUSPICIOUS.' : `BUGS CAUGHT ${state.bugs}/${BUGS.length}`}
                                </p>
                            </>
                        )}
                    </div>
                </div>

                <PixelEdge id="edge-grass" color="#6fae62" rows={5} />
                <div ref={scene} className="relative h-[396px] overflow-hidden bg-[#6fae62] md:h-[540px]">
                    <canvas
                        ref={canvas}
                        tabIndex={0}
                        role="application"
                        aria-label="Town map. Use the arrow keys to walk and Enter to go inside. The same pages are listed under Fast travel."
                        onPointerDown={(e) => town.current?.pointerDown(e)}
                        onPointerMove={(e) => town.current?.pointerMove(e)}
                        onPointerLeave={() => pin('')}
                        onKeyDown={(e) => town.current?.keyDown(e)}
                        onKeyUp={(e) => town.current?.keyUp(e)}
                        onBlur={() => town.current?.blur()}
                        className="absolute top-0 left-0 max-w-none touch-pan-y [image-rendering:pixelated] focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-[#c5bafd]"
                    />
                    <div ref={signs} aria-hidden="true" className="pointer-events-none absolute top-0 left-0">
                        {SIGNS.map((s) => (
                            <span
                                key={s}
                                className="absolute -translate-x-1/2 -translate-y-full bg-[#0b0b0d] px-2 font-mono text-[13px] leading-6 font-bold whitespace-nowrap text-[#efeeea] data-pin:bg-[#ff6d33] data-pin:text-[#0b0b0d]"
                            >
                                {s}
                            </span>
                        ))}
                    </div>
                </div>

                <div className="flex min-h-[108px] flex-wrap items-center justify-between gap-x-10 gap-y-4 bg-[#17171b] px-5 py-6 md:px-10">
                    <div className="relative max-w-[820px] min-w-0 flex-[1_1_280px]">
                        <p className="mb-1.5 min-h-5 font-mono text-sm leading-5 font-bold text-[#ff6d33]">{state?.who}</p>
                        <p aria-hidden="true" className="min-h-[60px] font-mono text-[19px] leading-[30px]">
                            {state?.line.slice(0, state.n)}
                        </p>
                        <p aria-live="polite" className="sr-only">
                            {state?.line}
                        </p>
                    </div>
                    {!place ? (
                        <p className="text-[15px] leading-6 text-[#a9a9b1]">Tap where I should go, or use the arrow keys.</p>
                    ) : place.href === '#top' ? (
                        <button ref={(el) => void (go.current = el)} type="button" onClick={toTop} className={cn(goCls, 'cursor-pointer')}>
                            {place.go}
                        </button>
                    ) : (
                        <Link ref={(el: HTMLElement | null) => void (go.current = el)} href={place.href} className={goCls}>
                            {place.go}
                        </Link>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-2 px-5 pt-5 pb-7 md:px-10">
                    <FooterLinks label="Fast travel" onPin={pin} />
                    <p className="basis-full font-mono text-[13px] leading-5 text-[#a9a9b1]">© {new Date().getFullYear()} Arya Gading Prinandika</p>
                </div>
            </div>
        </footer>
    );
}
