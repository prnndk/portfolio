import { type PdfjsDoc, renderPage } from '@/lib/doc-trace/pdf-render';
import type { RedactBox } from '@/lib/redact';
import { cn } from '@/lib/utils';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';

const clamp = (v: number, max = 1) => Math.min(max, Math.max(0, v));

/** One page or picture with its boxes. Drag on it to add a box, drag a box to move it, arrow keys for fine steps. */
export function RedactCanvas({
    source,
    page,
    boxes,
    selected,
    disabled,
    onSelect,
    onAdd,
    onChange,
    onDelete,
    outline = false,
    children,
}: {
    source: PdfjsDoc | ImageBitmap;
    page: number;
    boxes: RedactBox[];
    selected: string | null;
    disabled: boolean;
    onSelect: (id: string | null) => void;
    onAdd: (box: RedactBox) => void;
    onChange: (box: RedactBox) => void;
    onDelete: (id: string) => void;
    /** Numbered see-through frames, for choosing an area instead of covering it. */
    outline?: boolean;
    /** Drawn over the page, below the boxes. */
    children?: ReactNode;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const area = useRef<HTMLDivElement>(null);
    const [ratio, setRatio] = useState(3 / 4);
    const [draft, setDraft] = useState<RedactBox | null>(null);
    const start = useRef<{ x: number; y: number; moving?: RedactBox } | null>(null);

    useEffect(() => {
        let alive = true;
        (async () => {
            let picture: HTMLCanvasElement | ImageBitmap;
            if (source instanceof ImageBitmap) picture = source;
            else {
                const { width } = (await source.getPage(page)).getViewport({ scale: 1 });
                picture = await renderPage(source, page, Math.min(2, 1200 / width));
            }
            const c = canvas.current;
            if (!alive || !c) return;
            const k = Math.min(1, 1600 / Math.max(picture.width, picture.height));
            c.width = Math.round(picture.width * k);
            c.height = Math.round(picture.height * k);
            c.getContext('2d')!.drawImage(picture, 0, 0, c.width, c.height);
            setRatio(c.width / c.height);
        })().catch(console.error);

        return () => {
            alive = false;
        };
    }, [source, page]);

    const at = (e: PointerEvent) => {
        const r = area.current!.getBoundingClientRect();

        return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
    };
    const down = (e: PointerEvent, box?: RedactBox) => {
        if (disabled || e.button !== 0) return;
        e.stopPropagation();
        area.current!.setPointerCapture(e.pointerId);
        start.current = { ...at(e), moving: box };
        onSelect(box?.id ?? null);
    };
    const move = (e: PointerEvent) => {
        const s = start.current;
        if (!s) return;
        const p = at(e);
        if (s.moving) {
            const b = s.moving;
            onChange({ ...b, x: clamp(b.x + p.x - s.x, 1 - b.w), y: clamp(b.y + p.y - s.y, 1 - b.h) });
        } else setDraft({ id: 'draft', page, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
    };
    const up = () => {
        // a plain click must not leave an invisible speck behind
        if (draft && draft.w > 0.004 && draft.h > 0.004) onAdd({ ...draft, id: crypto.randomUUID() });
        setDraft(null);
        start.current = null;
    };
    const key = (e: KeyboardEvent, b: RedactBox) => {
        if (disabled) return;
        const step = 0.005;
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
        if (e.key === 'Delete' || e.key === 'Backspace') onDelete(b.id);
        else if (!dx && !dy) return;
        else if (e.shiftKey) onChange({ ...b, w: Math.max(step, clamp(b.w + dx, 1 - b.x)), h: Math.max(step, clamp(b.h + dy, 1 - b.y)) });
        else onChange({ ...b, x: clamp(b.x + dx, 1 - b.w), y: clamp(b.y + dy, 1 - b.h) });
        e.preventDefault();
    };
    const place = (b: RedactBox) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });

    return (
        <div
            ref={area}
            className="relative mx-auto w-full cursor-crosshair touch-none overflow-hidden rounded-lg border border-border bg-white select-none"
            style={{ aspectRatio: ratio, maxWidth: `calc(75vh * ${ratio})` }}
            onPointerDown={(e) => down(e)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
        >
            <canvas ref={canvas} role="img" aria-label={`Page ${page}`} className="block h-full w-full" />
            {children}
            {boxes.map((b, i) => (
                <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${outline ? 'Area' : 'Redaction'} ${i + 1}. Arrow keys move, Shift and arrow keys resize, Delete removes.`}
                    className={cn(
                        'absolute cursor-move outline-offset-1',
                        outline ? 'border-2 border-primary bg-primary/10' : 'bg-black/85',
                        'focus-visible:outline-2 focus-visible:outline-primary',
                        selected === b.id && 'outline-2 outline-primary',
                    )}
                    style={place(b)}
                    onPointerDown={(e) => down(e, b)}
                    onFocus={() => onSelect(b.id)}
                    onKeyDown={(e) => key(e, b)}
                >
                    {outline && (
                        <span className="absolute top-0 left-0 bg-primary px-1.5 font-mono text-[11px] leading-5 font-bold text-primary-foreground">
                            {i + 1}
                        </span>
                    )}
                </div>
            ))}
            {draft && (
                <div
                    className={cn('pointer-events-none absolute outline-2 outline-primary outline-dashed', outline ? 'bg-primary/10' : 'bg-black/60')}
                    style={place(draft)}
                />
            )}
        </div>
    );
}
