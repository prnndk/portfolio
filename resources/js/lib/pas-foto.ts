/** All sizes in millimetres. */
export const PHOTO_SIZES = {
    '2x3': { w: 20, h: 30 },
    '3x4': { w: 30, h: 40 },
    '4x6': { w: 40, h: 60 },
} as const;
export type PhotoSize = keyof typeof PHOTO_SIZES;

export const PAPERS = {
    '4R': { w: 102, h: 152 },
    A4: { w: 210, h: 297 },
} as const;
export type Paper = keyof typeof PAPERS;

const MARGIN = 5;
const GAP = 2;

/** Part of the source picture to use, in source pixels. `cx`/`cy` (0-1) slide the frame over the room that is left. */
export function cropRect(srcW: number, srcH: number, ratio: number, zoom: number, cx: number, cy: number) {
    const w = Math.min(srcW, srcH * ratio) / zoom;
    const h = w / ratio;

    return { x: (srcW - w) * cx, y: (srcH - h) * cy, w, h };
}

/** Fills the paper with as many photos as fit, turning the paper when that holds more. Positions are from the top left. */
export function sheetLayout(paper: Paper, photo: PhotoSize) {
    const { w, h } = PHOTO_SIZES[photo];
    const plan = (pw: number, ph: number) => {
        const cols = Math.floor((pw - 2 * MARGIN + GAP) / (w + GAP));
        const rows = Math.floor((ph - 2 * MARGIN + GAP) / (h + GAP));
        const x0 = (pw - cols * w - (cols - 1) * GAP) / 2;
        const y0 = (ph - rows * h - (rows - 1) * GAP) / 2;
        const spots = Array.from({ length: cols * rows }, (_, i) => ({
            x: x0 + (i % cols) * (w + GAP),
            y: y0 + Math.floor(i / cols) * (h + GAP),
        }));

        return { pw, ph, w, h, spots };
    };
    const upright = plan(PAPERS[paper].w, PAPERS[paper].h);
    const turned = plan(PAPERS[paper].h, PAPERS[paper].w);

    return turned.spots.length > upright.spots.length ? turned : upright;
}
