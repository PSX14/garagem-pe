import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it } from '@jest/globals';
import { clearResolvedPendingReservation, loadPendingReservation, savePendingReservation } from './accountStorage';

const account = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const request = { id: 'reserva-1', garageId: 'vaga-1', vehicleId: other, startAt: '2035-01-01T12:00:00Z', endAt: '2035-01-01T13:00:00Z', billingMode: 'hour' as const, paymentMethod: 'pix' as const, agreementVersion: 'academico-1' as const };
beforeEach(async () => { await AsyncStorage.clear(); });

it('guarda e recupera a mesma tentativa, isolada por conta', async () => {
  await savePendingReservation(account, request);
  expect(await loadPendingReservation(account)).toEqual(request);
  expect(await loadPendingReservation(other)).toBeNull();
  await savePendingReservation(account, request);
  expect(await loadPendingReservation(account)).toEqual(request);
});
it('não grava campos adicionais fornecidos por engano', async () => {
  const withExtra = { ...request, detalhePrivado: 'não salvar' };
  await savePendingReservation(account, withExtra);
  expect(await loadPendingReservation(account)).toEqual(request);
});
it('não substitui nem remove uma tentativa diferente', async () => {
  await savePendingReservation(account, request);
  await expect(savePendingReservation(account, { ...request, id: 'reserva-2' })).rejects.toThrow('pendente');
  await expect(clearResolvedPendingReservation(account, { ...request, endAt: '2035-01-01T14:00:00Z' })).rejects.toThrow('mudou');
  expect(await loadPendingReservation(account)).toEqual(request);
  await clearResolvedPendingReservation(account, request);
  expect(await loadPendingReservation(account)).toBeNull();
});
it('serializa tentativas simultâneas e preserva a primeira', async () => {
  const results = await Promise.allSettled([savePendingReservation(account, request), savePendingReservation(account, { ...request, id: 'reserva-2' })]);
  expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
  expect(await loadPendingReservation(account)).toEqual(request);
});
it('preserva dados inválidos sem substituí-los', async () => {
  const key = `@garagem-pe/pending-reservation/v1/${account}`;
  await AsyncStorage.setItem(key, '{inválido');
  await expect(loadPendingReservation(account)).rejects.toThrow('preservada');
  await expect(savePendingReservation(account, request)).rejects.toThrow('preservada');
  expect(await AsyncStorage.getItem(key)).toBe('{inválido');
});
