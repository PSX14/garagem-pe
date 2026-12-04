import { beforeEach, expect, it, jest } from '@jest/globals';
import { getRemoteUserId } from '../state/remoteState';
import { supabase } from '../lib/supabase';
import { changeSharedBookingStatus, listSharedBookings, readSharedBookingAccess, reserveSharedGarage } from './sharedReservations';

const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>();
const mockList = jest.fn<() => Promise<{ data: unknown; count: number | null; error: { message: string } | null }>>();
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { rpc: mockRpc } }));
const account = '11111111-1111-4111-8111-111111111111';
const vehicle = '22222222-2222-4222-8222-222222222222';
const input = { id: 'reserva-1', garageId: 'vaga-1', vehicleId: vehicle, startAt: '2035-01-01T12:00:00Z', endAt: '2035-01-01T13:00:00Z', billingMode: 'hour' as const, paymentMethod: 'pix' as const, agreementVersion: 'academico-1' as const };
const row = { id: input.id, garage_id: input.garageId, driver_id: account, vehicle_id: vehicle, start_at: input.startAt, end_at: input.endAt,
  total_cents: 1000, commission_cents: 150, owner_net_cents: 850, billing_mode: 'hour', payment_method: 'pix', status: 'confirmed',
  booking_code: '123456ABCDEF', vehicle_type_snapshot: 'car', agreement_version: 'academico-1', agreement_accepted_at: '2030-01-01T00:00:00Z',
  garage_name_snapshot: 'Vaga', driver_name_snapshot: 'Pessoa', vehicle_label_snapshot: 'Carro', vehicle_plate_snapshot: 'ABC1234', hourly_price_snapshot: 1000, daily_price_snapshot: null };
beforeEach(() => {
  jest.clearAllMocks();
  (supabase as unknown as { rpc: typeof mockRpc }).rpc = mockRpc;
  (supabase as unknown as { from: unknown }).from = jest.fn(() => ({ select: () => ({ eq: () => ({ order: () => ({ limit: mockList }) }) }) }));
  jest.mocked(getRemoteUserId).mockResolvedValue(account);
});

it('consulta reservas sem tratar lista truncada ou falha como vazia', async () => {
  mockList.mockResolvedValueOnce({ data: [row], count: 1, error: null });
  await expect(listSharedBookings(account)).resolves.toMatchObject([{ id: input.id }]);
  mockList.mockResolvedValueOnce({ data: [row], count: 2, error: null });
  await expect(listSharedBookings(account)).rejects.toThrow('lista completa');
  mockList.mockResolvedValueOnce({ data: null, count: null, error: { message: 'offline' } });
  await expect(listSharedBookings(account)).rejects.toThrow('atualizar as reservas');
});
it('descarta lista ao trocar de conta e rejeita reservas repetidas', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce(vehicle);
  mockList.mockResolvedValueOnce({ data: [row], count: 1, error: null });
  await expect(listSharedBookings(account)).rejects.toThrow('conta mudou');
  jest.mocked(getRemoteUserId).mockResolvedValue(account);
  mockList.mockResolvedValueOnce({ data: [row, row], count: 2, error: null });
  await expect(listSharedBookings(account)).rejects.toThrow('inválidos');
});

it('envia uma reserva com aceite e valida a resposta', async () => {
  mockRpc.mockResolvedValueOnce({ data: row, error: null });
  await expect(reserveSharedGarage(account, input)).resolves.toMatchObject({ id: input.id, total: 1000, commission: 150, net: 850 });
  expect(mockRpc).toHaveBeenCalledWith('reserve_shared_garage', expect.objectContaining({ p_id: input.id, p_agreement: 'academico-1' }));
});
it('aceita uma única linha retornada como lista e recusa várias linhas', async () => {
  mockRpc.mockResolvedValueOnce({ data: [row], error: null });
  await expect(reserveSharedGarage(account, input)).resolves.toMatchObject({ id: input.id });
  mockRpc.mockResolvedValueOnce({ data: [row, row], error: null });
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('inválidos');
});
it('não usa resposta de outra conta ou com valores inconsistentes', async () => {
  mockRpc.mockResolvedValueOnce({ data: { ...row, driver_id: vehicle }, error: null });
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('inconsistentes');
  mockRpc.mockResolvedValueOnce({ data: { ...row, owner_net_cents: 900 }, error: null });
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('inválidos');
});
it('descarta a resposta se a conta mudar durante a operação', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce(vehicle);
  mockRpc.mockResolvedValueOnce({ data: row, error: null });
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('conta mudou');
});
it('orienta consultar a reserva após erro remoto sem divulgar detalhes internos', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'erro interno' } });
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('Consulte suas reservas');
  mockRpc.mockRejectedValueOnce(new Error('erro de conexão detalhado'));
  await expect(reserveSharedGarage(account, input)).rejects.toThrow('Consulte suas reservas');
});
it('valida a resposta de mudança de estado', async () => {
  mockRpc.mockResolvedValueOnce({ data: { ...row, status: 'cancelled' }, error: null });
  await expect(changeSharedBookingStatus(account, input.id, 'cancelled')).resolves.toMatchObject({ status: 'cancelled' });
  mockRpc.mockResolvedValueOnce({ data: row, error: null });
  await expect(changeSharedBookingStatus(account, input.id, 'cancelled')).rejects.toThrow('inconsistentes');
});
it('retorna somente os detalhes autorizados ou ausência de acesso', async () => {
  mockRpc.mockResolvedValueOnce({ data: [], error: null });
  await expect(readSharedBookingAccess(account, input.id)).resolves.toBeNull();
  mockRpc.mockResolvedValueOnce({ data: [{ private_address: 'Endereço', complement: '', landmark: '', access_instructions: 'Portão' }], error: null });
  await expect(readSharedBookingAccess(account, input.id)).resolves.toEqual({ address: 'Endereço', complement: '', landmark: '', instructions: 'Portão' });
  mockRpc.mockResolvedValueOnce({ data: [{ private_address: '' }], error: null });
  await expect(readSharedBookingAccess(account, input.id)).rejects.toThrow('inválidos');
});
