import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getRemoteUserId } from './remoteState';
import { readSharedCatalog, voteForSharedGarage } from './sharedCatalog';
import { supabase } from '../lib/supabase';

const mockRead = jest.fn<(from: number, to: number) => Promise<{ data: unknown; error: { message: string } | null; count: number | null }>>();
const mockVote = jest.fn<() => Promise<{ data: unknown; error: { message: string } | null }>>();
jest.mock('./remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({
  supabase: { from: jest.fn(() => ({ select: () => ({ eq: () => ({ order: () => ({ range: mockRead }) }) }) })) },
}));

const row = {
  id: 'vaga-1', owner_id: 'proprietario', name: 'Vaga teste', neighborhood: 'Boa Viagem',
  price_per_hour_cents: 1200, price_per_day_cents: null, capacity: 1, amenities: ['covered'],
  vehicle_types: ['car'], availability_days: [0, 1], opens_minute: 0, closes_minute: 1440, active: true, verification_votes: 3,
};

beforeEach(() => {
  jest.clearAllMocks();
  (supabase as unknown as { rpc: typeof mockVote }).rpc = mockVote;
  jest.mocked(getRemoteUserId).mockResolvedValue('motorista');
});

it('registra um voto e rejeita retorno inválido ou troca de conta', async () => {
  mockVote.mockResolvedValueOnce({ data: 2, error: null });
  await expect(voteForSharedGarage('motorista', 'vaga-1')).resolves.toBe(2);
  mockVote.mockResolvedValueOnce({ data: -1, error: null });
  await expect(voteForSharedGarage('motorista', 'vaga-1')).rejects.toThrow('inválidos');
  jest.mocked(getRemoteUserId).mockResolvedValueOnce('motorista').mockResolvedValueOnce('outra');
  mockVote.mockResolvedValueOnce({ data: 3, error: null });
  await expect(voteForSharedGarage('motorista', 'vaga-1')).rejects.toThrow('conta mudou');
});

describe('catálogo remoto', () => {
  it('lê campos públicos com preços em centavos', async () => {
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 1 });
    await expect(readSharedCatalog('motorista')).resolves.toMatchObject([{ id: 'vaga-1', pricePerHour: 1200, closesMinute: 1440, verificationVotes: 3 }]);
  });
  it('não trata dados inválidos ou falha de rede como catálogo vazio', async () => {
    mockRead.mockResolvedValueOnce({ data: [{ ...row, capacity: -1 }], error: null, count: 1 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('dados inválidos');
    mockRead.mockResolvedValueOnce({ data: null, error: { message: 'detalhe interno' }, count: null });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('conexão');
  });
  it('descarta resposta quando a conta muda durante a leitura', async () => {
    jest.mocked(getRemoteUserId).mockResolvedValueOnce('motorista').mockResolvedValueOnce('outra-conta');
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 1 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('conta mudou');
  });
  it('recusa lista truncada, contagem ausente e identificadores duplicados', async () => {
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 2 }).mockResolvedValueOnce({ data: [], error: null, count: 2 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('incompleto');
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: null });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('incompleto');
    mockRead.mockResolvedValueOnce({ data: [row, row], error: null, count: 2 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('duplicadas');
  });
  it('reúne páginas sem perder vagas e detecta alteração de contagem', async () => {
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 2 }).mockResolvedValueOnce({ data: [{ ...row, id: 'vaga-2' }], error: null, count: 2 });
    await expect(readSharedCatalog('motorista')).resolves.toHaveLength(2);
    expect(mockRead).toHaveBeenNthCalledWith(1, 0, 499);
    expect(mockRead).toHaveBeenNthCalledWith(2, 1, 500);
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 2 }).mockResolvedValueOnce({ data: [{ ...row, id: 'vaga-2' }], error: null, count: 3 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('mudou');
  });
  it('descarta todas as páginas se a conta mudar durante a consulta', async () => {
    jest.mocked(getRemoteUserId).mockResolvedValueOnce('motorista').mockResolvedValueOnce('motorista').mockResolvedValueOnce('outra');
    mockRead.mockResolvedValueOnce({ data: [row], error: null, count: 2 }).mockResolvedValueOnce({ data: [{ ...row, id: 'vaga-2' }], error: null, count: 2 });
    await expect(readSharedCatalog('motorista')).rejects.toThrow('conta mudou');
  });
});
