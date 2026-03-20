import crypto from "crypto";

const ALGORITHM = "aes-256-cbc";

// Ensure the secret key is 32 bytes string
const getSecretKey = () => {
    const key = process.env.ENCRYPTION_KEY || "";
    if (!key) {
        if (process.env.NODE_ENV === "production") {
            throw new Error("ENCRYPTION_KEY is required in production. Set it in your environment variables.");
        }
        console.warn("[Encryption] ENCRYPTION_KEY is missing — using dev fallback (NOT safe for production).");
        return crypto.createHash('sha256').update(String("development_fallback_key")).digest('base64').substring(0, 32);
    }
    return crypto.createHash('sha256').update(String(key)).digest('base64').substring(0, 32);
};

export function encryptNote(text: string): string {
    try {
        if (!text) return text;
        const key = getSecretKey();
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(key), iv);
        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return `${iv.toString('hex')}:${encrypted}`;
    } catch (e) {
        console.error("Encryption error:", e);
        throw new Error("Failed to encrypt data.");
    }
}

export function decryptNote(hash: string): string {
    try {
        if (!hash) return hash;
        const [ivHex, encryptedHex] = hash.split(':');
        if (!ivHex || !encryptedHex) return hash; // might not be encrypted correctly, fallback
        
        const key = getSecretKey();
        const iv = Buffer.from(ivHex, 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(key), iv);
        let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (e) {
        console.error("Decryption error:", e);
        return "⚠️ Error desencriptando el apunte. Clave inválida.";
    }
}
