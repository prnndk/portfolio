import { Check, Field, Panel, Range, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { Button } from '@/components/ui/button';
import { downloadBlob } from '@/lib/pdf-utils';
import { type WifiSecurity, wifiPayload } from '@/lib/qr-payload';
import { Download, QrCode as QrIcon } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

export default function QrCode() {
    const [kind, setKind] = useState<'text' | 'wifi'>('text');
    const [text, setText] = useState('');
    const [ssid, setSsid] = useState('');
    const [password, setPassword] = useState('');
    const [security, setSecurity] = useState<WifiSecurity>('WPA');
    const [hidden, setHidden] = useState(false);
    const [size, setSize] = useState(512);
    const [preview, setPreview] = useState<string | null>(null);
    const [tooLong, setTooLong] = useState(false);

    const payload = kind === 'text' ? text.trim() : ssid && (security === 'nopass' || password) ? wifiPayload(ssid, password, security, hidden) : '';

    useEffect(() => {
        let alive = true;
        const show = (url: string | null, failed = false) => {
            if (!alive) return;
            setPreview(url);
            setTooLong(failed);
        };
        if (!payload) show(null);
        else
            QRCode.toDataURL(payload, { width: size, margin: 4, errorCorrectionLevel: 'M' }).then(
                (url) => show(url),
                () => show(null, true),
            );

        return () => {
            alive = false;
        };
    }, [payload, size]);

    const download = async (type: 'png' | 'svg') => {
        try {
            if (type === 'svg') {
                const svg = await QRCode.toString(payload, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
                return downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg');
            }
            const canvas = document.createElement('canvas');
            await QRCode.toCanvas(canvas, payload, { width: size, margin: 4, errorCorrectionLevel: 'M' });
            canvas.toBlob((blob) => (blob ? downloadBlob(blob, 'qr-code.png') : toast.error('The picture could not be created.')));
        } catch (e) {
            toast.error('The QR code could not be created.');
            console.error(e);
        }
    };

    return (
        <ToolShell
            title="QR Code Generator"
            subtitle="Links, text and Wi-Fi • no expiry • 100% private"
            seoTitle="Free QR Code Generator – PNG & SVG, No Sign-Up"
            description="Create a QR code for a link, text or Wi-Fi network and download it as PNG or SVG. No sign-up, no expiry, nothing is sent to a server."
            url="/tools/qr-code"
            icon={QrIcon}
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Panel title="Content">
                    <Segmented
                        value={kind}
                        onChange={setKind}
                        options={[
                            { value: 'text', label: 'Link or text' },
                            { value: 'wifi', label: 'Wi-Fi' },
                        ]}
                    />
                    {kind === 'text' ? (
                        <Field label="Link or text">
                            <textarea
                                value={text}
                                onChange={(e) => setText(e.target.value)}
                                rows={5}
                                placeholder="https://example.com"
                                className={`${inputCls} h-auto py-2`}
                            />
                        </Field>
                    ) : (
                        <>
                            <Field label="Network name">
                                <input value={ssid} onChange={(e) => setSsid(e.target.value)} autoComplete="off" className={inputCls} />
                            </Field>
                            <Segmented
                                value={security}
                                onChange={setSecurity}
                                options={[
                                    { value: 'WPA', label: 'WPA/WPA2/WPA3' },
                                    { value: 'WEP', label: 'WEP' },
                                    { value: 'nopass', label: 'Open' },
                                ]}
                            />
                            {security !== 'nopass' && (
                                <Field label="Password" hint="Anyone who scans the code can read the password.">
                                    <input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" className={inputCls} />
                                </Field>
                            )}
                            <Check checked={hidden} onChange={setHidden}>
                                Hidden network
                            </Check>
                        </>
                    )}
                    <Range label="PNG size" value={size} min={256} max={2048} step={64} unit=" px" onChange={setSize} />
                </Panel>

                <Panel title="QR code">
                    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-4">
                        {preview ? (
                            <img src={preview} alt="Generated QR code" className="h-full w-full object-contain" />
                        ) : (
                            <p role="status" className="px-6 text-center text-sm text-neutral-600">
                                {tooLong ? 'Too much text for one QR code. Shorten it.' : 'Your QR code appears here.'}
                            </p>
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <Button disabled={!preview} onClick={() => download('png')}>
                            <Download className="mr-2 h-4 w-4" />
                            PNG
                        </Button>
                        <Button variant="outline" disabled={!preview} onClick={() => download('svg')}>
                            <Download className="mr-2 h-4 w-4" />
                            SVG
                        </Button>
                    </div>
                </Panel>
            </div>
        </ToolShell>
    );
}
