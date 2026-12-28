import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Town, type TownState } from './town';
import { BUGS, TOWN, phaseAt } from './world';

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
const linkCls = cn('text-[15px] leading-[44px] font-semibold text-[#efeeea] hover:text-[#ff6d33]', focusCls);
const goCls = cn(
    'bg-[#ff6d33] px-6 font-mono text-[17px] leading-[56px] font-bold text-[#0b0b0d] hover:bg-[#efeeea] focus-visible:bg-[#efeeea]',
    focusCls,
);

const two = (v: number) => String(v).padStart(2, '0');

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
        <footer className="overflow-hidden bg-[#0b0b0d] font-sans text-[#efeeea]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-5 pt-6 pb-5 md:px-10">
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
                <nav aria-label="Fast travel" className="flex flex-wrap items-center gap-x-5">
                    <span className="text-[15px] leading-[44px] text-[#a9a9b1]">Fast travel</span>
                    {TRAVEL.map(({ label, href }) => (
                        <Link
                            key={href}
                            href={href}
                            className={linkCls}
                            onPointerEnter={() => pin(href)}
                            onFocus={() => pin(href)}
                            onPointerLeave={() => pin('')}
                            onBlur={() => pin('')}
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
                <p className="basis-full font-mono text-[13px] leading-5 text-[#a9a9b1]">© {new Date().getFullYear()} Arya Gading Prinandika</p>
            </div>
        </footer>
    );
}
