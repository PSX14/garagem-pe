import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { searchOpenStreetMap } from './openStreetMapPlaces';

const oldFetch = globalThis.fetch;
const fetchMock = jest.fn<typeof fetch>();
beforeEach(() => { fetchMock.mockReset(); globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch; });
afterEach(() => { globalThis.fetch = oldFetch; });

describe('busca OpenStreetMap preparada', () => {
  it('não envia pesquisa curta e mapeia coordenadas GeoJSON na ordem correta', async () => {
    await expect(searchOpenStreetMap('ru')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { osm_type: 'N', osm_id: 10, street: 'Rua Teste', housenumber: '20', district: 'Centro', city: 'Recife', state: 'Pernambuco' }, geometry: { type: 'Point', coordinates: [-34.9, -8.06] } }] }) } as Response);
    const result = await searchOpenStreetMap('Rua Teste Recife');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'N-10', label: 'Rua Teste, 20 · Centro · Recife · Pernambuco', resolved: { provider: 'openstreetmap', point: { latitude: -8.06, longitude: -34.9 } } });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('countrycode=BR');
  });
  it('ignora pontos inválidos e não confunde falha de rede com lista vazia', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { name: 'Inválido' }, geometry: { type: 'Point', coordinates: [0, 100] } }] }) } as Response);
    await expect(searchOpenStreetMap('Rua Teste')).resolves.toEqual([]);
    fetchMock.mockRejectedValueOnce(new Error('detalhe interno'));
    await expect(searchOpenStreetMap('Rua Teste')).rejects.toThrow('Confira sua internet');
  });
});
