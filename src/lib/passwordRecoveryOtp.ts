import { isValidAccountPassword } from './passwordRecovery';

type OtpAuth = {
  resetPasswordForEmail: (email: string) => Promise<{ error: unknown }>;
  verifyOtp: (params: { email: string; token: string; type: 'recovery' }) => Promise<{ data: { session: { user: { id: string } } | null }; error: unknown }>;
  updateUser: (attributes: { password: string }) => Promise<{ error: unknown }>;
  signOut: (options: { scope: 'local' }) => Promise<{ error: unknown }>;
};

/** Usar exclusivamente com um cliente Supabase de sessão isolada. */
export function createOtpPasswordRecovery(auth: OtpAuth) {
  let verified = false;
  let busy = false;
  async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (busy) throw new Error('Aguarde a operação em andamento.');
    busy = true;
    try { return await operation(); } finally { busy = false; }
  }
  const normalize = (email: string) => {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Informe um e-mail válido.');
    return value;
  };
  return {
    async request(email: string) {
      return exclusive(async () => {
        verified = false;
        const { error } = await auth.resetPasswordForEmail(normalize(email));
        if (error) throw new Error('Não foi possível solicitar o código. Confira sua conexão e tente novamente.');
      });
    },
    async verify(email: string, token: string) {
      return exclusive(async () => {
        verified = false;
        const address = normalize(email);
        if (!/^\d{6}$/.test(token)) throw new Error('Informe o código de 6 dígitos recebido por e-mail.');
        const { data, error } = await auth.verifyOtp({ email: address, token, type: 'recovery' });
        if (error || !data.session?.user.id) throw new Error('Código inválido ou expirado. Solicite outro e tente novamente.');
        verified = true;
      });
    },
    async updatePassword(password: string, confirmation: string) {
      return exclusive(async () => {
        if (!verified) throw new Error('Confirme o código recebido antes de alterar a senha.');
        if (!isValidAccountPassword(password)) throw new Error('Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.');
        if (password !== confirmation) throw new Error('As senhas não coincidem.');
        const { error } = await auth.updateUser({ password });
        if (error) throw new Error('Não foi possível alterar a senha. Tente novamente.');
        verified = false;
        try { const result = await auth.signOut({ scope: 'local' }); return { cleared: !result.error }; }
        catch { return { cleared: false }; }
      });
    },
    async cancel() {
      return exclusive(async () => { verified = false; try { await auth.signOut({ scope: 'local' }); } catch { /* A sessão principal é independente. */ } });
    },
  };
}
