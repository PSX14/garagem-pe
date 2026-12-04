import { beforeEach, expect, it, jest } from '@jest/globals';
import { getRemoteUserId } from '../state/remoteState';
import { ensureSharedVehicle } from './sharedVehicles';

const account = '11111111-1111-4111-8111-111111111111';
const vehicleId = '33333333-3333-4333-8333-333333333333';
const mockRead = jest.fn<() => Promise<{ data: unknown; error: unknown }>>();
const mockInsert = jest.fn<(_data: unknown) => Promise<{ error: unknown }>>();
jest.mock('expo-crypto', () => ({ randomUUID: () => '33333333-3333-4333-8333-333333333333' }));
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mockRead }) }) }), insert: mockInsert }) } }));
const vehicle = { id: 'local-1', label: 'Carro azul', plate: 'ABC1D23', type: 'car' as const };
const row = { id: vehicleId, user_id: account, label: 'Carro azul', plate: 'ABC1D23', vehicle_type: 'car' };
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); });

it('associa veículo existente sem sobrescrever os dados', async () => {
  mockRead.mockResolvedValueOnce({ data: row, error: null });
  await expect(ensureSharedVehicle(account, vehicle)).resolves.toMatchObject({ id: vehicleId });
  expect(mockInsert).not.toHaveBeenCalled();
});
it('não substitui um veículo com a mesma placa e dados diferentes', async () => {
  mockRead.mockResolvedValueOnce({ data: { ...row, label: 'Outro veículo' }, error: null });
  await expect(ensureSharedVehicle(account, vehicle)).rejects.toThrow('dados diferentes');
  expect(mockInsert).not.toHaveBeenCalled();
});
it('confirma a criação após resposta perdida consultando a própria conta', async () => {
  mockRead.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: row, error: null });
  mockInsert.mockResolvedValueOnce({ error: new Error('rede') });
  await expect(ensureSharedVehicle(account, vehicle)).resolves.toMatchObject({ id: vehicleId });
  expect(mockInsert).toHaveBeenCalledTimes(1);
});
it('não grava se a conta mudar', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce('22222222-2222-4222-8222-222222222222');
  await expect(ensureSharedVehicle(account, vehicle)).rejects.toThrow('conta mudou');
  expect(mockInsert).not.toHaveBeenCalled();
});
it('não interpreta falha de consulta como veículo ausente', async () => {
  mockRead.mockResolvedValueOnce({ data: null, error: new Error('offline') });
  await expect(ensureSharedVehicle(account, vehicle)).rejects.toThrow('consultar');
  expect(mockInsert).not.toHaveBeenCalled();
});
it('não confirma resultado quando a conta muda durante a consulta', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce('22222222-2222-4222-8222-222222222222');
  mockRead.mockResolvedValueOnce({ data: row, error: null });
  await expect(ensureSharedVehicle(account, vehicle)).rejects.toThrow('conta mudou');
  expect(mockInsert).not.toHaveBeenCalled();
});
