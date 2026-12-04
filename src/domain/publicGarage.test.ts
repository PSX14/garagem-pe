import { describe, expect, it } from '@jest/globals';
import { createInitialState } from './model';
import { toCatalogRow, toPublicGarage } from './publicGarage';

describe('catálogo público de vagas', () => {
  it('seleciona somente campos públicos, sem vazar dados privados ou caminhos de fotos', () => {
    const initialGarage = createInitialState().garages[0];
    if (!initialGarage) throw new Error('A vaga de teste não está disponível.');
    const garage = {
      ...initialGarage,
      address: 'ENDEREÇO PRIVADO',
      complement: 'COMPLEMENTO PRIVADO',
      accessInstructions: 'SENHA DO PORTÃO',
      photos: ['file:///foto-privada.jpg'],
      latitude: -8.123456,
      longitude: -34.123456,
      privateLocation: { latitude: -8.987654, longitude: -34.987654, provider: 'openstreetmap' as const },
      futurePrivateField: 'DADO PRIVADO FUTURO',
    };
    const publicGarage = toPublicGarage(garage);
    expect(publicGarage.name).toBe(garage.name);
    expect(publicGarage.availability).toEqual(garage.availability);
    const serialized = JSON.stringify(publicGarage);
    for (const privateValue of ['ENDEREÇO PRIVADO', 'COMPLEMENTO PRIVADO', 'SENHA DO PORTÃO', 'file:///', '-8.123456', '-34.123456', '-8.987654', '-34.987654', 'DADO PRIVADO FUTURO']) {
      expect(serialized).not.toContain(privateValue);
    }
    expect(publicGarage.availability.days).not.toBe(garage.availability.days);
  });

  it('prepara preços em centavos e aceita o fechamento às 24h sem expor dados privados', () => {
    const account = '11111111-1111-4111-8111-111111111111';
    const garage = createInitialState().garages[0];
    if (!garage) throw new Error('A vaga de teste não está disponível.');
    const owned = { ...garage, ownerId: 'local', photos: ['file:///1.jpg', 'file:///2.jpg', 'file:///3.jpg'] };
    const row = toCatalogRow({ ...owned, name: '  Vaga de teste  ', address: 'ENDEREÇO PRIVADO', availability: { days: [1, 0, 1, 0, 1, 0, 1, 0], opens: '00:00', closes: '24:00' } }, account);
    expect(row).toMatchObject({ owner_id: account, name: 'Vaga de teste', price_per_hour_cents: garage.pricePerHour, availability_days: [0, 1], opens_minute: 0, closes_minute: 1440 });
    expect(JSON.stringify(row)).not.toContain('ENDEREÇO PRIVADO');
    expect(() => toCatalogRow({ ...owned, availability: { days: [0], opens: '18:00', closes: '08:00' } }, account)).toThrow();
    expect(() => toCatalogRow(owned, '')).toThrow();
    expect(() => toCatalogRow(owned, 'conta-teste')).toThrow();
    expect(() => toCatalogRow({ ...owned, id: '../vaga' }, account)).toThrow();
    expect(() => toCatalogRow({ ...owned, ownerId: 'outra-pessoa' }, account)).toThrow();
    expect(() => toCatalogRow({ ...owned, authorized: false }, account)).toThrow();
  });
});
