export interface TextPiece {
    str: string;
    /** Position of the piece's start, its reading direction times its width, and its upward direction times its height, in page pixels. */
    x: number;
    y: number;
    along: [number, number];
    up: [number, number];
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/**
 * Boxes around every occurrence of `term`. Case and spaces are ignored because PDFs often split a word into several pieces.
 * `measure` gives relative text widths; one character of padding is added on both sides since the real font may differ.
 */
export function findInPieces(pieces: TextPiece[], term: string, measure: (s: string) => number): Rect[] {
    const chars: { piece: number; at: number }[] = [];
    let hay = '';
    pieces.forEach((p, piece) => {
        let at = 0;
        for (const c of p.str) {
            if (c.trim()) {
                const low = c.toLowerCase();
                hay += low;
                for (let k = 0; k < low.length; k++) chars.push({ piece, at });
            }
            at += c.length;
        }
    });
    const needle = term.toLowerCase().replace(/\s+/g, '');
    const out: Rect[] = [];
    if (!needle) return out;
    for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
        const hit = chars.slice(i, i + needle.length);
        for (const n of new Set(hit.map((c) => c.piece))) {
            const p = pieces[n];
            const mine = hit.filter((c) => c.piece === n);
            const total = measure(p.str) || 1;
            const pad = total / Math.max(p.str.length, 1);
            const from = Math.max(0, (measure(p.str.slice(0, mine[0].at)) - pad) / total);
            const to = Math.min(1, (measure(p.str.slice(0, mine[mine.length - 1].at + 1)) + pad) / total);
            const xs: number[] = [];
            const ys: number[] = [];
            // descenders reach below the baseline, accents above the font size
            for (const t of [from, to])
                for (const v of [-0.3, 1.1]) {
                    xs.push(p.x + p.along[0] * t + p.up[0] * v);
                    ys.push(p.y + p.along[1] * t + p.up[1] * v);
                }
            const x = Math.min(...xs);
            const y = Math.min(...ys);
            out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
        }
    }

    return out;
}
