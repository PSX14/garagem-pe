import { describe, expect, it } from '@jest/globals';
import { authErrorMessage } from './authErrors';

describe('mensagens de autenticação', () => {
  it('orienta sobre conexão para erros de rede do Supabase em ambos os fluxos', () => {
    for (const operation of ['signup', 'login'] as const) {
      expect(authErrorMessage({ name: 'AuthRetryableFetchError', status: 0 }, operation)).toContain('internet');
      expect(authErrorMessage({ status: 503 }, operation)).toContain('serviço');
    }
  });
  it('distingue senha incorreta, e-mail não confirmado e limite de tentativas', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' }, 'login')).toContain('senha');
    expect(authErrorMessage({ code: 'email_not_confirmed' }, 'login')).toContain('Confirme');
    expect(authErrorMessage({ status: 429 }, 'signup')).toContain('Aguarde');
  });
  it('não divulga detalhes internos em falhas desconhecidas', () => {
    const error = { code: 'unknown', message: 'detalhe interno do servidor' };
    expect(authErrorMessage(error, 'signup')).not.toContain(error.message);
    expect(authErrorMessage(error, 'login')).not.toContain(error.message);
  });
});
