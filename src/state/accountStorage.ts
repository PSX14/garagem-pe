import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState } from '../domain/types';
import { isAppState, STORAGE_KEY } from './persistence';

const ACCOUNT_PREFIX = '@garagem-pe/account/v1/';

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
