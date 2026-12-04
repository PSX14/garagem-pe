import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { supabase } from '../lib/supabase';
import { loadRemoteState, saveRemoteState } from './remoteState';

const mockMaybeSingle = jest.fn<() => Promise<{ data: unknown; error: { message: string; code?: string } | null }>>();
const mockFilter = jest.fn<(field: string, value: string) => unknown>();
jest.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(() => ({
      select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }),
      insert: () => ({ select: () => ({ maybeSingle: mockMaybeSingle }) }),
      update: () => ({ eq: (field: string, value: string) => {
        mockFilter(field, value);
        return { eq: (secondField: string, secondValue: string) => {
          mockFilter(secondField, secondValue);
          return { select: () => ({ maybeSingle: mockMaybeSingle }) };
        } };
      } }),
    })),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getUser).mockResolvedValue({ data: { user: { id: 'account-1' } }, error: null } as never);
});

describe('Leitura do backup remoto', () => {
  it('distingue backup ausente de dados inválidos', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(loadRemoteState()).resolves.toBeNull();
    mockMaybeSingle.mockResolvedValueOnce({ data: { payload: { invalid: true } }, error: null });
    await expect(loadRemoteState()).rejects.toThrow('cópia remota está inválida');
  });
  it('carrega um estado válido e rejeita erro de consulta', async () => {
    const state = createInitialState();
    mockMaybeSingle.mockResolvedValueOnce({ data: { payload: state, updated_at: '2030-01-01T00:00:00.000Z' }, error: null });
    await expect(loadRemoteState()).resolves.toEqual({ state, revision: '2030-01-01T00:00:00.000Z' });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(loadRemoteState()).rejects.toThrow('offline');
  });
  it('não interpreta falha de autenticação como backup ausente', async () => {
    jest.mocked(supabase.auth.getUser).mockResolvedValueOnce({ data: { user: null }, error: { message: 'offline' } } as never);
    await expect(loadRemoteState()).rejects.toThrow('verificar a conta');
    expect(mockMaybeSingle).not.toHaveBeenCalled();
  });
  it('não envia uma cópia quando a conta autenticada mudou', async () => {
    jest.mocked(supabase.auth.getUser).mockResolvedValueOnce({ data: { user: { id: 'account-2' } }, error: null } as never);
    await expect(saveRemoteState(createInitialState(), 'account-1', null)).rejects.toThrow('conta mudou');
    expect(supabase.from).not.toHaveBeenCalled();
  });
  it('identifica alteração concorrente sem substituir a cópia remota', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(saveRemoteState(createInitialState(), 'account-1', '2030-01-01T00:00:00.000Z')).resolves.toBeNull();
    expect(mockFilter).toHaveBeenCalledWith('user_id', 'account-1');
    expect(mockFilter).toHaveBeenCalledWith('updated_at', '2030-01-01T00:00:00.000Z');
  });
  it('interpreta inserção concorrente como conflito e confirma atualização bem-sucedida', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'duplicate', code: '23505' } });
    await expect(saveRemoteState(createInitialState(), 'account-1', null)).resolves.toBeNull();
    mockMaybeSingle.mockResolvedValueOnce({ data: { updated_at: '2030-01-01T00:00:01.000Z' }, error: null });
    await expect(saveRemoteState(createInitialState(), 'account-1', '2030-01-01T00:00:00.000Z')).resolves.toBe('2030-01-01T00:00:01.000Z');
  });
});


