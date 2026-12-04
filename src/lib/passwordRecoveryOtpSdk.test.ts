import { expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createOtpPasswordRecovery } from './passwordRecoveryOtp';

it('solicita e verifica código com o SDK real e transporte fictício', async () => {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const fakeFetch = jest.fn(async (target: string | URL | Request, init?: RequestInit) => {
    const url = String(target);
    requests.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const session = { access_token: 'token-ficticio', refresh_token: 'refresh-ficticio', token_type: 'bearer', expires_in: 3600, user: { id: 'conta-ficticia', email: 'teste@exemplo.com' } };
    return { ok: true, json: async () => url.endsWith('/verify') ? session : url.endsWith('/user') ? session.user : {} } as Response;
  });
  const sdk = jest.requireActual<typeof import('@supabase/supabase-js')>('@supabase/supabase-js');
  await AsyncStorage.clear();
  await AsyncStorage.setItem('sessao-principal', 'preservada');
  try {
    const client = sdk.createClient('https://teste.supabase.co', 'chave-ficticia', { global: { fetch: fakeFetch as typeof fetch }, auth: { storage: AsyncStorage, storageKey: 'recuperacao-otp-teste', flowType: 'implicit', autoRefreshToken: false, persistSession: true, detectSessionInUrl: false } });
    const flow = createOtpPasswordRecovery(client.auth);
    await flow.request('teste@exemplo.com');
    await flow.verify('teste@exemplo.com', '123456');
    await flow.updatePassword('Senha123!', 'Senha123!');
    expect(requests[0]?.url).toContain('/recover');
    expect(requests[1]?.body).toMatchObject({ email: 'teste@exemplo.com', token: '123456', type: 'recovery' });
    expect(requests[2]?.body).toMatchObject({ password: 'Senha123!' });
    expect(await AsyncStorage.getItem('sessao-principal')).toBe('preservada');
  } finally { await AsyncStorage.clear(); }
});
