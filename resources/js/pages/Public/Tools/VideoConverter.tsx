import { Field, Panel, Segmented } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FileDrop } from '@/components/file-drop';
import { JobProgress } from '@/components/job-progress';
import { MEDIA_ACCEPT, MediaResultCard, useMediaTool } from '@/components/media-tool';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/media/time';
import { formatFileSize } from '@/lib/pdf-utils';
import { FileVideo } from 'lucide-react';
import { useState } from 'react';

export default function VideoConverter() {
    const { file, info, result, setResult, loading, trail, pick, convert, clear, stop, progress } = useMediaTool();
    const [to, setTo] = useState<'mp4' | 'mp3'>('mp4');
    const [height, setHeight] = useState<'0' | '1080' | '720' | '480'>('0');
    const [bitrate, setBitrate] = useState<'128' | '192' | '320'>('192');
    // a file without video can only become an MP3, one without sound only an MP4
    const target = info && !info.video ? 'mp3' : info && !info.audio ? 'mp4' : to;
    const change =
        <T,>(set: (v: T) => void) =>
        (v: T) => {
            set(v);
            setResult(null);
        };

    return (
        <ToolShell
            title="Video Converter"
            subtitle="Turn a video into MP4 or MP3 • 100% private"
            seoTitle="Video to MP4 or MP3 Converter – Free, No Upload"
            description="Convert MOV, WebM, MKV and other videos to MP4, or save the sound as MP3. Runs in your browser, no upload, no sign-up."
            url="/tools/video-converter"
            icon={FileVideo}
        >
            {!file || !info ? (
                <FileDrop accept={MEDIA_ACCEPT} what="a video" formats="MP4, MOV, WebM, MKV or audio" loading={loading} onFiles={pick} />
            ) : (
                <div className="flex flex-col gap-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{file.name}</p>
                            <p className="text-xs text-muted-foreground">
                                {formatFileSize(file.size)}, {formatTime(info.duration)}
                                {info.video && `, ${info.video.width} × ${info.video.height}`}
                            </p>
                        </div>
                        <Button variant="outline" onClick={clear}>
                            Choose another file
                        </Button>
                    </div>
                    <fieldset disabled={!!progress} className="contents">
                        <Panel title="Convert to">
                            {info.video && info.audio ? (
                                <Segmented
                                    value={to}
                                    onChange={change(setTo)}
                                    options={[
                                        { value: 'mp4', label: 'MP4 video' },
                                        { value: 'mp3', label: 'MP3 sound' },
                                    ]}
                                />
                            ) : (
                                <p className="text-sm">
                                    {target === 'mp3' ? 'MP3, because this file has no video.' : 'MP4, because this video has no sound.'}
                                </p>
                            )}
                            {target === 'mp4' ? (
                                <Field
                                    label="Resolution"
                                    hint="Original is fastest: if the video is already in the right format, it is copied without any loss."
                                >
                                    <Segmented
                                        value={height}
                                        onChange={change(setHeight)}
                                        options={[
                                            { value: '0', label: 'Original' },
                                            ...(['1080', '720', '480'] as const)
                                                .filter((h) => Number(h) < info.video!.height)
                                                .map((h) => ({ value: h, label: `${h}p` })),
                                        ]}
                                    />
                                </Field>
                            ) : (
                                !info.mp3 && (
                                    <Field label="Quality">
                                        <Segmented
                                            value={bitrate}
                                            onChange={change(setBitrate)}
                                            options={[
                                                { value: '128', label: 'Small' },
                                                { value: '192', label: 'Good' },
                                                { value: '320', label: 'Best' },
                                            ]}
                                        />
                                    </Field>
                                )
                            )}
                        </Panel>
                    </fieldset>
                    {progress ? (
                        <JobProgress label="Converting" fraction={progress.fraction} onStop={stop} />
                    ) : (
                        !result && (
                            <Button
                                size="lg"
                                className="self-start"
                                onClick={() => convert({ to: target, bitrate: Number(bitrate) * 1000, height: Number(height) || undefined }, '')}
                            >
                                Convert to {target.toUpperCase()}
                            </Button>
                        )
                    )}
                    {result && <MediaResultCard file={result} source={file} trail={trail} label="Converted" current="/tools/video-converter" />}
                </div>
            )}
        </ToolShell>
    );
}
