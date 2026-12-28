import { Field, Panel, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FilePreview } from '@/components/file-preview';
import { Button } from '@/components/ui/button';
import { type Details, decryptDetails, deriveKeys } from '@/lib/doc-trace/passphrase';
import { type SealCheck, checkSeal } from '@/lib/doc-trace/seal';
import { ApiError, type VerifyResult, revokeTrace, unlockDetails, verifyRequest } from '@/lib/doc-trace/trace-api';
import { type Extracted, extractFromFile } from '@/lib/doc-trace/verify';
import { useHandoff } from '@/lib/tool-handoff';
import { cn } from '@/lib/utils';
import { BadgeCheck, CircleHelp, FileSearch, FileWarning, Loader2, LockKeyhole, ShieldAlert, ShieldX, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

type Initial = VerifyResult | null;

const STATUS = {
    authentic: {
        icon: BadgeCheck,
        tone: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400',
        title: 'Authentic',
        body: 'This is the exact file that was issued, and its seal is valid.',
    },
    registered: {
        icon: FileSearch,
        tone: 'border-sky-500/40 bg-sky-500/5 text-sky-600 dark:text-sky-400',
        title: 'Record found',
        body: 'A document with this code was issued. Upload the file to prove it is the same one.',
    },
    modified: {
        icon: FileWarning,
        tone: 'border-amber-500/40 bg-amber-500/5 text-amber-600 dark:text-amber-400',
        title: 'Traced, but not the original',
        body: 'This is not the exact file that was issued, yet it carries the identifiers of the record below. It was edited, compressed, re-saved or re-exported.',
    },
    revoked: {
        icon: ShieldX,
        tone: 'border-red-500/40 bg-red-500/5 text-red-600 dark:text-red-400',
        title: 'Revoked',
        body: 'The issuer has revoked this document. Do not rely on it.',
    },
    unknown: {
        icon: CircleHelp,
        tone: 'border-border bg-muted/40 text-muted-foreground',
        title: 'No record found',
        body: 'Nothing in the registry matches this file. It may never have been registered, or it was changed too much to be recognised.',
    },
} as const;

const MATCHED = { sha256: 'exact file hash', page_code: 'page code', code: 'document code', phash: 'perceptual (look-alike) hash' } as const;

function SealLine({ result, check }: { result: VerifyResult; check: SealCheck | null }) {
    if (!result.seal) return <>Not applicable to this file</>;
    if (!check) return <>Checking the signature…</>;
    const bad = 'font-medium text-red-600 dark:text-red-400';
    if (check.signature === 'invalid' || !check.codeMatches) return <span className={bad}>Signature INVALID. Do not trust this record.</span>;
    if (check.signature === 'unsupported') {
        return <>This browser cannot check Ed25519, so only the server's answer is available: {result.seal_valid ? 'valid' : 'invalid'}.</>;
    }
    if (!result.seal_valid) return <span className={bad}>The server disagrees with your browser. Do not trust this record.</span>;
    if (check.fileMatches === false) {
        return <span className="font-medium text-amber-600 dark:text-amber-400">Signature valid, but it signed a different file than yours.</span>;
    }

    return (
        <span className="font-medium text-emerald-600 dark:text-emerald-400">
            Valid Ed25519 signature, checked in your browser
            {check.fileMatches ? ' and it covers exactly this file.' : '. Drop the file to prove it is this one.'}
        </span>
    );
}

const dateFmt = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });

export default function Verify({ initial, publicKeys }: { initial: Initial; publicKeys: Record<string, string> }) {
    const [result, setResult] = useState<Initial>(initial);
    const [file, setFile] = useState<File | null>(null);
    const [found, setFound] = useState<Extracted | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [manual, setManual] = useState('');
    const [passphrase, setPassphrase] = useState('');
    const [details, setDetails] = useState<Details | null>(null);
    const [authKey, setAuthKey] = useState<string | null>(null);
    const [confirmRevoke, setConfirmRevoke] = useState(false);
    const [sealCheck, setSealCheck] = useState<SealCheck | null>(null);

    // The seal is verified here, with the public keys, not taken on the server's word.
    useEffect(() => {
        setSealCheck(null);
        if (!result?.seal || !result.trace) return;
        let alive = true;
        checkSeal(result.seal, { ...publicKeys, ...result.public_keys }, result.trace.code, found?.sha256 ?? null).then(
            (c) => alive && setSealCheck(c),
        );

        return () => {
            alive = false;
        };
    }, [result, found, publicKeys]);

    const show = (r: Initial) => {
        setResult(r);
        setDetails(null);
        setAuthKey(null);
        setConfirmRevoke(false);
    };

    const onDrop = useCallback(async (accepted: File[]) => {
        const file = accepted[0];
        if (!file) return;
        setFile(file);
        setResult(null); // an old verdict must not sit next to a new file
        try {
            setBusy('Reading the file…');
            const x = await extractFromFile(file, (n, t) => setBusy(`Checking page ${n} of ${t}…`));
            setFound(x);
            setBusy('Looking it up…');
            show(await verifyRequest({ sha256: x.sha256, code: x.code ?? undefined, page_codes: x.pageCodes, phashes: x.phashes }));
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'This file could not be checked.');
            console.error(e);
        } finally {
            setBusy(null);
        }
    }, []);
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        multiple: false,
        accept: { 'application/pdf': ['.pdf'], 'image/*': [] },
    });
    useHandoff(onDrop);

    const lookup = async () => {
        const v = manual.trim().toUpperCase().replace(/\s/g, '');
        // a pasted verify link or "CODE-PAGECODE" both work
        const m = v.match(/([A-Z2-7]{10})(?:-([A-Z2-7]{8}))?$/) ?? v.match(/^([A-Z2-7]{8})$/);
        if (!m) return toast.error('Enter a 10-character document code or an 8-character page code.');
        setFound(null);
        setFile(null);
        try {
            setBusy('Looking it up…');
            show(
                m[0].length === 8
                    ? await verifyRequest({ page_codes: [m[0]] })
                    : await verifyRequest({ code: m[1], page_codes: m[2] ? [m[2]] : undefined }),
            );
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'Lookup failed.');
        } finally {
            setBusy(null);
        }
    };

    const trace = result?.trace;
    const unlock = async () => {
        if (!trace) return;
        try {
            setBusy('Unlocking…');
            const { encKey, authKey: key } = await deriveKeys(passphrase, trace.kdf.salt, trace.kdf.iter);
            const { ciphertext, iv } = await unlockDetails(trace.code, key);
            setDetails(await decryptDetails(encKey, ciphertext, iv));
            setAuthKey(key);
            setPassphrase('');
        } catch (e) {
            toast.error(e instanceof ApiError ? (e.status === 403 ? 'Wrong passphrase.' : e.message) : 'Could not unlock the details.');
        } finally {
            setBusy(null);
        }
    };
    const revoke = async () => {
        if (!trace || !authKey) return;
        try {
            await revokeTrace(trace.code, authKey);
            toast.success('Document revoked.');
            setResult({ ...result!, status: 'revoked', trace: { ...trace, revoked_at: new Date().toISOString() } });
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'Could not revoke.');
        }
        setConfirmRevoke(false);
    };

    const s = result ? STATUS[result.status] : null;

    return (
        <ToolShell
            title="Verify Document"
            subtitle="Check where a PDF or picture came from • the file stays on your device"
            seoTitle="Verify a Document – Trace a Shared PDF or Image Back to Its Source"
            description="Upload a PDF or picture to find out whether it is an authentic, registered document, who it was prepared for and whether it was altered. Only hashes and codes are sent; the file never leaves your browser."
            url="/tools/verify"
            icon={FileSearch}
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="flex flex-col gap-4">
                    <div
                        {...getRootProps()}
                        className={cn(
                            'flex min-h-[14rem] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 text-center transition-colors',
                            isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5',
                        )}
                    >
                        <input {...getInputProps()} />
                        {busy ? <Loader2 className="h-9 w-9 animate-spin text-primary" /> : <Upload className="h-9 w-9 text-primary" />}
                        <div aria-live="polite">
                            <h2 className="text-lg font-semibold">
                                {busy ?? (isDragActive ? 'Drop the file here' : 'Drop a PDF or picture to verify')}
                            </h2>
                            <p className="text-sm text-muted-foreground">Hashes and codes are read in your browser. The file is never uploaded.</p>
                        </div>
                    </div>

                    {file && <FilePreview file={file} label="Checked file" />}

                    <Panel title="Or look up a code">
                        <Field label="Document code, page code or verify link">
                            <div className="flex gap-2">
                                <input
                                    value={manual}
                                    onChange={(e) => setManual(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && lookup()}
                                    placeholder="e.g. K7QZ2MNPA4 or K7QZ2MNPA4-ABCDEFGH"
                                    className={`${inputCls} font-mono`}
                                    spellCheck={false}
                                />
                                <Button type="button" onClick={lookup} disabled={!!busy}>
                                    Look up
                                </Button>
                            </div>
                        </Field>
                        <p className="text-xs text-muted-foreground">
                            A code only shows that a record exists. To prove a file is the original, drop the file above.
                        </p>
                    </Panel>

                    {Object.keys(publicKeys).length > 0 && (
                        <details className="rounded-2xl border border-border bg-card p-4 text-sm">
                            <summary className="cursor-pointer font-medium">Seal public keys (Ed25519)</summary>
                            <p className="mt-3 text-xs text-muted-foreground">
                                Every seal is signed with the private key kept on this server. Your browser checks each signature against the matching
                                public key below, and anyone can do the same from{' '}
                                <a href="/tools/keys" className="underline">
                                    /tools/keys
                                </a>
                                .
                            </p>
                            {Object.entries(publicKeys).map(([v, k]) => (
                                <p key={v} className="mt-2 font-mono text-xs break-all">
                                    <span className="text-muted-foreground">v{v} </span>
                                    {k}
                                </p>
                            ))}
                        </details>
                    )}
                </div>

                <div className="flex flex-col gap-4">
                    {!result || !s ? (
                        <div className="flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
                            <ShieldAlert className="h-9 w-9" />
                            <p className="text-sm">The result appears here.</p>
                        </div>
                    ) : (
                        <>
                            <div className={cn('flex flex-col gap-2 rounded-2xl border p-5', s.tone)} role="status">
                                <div className="flex items-center gap-3">
                                    <s.icon className="h-7 w-7 shrink-0" />
                                    <h2 className="font-heading text-2xl font-extrabold tracking-[-0.03em]">{s.title}</h2>
                                </div>
                                <p className="text-sm text-foreground/80">{s.body}</p>
                            </div>

                            {trace && (
                                <Panel title="Record">
                                    <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
                                        <dt className="text-muted-foreground">Prepared for</dt>
                                        <dd className="font-medium">{trace.recipient_name}</dd>
                                        {trace.issuer_name && (
                                            <>
                                                <dt className="text-muted-foreground">Issued by</dt>
                                                <dd>{trace.issuer_name}</dd>
                                            </>
                                        )}
                                        <dt className="text-muted-foreground">Issued</dt>
                                        <dd>{dateFmt(trace.issued_at)}</dd>
                                        <dt className="text-muted-foreground">Document code</dt>
                                        <dd className="font-mono">{trace.code}</dd>
                                        <dt className="text-muted-foreground">Type</dt>
                                        <dd>
                                            {trace.kind === 'pdf' ? `PDF, ${trace.page_count} page${trace.page_count === 1 ? '' : 's'}` : 'Picture'}
                                        </dd>
                                        {result.matched_by && (
                                            <>
                                                <dt className="text-muted-foreground">Matched by</dt>
                                                <dd>{MATCHED[result.matched_by]}</dd>
                                            </>
                                        )}
                                        {result.matched_by &&
                                            result.matched_by !== 'code' &&
                                            trace.kind === 'pdf' &&
                                            result.pages.length < trace.page_count && (
                                                <>
                                                    <dt className="text-muted-foreground">Pages found</dt>
                                                    <dd className="font-mono">{result.pages.join(', ')}</dd>
                                                </>
                                            )}
                                        {result.status === 'modified' && found && (
                                            <>
                                                <dt className="text-muted-foreground">Changes</dt>
                                                <dd className="flex flex-col gap-1">
                                                    {found.kind === 'pdf' && found.phashes.length !== trace.page_count && (
                                                        <span className="font-medium text-amber-600 dark:text-amber-400">
                                                            Issued with {trace.page_count} page{trace.page_count === 1 ? '' : 's'}, this file has{' '}
                                                            {found.phashes.length}.
                                                        </span>
                                                    )}
                                                    {found.unmarkedPages.length > 0 && (
                                                        <span className="font-medium text-amber-600 dark:text-amber-400">
                                                            No hidden mark on page {found.unmarkedPages.join(', ')}: replaced, added or badly damaged.
                                                        </span>
                                                    )}
                                                    <span>The content may have been edited. Compare it with the original before you rely on it.</span>
                                                </dd>
                                            </>
                                        )}
                                        <dt className="text-muted-foreground">Seal</dt>
                                        <dd>
                                            <SealLine result={result} check={sealCheck} />
                                        </dd>
                                        {trace.revoked_at && (
                                            <>
                                                <dt className="text-muted-foreground">Revoked</dt>
                                                <dd>{dateFmt(trace.revoked_at)}</dd>
                                            </>
                                        )}
                                    </dl>
                                    {found && found.layers.length > 0 && (
                                        <p className="text-xs text-muted-foreground">Found in the file: {found.layers.join(', ')}.</p>
                                    )}
                                </Panel>
                            )}

                            {trace?.has_details && (
                                <Panel title="Private details">
                                    {details ? (
                                        <>
                                            <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
                                                {details.purpose && (
                                                    <>
                                                        <dt className="text-muted-foreground">Purpose</dt>
                                                        <dd>{details.purpose}</dd>
                                                    </>
                                                )}
                                                {details.note && (
                                                    <>
                                                        <dt className="text-muted-foreground">Notes</dt>
                                                        <dd className="whitespace-pre-wrap">{details.note}</dd>
                                                    </>
                                                )}
                                                {details.originalFilename && (
                                                    <>
                                                        <dt className="text-muted-foreground">Original file</dt>
                                                        <dd className="break-all">{details.originalFilename}</dd>
                                                    </>
                                                )}
                                                {details.issuerContact && (
                                                    <>
                                                        <dt className="text-muted-foreground">Issuer contact</dt>
                                                        <dd>{details.issuerContact}</dd>
                                                    </>
                                                )}
                                            </dl>
                                            {!trace.revoked_at &&
                                                (confirmRevoke ? (
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="text-sm">Revoke permanently?</span>
                                                        <Button type="button" size="sm" variant="destructive" onClick={revoke}>
                                                            Yes, revoke
                                                        </Button>
                                                        <Button type="button" size="sm" variant="outline" onClick={() => setConfirmRevoke(false)}>
                                                            Cancel
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="self-start"
                                                        onClick={() => setConfirmRevoke(true)}
                                                    >
                                                        Revoke this document
                                                    </Button>
                                                ))}
                                        </>
                                    ) : (
                                        <>
                                            <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                                <LockKeyhole className="h-4 w-4" />
                                                Locked with the creator's passphrase. It is checked in your browser.
                                            </p>
                                            <div className="flex gap-2">
                                                <input
                                                    type="password"
                                                    value={passphrase}
                                                    onChange={(e) => setPassphrase(e.target.value)}
                                                    onKeyDown={(e) => e.key === 'Enter' && passphrase && unlock()}
                                                    className={inputCls}
                                                    placeholder="Passphrase"
                                                    autoComplete="off"
                                                    aria-label="Passphrase"
                                                />
                                                <Button type="button" onClick={unlock} disabled={!passphrase || !!busy}>
                                                    Open
                                                </Button>
                                            </div>
                                        </>
                                    )}
                                </Panel>
                            )}
                        </>
                    )}
                </div>
            </div>
        </ToolShell>
    );
}
