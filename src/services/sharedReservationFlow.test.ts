import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { loadPendingReservation, savePendingReservation } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { listSharedBookings, reserveSharedGarage } from './sharedReservations';
import type { SharedBooking, SharedReservationInput } from './sharedReservations';
import { reconcilePendingReservation, retryPendingReservation, submitSharedReservation } from './sharedReservationFlow';

jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('./sharedReservations', () => ({ listSharedBookings: jest.fn(), reserveSharedGarage: jest.fn() }));
const account = '11111111-1111-4111-8111-111111111111';
const request: SharedReservationInput = { id: 'reserva-1', garageId: 'vaga-1', vehicleId: '22222222-2222-4222-8222-222222222222', startAt: '2035-01-01T12:00:00Z', endAt: '2035-01-01T13:00:00Z', billingMode: 'hour', paymentMethod: 'pix', agreementVersion: 'academico-1' };
const booking: SharedBooking = { id: request.id, garageId: request.garageId, driverId: account, vehicleId: request.vehicleId, startAt: request.startAt, endAt: request.endAt, billingMode: 'hour', paymentMethod: 'pix', agreementVersion: 'academico-1', acceptedAt: '2030-01-01T00:00:00Z', total: 1000, commission: 150, net: 850, status: 'confirmed', code: '123456ABCDEF', vehicleType: 'car', garageName: 'Vaga', driverName: 'Pessoa', vehicleLabel: 'Carro', plate: 'ABC1234', hourlyPrice: 1000, dailyPrice: null };
beforeEach(async () => {
  jest.clearAllMocks(); await AsyncStorage.clear();
  jest.mocked(getRemoteUserId).mockResolvedValue(account);
});

it('preserva a tentativa quando a rede falha e a reutiliza na repetição', async () => {
  jest.mocked(reserveSharedGarage).mockRejectedValueOnce(new Error('Conexão interrompida')).mockResolvedValueOnce(booking);
  await expect(submitSharedReservation(account, request)).rejects.toThrow('Conexão interrompida');
  expect(await loadPendingReservation(account)).toEqual(request);
  await expect(retryPendingReservation(account)).resolves.toEqual({ booking, pendingCleared: true });
  expect(reserveSharedGarage).toHaveBeenLastCalledWith(account, request);
  expect(await loadPendingReservation(account)).toBeNull();
});
it('não descarta tentativa que ainda não aparece na consulta', async () => {
  await savePendingReservation(account, request);
  jest.mocked(listSharedBookings).mockResolvedValueOnce([]);
  await expect(reconcilePendingReservation(account)).resolves.toEqual({ status: 'unresolved', request });
  expect(await loadPendingReservation(account)).toEqual(request);
});
it('reconhece confirmação existente e limpa a tentativa correspondente', async () => {
  await savePendingReservation(account, request);
  jest.mocked(listSharedBookings).mockResolvedValueOnce([booking]);
  await expect(reconcilePendingReservation(account)).resolves.toEqual({ status: 'confirmed', booking, pendingCleared: true });
  expect(await loadPendingReservation(account)).toBeNull();
});
it('não apaga tentativa quando os dados recebidos divergem', async () => {
  await savePendingReservation(account, request);
  jest.mocked(listSharedBookings).mockResolvedValueOnce([{ ...booking, garageId: 'outra' }]);
  await expect(reconcilePendingReservation(account)).rejects.toThrow('não conferem');
  expect(await loadPendingReservation(account)).toEqual(request);
});
it('retorna confirmação mesmo se não puder limpar a tentativa local', async () => {
  jest.mocked(reserveSharedGarage).mockResolvedValueOnce(booking);
  const remove = jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(new Error('disco indisponível'));
  await expect(submitSharedReservation(account, request)).resolves.toEqual({ booking, pendingCleared: false });
  expect(await loadPendingReservation(account)).toEqual(request);
  remove.mockRestore();
});
it('não apresenta confirmação de outra conta após troca de sessão', async () => {
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce(request.vehicleId);
  jest.mocked(reserveSharedGarage).mockResolvedValueOnce(booking);
  await expect(submitSharedReservation(account, request)).rejects.toThrow('conta mudou');
  expect(await loadPendingReservation(account)).toEqual(request);
});
