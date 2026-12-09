import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * JSON storage on the device (localStorage on the web).
 *
 * Optional drafts tolerate unavailable storage and read as "nothing saved".
 * Explicit saves use strict mode so read/write failures reach the UI.
 */
export async function readJson<T>(key: string, { strict = false }: { strict?: boolean } = {}): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}

export async function writeJson(key: string, value: unknown, { strict = false }: { strict?: boolean } = {}): Promise<void> {
  try {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (strict) throw error;
    // A plan that is not remembered can simply be generated again.
  }
}
