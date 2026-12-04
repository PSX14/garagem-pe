import { randomUUID } from 'expo-crypto';
import type { Vehicle, VehicleType } from '../domain/types';
import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';

export interface SharedVehicle { id: string; label: string; plate: string; type: VehicleType }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = 'id,user_id,label,plate,vehicle_type';

async function assertAccount(account: string) {
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize seus veículos.');
}
function decodeVehicle(value: unknown, account: string): SharedVehicle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Veículo remoto inválido.');
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !uuid.test(row.id) || row.user_id !== account
    || typeof row.label !== 'string' || row.label.trim().length < 2 || row.label.length > 80
    || typeof row.plate !== 'string' || !/^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$/.test(row.plate)
    || (row.vehicle_type !== 'car' && row.vehicle_type !== 'motorcycle')) throw new Error('Veículo remoto inválido.');
  return { id: row.id, label: row.label, plate: row.plate, type: row.vehicle_type };
}
async function findByPlate(account: string, plate: string): Promise<SharedVehicle | null> {
  const { data, error } = await supabase.from('vehicles').select(fields).eq('user_id', account).eq('plate', plate).maybeSingle();
  if (error) throw new Error('Não foi possível consultar o veículo. Tente novamente.');
  await assertAccount(account);
  return data === null ? null : decodeVehicle(data, account);
}

/** O envio é explícito; nunca edita nem apaga um veículo existente. */
export async function ensureSharedVehicle(account: string, vehicle: Vehicle): Promise<SharedVehicle> {
  const label = vehicle.label.trim();
  const plate = vehicle.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (label.length < 2 || label.length > 80 || !/^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$/.test(plate)
    || (vehicle.type !== 'car' && vehicle.type !== 'motorcycle')) throw new Error('Confira os dados do veículo.');
  await assertAccount(account);
  const match = (found: SharedVehicle): SharedVehicle => {
    if (found.label !== label || found.type !== vehicle.type) throw new Error('Já existe um veículo com esta placa e dados diferentes na conta.');
    return found;
  };
  const existing = await findByPlate(account, plate);
  if (existing) return match(existing);
  await assertAccount(account);
  const id = randomUUID();
  if (!uuid.test(id)) throw new Error('Não foi possível gerar a identificação do veículo.');
  try {
    const { error } = await supabase.from('vehicles').insert({ id, user_id: account, label, plate, vehicle_type: vehicle.type });
    if (error) throw error;
  } catch {
    // Uma resposta perdida ou concorrência não autoriza sobrescrever o registro.
    const retry = await findByPlate(account, plate);
    if (retry) return match(retry);
    throw new Error('Não foi possível confirmar o veículo. Consulte seus veículos antes de tentar novamente.');
  }
  await assertAccount(account);
  const saved = await findByPlate(account, plate);
  if (!saved || saved.id !== id) throw new Error('Não foi possível confirmar o veículo. Atualize a lista.');
  return match(saved);
}
