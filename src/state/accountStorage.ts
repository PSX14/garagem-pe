import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState } from '../domain/types';
import type { SharedReservationInput } from '../services/sharedReservations';
import type { SharedGaragePublication } from '../services/sharedGarages';
import { backupBeforeRemoteRestore, isAppState, STORAGE_KEY } from './persistence';

const ACCOUNT_PREFIX = '@garagem-pe/account/v1/';
const PENDING_RESERVATION_PREFIX = '@garagem-pe/pending-reservation/v1/';
const PENDING_PUBLICATION_PREFIX = '@garagem-pe/pending-publication/v1/';
const PENDING_GARAGE_CHANGE_PREFIX = '@garagem-pe/pending-garage-change/v1/';
const TUTORIAL_PREFIX = '@garagem-pe/tutorial/v1/';
export const CORRUPT_ACCOUNT_PREFIX = '@garagem-pe/account-corrupt/v1/';

function accountKey(userId: string): string {
  if (!userId.trim()) throw new Error('Conta inválida.');
  return `${ACCOUNT_PREFIX}${userId}`;
}

/** A preferência é local e separada por conta; não modifica os dados do aplicativo. */
export async function hasSeenTutorial(userId: string): Promise<boolean> {
  if (!userId.trim()) throw new Error('Conta inválida.');
  return (await AsyncStorage.getItem(`${TUTORIAL_PREFIX}${userId}`)) === 'seen';
}
export async function markTutorialSeen(userId: string): Promise<void> {
  if (!userId.trim()) throw new Error('Conta inválida.');
  await AsyncStorage.setItem(`${TUTORIAL_PREFIX}${userId}`, 'seen');
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identifier = /^[a-zA-Z0-9_-]{1,128}$/;
function pendingKey(userId: string): string {
  if (!uuid.test(userId)) throw new Error('Conta inválida.');
  return `${PENDING_RESERVATION_PREFIX}${userId}`;
}

function publicationKey(userId: string): string {
  if (!uuid.test(userId)) throw new Error('Conta inválida.');
  return `${PENDING_PUBLICATION_PREFIX}${userId}`;
}
export function isPublication(value: unknown): value is SharedGaragePublication {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !identifier.test(item.id) || !item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload)) return false;
  const p = item.payload as Record<string, unknown>;
  if (!p.availability || typeof p.availability !== 'object' || Array.isArray(p.availability)) return false;
  const availability = p.availability as Record<string, unknown>;
  const textFields = ['name', 'neighborhood', 'approximate_address', 'private_address', 'complement', 'landmark', 'description', 'rules', 'access_instructions', 'space_type'];
  const numberFields = ['price_per_hour_cents', 'capacity', 'latitude', 'longitude', 'width', 'length'];
  return textFields.every(key => typeof p[key] === 'string' && (p[key] as string).length <= 1000)
    && numberFields.every(key => typeof p[key] === 'number' && Number.isFinite(p[key]))
    && (p.price_per_day_cents === null || (typeof p.price_per_day_cents === 'number' && Number.isFinite(p.price_per_day_cents)))
    && Array.isArray(p.amenities) && p.amenities.every(v => typeof v === 'string')
    && Array.isArray(p.vehicle_types) && p.vehicle_types.every(v => typeof v === 'string')
    && Object.keys(availability).length === 3 && Array.isArray(availability.days)
    && availability.days.length > 0 && availability.days.length <= 7
    && availability.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    && typeof availability.opens === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(availability.opens)
    && typeof availability.closes === 'string' && /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(availability.closes)
    && Object.keys(p).length === 20 && Object.keys(item).length === 2;
}

export type PendingGarageChange =
  | { kind: 'status'; garageId: string; expectedRevision: number; requestId: string; active: boolean }
  | { kind: 'edit'; garageId: string; expectedRevision: number; requestId: string; payload: SharedGaragePublication['payload'] };

function garageChangeKey(userId: string): string {
  if (!uuid.test(userId)) throw new Error('Conta inválida.');
  return `${PENDING_GARAGE_CHANGE_PREFIX}${userId}`;
}
function isGarageChange(value: unknown): value is PendingGarageChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (Object.keys(item).length !== 5 || typeof item.garageId !== 'string' || !identifier.test(item.garageId)
    || typeof item.requestId !== 'string' || !uuid.test(item.requestId)
    || typeof item.expectedRevision !== 'number' || !Number.isSafeInteger(item.expectedRevision)
    || item.expectedRevision < 1 || item.expectedRevision >= Number.MAX_SAFE_INTEGER) return false;
  if (item.kind === 'status') return typeof item.active === 'boolean';
  return item.kind === 'edit' && isPublication({ id: item.garageId, payload: item.payload });
}
async function readGarageChange(userId: string): Promise<PendingGarageChange | null> {
  const raw = await AsyncStorage.getItem(garageChangeKey(userId));
  if (raw === null) return null;
  let item: unknown;
  try { item = JSON.parse(raw); } catch { throw new Error('A alteração pendente está inválida e foi preservada neste aparelho.'); }
  if (!isGarageChange(item)) throw new Error('A alteração pendente está inválida e foi preservada neste aparelho.');
  return item;
}
export function loadPendingGarageChange(userId: string): Promise<PendingGarageChange | null> {
  return serializePending(() => readGarageChange(userId));
}
export function savePendingGarageChange(userId: string, request: PendingGarageChange): Promise<void> {
  return serializePending(async () => {
    if (!isGarageChange(request)) throw new Error('Dados da alteração inválidos.');
    const old = await readGarageChange(userId);
    if (old && JSON.stringify(old) !== JSON.stringify(request)) throw new Error('Existe uma alteração pendente. Resolva a tentativa anterior antes de continuar.');
    if (!old) await AsyncStorage.setItem(garageChangeKey(userId), JSON.stringify(request));
  });
}
export function clearResolvedPendingGarageChange(userId: string, expected: PendingGarageChange): Promise<void> {
  return serializePending(async () => {
    const old = await readGarageChange(userId);
    if (!old || JSON.stringify(old) !== JSON.stringify(expected)) throw new Error('A alteração pendente mudou. Atualize suas vagas.');
    await AsyncStorage.removeItem(garageChangeKey(userId));
  });
}
async function readPublication(userId: string): Promise<SharedGaragePublication | null> {
  const stored = await AsyncStorage.getItem(publicationKey(userId));
  if (stored === null) return null;
  let value: unknown;
  try { value = JSON.parse(stored); } catch { throw new Error('A tentativa de publicação está inválida e foi preservada neste aparelho.'); }
  if (!isPublication(value)) throw new Error('A tentativa de publicação está inválida e foi preservada neste aparelho.');
  return value;
}
export function loadPendingPublication(userId: string): Promise<SharedGaragePublication | null> {
  return serializePending(() => readPublication(userId));
}
export function savePendingPublication(userId: string, request: SharedGaragePublication): Promise<void> {
  return serializePending(async () => {
    if (!isPublication(request)) throw new Error('Os dados da publicação são inválidos.');
    const old = await readPublication(userId);
    if (old && JSON.stringify(old) !== JSON.stringify(request)) throw new Error('Existe uma publicação pendente. Resolva a tentativa anterior antes de continuar.');
    if (!old) await AsyncStorage.setItem(publicationKey(userId), JSON.stringify(request));
  });
}
export function clearResolvedPendingPublication(userId: string, expected: SharedGaragePublication): Promise<void> {
  return serializePending(async () => {
    const old = await readPublication(userId);
    if (!old || JSON.stringify(old) !== JSON.stringify(expected)) throw new Error('A publicação pendente mudou. Atualize suas vagas.');
    await AsyncStorage.removeItem(publicationKey(userId));
  });
}
function isPendingReservation(value: unknown): value is SharedReservationInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && identifier.test(item.id)
    && typeof item.garageId === 'string' && identifier.test(item.garageId)
    && typeof item.vehicleId === 'string' && uuid.test(item.vehicleId)
    && typeof item.startAt === 'string' && Number.isFinite(Date.parse(item.startAt))
    && typeof item.endAt === 'string' && Number.isFinite(Date.parse(item.endAt)) && Date.parse(item.endAt) > Date.parse(item.startAt)
    && (item.billingMode === 'hour' || item.billingMode === 'day')
    && (item.paymentMethod === 'pix' || item.paymentMethod === 'card' || item.paymentMethod === 'cash')
    && item.agreementVersion === 'academico-1';
}
function samePending(a: SharedReservationInput, b: SharedReservationInput): boolean {
  return a.id === b.id && a.garageId === b.garageId && a.vehicleId === b.vehicleId && a.startAt === b.startAt && a.endAt === b.endAt
    && a.billingMode === b.billingMode && a.paymentMethod === b.paymentMethod && a.agreementVersion === b.agreementVersion;
}
let pendingQueue: Promise<unknown> = Promise.resolve();
function serializePending<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingQueue.then(operation);
  pendingQueue = result.catch(() => undefined);
  return result;
}
async function readPending(userId: string): Promise<SharedReservationInput | null> {
  const stored = await AsyncStorage.getItem(pendingKey(userId));
  if (stored === null) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(stored); } catch { throw new Error('A tentativa de reserva está inválida e foi preservada neste aparelho.'); }
  if (!isPendingReservation(parsed)) throw new Error('A tentativa de reserva está inválida e foi preservada neste aparelho.');
  return parsed;
}

/** Uma tentativa incerta permanece por conta até ser reconciliada explicitamente. */
export function loadPendingReservation(userId: string): Promise<SharedReservationInput | null> {
  return serializePending(() => readPending(userId));
}
export function savePendingReservation(userId: string, request: SharedReservationInput): Promise<void> {
  return serializePending(async () => {
    if (!isPendingReservation(request)) throw new Error('Os dados da tentativa são inválidos.');
    const key = pendingKey(userId);
    const current = await readPending(userId);
    if (current && !samePending(current, request)) throw new Error('Existe uma tentativa de reserva pendente. Consulte suas reservas antes de continuar.');
    if (!current) {
      const { id, garageId, vehicleId, startAt, endAt, billingMode, paymentMethod, agreementVersion } = request;
      await AsyncStorage.setItem(key, JSON.stringify({ id, garageId, vehicleId, startAt, endAt, billingMode, paymentMethod, agreementVersion }));
    }
  });
}
/** Chamar somente depois de confirmar o resultado ou resolver a tentativa. */
export function clearResolvedPendingReservation(userId: string, expected: SharedReservationInput): Promise<void> {
  return serializePending(async () => {
    if (!isPendingReservation(expected)) throw new Error('Os dados da tentativa são inválidos.');
    const current = await readPending(userId);
    if (!current || !samePending(current, expected)) throw new Error('A tentativa pendente mudou. Atualize as reservas antes de continuar.');
    await AsyncStorage.removeItem(pendingKey(userId));
  });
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

/** Preserve the existing account data before the user explicitly restores the demo. */
export async function resetAccountState(userId: string, state: AppState): Promise<void> {
  if (!isAppState(state)) throw new Error('Não foi possível restaurar: os novos dados são inválidos.');
  const key = accountKey(userId);
  const original = await AsyncStorage.getItem(key);
  if (original !== null) {
    let parsed: unknown;
    try { parsed = JSON.parse(original); } catch { parsed = null; }
    if (isAppState(parsed)) {
      await backupBeforeRemoteRestore(parsed, userId);
    } else {
      const prefix = `${CORRUPT_ACCOUNT_PREFIX}${encodeURIComponent(userId)}/${Date.now()}/`;
      let saved = false;
      for (let index = 0; index < 100; index += 1) {
        const backupKey = `${prefix}${String(index).padStart(2, '0')}`;
        if (await AsyncStorage.getItem(backupKey) !== null) continue;
        await AsyncStorage.setItem(backupKey, original);
        if (await AsyncStorage.getItem(backupKey) !== original) throw new Error('Não foi possível verificar a cópia de segurança.');
        saved = true;
        break;
      }
      if (!saved) throw new Error('Não foi possível criar uma cópia de segurança dos dados da conta.');
    }
  }
  await AsyncStorage.setItem(key, JSON.stringify(state));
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
