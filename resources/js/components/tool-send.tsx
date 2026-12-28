import { Button } from '@/components/ui/button';
import { formatFileSize } from '@/lib/pdf-utils';
import { NEXT_TOOLS, type Stage, type ToolKind, sendTo } from '@/lib/tool-handoff';
import { ArrowRight, Workflow } from 'lucide-react';
import { Fragment } from 'react';

const pct = (from: number, to: number) => {
    const d = ((to - from) / from) * 100;

    return `${d > 0 ? '+' : ''}${d.toFixed(0)}%`;
};

/**
 * Size journey of the file (every step with its size and change) plus buttons that hand the result to the next tool.
 * `trail` is what earlier tools reported; with none, the file this tool received counts as the "Original".
 */
export function SendTo({
    kind,
    current,
    trail,
    inputSize,
    output,
    getFiles,
    sealed = false,
}: {
    kind: ToolKind;
    current: string;
    trail: Stage[];
    inputSize: number;
    output: Stage;
    getFiles: () => File[];
    /** A registered file is fixed: any further edit changes its hash and breaks the seal, so only Verify is offered. */
    sealed?: boolean;
}) {
    const chain = [...(trail.length ? trail : [{ label: 'Original', size: inputSize }]), output].filter((s) => s.size > 0);
    const first = chain[0];
    const last = chain[chain.length - 1];

    return (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm" aria-label="File size at every step">
                {chain.map((s, i) => (
                    <Fragment key={i}>
                        {i > 0 && (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                <ArrowRight className="h-3.5 w-3.5" />
                                <span
                                    className={
                                        chain[i].size > chain[i - 1].size
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-emerald-600 dark:text-emerald-400'
                                    }
                                >
                                    {pct(chain[i - 1].size, s.size)}
                                </span>
                            </span>
                        )}
                        <span className="rounded-lg bg-muted/50 px-2.5 py-1.5">
                            <span className="block text-[11px] tracking-wide text-muted-foreground uppercase">{s.label}</span>
                            <span className="font-mono font-semibold">{formatFileSize(s.size)}</span>
                        </span>
                    </Fragment>
                ))}
            </div>
            {chain.length > 2 && (
                <p className="text-xs text-muted-foreground">
                    Overall: {formatFileSize(first.size)} to {formatFileSize(last.size)} ({pct(first.size, last.size)}).
                </p>
            )}
            {sealed && (
                <p className="text-xs text-muted-foreground">
                    This file is registered and sealed. Compressing, merging, rotating or re-saving it would change its hash and the seal would no
                    longer match. Do those steps first, then register.
                </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Workflow className="h-3.5 w-3.5" />
                    Continue with
                </span>
                {NEXT_TOOLS.filter((t) => t.kinds.includes(kind) && t.href !== current && (!sealed || t.href === '/tools/verify')).map((t) => (
                    <Button key={t.href} type="button" size="sm" variant="outline" onClick={() => sendTo(t.href, getFiles(), chain)}>
                        {t.label}
                    </Button>
                ))}
            </div>
        </div>
    );
}
