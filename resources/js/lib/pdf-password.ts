// pdf-lib cannot encrypt; this fork can (AES-256). Only the password tool loads it.
const lib = () => import('@cantoo/pdf-lib');

export async function lockPdf(bytes: ArrayBuffer | Uint8Array, password: string): Promise<Uint8Array> {
    const { PDFDocument } = await lib();
    const doc = await PDFDocument.load(bytes);
    doc.encrypt({ userPassword: password, ownerPassword: password, algorithm: 'AES-256' });

    return doc.save();
}

/** Needs the password that opens the file; it is not a password cracker. */
export async function unlockPdf(bytes: ArrayBuffer | Uint8Array, password: string): Promise<Uint8Array> {
    const { PDFDocument } = await lib();

    return (await PDFDocument.load(bytes, { password })).save();
}

export async function isLocked(bytes: ArrayBuffer | Uint8Array): Promise<boolean> {
    const { PDFDocument } = await lib();

    return (await PDFDocument.load(bytes, { ignoreEncryption: true })).isEncrypted;
}

/**
 * Opens and prints without a password, but refuses changes. The owner password is random and never kept, so nobody holds the
 * key to lift the lock. PDF programs enforce this by convention only: the signed record is what proves a file is unchanged.
 */
export async function freezePdf(bytes: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
    const { PDFDocument } = await lib();
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const ownerPassword = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
    doc.encrypt({
        userPassword: '',
        ownerPassword,
        algorithm: 'AES-256',
        permissions: {
            printing: 'highResolution',
            contentAccessibility: true,
            modifying: false,
            copying: false,
            annotating: false,
            fillingForms: false,
            documentAssembly: false,
        },
    });

    return doc.save();
}
