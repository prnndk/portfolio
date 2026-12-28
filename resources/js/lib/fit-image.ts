export interface Encoded {
    size: number;
}

const FLOOR = 0.5;

/**
 * Finds the best-looking version that is at most `maxBytes`: full size at the highest quality that fits, and only when even
 * the lowest acceptable quality is too big, smaller dimensions. Returns null when nothing fits.
 */
export async function fitToBytes<T extends Encoded>(
    encode: (quality: number, scale: number) => Promise<T>,
    maxBytes: number,
): Promise<{ out: T; scale: number } | null> {
    let scale = 1;
    let best = await encode(FLOOR, scale);
    for (let i = 0; best.size > maxBytes; i++) {
        if (i === 12) return null;
        scale *= Math.min(0.9, Math.sqrt(maxBytes / best.size));
        best = await encode(FLOOR, scale);
    }
    let lo = FLOOR;
    let hi = 0.95;
    for (let i = 0; i < 6; i++) {
        const q = i === 0 ? hi : (lo + hi) / 2;
        const tried = await encode(q, scale);
        if (tried.size <= maxBytes) {
            best = tried;
            lo = q;
            if (i === 0) break;
        } else hi = q;
    }

    return { out: best, scale };
}
