import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// The phone keeps the login in its keychain. Browsers don't have one.
const web = Platform.OS === 'web';

export const load = (key) =>
  web
    ? Promise.resolve(localStorage.getItem(key))
    : SecureStore.getItemAsync(key);

export const save = (key, value) =>
  web
    ? Promise.resolve(localStorage.setItem(key, value))
    : SecureStore.setItemAsync(key, value);

export const remove = (key) =>
  web
    ? Promise.resolve(localStorage.removeItem(key))
    : SecureStore.deleteItemAsync(key);
