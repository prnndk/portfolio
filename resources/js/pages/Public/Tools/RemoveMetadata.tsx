import { ToolShell } from '@/components/doc-trace/tool-shell';
import { ImageBatch } from '@/components/image-batch';
import { IMAGE_ACCEPT, baseName, heicToJpeg, isHeic } from '@/lib/image-io';
import { stripMetadata } from '@/lib/strip-metadata';
import { MapPinOff } from 'lucide-react';

export default function RemoveMetadata() {
    return (
        <ToolShell
            title="Remove Photo Metadata"
            subtitle="Strip GPS, camera and date details • 100% private"
            seoTitle="Remove EXIF & GPS Location from Photos – Free, No Upload"
            description="Delete GPS location, camera model, dates and other hidden data from JPG, PNG, WebP and HEIC photos in your browser, without losing picture quality."
            url="/tools/remove-photo-metadata"
            icon={MapPinOff}
        >
            <ImageBatch
                accept={IMAGE_ACCEPT}
                formats="JPG, PNG, WebP or HEIC"
                action="Remove metadata"
                doneLabel="Cleaned"
                current="/tools/remove-photo-metadata"
                run={async (file) => {
                    if (isHeic(file)) {
                        const jpg = await heicToJpeg(file).catch(() => {
                            throw new Error('This file is not a readable HEIC photo.');
                        });

                        return {
                            file: new File([jpg], `${baseName(file)}_clean.jpg`, { type: 'image/jpeg' }),
                            note: 'Converted to JPG without metadata',
                        };
                    }
                    const r = stripMetadata(new Uint8Array(await file.arrayBuffer()));
                    if (!r) throw new Error('This picture format is not supported.');
                    const ext = file.name.match(/\.[^.]+$/)?.[0] ?? '';

                    return {
                        file: new File([r.bytes as BlobPart], `${baseName(file)}_clean${ext}`, { type: file.type }),
                        note: r.found.length ? `Removed: ${r.found.join(', ')}` : 'No metadata found',
                    };
                }}
            />
            <p className="mt-6 text-sm text-muted-foreground">
                JPG, PNG and WebP keep every pixel as it was. This does not hide what is visible in the picture itself: use Redact for that.
            </p>
        </ToolShell>
    );
}
