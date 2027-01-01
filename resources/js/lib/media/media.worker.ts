import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import {
    ALL_FORMATS,
    AudioSampleSink,
    BlobSource,
    BufferTarget,
    Conversion,
    type ConversionAudioOptions,
    Input,
    Mp3OutputFormat,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    canEncodeAudio,
} from 'mediabunny';

export const PEAKS = 400;

export type MediaJob =
    | { task: 'probe'; file: File }
    | { task: 'peaks'; file: File }
    | {
          task: 'convert';
          file: File;
          to: 'mp4' | 'mp3';
          /** MP3 bits per second. */
          bitrate?: number;
          /** Largest video height. */
          height?: number;
          trim?: { start: number; end: number };
          /** Fast: never re-encode, so the cut may start a little early. */
          fast?: boolean;
      };

export interface MediaInfo {
    duration: number;
    video: { width: number; height: number } | null;
    audio: boolean;
    mp3: boolean;
}

export type MediaResult = MediaInfo | { peaks: number[] } | { blob: Blob };

const send = (message: unknown) => self.postMessage(message);

const encoders = (async () => {
    if (!(await canEncodeAudio('mp3'))) registerMp3Encoder();
    if (!(await canEncodeAudio('aac'))) registerAacEncoder();
})();

async function open(file: File) {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]).catch((e) => {
        console.error(e);
        throw new Error('This file could not be read. MP4, MOV, WebM, MKV, MP3, WAV, M4A, OGG and FLAC files work here.');
    });
    if (!video && !audio) throw new Error('There is no video or sound in this file.');

    return { input, video, audio };
}

async function probe(file: File): Promise<MediaInfo> {
    const { input, video, audio } = await open(file);

    return {
        duration: await input.computeDuration(),
        video: video && { width: await video.getDisplayWidth(), height: await video.getDisplayHeight() },
        audio: !!audio,
        mp3: (await audio?.getCodec()) === 'mp3',
    };
}

/** Loudest point of each slice of the sound, 0..1, for the picture of the sound. */
async function peaks(file: File) {
    const { input, audio } = await open(file);
    const out = new Array<number>(PEAKS).fill(0);
    if (!audio || !(await audio.canDecode())) return { peaks: [] };
    const duration = await input.computeDuration();
    let buffer = new Float32Array(0);
    for await (const sample of new AudioSampleSink(audio).samples()) {
        const options = { planeIndex: 0, format: 'f32-planar' } as const;
        const count = sample.allocationSize(options) / 4;
        if (buffer.length < count) buffer = new Float32Array(count);
        sample.copyTo(buffer, options);
        let max = 0;
        for (let i = 0; i < count; i += 4) max = Math.max(max, Math.abs(buffer[i]));
        const at = Math.min(PEAKS - 1, Math.max(0, Math.floor((sample.timestamp / duration) * PEAKS)));
        out[at] = Math.max(out[at], Math.min(1, max));
        sample.close();
    }

    return { peaks: out };
}

async function convert(job: Extract<MediaJob, { task: 'convert' }>) {
    await encoders;
    const { input, video, audio } = await open(job.file);
    const mp4 = job.to === 'mp4';
    if (mp4 && !video) throw new Error('There is no video in this file. Choose MP3 instead.');
    if (!mp4 && !audio) throw new Error('There is no sound in this file.');

    const sound: ConversionAudioOptions = mp4 ? { codec: 'aac' } : { codec: 'mp3' };
    // an MP3 is copied, because encoding it again only loses quality
    if (job.bitrate && (await audio?.getCodec()) !== 'mp3') sound.bitrate = job.bitrate;
    const source = video ? await video.getDisplayHeight() : 0;
    const shrink = mp4 && job.height && job.height < source ? { height: job.height } : {};

    const target = new BufferTarget();
    const conversion = await Conversion.init({
        input,
        output: new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new Mp3OutputFormat(), target }),
        tracks: 'primary',
        // fast keeps whatever codec the file has; otherwise H.264, which plays everywhere
        video: mp4 ? (job.fast ? {} : { codec: 'avc', quality: QUALITY_HIGH, ...shrink }) : { discard: true },
        audio: job.fast && mp4 ? {} : sound,
        trim: job.trim,
        // 0.05 s is less than two frames of video or sound: nobody notices, and sound can be copied without loss
        copy: job.fast ? { mode: 'forced' } : { boundaryTolerance: 0.05 },
        showWarnings: false,
    });
    const lost = conversion.discardedTracks.filter((d) => d.reason !== 'discarded_by_user');
    if (!conversion.isValid || lost.length) {
        console.error(lost);
        throw new Error(
            job.fast
                ? 'This file cannot be cut without re-encoding. Choose Exact instead.'
                : 'This browser cannot convert this file. Try the latest Chrome, Edge or Safari on a computer.',
        );
    }
    conversion.onProgress = (progress) => send({ progress });
    await conversion.execute();

    return { blob: new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'audio/mpeg' }) };
}

self.onmessage = async ({ data }: MessageEvent<MediaJob>) => {
    try {
        send({ done: await (data.task === 'probe' ? probe(data.file) : data.task === 'peaks' ? peaks(data.file) : convert(data)) });
    } catch (e) {
        console.error(e);
        send({ error: (e as Error)?.message || 'This file could not be processed.' });
    }
};
