import { extractImageData } from './dct-watermark';
import { phashFromCanvas, sha256Hex } from './hash';
import { readTraceMeta } from './image-meta';
import { type PdfjsDoc, openPdf, pageSize, pageText, renderPage } from './pdf-render';
import { TRACE_MARK } from './pdf-watermark';
import { readPixels } from './robust-watermark';

export interface Extracted {
    sha256: string;
    kind: 'pdf' | 'image';
    code: string | null;
    pageCodes: string[];
    phashes: string[];
    /** Pages without this document's pixel watermark although others have it: replaced, added or too damaged to read. */
    unmarkedPages: number[];
    /** Which hidden or visible layers were found, for display. */
    layers: string[];
}

export const PIXEL_LAYER = 'Invisible pixel watermark';
/** Pages searched for the pixel watermark, about 0.1 s each. Each one carries the whole code. */
const PIXEL_PAGES = 50;

const MAX_PAGES = 300;
const HIDDEN = new RegExp(`${TRACE_MARK}:([A-Z2-7]{10}):([A-Z2-7]{8})`, 'g');
const VISIBLE = /\b([A-Z2-7]{10})-([A-Z2-7]{8})\b/g;

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** Reads every trace layer out of a file in the browser. Only the hashes and codes found here are sent to the server. */
export async function extractFromFile(file: File, onProgress?: (done: number, total: number) => void): Promise<Extracted> {
    const buf = await file.arrayBuffer();
    const sha256 = await sha256Hex(buf);
    return isPdf(file) ? extractPdf(buf, sha256, onProgress) : extractImage(buf, file.type, sha256);
}

async function extractPdf(buf: ArrayBuffer, sha256: string, onProgress?: (d: number, t: number) => void): Promise<Extracted> {
    const doc = await openPdf(buf);
    const total = Math.min(doc.numPages, MAX_PAGES);
    const layers: string[] = [];
    const pageCodes: { code: string; page: string }[] = [];
    const marks: (string | null)[] = [];
    let code: string | null = null;

    const meta = await doc.getMetadata().catch(() => null);
    // pdf.js hands custom Info keys back as a Map (older versions used a plain object)
    const custom = (meta?.info as { Custom?: Map<string, unknown> | Record<string, unknown> } | undefined)?.Custom;
    const metaCode = custom instanceof Map ? custom.get('GadingTrace') : custom?.GadingTrace;
    if (typeof metaCode === 'string' && /^[A-Z2-7]{10}$/.test(metaCode)) {
        code = metaCode;
        layers.push('PDF metadata');
    }

    const phashes: string[] = [];
    let hiddenText = false;
    let visibleText = false;
    for (let n = 1; n <= total; n++) {
        const text = await pageText(doc, n);
        for (const m of text.matchAll(HIDDEN)) {
            code ??= m[1];
            pageCodes.push({ code: m[1], page: m[2] });
            hiddenText = true;
        }
        for (const m of text.matchAll(VISIBLE)) {
            code ??= m[1];
            pageCodes.push({ code: m[1], page: m[2] });
            visibleText = true;
        }
        phashes.push(phashFromCanvas(await renderPage(doc, n, 0.3)));
        if (n <= PIXEL_PAGES) marks.push(await readPixels(await pageImage(doc, n)));
        onProgress?.(n, total);
    }
    if (hiddenText) layers.push('Invisible text layer');
    if (visibleText) layers.push('Visible page ID');

    let pixels = marks.find(Boolean) ?? null;
    const unmarkedPages = pixels ? marks.flatMap((m, i) => (m === pixels ? [] : [i + 1])) : [];
    // nothing at all: the first page may be a cropped copy, which takes a slower search
    if (!pixels && !code) pixels = await readPixels(await pageImage(doc, 1), true);
    if (pixels) {
        layers.push(PIXEL_LAYER);
        code = pixels; // text and metadata are easy to copy in from another document, the pixels are not
    }
    const own = pageCodes.filter((p) => !pixels || p.code === pixels).map((p) => p.page);

    return { sha256, kind: 'pdf', code, pageCodes: [...new Set(own)], phashes, unmarkedPages, layers };
}

async function pageImage(doc: PdfjsDoc, n: number) {
    const { w, h } = await pageSize(doc, n);

    return renderPage(doc, n, 1200 / Math.max(w, h));
}

async function extractImage(buf: ArrayBuffer, type: string, sha256: string): Promise<Extracted> {
    const layers: string[] = [];
    let code = readTraceMeta(new Uint8Array(buf));
    if (code) layers.push('File metadata');

    const bmp = await createImageBitmap(new Blob([buf], { type }));
    const phash = phashFromCanvas(bmp);
    let pixels = await readPixels(bmp);
    // files issued before the current watermark: that one needs the original pixel grid, so decode at full size
    if (!pixels && bmp.width * bmp.height <= 24_000_000) {
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        pixels = extractImageData(ctx.getImageData(0, 0, c.width, c.height));
    }
    if (!pixels && !code) pixels = await readPixels(bmp, true);
    if (pixels) {
        layers.push(PIXEL_LAYER);
        code = pixels; // metadata is easy to copy in from another picture, the pixels are not
    }

    return { sha256, kind: 'image', code, pageCodes: [], phashes: [phash], unmarkedPages: [], layers };
}
