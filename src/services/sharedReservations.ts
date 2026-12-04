import type { BillingMode, BookingStatus, PaymentMethod, VehicleType } from '../domain/types';
import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';

export interface SharedBooking {
  id: string; garageId: string; driverId: string; vehicleId: string;
  startAt: string; endAt: string; total: number; commission: number; net: number;
  billingMode: BillingMode; paymentMethod: PaymentMethod; status: BookingStatus;
  code: string; vehicleType: VehicleType; agreementVersion: string; acceptedAt: string;
  garageName: string; driverName: string; vehicleLabel: string; plate: string; hourlyPrice: number; dailyPrice: number | null;
}
export interface SharedReservationInput {
  id: string; garageId: string; vehicleId: string; startAt: string; endAt: string;
  billingMode: BillingMode; paymentMethod: PaymentMethod; agreementVersion: 'academico-1';
}
export interface BookingAccessDetails { address: string; complement: string; landmark: string; instructions: string }

const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const time = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const bookingFields = 'id,garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,status,booking_code,vehicle_type_snapshot,agreement_version,agreement_accepted_at,garage_name_snapshot,driver_name_snapshot,vehicle_label_snapshot,vehicle_plate_snapshot,hourly_price_snapshot,daily_price_snapshot';

function decodeBooking(value: unknown): SharedBooking {
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new Error('A reserva retornou dados inválidos.');
    value = value[0];
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A reserva retornou dados inválidos.');
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !idPattern.test(row.id) || typeof row.garage_id !== 'string' || !idPattern.test(row.garage_id)
    || typeof row.driver_id !== 'string' || !uuidPattern.test(row.driver_id) || typeof row.vehicle_id !== 'string' || !uuidPattern.test(row.vehicle_id)
    || !time(row.start_at) || !time(row.end_at) || Date.parse(row.start_at) >= Date.parse(row.end_at)
    || !integer(row.total_cents) || !integer(row.commission_cents) || !integer(row.owner_net_cents)
    || row.total_cents !== row.commission_cents + row.owner_net_cents
    || !['hour', 'day'].includes(String(row.billing_mode)) || !['pix', 'card', 'cash'].includes(String(row.payment_method))
    || !['confirmed', 'active', 'completed', 'cancelled'].includes(String(row.status))
    || typeof row.booking_code !== 'string' || !/^[A-F0-9]{12}$/.test(row.booking_code)
    || !['car', 'motorcycle'].includes(String(row.vehicle_type_snapshot))
    || row.agreement_version !== 'academico-1' || !time(row.agreement_accepted_at)
    || typeof row.garage_name_snapshot !== 'string' || !row.garage_name_snapshot.trim()
    || typeof row.driver_name_snapshot !== 'string' || !row.driver_name_snapshot.trim()
    || typeof row.vehicle_label_snapshot !== 'string' || !row.vehicle_label_snapshot.trim()
    || typeof row.vehicle_plate_snapshot !== 'string' || !/^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$/.test(row.vehicle_plate_snapshot)
    || !integer(row.hourly_price_snapshot) || row.hourly_price_snapshot < 100
    || (row.daily_price_snapshot !== null && (!integer(row.daily_price_snapshot) || row.daily_price_snapshot < 100))) throw new Error('A reserva retornou dados inválidos.');
  return {
    id: row.id, garageId: row.garage_id, driverId: row.driver_id, vehicleId: row.vehicle_id,
    startAt: row.start_at, endAt: row.end_at, total: row.total_cents, commission: row.commission_cents, net: row.owner_net_cents,
    billingMode: row.billing_mode as BillingMode, paymentMethod: row.payment_method as PaymentMethod, status: row.status as BookingStatus,
    code: row.booking_code, vehicleType: row.vehicle_type_snapshot as VehicleType, agreementVersion: row.agreement_version, acceptedAt: row.agreement_accepted_at,
    garageName: row.garage_name_snapshot, driverName: row.driver_name_snapshot, vehicleLabel: row.vehicle_label_snapshot,
    plate: row.vehicle_plate_snapshot, hourlyPrice: row.hourly_price_snapshot, dailyPrice: row.daily_price_snapshot,
  };
}

async function assertAccount(account: string): Promise<void> {
  if (!uuidPattern.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize as reservas.');
}

async function callRpc(name: string, args: Record<string, unknown>, failure: string): Promise<unknown> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw error;
    return data;
  } catch { throw new Error(failure); }
}

/** A política do banco limita os resultados ao motorista ou proprietário. */
export async function listSharedBookings(account: string): Promise<SharedBooking[]> {
  await assertAccount(account);
  let data: unknown; let count: number | null;
  try {
    const result = await supabase.from('bookings').select(bookingFields, { count: 'exact' }).eq('agreement_version', 'academico-1').order('created_at', { ascending: false }).limit(1000);
    if (result.error) throw result.error;
    data = result.data;
    count = result.count;
  } catch { throw new Error('Não foi possível atualizar as reservas. Tente novamente.'); }
  await assertAccount(account);
  if (!Array.isArray(data) || !integer(count) || count !== data.length) throw new Error('Não foi possível carregar a lista completa de reservas.');
  const bookings = data.map(decodeBooking);
  if (new Set(bookings.map(booking => booking.id)).size !== bookings.length) throw new Error('A lista de reservas retornou dados inválidos.');
  return bookings;
}

/** Em caso de resposta incerta, consulte novamente usando o mesmo identificador. */
export async function reserveSharedGarage(account: string, input: SharedReservationInput): Promise<SharedBooking> {
  if (!idPattern.test(input.id) || !idPattern.test(input.garageId) || !uuidPattern.test(input.vehicleId)
    || !time(input.startAt) || !time(input.endAt) || Date.parse(input.endAt) <= Date.parse(input.startAt)
    || !['hour', 'day'].includes(input.billingMode) || !['pix', 'card', 'cash'].includes(input.paymentMethod)
    || input.agreementVersion !== 'academico-1') throw new Error('Confira os dados da reserva.');
  await assertAccount(account);
  const data = await callRpc('reserve_shared_garage', {
    p_id: input.id, p_garage_id: input.garageId, p_vehicle_id: input.vehicleId, p_start: input.startAt,
    p_end: input.endAt, p_mode: input.billingMode, p_payment: input.paymentMethod, p_agreement: input.agreementVersion,
  }, 'Não foi possível confirmar a reserva. Consulte suas reservas antes de tentar novamente.');
  await assertAccount(account);
  const booking = decodeBooking(data);
  if (booking.id !== input.id || booking.garageId !== input.garageId || booking.driverId !== account || booking.vehicleId !== input.vehicleId
    || Date.parse(booking.startAt) !== Date.parse(input.startAt) || Date.parse(booking.endAt) !== Date.parse(input.endAt)
    || booking.billingMode !== input.billingMode || booking.paymentMethod !== input.paymentMethod) throw new Error('A reserva retornou dados inconsistentes. Consulte suas reservas.');
  return booking;
}

export async function changeSharedBookingStatus(account: string, bookingId: string, status: BookingStatus): Promise<SharedBooking> {
  if (!idPattern.test(bookingId) || !['active', 'completed', 'cancelled'].includes(status)) throw new Error('Alteração de reserva inválida.');
  await assertAccount(account);
  const data = await callRpc('change_shared_booking_status', { p_id: bookingId, p_status: status }, 'Não foi possível alterar a reserva. Atualize a lista e tente novamente.');
  await assertAccount(account);
  const booking = decodeBooking(data);
  if (booking.id !== bookingId || booking.status !== status) throw new Error('A reserva retornou dados inconsistentes. Atualize a lista.');
  return booking;
}

export async function readSharedBookingAccess(account: string, bookingId: string): Promise<BookingAccessDetails | null> {
  if (!idPattern.test(bookingId)) throw new Error('Reserva inválida.');
  await assertAccount(account);
  const data = await callRpc('shared_booking_access_details', { p_id: bookingId }, 'Não foi possível carregar as instruções da vaga.');
  await assertAccount(account);
  if (!Array.isArray(data) || data.length > 1) throw new Error('As instruções retornaram dados inválidos.');
  if (!data.length) return null;
  const row: unknown = data[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('As instruções retornaram dados inválidos.');
  const fields = row as Record<string, unknown>;
  if (typeof fields.private_address !== 'string' || !fields.private_address.trim() || typeof fields.complement !== 'string'
    || typeof fields.landmark !== 'string' || typeof fields.access_instructions !== 'string') throw new Error('As instruções retornaram dados inválidos.');
  return { address: fields.private_address, complement: fields.complement, landmark: fields.landmark, instructions: fields.access_instructions };
}
