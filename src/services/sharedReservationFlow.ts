import { clearResolvedPendingReservation, loadPendingReservation, savePendingReservation } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { listSharedBookings, reserveSharedGarage } from './sharedReservations';
import type { SharedBooking, SharedReservationInput } from './sharedReservations';

export interface SharedReservationOutcome { booking: SharedBooking; pendingCleared: boolean }
export type PendingReconciliation = { status: 'none' } | { status: 'unresolved'; request: SharedReservationInput } | ({ status: 'confirmed' } & SharedReservationOutcome);

function matches(booking: SharedBooking, request: SharedReservationInput, account: string): boolean {
  return booking.id === request.id && booking.driverId === account && booking.garageId === request.garageId
    && booking.vehicleId === request.vehicleId && Date.parse(booking.startAt) === Date.parse(request.startAt)
    && Date.parse(booking.endAt) === Date.parse(request.endAt) && booking.billingMode === request.billingMode
    && booking.paymentMethod === request.paymentMethod && booking.agreementVersion === request.agreementVersion;
}
async function clearIfSameAccount(account: string, request: SharedReservationInput): Promise<boolean> {
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Consulte suas reservas ao entrar novamente.');
  try {
    await clearResolvedPendingReservation(account, request);
    return true;
  } catch { return false; }
}

/** Salva antes de enviar. Uma falha de rede mantém a tentativa intacta. */
export async function submitSharedReservation(account: string, request: SharedReservationInput): Promise<SharedReservationOutcome> {
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize as reservas.');
  await savePendingReservation(account, request);
  const booking = await reserveSharedGarage(account, request);
  if (!matches(booking, request, account)) throw new Error('A reserva retornou dados inconsistentes. Consulte suas reservas.');
  return { booking, pendingCleared: await clearIfSameAccount(account, request) };
}

/** A ausência na lista não prova que uma requisição anterior não está em andamento. */
export async function reconcilePendingReservation(account: string): Promise<PendingReconciliation> {
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize as reservas.');
  const pending = await loadPendingReservation(account);
  if (!pending) return { status: 'none' };
  const bookings = await listSharedBookings(account);
  const booking = bookings.find(item => item.id === pending.id);
  if (!booking) return { status: 'unresolved', request: pending };
  if (!matches(booking, pending, account)) throw new Error('Os dados da tentativa não conferem com a reserva. Nenhum dado foi apagado.');
  return { status: 'confirmed', booking, pendingCleared: await clearIfSameAccount(account, pending) };
}

/** Reenvia exatamente os mesmos dados e o mesmo ID, após solicitação explícita. */
export async function retryPendingReservation(account: string): Promise<SharedReservationOutcome> {
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize as reservas.');
  const pending = await loadPendingReservation(account);
  if (!pending) throw new Error('Não há tentativa pendente nesta conta.');
  return submitSharedReservation(account, pending);
}
