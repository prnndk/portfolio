import { Button } from '@/components/ui/button';

export function JobProgress({ label, fraction, onStop }: { label: string; fraction: number; onStop: () => void }) {
    const percent = Math.round(fraction * 100);

    return (
        <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
            <div className="min-w-0 flex-1">
                <div className="mb-2 flex justify-between gap-3 text-sm">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums">{percent}%</span>
                </div>
                <div
                    role="progressbar"
                    aria-label={label}
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 overflow-hidden rounded-full bg-secondary"
                >
                    <div
                        className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none"
                        style={{ width: `${percent}%` }}
                    />
                </div>
            </div>
            <Button type="button" variant="outline" onClick={onStop}>
                Stop
            </Button>
        </div>
    );
}
