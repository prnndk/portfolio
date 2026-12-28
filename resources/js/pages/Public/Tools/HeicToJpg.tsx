import { Field, Panel, Segmented } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { ImageBatch } from '@/components/image-batch';
import { baseName, heicToJpeg } from '@/lib/image-io';
import { FileImage } from 'lucide-react';
import { useState } from 'react';

export default function HeicToJpg() {
    const [quality, setQuality] = useState<'0.95' | '0.85' | '0.7'>('0.85');

    return (
        <ToolShell
            title="HEIC to JPG"
            subtitle="Convert iPhone photos • 100% private"
            seoTitle="HEIC to JPG Converter – Free, No Upload"
            description="Convert iPhone HEIC and HEIF photos to JPG in your browser, many at once. No upload, no sign-up, no watermark."
            url="/tools/heic-to-jpg"
            icon={FileImage}
        >
            <ImageBatch
                accept={{ 'image/heic': ['.heic'], 'image/heif': ['.heif'] }}
                formats="HEIC or HEIF"
                action="Convert to JPG"
                doneLabel="JPG"
                current="/tools/heic-to-jpg"
                settingsKey={quality}
                run={async (file) => {
                    try {
                        return { file: new File([await heicToJpeg(file, Number(quality))], `${baseName(file)}.jpg`, { type: 'image/jpeg' }) };
                    } catch (e) {
                        // the decoder rejects with a plain object, not an Error
                        console.error(e);
                        throw new Error('This file is not a readable HEIC photo.');
                    }
                }}
            >
                <Panel title="Quality">
                    <Field label="JPG quality" hint="JPG files are often larger than HEIC. Location and camera details are not carried over.">
                        <Segmented
                            value={quality}
                            onChange={setQuality}
                            options={[
                                { value: '0.95', label: 'Best' },
                                { value: '0.85', label: 'Balanced' },
                                { value: '0.7', label: 'Small' },
                            ]}
                        />
                    </Field>
                </Panel>
            </ImageBatch>
        </ToolShell>
    );
}
