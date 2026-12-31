import { Algorithm, hash, verify } from '@node-rs/argon2';

const ARGON_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

// Valid Argon2id hash of a random throwaway string. Used so unknown emails
// take roughly the same time to reject as known emails with a wrong password.
const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$TPQb5QXWIr3bHXsYmifdjA$e6zF51R9Q2Porpfg6YD6Vmc1JO2WQq53gt/MK3VAeMI';

export async function hashPassword(password) {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(passwordHash, password) {
  if (!passwordHash || typeof passwordHash !== 'string') return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password) {
  try {
    await verify(DUMMY_HASH, password);
  } catch {
    // Always false; only the timing matters.
  }
  return false;
}
