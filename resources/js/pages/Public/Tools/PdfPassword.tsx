import { Field, Panel, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FilePreview } from '@/components/file-preview';
import { PdfDrop } from '@/components/pdf-drop';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { isLocked, lockPdf, unlockPdf } from '@/lib/pdf-password';
import { downloadBlob, formatFileSize, readFileAsArrayBuffer } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Loader2, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { type FormEvent, useCallback, useState } from 'react';
import { toast } from 'sonner';

export default function PdfPassword() {
    const [file, setFile] = useState<File | null>(null);
    const [locked, setLocked] = useState(false);
    const [password, setPassword] = useState('');
    const [repeat, setRepeat] = useState('');
    const [show, setShow] = useState<'hide' | 'show'>('hide');
    const [busy, setBusy] = useState(false);
    const [unlocked, setUnlocked] = useState<File | null>(null);

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setBusy(true);
        try {
            setLocked(await isLocked(await readFileAsArrayBuffer(f)));
            setFile(f);
            setUnlocked(null);
            setPassword('');
            setRepeat('');
        } catch (e) {
            toast.error('This PDF could not be read. It may be damaged.');
            console.error(e);
        } finally {
            setBusy(false);
        }
    }, []);
    const trail = useHandoff(onFiles);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (!file) return;
        if (!locked && password !== repeat) return toast.error('The two passwords are not the same.');
        setBusy(true);
        try {
            const bytes = await (locked ? unlockPdf : lockPdf)(await readFileAsArrayBuffer(file), password);
            const name = `${file.name.replace(/\.pdf$/i, '')}${locked ? '_unlocked' : '_locked'}.pdf`;
            downloadBlob(bytes, name);
            if (locked) setUnlocked(new File([bytes as BlobPart], name, { type: 'application/pdf' }));
            toast.success(locked ? 'Password removed. PDF downloaded.' : 'Locked PDF downloaded.');
        } catch (err) {
            console.error(err);
            toast.error(/password/i.test((err as Error).message) ? 'That password does not open this PDF.' : 'This PDF could not be processed.');
        } finally {
            setBusy(false);
        }
    };

    const type = show === 'show' ? 'text' : 'password';

    return (
        <ToolShell
            title="PDF Password"
            subtitle="Lock a PDF, or remove a password you know • 100% private"
            seoTitle="Password Protect or Unlock PDF Online – Free, No Upload"
            description="Lock a PDF with AES-256 encryption, or remove the password from a PDF you can open. Runs in your browser: neither the file nor the password is uploaded."
            url="/tools/pdf-password"
            icon={LockKeyhole}
        >
            {!file ? (
                <PdfDrop onFiles={onFiles} loading={busy} />
            ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <FilePreview file={unlocked ?? file} label={unlocked ? 'Unlocked' : 'Your file'} />
                    <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{file.name}</p>
                                <p className="text-xs text-muted-foreground">
                                    {formatFileSize(file.size)} · {locked ? 'Password protected' : 'Not protected'}
                                </p>
                            </div>
                            <Button type="button" variant="outline" size="sm" onClick={() => setFile(null)} disabled={busy}>
                                New file
                            </Button>
                        </div>
                        <Panel title={locked ? 'Remove the password' : 'Set a password'}>
                            <Field label={locked ? 'Current password' : 'New password'}>
                                <input
                                    type={type}
                                    required
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    autoComplete={locked ? 'off' : 'new-password'}
                                    className={inputCls}
                                />
                            </Field>
                            {!locked && (
                                <Field label="Repeat password" hint="It cannot be recovered. If you forget it, the file stays locked.">
                                    <input
                                        type={type}
                                        required
                                        value={repeat}
                                        onChange={(e) => setRepeat(e.target.value)}
                                        autoComplete="new-password"
                                        className={inputCls}
                                    />
                                </Field>
                            )}
                            <Segmented
                                value={show}
                                onChange={setShow}
                                options={[
                                    { value: 'hide', label: 'Hide password' },
                                    { value: 'show', label: 'Show password' },
                                ]}
                            />
                        </Panel>
                        <Button size="lg" type="submit" disabled={busy || !password}>
                            {busy ? (
                                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                            ) : locked ? (
                                <LockKeyholeOpen className="mr-2 h-5 w-5" />
                            ) : (
                                <LockKeyhole className="mr-2 h-5 w-5" />
                            )}
                            {locked ? 'Unlock & download' : 'Lock & download'}
                        </Button>
                        {unlocked && (
                            <SendTo
                                kind="pdf"
                                current="/tools/pdf-password"
                                trail={trail}
                                inputSize={file.size}
                                output={{ label: 'Unlocked', size: unlocked.size }}
                                getFiles={() => [unlocked]}
                            />
                        )}
                    </form>
                </div>
            )}
        </ToolShell>
    );
}
