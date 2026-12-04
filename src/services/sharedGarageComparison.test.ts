import { beforeEach, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { getRemoteUserId } from '../state/remoteState';
import { compareSharedGarage } from './sharedGarageComparison';
import { sharedGaragePayload } from './sharedGarages';

const account = '11111111-1111-4111-8111-111111111111';
const mockRead = jest.fn<() => Promise<{ data: unknown; error: unknown }>>();
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mockRead }) }) }) }) } }));
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); });

function fixture() {
  const source = createInitialState().garages[0];
  if (!source) throw new Error('Vaga ausente');
  const garage = { ...source, ownerId: 'local', photos: ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'] };
  const payload = sharedGaragePayload(garage, { allowPaused: true });
  const { space_type, width, length, ...fields } = payload;
  const row = { ...fields, id: garage.id, owner_id: account, revision: 5, authorized: true, space_type_snapshot: space_type, width_snapshot: String(width), length_snapshot: String(length) };
  return { garage, row };
}
it('compara campos e preserva uma cópia dos dados locais revisados', async () => {
  const { garage, row } = fixture();
  mockRead.mockResolvedValueOnce({ data: { ...row, name: 'Nome anterior', latitude: row.latitude + 1 }, error: null });
  const result = await compareSharedGarage(account, garage);
  expect(result?.differences).toEqual(['nome', 'latitude']);
  expect(result?.changes[0]).toEqual({ field: 'nome', before: 'Nome anterior', after: garage.name });
  expect(result?.revision).toBe(5);
  garage.name = 'Alteração posterior';
  expect(result?.payload.name).not.toBe(garage.name);
});
it('mostra valores anteriores e novos, inclusive a declaração de autorização', async () => {
  const { garage, row } = fixture();
  mockRead.mockResolvedValueOnce({ data: { ...row, authorized: false, price_per_hour_cents: 1000, complement: '' }, error: null });
  garage.pricePerHour = 2000;
  garage.complement = 'Portão lateral';
  const result = await compareSharedGarage(account, garage);
  expect(result?.changes).toEqual(expect.arrayContaining([
    { field: 'declaração de autorização', before: 'Não confirmada', after: 'Confirmada' },
    { field: 'complemento', before: 'Não informado', after: 'Portão lateral' },
  ]));
  expect(result?.changes.find(change => change.field === 'preço por hora')?.before).toMatch(/10,00/);
  expect(result?.changes.find(change => change.field === 'preço por hora')?.after).toMatch(/20,00/);
});
it('recusa resposta incompleta, vaga de outra conta e troca de conta', async () => {
  const { garage, row } = fixture();
  mockRead.mockResolvedValueOnce({ data: { ...row, availability: null }, error: null });
  await expect(compareSharedGarage(account, garage)).rejects.toThrow('incompletos');
  mockRead.mockResolvedValueOnce({ data: { ...row, owner_id: 'outra' }, error: null });
  await expect(compareSharedGarage(account, garage)).rejects.toThrow('inválidos');
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce('outra');
  mockRead.mockResolvedValueOnce({ data: row, error: null });
  await expect(compareSharedGarage(account, garage)).rejects.toThrow('conta mudou');
});
it('informa ausência sem propor substituição', async () => {
  const { garage } = fixture();
  mockRead.mockResolvedValueOnce({ data: null, error: null });
  await expect(compareSharedGarage(account, garage)).resolves.toBeNull();
});
it('considera equivalentes as listas dos mesmos elementos em ordem diferente', async () => {
  const { garage, row } = fixture();
  garage.amenities = ['covered', 'camera'];
  const remote = { ...row, amenities: ['camera', 'covered'] };
  mockRead.mockResolvedValueOnce({ data: remote, error: null });
  expect((await compareSharedGarage(account, garage))?.differences).toEqual([]);
});
