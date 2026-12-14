import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SALT_BYTES = 16;

export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_BYTES).toString("hex");
  const derived = scryptSync(password, salt, KEY_LENGTH).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt$")) {
    // Run dummy scrypt to keep timing consistent when account or password_hash is absent.
    scryptSync(password, "00000000000000000000000000000000", KEY_LENGTH);
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 3) {
    scryptSync(password, "00000000000000000000000000000000", KEY_LENGTH);
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    scryptSync(password, "00000000000000000000000000000000", KEY_LENGTH);
    return false;
  }

  const actualBuf = scryptSync(password, salt, KEY_LENGTH);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  return (
    actualBuf.length === expectedBuf.length &&
    timingSafeEqual(actualBuf, expectedBuf)
  );
}
