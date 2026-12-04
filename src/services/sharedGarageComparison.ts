import type { Garage } from '../domain/types';
import { money } from '../domain/pricing';
import { supabase } from '../lib/supabase';
import { isPublication } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { sharedGaragePayload } from './sharedGarages';
import type { SharedGaragePublication } from './sharedGarages';

type Payload = SharedGaragePublication['payload'];
export interface SharedGarageDifference { field: string; before: string; after: string }
export interface SharedGarageComparison { account: string; garageId: string; revision: number; payload: Payload; differences: string[]; changes: SharedGarageDifference[] }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = 'id,owner_id,revision,authorized,name,neighborhood,approximate_address,private_address,complement,landmark,description,rules,access_instructions,price_per_hour_cents,price_per_day_cents,capacity,amenities,vehicle_types,latitude,longitude,availability,space_type_snapshot,width_snapshot,length_snapshot';
const labels: Record<keyof Payload, string> = {
  name: 'nome', neighborhood: 'bairro', approximate_address: 'endereço aproximado', private_address: 'endereço privado',
  complement: 'complemento', landmark: 'ponto de referência', description: 'descrição', rules: 'regras', access_instructions: 'instruções de acesso',
  price_per_hour_cents: 'preço por hora', price_per_day_cents: 'preço por diária', capacity: 'capacidade', amenities: 'comodidades',
  vehicle_types: 'veículos aceitos', latitude: 'latitude', longitude: 'longitude', availability: 'disponibilidade',
  space_type: 'tipo de espaço', width: 'largura', length: 'comprimento',
};

function numeric(value: unknown): number | unknown {
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}
const displayLabels: Record<string, string> = {
  covered: 'coberta', camera: 'câmera', accessible: 'acessível', electric: 'carregador elétrico', gate: 'portão', lighting: 'iluminação', attendant: 'porteiro',
  car: 'carro', motorcycle: 'moto', garage: 'garagem', driveway: 'entrada privada', private_lot: 'terreno privado',
};
const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
function display(key: keyof Payload, value: unknown): string {
  if (value === null || value === '') return 'Não informado';
  if ((key === 'price_per_hour_cents' || key === 'price_per_day_cents') && typeof value === 'number') return money(value);
  if ((key === 'amenities' || key === 'vehicle_types') && Array.isArray(value)) return value.length ? value.map(item => displayLabels[String(item)] ?? String(item)).join(', ') : 'Nenhuma';
  if (key === 'availability' && value && typeof value === 'object') {
    const availability = value as Payload['availability'];
    return `${[...availability.days].sort((a, b) => a - b).map(day => weekdays[day] ?? String(day)).join(', ')} · ${availability.opens}–${availability.closes}`;
  }
  if (key === 'space_type' && typeof value === 'string') return displayLabels[value] ?? value;
  return String(value);
}
function comparable(key: keyof Payload, value: unknown): string {
  if ((key === 'amenities' || key === 'vehicle_types') && Array.isArray(value)) return JSON.stringify([...value].sort());
  if (key === 'availability' && value && typeof value === 'object' && !Array.isArray(value)) {
    const availability = value as Payload['availability'];
    return JSON.stringify({ days: [...availability.days].sort((a, b) => a - b), opens: availability.opens, closes: availability.closes });
  }
  return JSON.stringify(value);
}

/** Compara apenas dados da própria vaga, sem substituí-los automaticamente. */
export async function compareSharedGarage(account: string, garage: Garage): Promise<SharedGarageComparison | null> {
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
  // Cópia independente: a confirmação deve enviar os mesmos dados mostrados na comparação.
  const payload = JSON.parse(JSON.stringify(sharedGaragePayload(garage, { allowPaused: true }))) as Payload;
  const { data, error } = await supabase.from('garages').select(fields).eq('id', garage.id).eq('owner_id', account).maybeSingle();
  if (error) throw new Error('Não foi possível comparar o anúncio. Confira sua conexão.');
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
  if (data === null) return null;
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.id !== garage.id || data.owner_id !== account
    || typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) || data.revision < 1 || data.revision >= Number.MAX_SAFE_INTEGER
    || typeof data.authorized !== 'boolean') throw new Error('Dados remotos da vaga inválidos.');
  const row = data as Record<string, unknown>;
  const remote = Object.fromEntries(Object.keys(labels).map(key => {
    const column = key === 'space_type' ? 'space_type_snapshot' : key === 'width' ? 'width_snapshot' : key === 'length' ? 'length_snapshot' : key;
    return [key, key === 'width' || key === 'length' ? numeric(row[column]) : row[column]];
  }));
  if (!isPublication({ id: garage.id, payload: remote })) throw new Error('Os dados remotos da vaga estão incompletos. Nenhuma alteração foi feita.');
  const changes = (Object.keys(labels) as (keyof Payload)[])
    .filter(key => comparable(key, payload[key]) !== comparable(key, remote[key]))
    .map(key => ({ field: labels[key], before: display(key, remote[key]), after: display(key, payload[key]) }));
  if (!data.authorized) changes.push({ field: 'declaração de autorização', before: 'Não confirmada', after: 'Confirmada' });
  return { account, garageId: garage.id, revision: data.revision, payload, differences: changes.map(change => change.field), changes };
}
