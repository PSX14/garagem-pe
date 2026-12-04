import { expect, it, jest } from '@jest/globals';
import { createOtpPasswordRecovery } from './passwordRecoveryOtp';

function setup() {
  const auth = {
    resetPasswordForEmail: jest.fn(async (_email: string) => ({ error: null })),
    verifyOtp: jest.fn(async (_params: { email: string; token: string; type: 'recovery' }) => ({ data: { session: { user: { id: 'teste' } } }, error: null })),
    updateUser: jest.fn(async (_attributes: { password: string }) => ({ error: null })),
    signOut: jest.fn(async (_options: { scope: 'local' }) => ({ error: null })),
  };
  return { auth, flow: createOtpPasswordRecovery(auth) };
}

it('solicita código e somente altera senha depois de validação com Supabase', async () => {
  const { flow, auth } = setup();
  await flow.request(' TESTE@EXEMPLO.COM ');
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('teste@exemplo.com');
  await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('código');
  await expect(flow.verify('teste@exemplo.com', '123')).rejects.toThrow('6 dígitos');
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  await flow.verify('teste@exemplo.com', '123456');
  expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'teste@exemplo.com', token: '123456', type: 'recovery' });
  await expect(flow.updatePassword('Senha123!', 'Senha123!')).resolves.toEqual({ cleared: true });
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

it('recusa a alteração quando não houve sessão validada e após cancelamento', async () => {
  const { flow, auth } = setup();
  auth.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: null } as never);
  await expect(flow.verify('teste@exemplo.com', '123456')).rejects.toThrow('Código inválido');
  await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('código');
  await flow.verify('teste@exemplo.com', '123456');
  await flow.cancel();
  await expect(flow.updatePassword('Senha123!', 'Senha123!')).rejects.toThrow('código');
  expect(auth.updateUser).not.toHaveBeenCalled();
});
