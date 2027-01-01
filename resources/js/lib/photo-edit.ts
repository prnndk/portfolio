export interface Crop {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface TextItem {
    id: string;
    text: string;
    /** Centre, as fractions of the finished picture. */
    x: number;
    y: number;
    /** Height of a line in percent of the picture's height. */
    size: number;
    color: string;
}

export interface Edits {
    turns: 0 | 1 | 2 | 3;
    flip: boolean;
    /** Part that is kept, as fractions of the turned picture. */
    crop: Crop;
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
    /** Width of the saved picture; null keeps every pixel. */
    width: number | null;
    texts: TextItem[];
}

export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };
export const NO_EDITS: Edits = { turns: 0, flip: false, crop: FULL, brightness: 0, contrast: 0, saturation: 0, warmth: 0, width: null, texts: [] };

/** A quarter turn to the right; the kept part turns along. */
export const turnRight = (e: Edits): Edits => ({
    ...e,
    turns: ((e.turns + 1) % 4) as Edits['turns'],
    crop: { x: 1 - e.crop.y - e.crop.h, y: e.crop.x, w: e.crop.h, h: e.crop.w },
});

/** Mirrors what is seen on screen, whichever way the picture is turned. */
export const mirror = (e: Edits): Edits => ({
    ...e,
    flip: !e.flip,
    // the mirror is applied before the turn, so a sideways picture needs half a turn more
    turns: (e.turns % 2 ? (e.turns + 2) % 4 : e.turns) as Edits['turns'],
    crop: { ...e.crop, x: 1 - e.crop.x - e.crop.w },
});

/** Finds the part of the untouched photo that lies under `crop`, which was drawn on the turned and flipped photo. */
export function cropOnSource(crop: Crop, quarterTurns: number, flipX: boolean, flipY: boolean): Crop {
    let c = crop;
    for (let i = 0; i < quarterTurns; i++) c = { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w };

    return { ...c, x: flipX ? 1 - c.x - c.w : c.x, y: flipY ? 1 - c.y - c.h : c.y };
}

const MIN = 0.02;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Largest centred part with the given shape. `aspect` is width / height of the picture. */
export function cropTo(ratio: number, aspect: number): Crop {
    const w = Math.min(1, ratio / aspect);
    const h = Math.min(1, aspect / ratio);

    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/** Moves one corner (-1 or 1 per axis) by a distance; the opposite corner stays put, and so does the shape if `ratio` is set. */
export function dragCorner(c: Crop, sx: -1 | 1, sy: -1 | 1, dx: number, dy: number, ratio: number | null, aspect: number): Crop {
    const fx = sx < 0 ? c.x + c.w : c.x;
    const fy = sy < 0 ? c.y + c.h : c.y;
    const roomX = sx < 0 ? fx : 1 - fx;
    const roomY = sy < 0 ? fy : 1 - fy;
    let w = clamp(c.w + sx * dx, MIN, roomX);
    let h = clamp(c.h + sy * dy, MIN, roomY);
    if (ratio) {
        const k = ratio / aspect; // w / h in fractions
        w = Math.min(Math.max(w, h * k), roomX, roomY * k);
        h = w / k;
    }

    return { x: sx < 0 ? fx - w : fx, y: sy < 0 ? fy - h : fy, w, h };
}

export const moveCrop = (c: Crop, dx: number, dy: number): Crop => ({ ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) });

/** Sliders go from -100 to 100. Done by hand because Safari has no `ctx.filter`. */
export function adjustPixels(d: Uint8ClampedArray, { brightness, contrast, saturation, warmth }: Edits): void {
    if (!brightness && !contrast && !saturation && !warmth) return;
    const add = brightness * 1.28;
    // steeper towards the top, so +100 is strong and -100 is flat grey
    const k = contrast < 0 ? 1 + contrast / 100 : 1 + (contrast / 100) * 2;
    const s = 1 + saturation / 100;
    const lut = Float32Array.from({ length: 256 }, (_, v) => (v - 128) * k + 128 + add);
    const warm = warmth * 0.4;
    for (let i = 0; i < d.length; i += 4) {
        const r = lut[d[i]] + warm;
        const g = lut[d[i + 1]];
        const b = lut[d[i + 2]] - warm;
        const grey = 0.299 * r + 0.587 * g + 0.114 * b;
        d[i] = grey + (r - grey) * s;
        d[i + 1] = grey + (g - grey) * s;
        d[i + 2] = grey + (b - grey) * s;
    }
}

/** Size of the finished picture. */
export function outputSize(e: Edits, width: number, height: number) {
    const [w, h] = e.turns % 2 ? [height, width] : [width, height];
    const cw = Math.max(1, Math.round(w * e.crop.w));
    const ch = Math.max(1, Math.round(h * e.crop.h));

    return e.width ? { width: e.width, height: Math.max(1, Math.round((e.width * ch) / cw)) } : { width: cw, height: ch };
}

/** Draws the edited picture. `limit` caps the longest side, for a quick preview. */
export function renderEdits(source: ImageBitmap, e: Edits, limit = Infinity): HTMLCanvasElement {
    const full = outputSize(e, source.width, source.height);
    const k = Math.min(1, limit / Math.max(full.width, full.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(full.width * k));
    canvas.height = Math.max(1, Math.round(full.height * k));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('This picture is too large for this device.');
    ctx.imageSmoothingQuality = 'high';
    // the whole turned picture at a size where the kept part fills the canvas
    const W = canvas.width / e.crop.w;
    const H = canvas.height / e.crop.h;
    ctx.save();
    ctx.translate(W / 2 - e.crop.x * W, H / 2 - e.crop.y * H);
    ctx.rotate((e.turns * Math.PI) / 2);
    if (e.flip) ctx.scale(-1, 1);
    const [w, h] = e.turns % 2 ? [H, W] : [W, H];
    ctx.drawImage(source, -w / 2, -h / 2, w, h);
    ctx.restore();

    if (e.brightness || e.contrast || e.saturation || e.warmth) {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        adjustPixels(data.data, e);
        ctx.putImageData(data, 0, 0);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of e.texts) {
        ctx.font = `700 ${(t.size / 100) * canvas.height}px Inter, sans-serif`;
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x * canvas.width, t.y * canvas.height);
    }

    return canvas;
}
