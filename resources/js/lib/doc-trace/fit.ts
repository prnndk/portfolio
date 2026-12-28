import { type CompressionLevel, compressPdf } from '@/lib/pdf-utils';

export type Squeeze = 'off' | CompressionLevel;
const ORDER: Squeeze[] = ['off', 'low', 'medium', 'high'];

export interface Fitted {
    bytes: Uint8Array;
    /** Size of the source after compressing it, or null when it was used as is. */
    compressed: number | null;
    level: Squeeze;
    fits: boolean;
}

/**
 * Builds a PDF from `file`. The source can be compressed first (`level`); with a size limit it is compressed harder, step by step,
 * and rebuilt until the finished file fits or the strongest level has been tried. Compressing happens before the watermark because
 * compressing afterwards would redraw the pages and wipe the hidden text layer.
 */
export async function buildToFit(
    file: File,
    level: Squeeze,
    maxBytes: number | null,
    build: (source: File) => Promise<Uint8Array>,
    onStep?: (text: string) => void,
): Promise<Fitted> {
    let idx = ORDER.indexOf(level);
    for (;;) {
        let source = file;
        let compressed: number | null = null;
        if (ORDER[idx] !== 'off') {
            onStep?.(`Compressing (${ORDER[idx]})…`);
            const data = await compressPdf(file, ORDER[idx] as CompressionLevel);
            // an already lean PDF can come out larger; keep the smaller one
            if (data.byteLength < file.size) {
                source = new File([data as BlobPart], file.name, { type: 'application/pdf' });
                compressed = data.byteLength;
            }
        }
        const bytes = await build(source);
        const fits = !maxBytes || bytes.byteLength <= maxBytes;
        if (fits || idx >= ORDER.length - 1) return { bytes, compressed, level: ORDER[idx], fits };
        idx++;
    }
}
