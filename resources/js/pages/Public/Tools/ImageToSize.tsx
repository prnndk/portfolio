import { Field, Panel, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { ImageBatch } from '@/components/image-batch';
import { fitToBytes } from '@/lib/fit-image';
import { IMAGE_ACCEPT, baseName, canvasBlob, decodeImage } from '@/lib/image-io';
import { Target } from 'lucide-react';
import { useState } from 'react';

async function shrink(file: File, maxBytes: number) {
    const bitmap = await decodeImage(file).catch(() => {
        throw new Error('This picture could not be read.');
    });
    try {
        // saving a JPG again only loses quality, and can even make it larger
        if (file.type === 'image/jpeg' && file.size <= maxBytes) return { file, note: 'Already small enough, unchanged' };
        const canvas = document.createElement('canvas');
        const found = await fitToBytes((quality, scale) => {
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const ctx = canvas.getContext('2d')!;
            ctx.fillStyle = '#fff'; // JPG has no transparency
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

            return canvasBlob(canvas, 'image/jpeg', quality);
        }, maxBytes);
        if (!found) throw new Error('This picture cannot be made that small.');
        const w = Math.round(bitmap.width * found.scale);
        const h = Math.round(bitmap.height * found.scale);

        return {
            file: new File([found.out], `${baseName(file)}_${Math.round(maxBytes / 1000)}kb.jpg`, { type: 'image/jpeg' }),
            note: found.scale < 1 ? `Resized to ${w} × ${h}` : `${w} × ${h}`,
        };
    } finally {
        bitmap.close();
    }
}

export default function ImageToSize() {
    const [preset, setPreset] = useState<'100' | '200' | '500' | 'custom'>('200');
    const [custom, setCustom] = useState('300');
    const kb = preset === 'custom' ? Math.max(5, Number(custom) || 0) : Number(preset);

    return (
        <ToolShell
            title="Compress Image to Size"
            subtitle="Get a photo under 100, 200 or 500 KB • 100% private"
            seoTitle="Compress Image to 100KB, 200KB or 500KB – Free, No Upload"
            description="Shrink a photo to an exact maximum size such as 100 KB, 200 KB or 500 KB for job applications and online forms. Runs in your browser, no upload."
            url="/tools/compress-image-to-size"
            icon={Target}
        >
            <ImageBatch
                accept={IMAGE_ACCEPT}
                formats="JPG, PNG, WebP or HEIC"
                action={`Compress to ${kb} KB`}
                doneLabel={`Max ${kb} KB`}
                current="/tools/compress-image-to-size"
                settingsKey={String(kb)}
                // forms count a KB as 1000 or 1024 bytes; 1000 passes both
                run={(file) => shrink(file, kb * 1000)}
            >
                <Panel title="Maximum size">
                    <Segmented
                        value={preset}
                        onChange={setPreset}
                        options={[
                            { value: '100', label: '100 KB' },
                            { value: '200', label: '200 KB' },
                            { value: '500', label: '500 KB' },
                            { value: 'custom', label: 'Custom' },
                        ]}
                    />
                    {preset === 'custom' && (
                        <Field label="Size in KB">
                            <input
                                type="number"
                                min={5}
                                inputMode="numeric"
                                value={custom}
                                onChange={(e) => setCustom(e.target.value)}
                                className={inputCls}
                            />
                        </Field>
                    )}
                    <p className="text-xs text-muted-foreground">
                        The result is a JPG at the best quality that fits. Dimensions shrink only when quality alone is not enough.
                    </p>
                </Panel>
            </ImageBatch>
        </ToolShell>
    );
}
