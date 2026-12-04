import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { loadPendingGarageChange } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { changeSharedGarageStatus, resolveSharedGarageChange, sendSharedGarageEdit } from './sharedGarageStatus';
import { resolvePendingGarageChange, retryPendingGarageChange, submitSharedGarageEdit, submitSharedGarageStatus } from './sharedGarageChangeFlow';

jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('./sharedGarageStatus', () => ({ changeSharedGarageStatus: jest.fn(), resolveSharedGarageChange: jest.fn(), sendSharedGarageEdit: jest.fn() }));
const account = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
beforeEach(async () => { await AsyncStorage.clear(); jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); });

it('preserva alteração após resposta incerta e reenvia os mesmos dados', async () => {
  jest.mocked(changeSharedGarageStatus).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ revision: 4, active: false });
  await expect(submitSharedGarageStatus(account, 'vaga-1', 3, false, requestId)).rejects.toThrow('rede');
  expect(await loadPendingGarageChange(other)).toBeNull();
  await expect(submitSharedGarageStatus(account, 'vaga-1', 3, true, other)).rejects.toThrow('pendente');
  await expect(retryPendingGarageChange(account)).resolves.toEqual({ revision: 4, pendingCleared: true });
  expect(jest.mocked(changeSharedGarageStatus).mock.calls[0]).toEqual(jest.mocked(changeSharedGarageStatus).mock.calls[1]);
  expect(await loadPendingGarageChange(account)).toBeNull();
});
it('conserva dados da edição mesmo se a vaga local mudar', async () => {
  const initial = createInitialState().garages[0];
  if (!initial) throw new Error('Vaga de teste ausente');
  const garage = { ...initial, ownerId: 'local', photos: ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'] };
  jest.mocked(sendSharedGarageEdit).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(2);
  await expect(submitSharedGarageEdit(account, garage, 1, requestId, true)).rejects.toThrow('rede');
  garage.name = 'Outro nome';
  await retryPendingGarageChange(account);
  expect(jest.mocked(sendSharedGarageEdit).mock.calls[0]).toEqual(jest.mocked(sendSharedGarageEdit).mock.calls[1]);
});
it('preserva tentativa inválida e não envia outra', async () => {
  const key = `@garagem-pe/pending-garage-change/v1/${account}`;
  await AsyncStorage.setItem(key, '{inválido');
  await expect(submitSharedGarageStatus(account, 'vaga-1', 1, false, requestId)).rejects.toThrow('preservada');
  expect(await AsyncStorage.getItem(key)).toBe('{inválido');
  expect(changeSharedGarageStatus).not.toHaveBeenCalled();
});
it('preserva tentativa quando a conta muda durante a operação', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce(account).mockResolvedValueOnce(other);
  jest.mocked(changeSharedGarageStatus).mockResolvedValueOnce({ revision: 2, active: false });
  await expect(submitSharedGarageStatus(account, 'vaga-1', 1, false, requestId)).rejects.toThrow('conta mudou');
  expect(await loadPendingGarageChange(account)).not.toBeNull();
});
it('descarta a tentativa somente depois da confirmação do servidor', async () => {
  jest.mocked(changeSharedGarageStatus).mockRejectedValueOnce(new Error('rede'));
  await expect(submitSharedGarageStatus(account, 'vaga-1', 1, false, requestId)).rejects.toThrow('rede');
  jest.mocked(resolveSharedGarageChange).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ status: 'cancelled', revision: null });
  await expect(resolvePendingGarageChange(account)).rejects.toThrow('rede');
  expect(await loadPendingGarageChange(account)).not.toBeNull();
  await expect(resolvePendingGarageChange(account)).resolves.toEqual({ status: 'cancelled', revision: null, pendingCleared: true });
  expect(await loadPendingGarageChange(account)).toBeNull();
});
it('informa quando o pedido pendente já foi aplicado', async () => {
  jest.mocked(changeSharedGarageStatus).mockRejectedValueOnce(new Error('rede'));
  await expect(submitSharedGarageStatus(account, 'vaga-1', 1, false, requestId)).rejects.toThrow('rede');
  jest.mocked(resolveSharedGarageChange).mockResolvedValueOnce({ status: 'applied', revision: 2 });
  await expect(resolvePendingGarageChange(account)).resolves.toEqual({ status: 'applied', revision: 2, pendingCleared: true });
});
