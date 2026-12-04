import type { AddressCandidate, ResolvedAddress } from '../screens/owner/AddressPicker';

export interface OsmCandidate extends AddressCandidate { resolved: ResolvedAddress }
const ENDPOINT = 'https://photon.komoot.io/api/';

/** Consulta explícita; não usada até que a pessoa escolha este provedor. */
export async function searchOpenStreetMap(input: string, signal?: AbortSignal): Promise<OsmCandidate[]> {
  const query = input.trim();
  if (query.length < 3) return [];
  if (query.length > 200) throw new Error('O texto do endereço é muito longo.');
  let response: Response;
  try {
    response = await fetch(`${ENDPOINT}?q=${encodeURIComponent(query)}&countrycode=BR&lang=pt&limit=5`, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Não foi possível conectar à busca de endereços. Confira sua internet.');
  }
  if (!response.ok) throw new Error('O serviço de endereços está indisponível. Tente novamente.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('features' in payload) || !Array.isArray(payload.features)) {
    throw new Error('O serviço de endereços retornou dados inválidos.');
  }
  const seen = new Set<string>();
  return payload.features.flatMap((item: unknown): OsmCandidate[] => {
    if (!item || typeof item !== 'object') return [];
    const feature = item as { properties?: Record<string, unknown>; geometry?: { type?: unknown; coordinates?: unknown } };
    const p = feature.properties;
    const coords = feature.geometry?.coordinates;
    if (!p || feature.geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length < 2) return [];
    if (typeof p.countrycode === 'string' && p.countrycode.toUpperCase() !== 'BR') return [];
    const [longitude, latitude] = coords;
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return [];
    const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
    const street = text(p.street); const number = text(p.housenumber);
    const name = text(p.name); const city = text(p.city); const district = text(p.district);
    const state = text(p.state); const postcode = text(p.postcode);
    const first = street ? `${street}${number ? `, ${number}` : ''}` : name;
    if (!first) return [];
    const label = [...new Set([first, district, city, state, postcode].filter(Boolean))].join(' · ');
    const type = text(p.osm_type); const osmId = p.osm_id;
    const id = /^[NWR]$/.test(type) && typeof osmId === 'number' && Number.isSafeInteger(osmId) ? `${type}-${osmId}` : `${latitude}:${longitude}:${label}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, label, resolved: { address: label, neighborhood: district, point: { latitude, longitude }, provider: 'openstreetmap' } }];
  }).slice(0, 5);
}
