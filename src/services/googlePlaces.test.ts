import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getAddressDetails, isGooglePlacesConfigured, searchAddresses } from './googlePlaces';

const oldFetch = globalThis.fetch;
const oldKey = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
const fetchMock = jest.fn<typeof fetch>();
beforeEach(() => { fetchMock.mockReset(); globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch; process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = 'chave-de-teste'; });
afterEach(() => { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY; else process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = oldKey; });

describe('pesquisa de endereços Google', () => {
  it('não faz requisição sem configuração', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
    expect(isGooglePlacesConfigured()).toBe(false);
    await expect(searchAddresses('Rua de teste', 'sessao-1')).rejects.toThrow('não foi configurada');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('consulta sugestões e depois resolve o endereço escolhido com a mesma sessão', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ suggestions: [{ placePrediction: { placeId: 'place-1', text: { text: 'Rua de teste, Recife' } } }] }) } as Response);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'place-1', formattedAddress: 'Rua de teste, Recife', location: { latitude: -8.06, longitude: -34.9 }, addressComponents: [{ longText: 'Centro', types: ['neighborhood'] }] }) } as Response);
    await expect(searchAddresses('Rua de teste', 'sessao-1')).resolves.toEqual([{ placeId: 'place-1', description: 'Rua de teste, Recife' }]);
    await expect(getAddressDetails('place-1', 'sessao-1')).resolves.toMatchObject({ neighborhood: 'Centro', latitude: -8.06, longitude: -34.9 });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('sessionToken=sessao-1');
    expect(String(fetchMock.mock.calls[1]?.[0])).not.toContain('chave-de-teste');
  });
  it('rejeita identificadores e respostas sem localização válida', async () => {
    await expect(getAddressDetails('../invalido', 'sessao-1')).rejects.toThrow('Selecione');
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'place-1', formattedAddress: 'Rua de teste', location: { latitude: 100, longitude: 0 } }) } as Response);
    await expect(getAddressDetails('place-1', 'sessao-1')).rejects.toThrow('inválido');
  });
  it('mostra erro de conexão sem expor detalhes da requisição', async () => {
    fetchMock.mockRejectedValueOnce(new Error('detalhe interno'));
    await expect(searchAddresses('Rua de teste', 'sessao-1')).rejects.toThrow('Confira sua internet');
  });
});
