export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Square part of the picture shown to the model for one hole: the hole plus as much again around it, inside the picture. */
export function contextOf(hole: Box, width: number, height: number): Box {
    const side = Math.max(512, Math.round(Math.max(hole.w, hole.h) * 2));
    const w = Math.min(side, width);
    const h = Math.min(side, height);
    const place = (start: number, size: number, part: number, full: number) =>
        Math.min(full - part, Math.max(0, Math.round(start + size / 2 - part / 2)));

    return { x: place(hole.x, hole.w, w, width), y: place(hole.y, hole.h, h, height), w, h };
}

/** Joins marks that touch, so one object marked with many strokes is filled in one go and far marks keep full detail. */
export function groupBoxes(boxes: Box[]): Box[] {
    const out: Box[] = [];
    for (let box of boxes) {
        for (let i = 0; i < out.length; i++) {
            if (!overlaps(out[i], box)) continue;
            const [o] = out.splice(i, 1);
            const x = Math.min(o.x, box.x);
            const y = Math.min(o.y, box.y);
            box = { x, y, w: Math.max(o.x + o.w, box.x + box.w) - x, h: Math.max(o.y + o.h, box.y + box.h) - y };
            i = -1; // the larger box may now touch one that was checked before
        }
        out.push(box);
    }

    return out;
}

export const TILE = 192;
export const PAD = 16;

/** Copies one tile plus its border as planar RGB 0..1; outside the picture the nearest edge pixel repeats. */
export function readTile(rgba: Uint8ClampedArray, width: number, height: number, tx: number, ty: number): Float32Array<ArrayBuffer> {
    const n = TILE + 2 * PAD;
    const out = new Float32Array(3 * n * n);
    for (let y = 0; y < n; y++) {
        const sy = Math.min(height - 1, Math.max(0, ty + y - PAD));
        for (let x = 0; x < n; x++) {
            const s = (sy * width + Math.min(width - 1, Math.max(0, tx + x - PAD))) * 4;
            const d = y * n + x;
            out[d] = rgba[s] / 255;
            out[d + n * n] = rgba[s + 1] / 255;
            out[d + 2 * n * n] = rgba[s + 2] / 255;
        }
    }

    return out;
}

/** Cuts the border off a 4x tile and averages it down to `scale`; averaging whole blocks leaves no seams between tiles. */
export function writeTile(out: Float32Array, scale: 1 | 2 | 4): Uint8ClampedArray<ArrayBuffer> {
    const n = (TILE + 2 * PAD) * 4;
    const size = TILE * scale;
    const k = 4 / scale;
    const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            for (let c = 0; c < 3; c++) {
                let sum = 0;
                for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += out[c * n * n + (PAD * 4 + y * k + j) * n + PAD * 4 + x * k + i];
                rgba[(y * size + x) * 4 + c] = (sum / (k * k)) * 255;
            }
        }
    }

    return rgba;
}
