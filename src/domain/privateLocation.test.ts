import { describe, expect, it } from '@jest/globals';
import { createInitialState, validateGarage } from './model';
import { isAppState } from '../state/persistence';

describe('localização privada da vaga', () => {
  it('preserva o ponto confirmado sem alterar a região aproximada', () => {
    const garage = createInitialState().garages[0];
    if (!garage) throw new Error('Vaga de teste ausente.');
    const input = { ...garage, photos: ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'], privateLocation: { latitude: -8.076543, longitude: -34.876543, provider: 'openstreetmap' as const } };
    const result = validateGarage(input);
    expect(result.privateLocation).toEqual(input.privateLocation);
    expect(result.latitude).toBe(garage.latitude);
    expect(result.longitude).toBe(garage.longitude);
    expect(() => validateGarage({ ...input, privateLocation: { ...input.privateLocation, latitude: 91 } })).toThrow();
  });
  it('aceita estados antigos e rejeita coordenadas privadas inválidas no carregamento', () => {
    const state = createInitialState();
    const garage = state.garages[0];
    if (!garage) throw new Error('Vaga de teste ausente.');
    expect(isAppState(state)).toBe(true);
    const valid = { ...garage, privateLocation: { latitude: -8.07, longitude: -34.9, provider: 'openstreetmap' as const } };
    expect(isAppState({ ...state, garages: [valid, ...state.garages.slice(1)] })).toBe(true);
    const invalid = { ...valid, privateLocation: { ...valid.privateLocation, longitude: 181 } };
    expect(isAppState({ ...state, garages: [invalid, ...state.garages.slice(1)] })).toBe(false);
  });
});
