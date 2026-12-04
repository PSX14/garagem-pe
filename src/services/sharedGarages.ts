import type { Garage } from '../domain/types';
import { validateGarage } from '../domain/validation';
import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';
import { clearResolvedPendingPublication, loadPendingPublication, savePendingPublication } from '../state/accountStorage';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = /^[a-zA-Z0-9_-]{1,128}$/;

/** Extrai apenas os campos necessários; fotos locais não são enviadas. */
export function sharedGaragePayload(garage: Garage, options?: { allowPaused?: boolean }) {
  if (garage.ownerId !== 'local' || !id.test(garage.id) || (!garage.active && !options?.allowPaused)) throw new Error('Escolha uma vaga ativa da sua conta.');
  const validated = validateGarage(garage);
  const coordinates = validated.privateLocation ?? { latitude: validated.latitude, longitude: validated.longitude };
  return {
    name: validated.name, neighborhood: validated.neighborhood,
    approximate_address: validated.approximateAddress, private_address: validated.address,
    complement: validated.complement, landmark: validated.landmark, description: validated.description,
    rules: validated.rules, access_instructions: validated.accessInstructions,
    price_per_hour_cents: validated.pricePerHour, price_per_day_cents: validated.pricePerDay,
    capacity: validated.capacity, amenities: validated.amenities, vehicle_types: validated.vehicleTypes,
    latitude: coordinates.latitude, longitude: coordinates.longitude, availability: validated.availability,
    space_type: validated.spaceType, width: validated.width, length: validated.length,
  };
}
export type SharedGaragePublication = { id: string; payload: ReturnType<typeof sharedGaragePayload> };

async function sendPending(account: string, request: SharedGaragePublication): Promise<{ pendingCleared: boolean }> {
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
  try {
    const { error } = await supabase.rpc('create_shared_garage', { p_id: request.id, p_data: request.payload, p_declaration: true });
    if (error) throw error;
  } catch { throw new Error('Não foi possível confirmar o anúncio. A tentativa foi preservada para nova consulta.'); }
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Consulte suas vagas ao entrar novamente.');
  try { await clearResolvedPendingPublication(account, request); return { pendingCleared: true }; }
  catch { return { pendingCleared: false }; }
}

/** A criação remota é explícita; uma resposta incerta não elimina dados locais. */
export async function createSharedGarage(account: string, garage: Garage, declared: boolean): Promise<{ pendingCleared: boolean }> {
  if (!declared) throw new Error('Confirme que você tem autorização para anunciar a vaga.');
  const request = { id: garage.id, payload: sharedGaragePayload(garage) };
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
  await savePendingPublication(account, request);
  return sendPending(account, request);
}

/** Reenvia exatamente a tentativa salva após solicitação explícita do usuário. */
export async function retrySharedGaragePublication(account: string): Promise<{ pendingCleared: boolean }> {
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
  const request = await loadPendingPublication(account);
  if (!request) throw new Error('Não há publicação pendente nesta conta.');
  return sendPending(account, request);
}
