import type { Amenity, VehicleType } from '../domain/types';
import { supabase } from '../lib/supabase';
import { getRemoteUserId } from './remoteState';

export interface SharedCatalogEntry {
  id: string; ownerId: string; name: string; neighborhood: string;
  pricePerHour: number; pricePerDay: number | null; capacity: number;
  amenities: Amenity[]; vehicleTypes: VehicleType[]; days: number[];
  opensMinute: number; closesMinute: number;
  verificationVotes: number;
}

const allowedAmenities: readonly string[] = ['covered', 'camera', 'accessible', 'electric', 'gate', 'lighting', 'attendant'];
const allowedVehicles: readonly string[] = ['car', 'motorcycle'];
const fields = 'id,owner_id,name,neighborhood,price_per_hour_cents,price_per_day_cents,capacity,amenities,vehicle_types,availability_days,opens_minute,closes_minute,active,verification_votes';

function integerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function decodeEntry(value: unknown): SharedCatalogEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Vaga remota inválida.');
  const row = value as Record<string, unknown>;
  const valid = typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 128
    && typeof row.owner_id === 'string' && row.owner_id.length > 0
    && typeof row.name === 'string' && row.name.trim().length >= 2 && row.name.length <= 100
    && typeof row.neighborhood === 'string' && row.neighborhood.trim().length >= 2 && row.neighborhood.length <= 100
    && integerIn(row.price_per_hour_cents, 100, 100000)
    && (row.price_per_day_cents === null || integerIn(row.price_per_day_cents, 100, 2400000))
    && integerIn(row.capacity, 1, 100)
    && Array.isArray(row.amenities) && row.amenities.every(item => typeof item === 'string' && allowedAmenities.includes(item))
    && Array.isArray(row.vehicle_types) && row.vehicle_types.length > 0 && row.vehicle_types.every(item => typeof item === 'string' && allowedVehicles.includes(item))
    && Array.isArray(row.availability_days) && row.availability_days.length >= 1 && row.availability_days.length <= 7 && row.availability_days.every(day => integerIn(day, 0, 6))
    && integerIn(row.opens_minute, 0, 1439) && integerIn(row.closes_minute, 1, 1440) && row.closes_minute > row.opens_minute
    && integerIn(row.verification_votes, 0, 2147483647) && row.active === true;
  if (!valid) throw new Error('O catálogo remoto contém dados inválidos. Tente novamente mais tarde.');
  return {
    id: row.id as string, ownerId: row.owner_id as string, name: row.name as string, neighborhood: row.neighborhood as string,
    pricePerHour: row.price_per_hour_cents as number, pricePerDay: row.price_per_day_cents as number | null,
    capacity: row.capacity as number, amenities: [...row.amenities as Amenity[]], vehicleTypes: [...row.vehicle_types as VehicleType[]],
    days: [...row.availability_days as number[]], opensMinute: row.opens_minute as number, closesMinute: row.closes_minute as number,
    verificationVotes: row.verification_votes as number,
  };
}

/** A leitura não substitui a cópia local e não habilita reservas. */
export async function readSharedCatalog(expectedUserId: string): Promise<SharedCatalogEntry[]> {
  if (!expectedUserId || await getRemoteUserId() !== expectedUserId) throw new Error('A conta mudou. Atualize o catálogo.');
  const entries: SharedCatalogEntry[] = [];
  const seen = new Set<string>();
  let expectedCount: number | null = null;
  const pageSize = 500;
  do {
    const { data, error, count } = await supabase.from('shared_garage_catalog').select(fields, { count: 'exact' }).eq('active', true).order('id', { ascending: true }).range(entries.length, entries.length + pageSize - 1);
    if (error) throw new Error('Não foi possível carregar o catálogo. Confira sua conexão e tente novamente.');
    if (await getRemoteUserId() !== expectedUserId) throw new Error('A conta mudou. Atualize o catálogo.');
    if (!Array.isArray(data)) throw new Error('O catálogo remoto retornou uma resposta inválida.');
    if (!integerIn(count, 0, Number.MAX_SAFE_INTEGER) || (expectedCount !== null && expectedCount !== count)) throw new Error('O catálogo remoto mudou ou está incompleto. Atualize e tente novamente.');
    expectedCount = count;
    if (entries.length + data.length > count || (data.length === 0 && entries.length < count)) throw new Error('O catálogo remoto está incompleto. Tente novamente mais tarde.');
    for (const item of data) {
      const entry = decodeEntry(item);
      if (seen.has(entry.id)) throw new Error('O catálogo remoto contém vagas duplicadas.');
      seen.add(entry.id);
      entries.push(entry);
    }
  } while (expectedCount !== null && entries.length < expectedCount);
  return entries;
}

/** A votação é uma indicação comunitária, não prova de propriedade. */
export async function voteForSharedGarage(expectedUserId: string, garageId: string): Promise<number> {
  if (!expectedUserId || !/^[a-zA-Z0-9_-]{1,128}$/.test(garageId) || await getRemoteUserId() !== expectedUserId) {
    throw new Error('Não foi possível identificar a conta ou a vaga.');
  }
  let result: unknown;
  try {
    const { data, error } = await supabase.rpc('vote_for_shared_garage', { p_id: garageId });
    if (error) throw error;
    result = data;
  } catch { throw new Error('Não foi possível registrar o voto. Atualize a vaga e tente novamente.'); }
  if (await getRemoteUserId() !== expectedUserId) throw new Error('A conta mudou. Atualize a vaga.');
  if (!integerIn(result, 0, 2147483647)) throw new Error('A votação retornou dados inválidos.');
  return result;
}
