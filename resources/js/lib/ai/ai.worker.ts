import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import * as ort from 'onnxruntime-web/webgpu';
import lamaUrl from '../../../models/lama.onnx?url';
import realesrUrl from '../../../models/realesr.onnx?url';
import { type Box, PAD, TILE, contextOf, groupBoxes, readTile, writeTile } from './regions';

export type AiJob =
    | { task: 'enhance'; image: ImageBitmap; scale: 1 | 2 | 4; type: string }
    /** `mask` is as large as the picture; every pixel that is not fully transparent is filled in. */
    | { task: 'heal'; image: ImageBitmap; mask: ImageBitmap; marks: Box[] };

export type AiResult = { blob: Blob; width: number; height: number } | { patches: { x: number; y: number; image: ImageBitmap }[] };

const send = (message: unknown, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
// threads need cross-origin isolation, which the site does not use
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

let gpu: boolean | null = null;
let loaded: { url: string; model: ArrayBuffer; session: ort.InferenceSession } | null = null;

async function download(url: string): Promise<ArrayBuffer> {
    const res = await fetch(new URL(url, self.location.href));
    if (!res.ok || !res.body) throw new Error('The AI model could not be downloaded. Check your connection and try again.');
    const total = Number(res.headers.get('content-length'));
    const parts: BlobPart[] = [];
    let got = 0;
    const reader = res.body.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
        parts.push(r.value);
        got += r.value.length;
        // a compressed answer reports its packed size, so the fraction can pass 1
        send({ progress: total ? Math.min(1, got / total) : 0, label: 'Downloading the AI model (only once)' });
    }

    return new Blob(parts).arrayBuffer();
}

const open = (model: ArrayBuffer) =>
    ort.InferenceSession.create(model, {
        executionProviders: [gpu ? 'webgpu' : 'wasm'],
        // needed by lama.onnx: unpacks its small weights once at the start instead of on every run
        extra: { session: { disable_quant_qdq: '1' } },
    });

/** A "fallback adapter" is a graphics card imitated by the processor, which is far slower than WebAssembly. */
async function hasGpu() {
    const { gpu: api } = navigator as { gpu?: { requestAdapter(): Promise<{ info?: { isFallbackAdapter?: boolean } } | null> } };
    const adapter = await api?.requestAdapter().catch(() => null);

    return !!adapter && !adapter.info?.isFallbackAdapter;
}

async function session(url: string) {
    gpu ??= await hasGpu();
    if (loaded?.url === url) return loaded;
    const model = await download(url);
    send({ progress: 0, label: 'Starting the AI model' });
    try {
        loaded = { url, model, session: await open(model) };
    } catch (e) {
        if (!gpu) throw e;
        console.warn('WebGPU failed, using WebAssembly', e);
        gpu = false;
        loaded = { url, model, session: await open(model) };
    }

    return loaded;
}

async function infer(url: string, feeds: Record<string, ort.Tensor>): Promise<Float32Array> {
    const s = await session(url);
    const once = async () => {
        const { output } = await s.session.run(feeds);
        const data = (await output.getData()) as Float32Array;
        output.dispose();

        return data;
    };
    try {
        return await once();
    } catch (e) {
        if (!gpu) throw e;
        // a graphics driver may accept the model and still fail while running it
        console.warn('WebGPU failed, using WebAssembly', e);
        gpu = false;
        s.session = await open(s.model);

        return once();
    }
}

function canvas(width: number, height: number) {
    const c = new OffscreenCanvas(width, height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('This picture is too large for this device.');
    ctx.imageSmoothingQuality = 'high';

    return [c, ctx] as const;
}

async function enhance({ image, scale, type }: Extract<AiJob, { task: 'enhance' }>): Promise<AiResult> {
    const { width, height } = image;
    const [, src] = canvas(width, height);
    src.drawImage(image, 0, 0);
    const { data } = src.getImageData(0, 0, width, height);
    const [out, ctx] = canvas(width * scale, height * scale);
    const n = TILE + 2 * PAD;
    const total = Math.ceil(width / TILE) * Math.ceil(height / TILE);
    let done = 0;
    for (let y = 0; y < height; y += TILE) {
        for (let x = 0; x < width; x += TILE) {
            const input = new ort.Tensor('float32', readTile(data, width, height, x, y), [1, 3, n, n]);
            const tile = writeTile(await infer(realesrUrl, { image: input }), scale);
            ctx.putImageData(new ImageData(tile, TILE * scale, TILE * scale), x * scale, y * scale);
            send({ progress: ++done / total, label: 'Enhancing' });
        }
    }
    // the model knows no transparency, so it comes back from the original
    if (type !== 'image/jpeg') {
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(image, 0, 0, out.width, out.height);
    }
    const blob = await out.convertToBlob({ type, quality: 0.95 });

    return { blob, width: out.width, height: out.height };
}

const LAMA = 512;

async function heal({ image, mask, marks }: Extract<AiJob, { task: 'heal' }>): Promise<AiResult> {
    const groups = groupBoxes(marks);
    const [work, ctx] = canvas(image.width, image.height);
    ctx.drawImage(image, 0, 0);
    const patches: Extract<AiResult, { patches: unknown }>['patches'] = [];
    for (const [i, hole] of groups.entries()) {
        const area = contextOf(hole, image.width, image.height);
        const pixels = (source: CanvasImageSource) => {
            const [, c] = canvas(LAMA, LAMA);
            c.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, LAMA, LAMA);

            return c.getImageData(0, 0, LAMA, LAMA).data;
        };
        const rgba = pixels(work);
        const marked = pixels(mask);
        const size = LAMA * LAMA;
        const rgb = new Float32Array(3 * size);
        const holes = new Float32Array(size);
        for (let p = 0; p < size; p++) {
            for (let c = 0; c < 3; c++) rgb[c * size + p] = rgba[p * 4 + c] / 255;
            // soft edges count too, or the colours of the removed object leak back in
            holes[p] = marked[p * 4 + 3] > 0 ? 1 : 0;
        }
        const filled = await infer(lamaUrl, {
            image: new ort.Tensor('float32', rgb, [1, 3, LAMA, LAMA]),
            mask: new ort.Tensor('float32', holes, [1, 1, LAMA, LAMA]),
        });
        const result = new ImageData(LAMA, LAMA);
        for (let p = 0; p < size; p++) {
            for (let c = 0; c < 3; c++) result.data[p * 4 + c] = filled[c * size + p];
            result.data[p * 4 + 3] = 255;
        }
        const [small, sctx] = canvas(LAMA, LAMA);
        sctx.putImageData(result, 0, 0);
        // only the marked pixels are replaced; the rest of the picture stays exactly as it was
        const [patch, pctx] = canvas(area.w, area.h);
        pctx.drawImage(small, 0, 0, area.w, area.h);
        pctx.globalCompositeOperation = 'destination-in';
        pctx.drawImage(mask, -area.x, -area.y);
        ctx.drawImage(patch, area.x, area.y);
        patches.push({ x: area.x, y: area.y, image: patch.transferToImageBitmap() });
        send({ progress: (i + 1) / groups.length, label: 'Healing' });
    }

    return { patches };
}

self.onmessage = async ({ data }: MessageEvent<AiJob>) => {
    try {
        const done = data.task === 'enhance' ? await enhance(data) : await heal(data);
        send({ done }, 'patches' in done ? done.patches.map((p) => p.image) : []);
    } catch (e) {
        console.error(e);
        send({ error: (e as Error)?.message || 'The picture could not be processed.' });
    }
};
