export interface PlaceSuggestion { placeId: string; description: string }
export interface PlaceDetails { placeId: string; address: string; neighborhood: string; latitude: number; longitude: number }

const API = 'https://places.googleapis.com/v1';
const PLACE_ID = /^[a-zA-Z0-9_-]{1,256}$/;
const TOKEN = /^[a-zA-Z0-9_-]{1,64}$/;

export function isGooglePlacesConfigured(): boolean { return Boolean(process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY?.trim()); }

function headers(fieldMask: string): Record<string, string> {
  const key = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
  if (!key?.trim()) throw new Error('A busca de endereços ainda não foi configurada.');
  return { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask };
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, init); }
  catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error('Não foi possível conectar ao serviço de endereços. Confira sua internet.');
  }
}

/** O token agrupa a pesquisa e a seleção; não é uma credencial. */
export function newPlacesSessionToken(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export async function searchAddresses(input: string, sessionToken: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const query = input.trim();
  if (query.length < 3) return [];
  if (query.length > 200 || !TOKEN.test(sessionToken)) throw new Error('Não foi possível pesquisar o endereço.');
  const response = await request(`${API}/places:autocomplete`, {
    method: 'POST', headers: headers('suggestions.placePrediction.placeId,suggestions.placePrediction.text.text'),
    body: JSON.stringify({ input: query, includedRegionCodes: ['br'], languageCode: 'pt-BR', sessionToken }), signal,
  });
  if (!response.ok) throw new Error('Não foi possível consultar endereços. Verifique a conexão e a configuração do Google.');
  const json: unknown = await response.json();
  if (!json || typeof json !== 'object' || !('suggestions' in json)) return [];
  const suggestions = (json as { suggestions: unknown }).suggestions;
  if (!Array.isArray(suggestions)) throw new Error('A busca retornou dados inválidos.');
  return suggestions.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('placePrediction' in entry)) return [];
    const prediction = (entry as { placePrediction: { placeId?: unknown; text?: { text?: unknown } } }).placePrediction;
    return prediction && typeof prediction.placeId === 'string' && PLACE_ID.test(prediction.placeId)
      && typeof prediction.text?.text === 'string' && prediction.text.text.trim()
      ? [{ placeId: prediction.placeId, description: prediction.text.text }] : [];
  }).slice(0, 5);
}

export async function getAddressDetails(placeId: string, sessionToken: string, signal?: AbortSignal): Promise<PlaceDetails> {
  if (!PLACE_ID.test(placeId) || !TOKEN.test(sessionToken)) throw new Error('Selecione um endereço da lista.');
  const response = await request(`${API}/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}&languageCode=pt-BR`, {
    headers: headers('id,formattedAddress,location,addressComponents'), signal,
  });
  if (!response.ok) throw new Error('Não foi possível carregar o endereço selecionado. Tente novamente.');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object') throw new Error('O endereço selecionado é inválido.');
  const row = data as { id?: unknown; formattedAddress?: unknown; location?: { latitude?: unknown; longitude?: unknown }; addressComponents?: unknown };
  const lat = row.location?.latitude; const lng = row.location?.longitude;
  if (row.id !== placeId || typeof row.formattedAddress !== 'string' || !row.formattedAddress.trim()
    || typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90
    || typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) throw new Error('O endereço selecionado é inválido.');
  const components: unknown[] = Array.isArray(row.addressComponents) ? row.addressComponents : [];
  const neighborhoodEntry = components.find((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const component = item as { types?: unknown; longText?: unknown };
    return typeof component.longText === 'string' && Array.isArray(component.types)
      && component.types.some(type => typeof type === 'string' && ['sublocality', 'sublocality_level_1', 'neighborhood'].includes(type));
  }) as { longText: string } | undefined;
  const neighborhood = neighborhoodEntry?.longText ?? '';
  return { placeId, address: row.formattedAddress, neighborhood, latitude: lat, longitude: lng };
}
