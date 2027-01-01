import { getRandomBytes } from 'expo-crypto';
import { encode } from '../keys';

/** 32 random bytes, good enough for a secret key. */
export const random = () => encode(getRandomBytes(32));
