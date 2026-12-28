import type { PDFPage } from 'pdf-lib';

/** Maps the visible, upright page (origin bottom-left) onto the page's real user space, whatever its rotation and crop box. */
export function geometry(page: PDFPage) {
    const { x: x0, y: y0, width: w, height: h } = page.getCropBox();
    const R = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const swap = R === 90 || R === 270;
    const map = (vx: number, vy: number): [number, number] => {
        switch (R) {
            case 90:
                return [x0 + (w - vy), y0 + vx];
            case 180:
                return [x0 + w - vx, y0 + h - vy];
            case 270:
                return [x0 + vy, y0 + h - vx];
            default:
                return [x0 + vx, y0 + vy];
        }
    };

    return { VW: swap ? h : w, VH: swap ? w : h, R, map };
}
