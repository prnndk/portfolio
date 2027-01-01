import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { useObjectUrl } from '@/hooks/use-object-url';
import { useWorkerJob } from '@/hooks/use-worker-job';
import type { MediaInfo, MediaJob, MediaResult } from '@/lib/media/media.worker';
import mediaWorkerUrl from '@/lib/media/media.worker?worker&url';
import { downloadBlob } from '@/lib/pdf-utils';
import { type Stage, useHandoff } from '@/lib/tool-handoff';
import { Download } from 'lucide-react';
import { useCallback, useState } from 'react';

export const MEDIA_ACCEPT = {
    'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.ts'],
    'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'],
};

/** What the converter and the cutter share: one file, what is known about it, and the finished result. */
export function useMediaTool() {
    const { run, stop, progress } = useWorkerJob<MediaJob, MediaResult>(mediaWorkerUrl);
    const [file, setFile] = useState<File | null>(null);
    const [info, setInfo] = useState<MediaInfo | null>(null);
    const [result, setResult] = useState<File | null>(null);
    const [loading, setLoading] = useState(false);

    const pick = useCallback(
        async ([next]: File[]) => {
            if (!next) return;
            setLoading(true);
            const found = (await run({ task: 'probe', file: next })) as MediaInfo | null;
            setLoading(false);
            if (!found) return;
            setResult(null);
            setInfo(found);
            setFile(next);
        },
        [run],
    );
    const trail = useHandoff(pick);

    const convert = async (job: Omit<Extract<MediaJob, { task: 'convert' }>, 'task' | 'file'>, suffix: string) => {
        setResult(null);
        const done = (await run({ task: 'convert', file: file!, ...job })) as { blob: Blob } | null;
        if (done) setResult(new File([done.blob], `${file!.name.replace(/\.[^.]+$/, '')}${suffix}.${job.to}`, { type: done.blob.type }));
    };
    const clear = () => {
        stop();
        setFile(null);
        setInfo(null);
        setResult(null);
    };

    return { file, info, result, setResult, loading, trail, pick, convert, clear, run, stop, progress: loading ? null : progress };
}

export function MediaResultCard({
    file,
    source,
    trail,
    label,
    current,
}: {
    file: File;
    source: File;
    trail: Stage[];
    label: string;
    current: string;
}) {
    const url = useObjectUrl(file);

    return (
        <section aria-label="Result" className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="min-w-0 truncate font-medium">{file.name}</p>
                    <Button size="lg" onClick={() => downloadBlob(file, file.name)}>
                        <Download className="mr-2 h-5 w-5" />
                        Download
                    </Button>
                </div>
                {url &&
                    (file.type.startsWith('video') ? (
                        <video src={url} controls playsInline className="max-h-[60vh] w-full rounded-lg bg-black" />
                    ) : (
                        <audio src={url} controls className="w-full" />
                    ))}
            </div>
            <SendTo
                kind="media"
                current={current}
                trail={trail}
                inputSize={source.size}
                output={{ label, size: file.size }}
                getFiles={() => [file]}
            />
        </section>
    );
}
