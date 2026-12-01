import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState } from '../domain/types';
import { backupBeforeRemoteRestore, isAppState, STORAGE_KEY } from './persistence';

const ACCOUNT_PREFIX = '@garagem-pe/account/v1/';
export const CORRUPT_ACCOUNT_PREFIX = '@garagem-pe/account-corrupt/v1/';

function accountKey(userId: string): string {
  if (!userId.trim()) throw new Error('Conta inválida.');
  return `${ACCOUNT_PREFIX}${userId}`;
}

/** Reads only data explicitly stored for this account. */
export async function loadAccountState(userId: string): Promise<AppState | null> {
  const stored = await AsyncStorage.getItem(accountKey(userId));
  if (stored !== null) {
    let parsed: unknown;
    try { parsed = JSON.parse(stored); } catch { throw new Error('Os dados desta conta estão inválidos. Nenhum dado foi apagado.'); }
    if (!isAppState(parsed)) throw new Error('Os dados desta conta estão inválidos. Nenhum dado foi apagado.');
    return parsed;
  }
  return null;
}

/** The caller must ask the user before associating this shared data with an account. */
export async function loadLegacyCandidate(): Promise<AppState | null> {
  const legacy = await AsyncStorage.getItem(STORAGE_KEY);
  if (!legacy) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(legacy); } catch { return null; }
  if (!isAppState(parsed)) return null;
  return parsed;
}

export async function persistAccountState(userId: string, state: AppState): Promise<void> {
  if (!isAppState(state)) throw new Error('Não foi possível salvar: os dados da conta estão inválidos.');
  await AsyncStorage.setItem(accountKey(userId), JSON.stringify(state));
}

/** Preserve the existing account data before the user explicitly restores the demo. */
export async function resetAccountState(userId: string, state: AppState): Promise<void> {
  if (!isAppState(state)) throw new Error('Não foi possível restaurar: os novos dados são inválidos.');
  const key = accountKey(userId);
  const original = await AsyncStorage.getItem(key);
  if (original !== null) {
    let parsed: unknown;
    try { parsed = JSON.parse(original); } catch { parsed = null; }
    if (isAppState(parsed)) {
      await backupBeforeRemoteRestore(parsed, userId);
    } else {
      const prefix = `${CORRUPT_ACCOUNT_PREFIX}${encodeURIComponent(userId)}/${Date.now()}/`;
      let saved = false;
      for (let index = 0; index < 100; index += 1) {
        const backupKey = `${prefix}${String(index).padStart(2, '0')}`;
        if (await AsyncStorage.getItem(backupKey) !== null) continue;
        await AsyncStorage.setItem(backupKey, original);
        if (await AsyncStorage.getItem(backupKey) !== original) throw new Error('Não foi possível verificar a cópia de segurança.');
        saved = true;
        break;
      }
      if (!saved) throw new Error('Não foi possível criar uma cópia de segurança dos dados da conta.');
    }
  }
  await AsyncStorage.setItem(key, JSON.stringify(state));
}

/** Invoke only after the person confirms that the old shared data belongs to them. */
export async function importLegacyState(userId: string): Promise<AppState> {
  const key = accountKey(userId);
  if (await AsyncStorage.getItem(key) !== null) {
    throw new Error('Esta conta já possui dados salvos. Nenhum dado foi substituído.');
  }
  const legacy = await loadLegacyCandidate();
  if (!legacy) throw new Error('Não foram encontrados dados antigos válidos para importar.');
  await AsyncStorage.setItem(key, JSON.stringify(legacy));
  return legacy;
}

const TUTORIAL_PREFIX = '@garagem-pe/tutorial/v1/';
/** A preferência é local e separada por conta; não modifica os dados do aplicativo. */
export async function hasSeenTutorial(userId: string): Promise<boolean> {
  if (!userId.trim()) throw new Error('Conta inválida.');
  return (await AsyncStorage.getItem(`${TUTORIAL_PREFIX}${userId}`)) === 'seen';
}
export async function markTutorialSeen(userId: string): Promise<void> {
  if (!userId.trim()) throw new Error('Conta inválida.');
  await AsyncStorage.setItem(`${TUTORIAL_PREFIX}${userId}`, 'seen');
}
