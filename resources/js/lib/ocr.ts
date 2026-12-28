import type { Worker } from 'tesseract.js';
import corePath from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import type { Rect } from './redact-text';

export type OcrLang = 'ind' | 'eng';

/** Everything is served from this site; the library's default CDN is blocked by the CSP. */
export async function createOcr(langs: OcrLang[], onProgress: (fraction: number) => void): Promise<Worker> {
    const { createWorker } = await import('tesseract.js');

    return new Promise((resolve, reject) => {
        createWorker(langs, 1, {
            // resolved here because the worker would resolve a relative path against its own location
            workerPath: new URL(workerPath, location.href).href,
            corePath: new URL(corePath, location.href).href,
            // public/ocr: tesseract.js cannot take hashed file names (data from @tesseract.js-data, 4.0.0_best_int)
            langPath: `${location.origin}/ocr`,
            // a blob worker inherits the page's CSP, which forbids WebAssembly; one loaded by URL does not
            workerBlobURL: false,
            logger: (m) => m.status === 'recognizing text' && onProgress(m.progress),
            // without this a failed start leaves the promise pending forever
            errorHandler: (e) => {
                console.error(e);
                reject(new Error('The text reader could not start. Check your connection and try again.'));
            },
        }).then(resolve, () => reject(new Error('The text reader could not start in this browser.')));
    });
}

/** One line of text and where it stands, as fractions of the page. */
export interface OcrLine extends Rect {
    text: string;
}

/** Reads a page, or only `area` of it, line by line. */
export async function readLines(ocr: Worker, canvas: HTMLCanvasElement, area?: Rect): Promise<OcrLine[]> {
    const { width: W, height: H } = canvas;
    const left = Math.floor((area?.x ?? 0) * W);
    const top = Math.floor((area?.y ?? 0) * H);
    const rectangle = area && {
        left,
        top,
        width: Math.max(1, Math.min(W - left, Math.ceil(area.w * W))),
        height: Math.max(1, Math.min(H - top, Math.ceil(area.h * H))),
    };
    const { data } = await ocr.recognize(canvas, { rectangle }, { text: false, blocks: true });

    return (data.blocks ?? [])
        .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
        .map(({ text, bbox: b }) => ({ text: text.trim(), x: b.x0 / W, y: b.y0 / H, w: (b.x1 - b.x0) / W, h: (b.y1 - b.y0) / H }))
        .filter((l) => l.text);
}
