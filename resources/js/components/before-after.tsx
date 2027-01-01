import { useObjectUrl } from '@/hooks/use-object-url';
import { useState } from 'react';

/** Two versions of one picture on top of each other with a movable border. */
export function BeforeAfter({ before, after }: { before: Blob; after: Blob }) {
    const [at, setAt] = useState(50);
    const a = useObjectUrl(before);
    const b = useObjectUrl(after);
    if (!a || !b) return null;

    return (
        <div className="relative mx-auto w-fit overflow-hidden rounded-2xl border border-border select-none focus-within:ring-2 focus-within:ring-primary">
            <img src={b} alt="After" className="block max-h-[70vh] w-auto max-w-full" draggable={false} />
            <img
                src={a}
                alt="Before"
                className="absolute inset-0 h-full w-full"
                style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}
                draggable={false}
            />
            <div
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
                style={{ left: `${at}%` }}
            >
                <span className="absolute top-1/2 left-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/50" />
            </div>
            <span className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/65 px-2 py-1 text-xs text-white">Before</span>
            <span className="pointer-events-none absolute right-3 bottom-3 rounded bg-black/65 px-2 py-1 text-xs text-white">After</span>
            <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={at}
                onChange={(e) => setAt(Number(e.target.value))}
                aria-label="Compare before and after"
                className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
        </div>
    );
}
