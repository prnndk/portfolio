import { Field, inputCls } from './fields';

/** Optional size limit in KB. Empty means no limit. */
export const toBytes = (kb: string) => (Number(kb) > 0 ? Math.round(Number(kb) * 1024) : null);

export function MaxSize({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
    return (
        <Field label="Max size (KB, optional)" hint={hint}>
            <input
                type="number"
                min={10}
                inputMode="numeric"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="e.g. 200"
                className={inputCls}
            />
        </Field>
    );
}
