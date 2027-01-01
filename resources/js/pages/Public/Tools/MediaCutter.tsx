import { Field, Panel, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FileDrop } from '@/components/file-drop';
import { JobProgress } from '@/components/job-progress';
import { MEDIA_ACCEPT, MediaResultCard, useMediaTool } from '@/components/media-tool';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { useObjectUrl } from '@/hooks/use-object-url';
import { formatTime, parseTime } from '@/lib/media/time';
import { Play, Scissors } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const SHORTEST = 0.1;

function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
    const [text, setText] = useState(formatTime(value));
    useEffect(() => setText(formatTime(value)), [value]);
    const commit = () => {
        const v = parseTime(text);
        if (v === null) setText(formatTime(value));
        else onChange(v);
    };

    return (
        <Field label={label}>
            <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => e.key === 'Enter' && commit()}
                className={`${inputCls} font-mono`}
            />
        </Field>
    );
}

export default function MediaCutter() {
    const { file, info, result, setResult, loading, trail, pick, convert, clear, run, stop, progress } = useMediaTool();
    const [range, setRange] = useState<[number, number]>([0, 0]);
    const [mode, setMode] = useState<'exact' | 'fast'>('exact');
    const [peaks, setPeaks] = useState<number[]>([]);
    const [noPreview, setNoPreview] = useState(false);
    const [reading, setReading] = useState(false);
    const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
    const playing = useRef(false);
    const url = useObjectUrl(file);
    const length = info?.duration ?? 0;
    const [start, end] = range;

    useEffect(() => {
        setPeaks([]);
        setNoPreview(false);
        setRange([0, length]);
        if (!file || !info?.audio) return;
        let alive = true;
        setReading(true);
        run({ task: 'peaks', file }).then((r) => {
            if (!alive) return;
            setReading(false);
            if (r && 'peaks' in r) setPeaks(r.peaks);
        });

        return () => {
            alive = false;
        };
    }, [file, info, length, run]);

    const change = (a: number, b: number) => {
        const from = Math.min(Math.max(0, a), length - SHORTEST);
        setRange([from, Math.min(length, Math.max(b, from + SHORTEST))]);
        setResult(null);
        // show the picture at the edge that was moved
        if (player.current) player.current.currentTime = a !== start ? from : b;
    };
    const playPart = () => {
        const p = player.current;
        if (!p) return;
        playing.current = true;
        p.currentTime = start;
        p.play().catch(() => setNoPreview(true));
    };
    const cut = async () => {
        // the picture of the sound is only a help; it must not delay the cut
        if (reading) stop();
        setReading(false);
        player.current?.pause();
        await convert({ to: info!.video ? 'mp4' : 'mp3', bitrate: 192_000, trim: { start, end }, fast: !!info!.video && mode === 'fast' }, '_cut');
    };
    const shared = {
        ref: player,
        src: url ?? undefined,
        controls: true,
        onError: () => url && setNoPreview(true),
        onPause: () => (playing.current = false),
        onTimeUpdate: () => {
            if (playing.current && player.current!.currentTime >= end) player.current!.pause();
        },
    };
    const busy = !!progress && !reading;

    return (
        <ToolShell
            title="MP3 & MP4 Cutter"
            subtitle="Keep only the part you need • 100% private"
            seoTitle="Cut MP3 & MP4 Online – Free, No Upload"
            description="Trim a song or video to the part you need. Cut MP3 without quality loss, cut MP4 exactly or instantly. Runs in your browser, no upload."
            url="/tools/mp3-mp4-cutter"
            icon={Scissors}
        >
            {!file || !info ? (
                <FileDrop accept={MEDIA_ACCEPT} what="a song or video" formats="MP3, MP4, MOV, WebM, WAV or M4A" loading={loading} onFiles={pick} />
            ) : (
                <div className="flex flex-col gap-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="min-w-0 truncate font-medium">{file.name}</p>
                        <Button variant="outline" onClick={clear}>
                            Choose another file
                        </Button>
                    </div>
                    {noPreview ? (
                        <p className="rounded-2xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
                            This browser cannot play this file, but you can still cut it by time.
                        </p>
                    ) : info.video ? (
                        <video {...shared} playsInline className="max-h-[55vh] w-full rounded-2xl bg-black" />
                    ) : (
                        <audio {...shared} className="w-full" />
                    )}
                    <fieldset disabled={busy} className="contents">
                        <Panel title="Part to keep" aside={<span className="font-mono text-sm tabular-nums">{formatTime(end - start)}</span>}>
                            <div>
                                {(peaks.length > 0 || reading) && (
                                    <svg
                                        viewBox={`0 0 ${peaks.length || 1} 100`}
                                        preserveAspectRatio="none"
                                        aria-hidden
                                        // 10 px on both sides: the slider's thumbs are 20 px wide and stop at their centre
                                        className="h-24 w-full px-2.5"
                                    >
                                        {peaks.map((p, i) => {
                                            const at = ((i + 0.5) / peaks.length) * length;
                                            const h = Math.max(2, p * 100);

                                            return (
                                                <rect
                                                    key={i}
                                                    x={i}
                                                    y={50 - h / 2}
                                                    width={0.7}
                                                    height={h}
                                                    className={at >= start && at <= end ? 'fill-primary' : 'fill-muted-foreground/30'}
                                                />
                                            );
                                        })}
                                    </svg>
                                )}
                                <Slider
                                    className="min-h-11"
                                    value={range}
                                    min={0}
                                    max={length}
                                    step={0.01}
                                    disabled={busy}
                                    onValueChange={([a, b]) => change(a, b)}
                                    thumbLabels={['Start', 'End']}
                                />
                            </div>
                            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                                <TimeField label="Start" value={start} onChange={(v) => change(v, end)} />
                                <TimeField label="End" value={end} onChange={(v) => change(start, v)} />
                                <Button type="button" variant="outline" className="h-10" onClick={playPart} disabled={noPreview}>
                                    <Play className="mr-2 h-4 w-4" />
                                    Play this part
                                </Button>
                            </div>
                            {!noPreview && (
                                <div className="flex flex-wrap gap-2">
                                    <Button type="button" size="sm" variant="ghost" onClick={() => change(player.current!.currentTime, end)}>
                                        Start at player position
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" onClick={() => change(start, player.current!.currentTime)}>
                                        End at player position
                                    </Button>
                                </div>
                            )}
                        </Panel>
                        {info.video && (
                            <Panel title="How to cut">
                                <Segmented
                                    value={mode}
                                    onChange={(v) => {
                                        setMode(v);
                                        setResult(null);
                                    }}
                                    options={[
                                        { value: 'exact', label: 'Exact' },
                                        { value: 'fast', label: 'Fast' },
                                    ]}
                                />
                                <p className="text-xs text-muted-foreground">
                                    {mode === 'exact'
                                        ? 'Starts exactly where you chose. Long videos take a while.'
                                        : 'Takes seconds and loses no quality, but the video may start a few seconds too early.'}
                                </p>
                            </Panel>
                        )}
                    </fieldset>
                    {busy ? (
                        <JobProgress label="Cutting" fraction={progress!.fraction} onStop={stop} />
                    ) : (
                        !result && (
                            <Button size="lg" className="self-start" onClick={cut}>
                                <Scissors className="mr-2 h-5 w-5" />
                                Cut {info.video ? 'video' : 'audio'}
                            </Button>
                        )
                    )}
                    {result && <MediaResultCard file={result} source={file} trail={trail} label="Cut" current="/tools/mp3-mp4-cutter" />}
                </div>
            )}
        </ToolShell>
    );
}
