import { describe, expect, it } from '@jest/globals';
import { createInitialState } from '../../domain/model';
import { initialDraft, withConfirmedAddress } from './garageForm';

describe('endereço confirmado', () => {
  it('guarda o ponto exato separadamente do ponto público e preserva o cadastro', () => {
    const garage = createInitialState().garages[0];
    if (!garage) throw new Error('Vaga de teste ausente.');
    const draft = initialDraft(garage);
    const updated = withConfirmedAddress(draft, {
      address: 'Rua de teste, 10', neighborhood: 'Centro',
      point: { latitude: -8.076543, longitude: -34.876543 }, provider: 'openstreetmap',
    });
    expect(updated.address).toBe('Rua de teste, 10');
    expect(updated.privateLocation?.latitude).toBe(-8.076543);
    expect(updated.latitude).toBe(draft.latitude);
    expect(updated.longitude).toBe(draft.longitude);
    expect(updated.approximateAddress).toBe('');
    expect(updated.photos).toEqual(draft.photos);
  });
});
