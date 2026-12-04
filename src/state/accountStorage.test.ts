import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { loadLatestReconciliationBackup, STORAGE_KEY } from './persistence';
import { CORRUPT_ACCOUNT_PREFIX, importLegacyState, loadAccountState, loadLegacyCandidate, persistAccountState, resetAccountState } from './accountStorage';

beforeEach(async () => { await AsyncStorage.clear(); });
afterEach(() => { jest.restoreAllMocks(); });

test('preserva os dados antigos sem associá-los automaticamente a nenhuma conta', async () => {
  const state = createInitialState();
  state.profile.email = 'gabriel@example.com';
  const original = JSON.stringify(state);
  await AsyncStorage.setItem(STORAGE_KEY, original);
  expect(await loadAccountState('outra-conta')).toBeNull();
  expect(await loadAccountState('conta-gabriel')).toBeNull();
  expect(await loadLegacyCandidate()).toEqual(state);
  expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(original);
});

test('importação confirmada preserva o original e não substitui dados existentes', async () => {
  const legacy = createInitialState();
  legacy.profile.name = 'Gabriel Santos';
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
  await importLegacyState('conta');
  expect(await loadAccountState('conta')).toEqual(legacy);
  expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(legacy));
  await expect(importLegacyState('conta')).rejects.toThrow('já possui dados');
});

test('mantém estados separados entre contas', async () => {
  const first = createInitialState();
  const second = createInitialState();
  first.profile.name = 'Gabriel Santos';
  second.profile.name = 'Hirla Andrade';
  await persistAccountState('primeira', first);
  await persistAccountState('segunda', second);
  expect((await loadAccountState('primeira'))?.profile.name).toBe('Gabriel Santos');
  expect((await loadAccountState('segunda'))?.profile.name).toBe('Hirla Andrade');
});

test('preserva o ponto privado somente no estado da conta que o salvou', async () => {
  const state = createInitialState();
  const garage = state.garages[0];
  if (!garage) throw new Error('Vaga de teste ausente.');
  const point = { latitude: -8.076543, longitude: -34.876543, provider: 'openstreetmap' as const };
  state.garages[0] = { ...garage, privateLocation: point };
  await persistAccountState('conta-a', state);
  await persistAccountState('conta-b', createInitialState());
  expect((await loadAccountState('conta-a'))?.garages[0]?.privateLocation).toEqual(point);
  expect((await loadAccountState('conta-b'))?.garages[0]?.privateLocation).toBeUndefined();
});

test('não substitui dados inválidos de uma conta', async () => {
  const key = '@garagem-pe/account/v1/conta';
  await AsyncStorage.setItem(key, '{inválido');
  await expect(loadAccountState('conta')).rejects.toThrow('Nenhum dado foi apagado');
  await expect(importLegacyState('conta')).rejects.toThrow('já possui dados');
  expect(await AsyncStorage.getItem(key)).toBe('{inválido');
});

test('restauração confirmada preserva o conteúdo inválido antes de substituí-lo', async () => {
  const key = '@garagem-pe/account/v1/conta';
  await AsyncStorage.setItem(key, '{inválido');
  const next = createInitialState();
  await resetAccountState('conta', next);
  const backups = (await AsyncStorage.getAllKeys()).filter(item => item.startsWith(CORRUPT_ACCOUNT_PREFIX));
  expect(backups).toHaveLength(1);
  expect(await AsyncStorage.getItem(backups[0]!)).toBe('{inválido');
  expect(await loadAccountState('conta')).toEqual(next);
});

test('restauração preserva dados válidos para recuperação posterior', async () => {
  const previous = createInitialState();
  previous.profile.name = 'Nome anterior';
  await persistAccountState('conta', previous);
  await resetAccountState('conta', createInitialState());
  expect(await loadLatestReconciliationBackup('conta')).toEqual(previous);
});

test('não restaura a conta se não for possível preservar o conteúdo inválido', async () => {
  const key = '@garagem-pe/account/v1/conta';
  await AsyncStorage.setItem(key, '{inválido');
  jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Armazenamento cheio'));
  await expect(resetAccountState('conta', createInitialState())).rejects.toThrow('Armazenamento cheio');
  expect(await AsyncStorage.getItem(key)).toBe('{inválido');
});

test('falha ao importar não remove os dados antigos', async () => {
  const original = JSON.stringify(createInitialState());
  await AsyncStorage.setItem(STORAGE_KEY, original);
  jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Armazenamento cheio'));
  await expect(importLegacyState('conta')).rejects.toThrow('Armazenamento cheio');
  expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(original);
});
