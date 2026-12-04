import { expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPasswordRecovery } from './passwordRecovery';
import { preparePkceCrypto } from './pkceCrypto';

jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digest: jest.fn(), getRandomValues: jest.fn() }));

it('usa o SDK real com S256 e armazenamento isolado, sem rede', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const responseBody: Record<string, unknown>[] = [];
  const fakeFetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    responseBody.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    const url = String(_url);
    const result = url.includes('/token?')
      ? { access_token: 'teste', refresh_token: 'teste-refresh', token_type: 'bearer', expires_in: 3600, user: { id: 'conta-ficticia', email: 'pessoa@exemplo.com' } }
      : url.endsWith('/user') ? { id: 'conta-ficticia', email: 'pessoa@exemplo.com' } : {};
    return { ok: true, json: async () => result } as Response;
  });
  const sdk = jest.requireActual<typeof import('@supabase/supabase-js')>('@supabase/supabase-js');
  const hashOfAbc = Uint8Array.from('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'.match(/../g)!, x => parseInt(x, 16));
  try {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, writable: true, value: undefined });
    const cryptoReady = await preparePkceCrypto(globalThis as unknown as Parameters<typeof preparePkceCrypto>[0], {
      random: array => { array.fill(123); return array; },
      sha256: async data => {
        const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
        return (bytes.length === 3 ? Uint8Array.from(hashOfAbc) : new Uint8Array(32).fill(23)).buffer;
      },
    });
    expect(cryptoReady).toBe(true);
    await AsyncStorage.clear();
    await AsyncStorage.setItem('sessao-principal', 'preservada');
    const client = sdk.createClient('https://teste.supabase.co', 'chave-publica-ficticia', {
      global: { fetch: fakeFetch as typeof fetch },
      auth: { storage: AsyncStorage, storageKey: 'recuperacao-teste', flowType: 'pkce', autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
    });
    const recovery = createPasswordRecovery(client.auth, () => cryptoReady);
    await recovery.request('pessoa@exemplo.com');
    expect(responseBody).toHaveLength(1);
    expect(responseBody[0]?.code_challenge_method).toBe('s256');
    expect(responseBody[0]?.code_challenge).toEqual(expect.any(String));
    expect(await AsyncStorage.getItem('sessao-principal')).toBe('preservada');
    expect((await AsyncStorage.getAllKeys()).some(key => key.startsWith('recuperacao-teste'))).toBe(true);
    await recovery.openCallback('garagempe://redefinir-senha?code=codigo-ficticio');
    expect(responseBody[1]?.auth_code).toBe('codigo-ficticio');
    expect(responseBody[1]?.code_verifier).toEqual(expect.any(String));
    await recovery.updatePassword('Senha123!', 'Senha123!');
    expect(responseBody[2]?.password).toBe('Senha123!');
    expect(await AsyncStorage.getItem('sessao-principal')).toBe('preservada');
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
    else Reflect.deleteProperty(globalThis, 'crypto');
    await AsyncStorage.clear();
  }
});
