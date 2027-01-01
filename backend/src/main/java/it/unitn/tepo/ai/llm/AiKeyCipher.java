package it.unitn.tepo.ai.llm;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

// Cifratura chiave API a riposo: AES-GCM, IV casuale per record, master key da ambiente.
public final class AiKeyCipher {

    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private AiKeyCipher() {}

    public static boolean masterKeyConfigured(String masterKey) {
        return masterKey != null && masterKey.trim().length() >= 16;
    }

    public static String encrypt(String plaintext, String masterKey) {
        if (!masterKeyConfigured(masterKey)) {
            throw new IllegalStateException(
                    "TEPO_AI_MASTER_KEY non configurata sul server: impossibile salvare la chiave API");
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            new SecureRandom().nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(masterKey), new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(encrypted, 0, out, iv.length, encrypted.length);
            return Base64.getEncoder().encodeToString(out);
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Cifratura della chiave API non riuscita");
        }
    }

    // Restituisce null se master key assente o testo non decifrabile: mai eccezioni con segreti.
    public static String decrypt(String ciphertext, String masterKey) {
        if (ciphertext == null || ciphertext.isBlank() || !masterKeyConfigured(masterKey)) {
            return null;
        }
        try {
            byte[] raw = Base64.getDecoder().decode(ciphertext);
            if (raw.length <= IV_BYTES) return null;
            byte[] iv = new byte[IV_BYTES];
            System.arraycopy(raw, 0, iv, 0, IV_BYTES);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(masterKey), new GCMParameterSpec(TAG_BITS, iv));
            byte[] plain = cipher.doFinal(raw, IV_BYTES, raw.length - IV_BYTES);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception ex) {
            return null;
        }
    }

    // Impronta per la deduplica: HMAC-SHA256 della chiave con sottochiave
    // separata (derivata dalla master key con separazione di dominio), così
    // l'impronta non è un hash nudo della chiave e non aiuta a recuperarla.
    // Restituisce null senza master key: in quel caso il salvataggio della
    // chiave è comunque rifiutato da encrypt().
    public static String fingerprint(String plaintext, String masterKey) {
        if (plaintext == null || plaintext.isBlank() || !masterKeyConfigured(masterKey)) {
            return null;
        }
        try {
            Mac derive = Mac.getInstance("HmacSHA256");
            derive.init(key(masterKey));
            byte[] subKey = derive.doFinal(
                    "tepo-ai-key-fingerprint-v1".getBytes(StandardCharsets.UTF_8));
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(subKey, "HmacSHA256"));
            byte[] digest = mac.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (Exception ex) {
            return null;
        }
    }

    // Base64 da 16/24/32 byte usato com'è; altrimenti derivazione SHA-256 della passphrase.
    private static SecretKeySpec key(String masterKey) throws Exception {
        String trimmed = masterKey.trim();
        try {
            byte[] decoded = Base64.getDecoder().decode(trimmed);
            if (decoded.length == 16 || decoded.length == 24 || decoded.length == 32) {
                return new SecretKeySpec(decoded, "AES");
            }
        } catch (IllegalArgumentException ignored) {
            // Non base64: si deriva dalla passphrase.
        }
        byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(trimmed.getBytes(StandardCharsets.UTF_8));
        return new SecretKeySpec(digest, "AES");
    }
}
