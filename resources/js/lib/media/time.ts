/** 75.25 → "1:15.25", hours only when there are any. */
export function formatTime(seconds: number): string {
    const cs = Math.round(Math.max(0, seconds) * 100);
    const h = Math.floor(cs / 360000);
    const m = Math.floor(cs / 6000) % 60;
    const s = ((cs % 6000) / 100).toFixed(2).padStart(5, '0');

    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Reads "75", "1:15.5" or "1:02:03"; null when it is not a time. */
export function parseTime(text: string): number | null {
    const t = text.trim().replace(',', '.');
    if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(t)) return null;

    return t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}
