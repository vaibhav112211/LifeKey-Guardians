import crypto from "crypto";
import config from "../config/env";

export interface EncryptedData {
  encryptedText: string;
  iv: string;
  authTag: string;
}

class EncryptionService {
  private algorithm: string = config.ENCRYPTION_ALGORITHM;
  private key: Buffer;

  constructor() {
    // Ensure the key is 32 bytes for AES-256
    this.key = crypto.scryptSync(config.ENCRYPTION_KEY, "salt", 32);
  }

  /**
   * Encrypts a plain text string
   */
  encrypt(plainText: string): EncryptedData {
    try {
      const iv = crypto.randomBytes(16); // 16 bytes IV for AES
      const cipher = crypto.createCipher(this.algorithm, this.key);
      cipher.setAAD(Buffer.from("LifeKey-AuthData")); // Additional authentication data

      let encryptedText = cipher.update(plainText, "utf8", "hex");
      encryptedText += cipher.final("hex");

      const authTag = cipher.getAuthTag();

      return {
        encryptedText,
        iv: iv.toString("hex"),
        authTag: authTag.toString("hex"),
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error}`);
    }
  }

  /**
   * Decrypts an encrypted data object
   */
  decrypt(encryptedData: EncryptedData): string {
    try {
      const { encryptedText, iv, authTag } = encryptedData;

      const decipher = crypto.createDecipher(this.algorithm, this.key);
      decipher.setAAD(Buffer.from("LifeKey-AuthData"));
      decipher.setAuthTag(Buffer.from(authTag, "hex"));

      let decryptedText = decipher.update(encryptedText, "hex", "utf8");
      decryptedText += decipher.final("utf8");

      return decryptedText;
    } catch (error) {
      throw new Error(`Decryption failed: ${error}`);
    }
  }

  /**
   * Encrypts a string and returns a JSON string of the encrypted data
   */
  encryptToString(plainText: string): string {
    const encryptedData = this.encrypt(plainText);
    return JSON.stringify(encryptedData);
  }

  /**
   * Decrypts a JSON string of encrypted data
   */
  decryptFromString(encryptedString: string): string {
    try {
      const encryptedData: EncryptedData = JSON.parse(encryptedString);
      return this.decrypt(encryptedData);
    } catch (error) {
      throw new Error(`Failed to decrypt from string: ${error}`);
    }
  }

  /**
   * Generates a secure random password
   */
  generateSecurePassword(length: number = 16): string {
    const charset =
      "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let password = "";

    for (let i = 0; i < length; i++) {
      const randomIndex = crypto.randomInt(0, charset.length);
      password += charset[randomIndex];
    }

    return password;
  }

  /**
   * Generates a secure random token
   */
  generateToken(length: number = 32): string {
    return crypto.randomBytes(length).toString("hex");
  }

  /**
   * Hashes a password using bcrypt
   */
  async hashPassword(password: string): Promise<string> {
    const bcrypt = require("bcryptjs");
    const saltRounds = 12;
    return await bcrypt.hash(password, saltRounds);
  }

  /**
   * Verifies a password against its hash
   */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    const bcrypt = require("bcryptjs");
    return await bcrypt.compare(password, hash);
  }

  /**
   * Creates a digital signature for data integrity
   */
  createSignature(data: string): string {
    const signature = crypto
      .createHmac("sha256", this.key)
      .update(data)
      .digest("hex");
    return signature;
  }

  /**
   * Verifies a digital signature
   */
  verifySignature(data: string, signature: string): boolean {
    const expectedSignature = this.createSignature(data);
    return crypto.timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expectedSignature, "hex")
    );
  }

  /**
   * Generates a key derivation from a master password
   */
  deriveKey(masterPassword: string, salt: string): Buffer {
    return crypto.scryptSync(masterPassword, salt, 32);
  }

  /**
   * Generates a cryptographically secure salt
   */
  generateSalt(length: number = 16): string {
    return crypto.randomBytes(length).toString("hex");
  }

  /**
   * Encrypts multiple fields in an object
   */
  encryptObject(
    obj: Record<string, any>,
    fieldsToEncrypt: string[]
  ): Record<string, any> {
    const encryptedObj = { ...obj };

    fieldsToEncrypt.forEach((field) => {
      if (encryptedObj[field] !== undefined) {
        encryptedObj[field] = this.encryptToString(String(encryptedObj[field]));
      }
    });

    return encryptedObj;
  }

  /**
   * Decrypts multiple fields in an object
   */
  decryptObject(
    obj: Record<string, any>,
    fieldsToDecrypt: string[]
  ): Record<string, any> {
    const decryptedObj = { ...obj };

    fieldsToDecrypt.forEach((field) => {
      if (decryptedObj[field] !== undefined) {
        try {
          decryptedObj[field] = this.decryptFromString(decryptedObj[field]);
        } catch (error) {
          // If decryption fails, leave the field as is (might already be decrypted or invalid)
          console.warn(`Failed to decrypt field ${field}:`, error);
        }
      }
    });

    return decryptedObj;
  }
}

export default new EncryptionService();
