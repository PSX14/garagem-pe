import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { loadPendingPublication, savePendingPublication } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { createSharedGarage, retrySharedGaragePublication } from './sharedGarages';

const account = '11111111-1111-4111-8111-111111111111';
const mockRpc = jest.fn<(name: string, args: unknown) => Promise<{ error: unknown }>>();
jest.mock('../lib/supabase', () => ({ supabase: { rpc: (...args: [string, unknown]) => mockRpc(...args) } }));
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); });

it('preserva e reenvia dados originais após falha de confirmação', async () => {
  const seed = createInitialState().garages[0];
  if (!seed) throw new Error('Vaga de teste ausente.');
  const garage = { ...seed, ownerId: 'local', photos: ['file:///1.jpg', 'file:///2.jpg', 'file:///3.jpg'] };
  mockRpc.mockResolvedValueOnce({ error: new Error('rede') }).mockResolvedValueOnce({ error: null });
  await expect(createSharedGarage(account, garage, true)).rejects.toThrow('preservada');
  expect(await loadPendingPublication(account)).not.toBeNull();
  await expect(createSharedGarage(account, { ...garage, name: 'Nome alterado' }, true)).rejects.toThrow('pendente');
  await expect(retrySharedGaragePublication(account)).resolves.toEqual({ pendingCleared: true });
  expect(mockRpc).toHaveBeenCalledTimes(2);
  expect(mockRpc.mock.calls[0]).toEqual(mockRpc.mock.calls[1]);
  expect(await loadPendingPublication(account)).toBeNull();
});

it('não envia sem autorização ou quando a conta mudou', async () => {
  const seed = createInitialState().garages[0];
  if (!seed) throw new Error('Vaga de teste ausente.');
  const garage = { ...seed, ownerId: 'local' };
  await expect(createSharedGarage(account, garage, false)).rejects.toThrow('autorização');
  jest.mocked(getRemoteUserId).mockResolvedValue('22222222-2222-4222-8222-222222222222');
  await expect(retrySharedGaragePublication(account)).rejects.toThrow('conta mudou');
  expect(mockRpc).not.toHaveBeenCalled();
});

it('isola tentativas por conta e preserva dados locais corrompidos', async () => {
  const key = `@garagem-pe/pending-publication/v1/${account}`;
  await AsyncStorage.setItem(key, '{inválido');
  await expect(loadPendingPublication(account)).rejects.toThrow('preservada');
  expect(await loadPendingPublication('22222222-2222-4222-8222-222222222222')).toBeNull();
  await expect(savePendingPublication(account, {} as never)).rejects.toThrow('inválidos');
  expect(await AsyncStorage.getItem(key)).toBe('{inválido');
});
