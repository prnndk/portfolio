import { BeforeAfter } from '@/components/before-after';
import { Panel, Segmented } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FileDrop } from '@/components/file-drop';
import { JobProgress } from '@/components/job-progress';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { useWorkerJob } from '@/hooks/use-worker-job';
import type { AiJob, AiResult } from '@/lib/ai/ai.worker';
import aiWorkerUrl from '@/lib/ai/ai.worker?worker&url';
import { IMAGE_ACCEPT, baseName, decodeForEditing, heicToJpeg, isHeic, maxPixels } from '@/lib/image-io';
import { downloadBlob, formatFileSize } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Download, Sparkles } from 'lucide-react';
import { useCallback, useState } from 'react';
import { toast } from 'sonner';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

interface Source {
    file: File;
    /** What the browser can show; HEIC is not in that list. */
    before: Blob;
    width: number;
    height: number;
}

export default function ImageEnhancer() {
    const { run, stop, progress } = useWorkerJob<AiJob, AiResult>(aiWorkerUrl);
    const [source, setSource] = useState<Source | null>(null);
    const [scale, setScale] = useState<'1' | '2' | '4'>('2');
    const [result, setResult] = useState<{ file: File; width: number; height: number } | null>(null);
    const [loading, setLoading] = useState(false);

    const pick = useCallback(async ([file]: File[]) => {
        if (!file) return;
        setLoading(true);
        try {
            const { photo, shrunk } = await decodeForEditing(file);
            const { width, height } = photo;
            photo.close();
            if (shrunk) toast.info(`This photo is very large. It will be worked on at ${width} × ${height}.`);
            setSource({ file, before: isHeic(file) ? await heicToJpeg(file) : file, width, height });
            setScale(width * height * 4 <= maxPixels() ? '2' : '1');
            setResult(null);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, []);
    const trail = useHandoff(pick);

    const start = async () => {
        const { file } = source!;
        const { photo } = await decodeForEditing(file);
        const type = EXTENSIONS[file.type] ? file.type : 'image/jpeg';
        const done = await run({ task: 'enhance', image: photo, scale: Number(scale) as 1 | 2 | 4, type }, [photo]);
        if (!done || !('blob' in done)) return;
        // Safari cannot write WebP and answers with PNG
        const name = `${baseName(file)}_enhanced.${EXTENSIONS[done.blob.type]}`;
        setResult({ file: new File([done.blob], name, { type: done.blob.type }), width: done.width, height: done.height });
    };
    const fits = (s: number) => !!source && source.width * source.height * s * s <= maxPixels();

    return (
        <ToolShell
            title="Image Enhancer"
            subtitle="Sharpen, clean up and enlarge photos • 100% private"
            seoTitle="AI Image Enhancer & Enlarger – Free, No Upload"
            description="Sharpen a photo, remove noise and JPG artifacts, and enlarge it 2x or 4x with AI that runs in your browser. No upload, no sign-up, no watermark."
            url="/tools/image-enhancer"
            icon={Sparkles}
        >
            {!source ? (
                <FileDrop accept={IMAGE_ACCEPT} what="a photo" formats="JPG, PNG, WebP or HEIC" loading={loading} onFiles={pick} />
            ) : (
                <div className="flex flex-col gap-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{source.file.name}</p>
                            <p className="text-xs text-muted-foreground">
                                {source.width} × {source.height}, {formatFileSize(source.file.size)}
                            </p>
                        </div>
                        <Button
                            variant="outline"
                            onClick={() => {
                                stop();
                                setSource(null);
                                setResult(null);
                            }}
                        >
                            Choose another photo
                        </Button>
                    </div>
                    {result && <BeforeAfter before={source.before} after={result.file} />}
                    <fieldset disabled={!!progress} className="contents">
                        <Panel title="Size of the result">
                            <Segmented
                                value={scale}
                                onChange={(v) => {
                                    setScale(v);
                                    setResult(null);
                                }}
                                options={(['1', '2', '4'] as const)
                                    .filter((s) => fits(Number(s)))
                                    .map((s) => ({ value: s, label: s === '1' ? 'Same size' : `${s}x larger` }))}
                            />
                            <p className="text-sm">
                                {source.width * Number(scale)} × {source.height * Number(scale)} pixels
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {!fits(4) && 'Larger sizes are hidden because this photo is already big. '}
                                The AI guesses missing detail, so small faces and text can come out wrong. Do not use it for ID photos or evidence.
                            </p>
                        </Panel>
                    </fieldset>
                    {progress ? (
                        <JobProgress label={progress.label ?? 'Starting'} fraction={progress.fraction} onStop={stop} />
                    ) : result ? (
                        <>
                            <Button size="lg" className="self-start" onClick={() => downloadBlob(result.file, result.file.name)}>
                                <Download className="mr-2 h-5 w-5" />
                                Download {result.width} × {result.height}
                            </Button>
                            <SendTo
                                kind="image"
                                current="/tools/image-enhancer"
                                trail={trail}
                                inputSize={source.file.size}
                                output={{ label: 'Enhanced', size: result.file.size }}
                                getFiles={() => [result.file]}
                            />
                        </>
                    ) : (
                        <div className="flex flex-wrap items-center gap-4">
                            <Button size="lg" onClick={start}>
                                <Sparkles className="mr-2 h-5 w-5" />
                                Enhance photo
                            </Button>
                            <p className="text-sm text-muted-foreground">Seconds on a computer with a graphics card, minutes on older phones.</p>
                        </div>
                    )}
                </div>
            )}
        </ToolShell>
    );
}
