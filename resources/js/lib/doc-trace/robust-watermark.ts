/**
 * Invisible watermark that survives being compressed and resized again and again, and moderate cropping.
 * The code becomes a faint 32x32-chip light/dark tile repeated over the whole picture. Chips are sized relative to the
 * picture (256 along the long side), not in pixels, so they stay in place when it is rescaled. About half the chips are a
 * fixed pattern used to find the tile; the others each carry one payload bit and are averaged over every repeat.
 * It does not survive a crop to less than about half, free rotation, or heavy blurring and repainting.
 */
import { canvasBlob } from '../image-io';
import { bitsToCode, codeToBits } from './dct-watermark';

const ACROSS = 256; // chips along the long side
const T = 32; // chips per tile side
const S = 2; // samples per chip when reading
const N = T * S;
const BITS = 66;
const MIN_PEAK = 5.5; // sync score in standard deviations; unmarked pictures stay around 4

/** Brightness steps, faintest first: smooth pictures need very little, busy ones more. */
const STRENGTHS = [2, 3, 4.5, 6, 9];

// Mulberry32 with a fixed seed. Changing anything here makes every file issued so far unreadable.
let seed = 0x6ad1206;
const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ROLE = new Int16Array(T * T).map((_, i) => (i < BITS * 8 ? i % BITS : -1)); // payload bit, or -1 for sync
for (let i = ROLE.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ROLE[i], ROLE[j]] = [ROLE[j], ROLE[i]];
}
const SIGN = new Int8Array(T * T).map(() => (rnd() < 0.5 ? -1 : 1));

/** The tile for one code: +1 (lighter) or -1 (darker) per chip. */
function tileFor(code: string): Int8Array {
    const bits = codeToBits(code);

    return SIGN.map((s, i) => (ROLE[i] < 0 || bits[ROLE[i]] ? s : -s));
}

/** Which chip each pixel column (or row) falls in. */
const chipsAlong = (n: number, long: number) => Uint8Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * ACROSS) / long) % T);

/** Writes the code into the picture's pixels in place. */
export function embedPixels(img: ImageData, code: string, strength: number) {
    const { data, width, height } = img;
    const tile = tileFor(code);
    const long = Math.max(width, height);
    const cx = chipsAlong(width, long);
    const cy = chipsAlong(height, long);
    for (let y = 0, p = 0; y < height; y++)
        for (let x = 0; x < width; x++, p += 4) {
            const delta = tile[cy[y] * T + cx[x]] * strength;
            // pure white and black give way a little, otherwise half of the pattern would be cut off there
            for (let k = 0; k < 3; k++) data[p + k] = Math.min(255 - strength, Math.max(strength, data[p + k])) + delta;
        }
}

interface Sums {
    w: number;
    h: number;
    /** Summed-area tables of the values and their squares, (w+1) x (h+1). */
    a: Float64Array;
    b: Float64Array;
}

function sums(luma: Float32Array, w: number, h: number): Sums {
    const a = new Float64Array((w + 1) * (h + 1));
    const b = new Float64Array(a.length);
    for (let y = 0; y < h; y++) {
        let ra = 0;
        let rb = 0;
        for (let x = 0; x < w; x++) {
            const v = luma[y * w + x];
            ra += v;
            rb += v * v;
            const i = (y + 1) * (w + 1) + x + 1;
            a[i] = a[i - w - 1] + ra;
            b[i] = b[i - w - 1] + rb;
        }
    }

    return { w, h, a, b };
}

/** Table values at the corners of a grid with a fractional step, so cell averages stay exact at any scale. */
function gridCorners(t: Float64Array, s: Sums, step: number, gw: number, gh: number): Float64Array {
    const out = new Float64Array((gw + 1) * (gh + 1));
    for (let j = 0; j <= gh; j++) {
        const y = Math.min(s.h, j * step);
        const y0 = Math.min(s.h - 1, Math.floor(y));
        const fy = y - y0;
        for (let i = 0; i <= gw; i++) {
            const x = Math.min(s.w, i * step);
            const x0 = Math.min(s.w - 1, Math.floor(x));
            const fx = x - x0;
            const p = y0 * (s.w + 1) + x0;
            const q = p + s.w + 1;
            out[j * (gw + 1) + i] = (t[p] * (1 - fx) + t[p + 1] * fx) * (1 - fy) + (t[q] * (1 - fx) + t[q + 1] * fx) * fy;
        }
    }

    return out;
}

/** Averages all repeats of the tile, assuming the picture's long side spans `chips` chips. Busy areas count for less. */
function fold(s: Sums, chips: number): Float64Array {
    const step = Math.max(s.w, s.h) / (chips * S);
    const gw = Math.floor(s.w / step);
    const gh = Math.floor(s.h / step);
    const A = gridCorners(s.a, s, step, gw, gh);
    const B = gridCorners(s.b, s, step, gw, gh);
    const area = step * step;
    const R = 3;
    const out = new Float64Array(N * N);
    for (let j = 0; j < gh; j++) {
        const j0 = Math.max(0, j - R) * (gw + 1);
        const j1 = Math.min(gh, j + R + 1) * (gw + 1);
        const rows = (j1 - j0) / (gw + 1);
        for (let i = 0; i < gw; i++) {
            const i0 = Math.max(0, i - R);
            const i1 = Math.min(gw, i + R + 1);
            const n = rows * (i1 - i0) * area;
            const mean = (A[j1 + i1] - A[j0 + i1] - A[j1 + i0] + A[j0 + i0]) / n;
            const variance = Math.max(0, (B[j1 + i1] - B[j0 + i1] - B[j1 + i0] + B[j0 + i0]) / n - mean * mean);
            const p = j * (gw + 1) + i;
            const cell = (A[p + gw + 2] - A[p + 1] - A[p + gw + 1] + A[p]) / area;
            out[(j % N) * N + (i % N)] += (cell - mean) / (variance + 9);
        }
    }

    return out;
}

interface Match {
    peak: number;
    code: string | null;
}

/** Slides the sync pattern over the folded tile and decodes the payload at the best position. */
function match(folded: Float64Array): Match {
    // sum of each S x S chip starting at any sample
    const chip = new Float64Array(N * N);
    for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
            for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) chip[y * N + x] += folded[((y + v) % N) * N + ((x + u) % N)];

    const score = new Float64Array(N * N);
    for (let c = 0; c < T * T; c++) {
        if (ROLE[c] >= 0) continue;
        const cy = Math.floor(c / T) * S;
        const cx = (c % T) * S;
        const sign = SIGN[c];
        for (let y = 0; y < N; y++) {
            const row = ((y + cy) % N) * N;
            const wrap = N - cx; // split at the edge of the tile: a modulo per sample would double the time
            for (let x = 0; x < wrap; x++) score[y * N + x] += sign * chip[row + x + cx];
            for (let x = wrap; x < N; x++) score[y * N + x] += sign * chip[row + x - wrap];
        }
    }
    let sum = 0;
    let sq = 0;
    let best = 0;
    for (let i = 0; i < score.length; i++) {
        sum += score[i];
        sq += score[i] * score[i];
        if (score[i] > score[best]) best = i;
    }
    const mean = sum / score.length;
    const peak = (score[best] - mean) / (Math.sqrt(sq / score.length - mean * mean) || 1);
    if (peak < MIN_PEAK) return { peak, code: null };

    const by = Math.floor(best / N);
    const bx = best % N;
    const votes = new Float64Array(BITS);
    for (let c = 0; c < T * T; c++) {
        if (ROLE[c] >= 0) votes[ROLE[c]] += SIGN[c] * chip[((by + Math.floor(c / T) * S) % N) * N + ((bx + (c % T) * S) % N)];
    }

    return { peak, code: bitsToCode(Array.from(votes, (v) => (v > 0 ? 1 : 0))) };
}

function quarterTurn(luma: Float32Array, w: number, h: number): Float32Array {
    const out = new Float32Array(luma.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = luma[y * w + x];

    return out;
}

/**
 * Reads the code from a brightness plane, or null. The quick pass assumes the whole picture is there, in any size and quarter
 * turn; `thorough` also looks for a cropped one, which means trying a few hundred scales.
 */
export async function readLuma(luma: Float32Array, w: number, h: number, thorough = false): Promise<string | null> {
    if (Math.min(w, h) < N) return null;
    const upright = sums(luma, w, h);
    for (let turn = 0, y = luma, a = w, b = h; turn < 4; turn++) {
        const { code } = match(fold(turn ? sums(y, a, b) : upright, ACROSS));
        if (code) return code;
        y = quarterTurn(y, a, b);
        [a, b] = [b, a];
    }
    if (!thorough) return null;
    for (let chips = ACROSS, i = 1; chips >= ACROSS / 2; chips *= 0.997, i++) {
        if (i % 8 === 0) await new Promise((r) => setTimeout(r)); // takes seconds; keeps the page responsive
        const { code } = match(fold(upright, chips));
        if (code) return code;
    }

    return null;
}

const LONG = 1024;

/** Reads the code from any picture or rendered page. */
export async function readPixels(source: ImageBitmap | HTMLCanvasElement, thorough = false): Promise<string | null> {
    const k = Math.min(1, LONG / Math.max(source.width, source.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(source.width * k));
    c.height = Math.max(1, Math.round(source.height * k));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, c.width, c.height);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const luma = new Float32Array(c.width * c.height);
    for (let i = 0; i < luma.length; i++) luma[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];

    return readLuma(luma, c.width, c.height, thorough);
}

/** What a chain of chat apps and "make it smaller" tools does: [longest side, JPEG quality], one after the other. */
const ROUNDS = [
    [1600, 0.7],
    [1280, 0.6],
    [1000, 0.5],
    [900, 0.5],
    [760, 0.4],
];

async function survivesCompression(source: HTMLCanvasElement, code: string): Promise<boolean> {
    let cur: ImageBitmap | HTMLCanvasElement = source;
    for (const [side, quality] of ROUNDS) {
        const k = Math.min(1, side / Math.max(cur.width, cur.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(cur.width * k));
        c.height = Math.max(1, Math.round(cur.height * k));
        c.getContext('2d')!.drawImage(cur, 0, 0, c.width, c.height);
        cur = await createImageBitmap(await canvasBlob(c, 'image/jpeg', quality));
    }

    return (await readPixels(cur)) === code;
}

export interface Marked {
    strength: number;
    /** False when even the strongest mark was lost in the compression test. */
    durable: boolean;
}

/**
 * Hides the code in a canvas with the faintest mark that can still be read after five rounds of shrinking and recompressing.
 * `known` skips the test and uses that strength, for the later pages of a long document.
 */
export async function embedDurable(canvas: HTMLCanvasElement, code: string, known?: Marked): Promise<Marked> {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const mark = (strength: number) => {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        embedPixels(data, code, strength);

        return data;
    };
    if (known) {
        ctx.putImageData(mark(known.strength), 0, 0);

        return known;
    }
    const clean = document.createElement('canvas');
    clean.width = canvas.width;
    clean.height = canvas.height;
    clean.getContext('2d')!.drawImage(canvas, 0, 0);
    for (const strength of STRENGTHS) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(clean, 0, 0);
        ctx.putImageData(mark(strength), 0, 0);
        if (await survivesCompression(canvas, code)) return { strength, durable: true };
    }

    return { strength: STRENGTHS[STRENGTHS.length - 1], durable: false };
}

const TESTED_PAGES = 5; // testing every page of a long document would take minutes; any one page is enough to read the code

/** Marks page after page: the first few are tested, the rest reuse the strongest mark those needed. */
export function pageMarker(code: string) {
    let tested = 0;
    let known: Marked | null = null;

    return {
        async mark(canvas: HTMLCanvasElement): Promise<Marked> {
            if (tested >= TESTED_PAGES) return embedDurable(canvas, code, known ?? { strength: STRENGTHS[2], durable: false });
            tested++;
            const m = await embedDurable(canvas, code);
            if (m.durable && m.strength > (known?.strength ?? 0)) known = m;

            return m;
        },
        /** True once any page passed the compression test. */
        durable: () => known !== null,
    };
}

/**
 * The same pattern as a see-through PNG to lay over a PDF page, which keeps the page's text selectable. Black and white chips
 * at a low opacity shift the page by as much as `embedPixels` does.
 */
export async function overlayPng(pageW: number, pageH: number, code: string, strength: number): Promise<Uint8Array> {
    const k = (ACROSS * 4) / Math.max(pageW, pageH);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(pageW * k));
    c.height = Math.max(1, Math.round(pageH * k));
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(c.width, c.height);
    const tile = tileFor(code);
    const long = Math.max(c.width, c.height);
    const cx = chipsAlong(c.width, long);
    const cy = chipsAlong(c.height, long);
    for (let y = 0, p = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++, p += 4) {
            img.data.fill(tile[cy[y] * T + cx[x]] > 0 ? 255 : 0, p, p + 3);
            img.data[p + 3] = Math.round(strength * 2);
        }
    ctx.putImageData(img, 0, 0);

    return new Uint8Array(await (await canvasBlob(c, 'image/png')).arrayBuffer());
}
