import { describe, expect, it, jest } from '@jest/globals';
import { createPasswordRecovery, recoveryCodeFromUrl, PASSWORD_RECOVERY_REDIRECT } from './passwordRecovery';

describe('recuperação de senha preparada', () => {
  it('aceita apenas o endereço e um código de retorno esperados', () => {
    expect(recoveryCodeFromUrl('garagempe://redefinir-senha?code=abc')).toBe('abc');
    for (const url of ['https://redefinir-senha?code=x', 'garagempe://outro?code=x', 'garagempe://usuario@redefinir-senha?code=x', 'garagempe://redefinir-senha:123?code=x', 'garagempe://redefinir-senha?code=x&code=y', 'garagempe://redefinir-senha?code=x#error', 'garagempe://redefinir-senha?error=expired&code=x']) {
      expect(recoveryCodeFromUrl(url)).toBeNull();
    }
  });
  it('exige código validado e senha forte antes de atualizar', async () => {
    const auth = {
      resetPasswordForEmail: jest.fn(async (_email: string, _options: { redirectTo: string }) => ({ error: null })),
      exchangeCodeForSession: jest.fn(async () => ({ error: null })),
      updateUser: jest.fn(async () => ({ error: null })),
      signOut: jest.fn(async (_options: { scope: 'local' }) => ({ error: null })),
    };
    const flow = createPasswordRecovery(auth, () => true);
    await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('link');
    await flow.request('  TESTE@EXEMPLO.COM ');
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('teste@exemplo.com', { redirectTo: PASSWORD_RECOVERY_REDIRECT });
    await flow.openCallback(`${PASSWORD_RECOVERY_REDIRECT}?code=codigo`);
    await expect(flow.updatePassword('fraca', 'fraca')).rejects.toThrow('8 caracteres');
    await expect(flow.updatePassword('Senha123!', 'Senha1234!')).rejects.toThrow('não coincidem');
    expect(auth.updateUser).not.toHaveBeenCalled();
    await expect(flow.updatePassword('Senha123!', 'Senha123!')).resolves.toEqual({ cleared: true });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('link');
  });
  it('não habilita mudança se o código falhar', async () => {
    const auth = { resetPasswordForEmail: jest.fn(async () => ({ error: null })), exchangeCodeForSession: jest.fn(async () => ({ error: new Error('detalhe') })), updateUser: jest.fn(async () => ({ error: null })), signOut: jest.fn(async () => ({ error: null })) };
    const flow = createPasswordRecovery(auth);
    await expect(flow.openCallback(`${PASSWORD_RECOVERY_REDIRECT}?code=x`)).rejects.toThrow('validar');
    await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('link');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it('não solicita recuperação quando criptografia segura não está disponível', async () => {
    const auth = { resetPasswordForEmail: jest.fn(async () => ({ error: null })), exchangeCodeForSession: jest.fn(async () => ({ error: null })), updateUser: jest.fn(async () => ({ error: null })), signOut: jest.fn(async () => ({ error: null })) };
    const flow = createPasswordRecovery(auth, () => false);
    await expect(flow.request('pessoa@exemplo.com')).rejects.toThrow('segura');
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
  it('não envia link quando o ambiente não consegue recebê-lo', async () => {
    const auth = { resetPasswordForEmail: jest.fn(async () => ({ error: null })), exchangeCodeForSession: jest.fn(async () => ({ error: null })), updateUser: jest.fn(async () => ({ error: null })), signOut: jest.fn(async () => ({ error: null })) };
    const flow = createPasswordRecovery(auth, () => true, () => { throw new Error('Use o aplicativo instalado.'); });
    await expect(flow.request('pessoa@exemplo.com')).rejects.toThrow('aplicativo instalado');
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
  it('não mistura operações enquanto uma solicitação está em andamento', async () => {
    let finish!: (value: { error: null }) => void;
    const pending = new Promise<{ error: null }>(resolve => { finish = resolve; });
    const auth = { resetPasswordForEmail: jest.fn(() => pending), exchangeCodeForSession: jest.fn(async () => ({ error: null })), updateUser: jest.fn(async () => ({ error: null })), signOut: jest.fn(async () => ({ error: null })) };
    const flow = createPasswordRecovery(auth, () => true);
    const request = flow.request('pessoa@exemplo.com');
    await expect(flow.openCallback(`${PASSWORD_RECOVERY_REDIRECT}?code=x`)).rejects.toThrow('Aguarde');
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    finish({ error: null });
    await request;
  });
});
