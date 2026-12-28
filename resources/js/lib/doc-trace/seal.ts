export interface SealEnvelope {
    /** The exact text the server signed. */
    payload: string;
    signature: string;
    version: number;
}

export interface SealCheck {
    /** `unsupported`: this browser has no Ed25519 in WebCrypto, so only the server's word is available. */
    signature: 'valid' | 'invalid' | 'unsupported';
    /** Does the hash inside the signed payload equal the SHA-256 computed here from the uploaded file? Null when no file was given. */
    fileMatches: boolean | null;
    /** Does the signed payload belong to the record shown? */
    codeMatches: boolean;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * Checks the Ed25519 seal in the browser against the site's public key, so a lying or compromised server answer
 * cannot pass: the signature must verify, and the signed hash must be the one computed here from the file itself.
 */
export async function checkSeal(seal: SealEnvelope, keys: Record<string, string>, code: string, fileSha256: string | null): Promise<SealCheck> {
    let signed: { code?: string; sha256?: string; v?: number };
    try {
        signed = JSON.parse(seal.payload);
    } catch {
        return { signature: 'invalid', fileMatches: null, codeMatches: false };
    }
    const codeMatches = signed.code === code && signed.v === seal.version;
    const fileMatches = fileSha256 === null ? null : signed.sha256 === fileSha256;
    const key = keys[String(seal.version)];
    if (!key) return { signature: 'invalid', fileMatches, codeMatches };

    try {
        const pub = await crypto.subtle.importKey('raw', bytes(key), { name: 'Ed25519' }, false, ['verify']);
        const ok = await crypto.subtle.verify('Ed25519', pub, bytes(seal.signature), new TextEncoder().encode(seal.payload));

        return { signature: ok ? 'valid' : 'invalid', fileMatches, codeMatches };
    } catch (e) {
        // importKey throws NotSupportedError where Ed25519 is missing; a malformed key or signature is a real failure
        return { signature: (e as DOMException).name === 'NotSupportedError' ? 'unsupported' : 'invalid', fileMatches, codeMatches };
    }
}
