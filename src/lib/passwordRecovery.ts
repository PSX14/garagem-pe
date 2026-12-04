import 'react-native-url-polyfill/auto';

/** O fluxo PKCE usa uma sessão separada para não substituir a conta ativa. */
export const PASSWORD_RECOVERY_REDIRECT = 'garagempe://redefinir-senha';

type RecoveryAuth = {
  resetPasswordForEmail: (email: string, options: { redirectTo: string }) => Promise<{ error: unknown }>;
  exchangeCodeForSession: (code: string) => Promise<{ error: unknown }>;
  updateUser: (attributes: { password: string }) => Promise<{ error: unknown }>;
  signOut: (options: { scope: 'local' }) => Promise<{ error: unknown }>;
};

export function recoveryCodeFromUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'garagempe:' || url.hostname !== 'redefinir-senha' || url.username || url.password || url.port || (url.pathname !== '' && url.pathname !== '/') || url.hash) return null;
    const codes = url.searchParams.getAll('code');
    if (codes.length !== 1 || !codes[0] || url.searchParams.has('error') || url.searchParams.has('error_code')) return null;
    return codes[0];
  } catch { return null; }
}

export function isValidAccountPassword(password: string): boolean {
  return password.length >= 8 && /[A-Z]/.test(password) && /\d/.test(password) && /[^\p{L}\p{N}\s]/u.test(password);
}

/** O SDK recorre a Math.random e PKCE plain quando WebCrypto está ausente. */
export function supportsSecurePkce(): boolean {
  return typeof globalThis.crypto !== 'undefined'
    && typeof globalThis.crypto.getRandomValues === 'function'
    && typeof globalThis.crypto.subtle?.digest === 'function'
    && typeof globalThis.TextEncoder !== 'undefined';
}

/** Não chamar com o cliente de autenticação principal. */
export function createPasswordRecovery(auth: RecoveryAuth, securePkceAvailable: () => boolean | Promise<boolean> = supportsSecurePkce, checkEnvironment: () => void = () => undefined) {
  let verified = false;
  let busy = false;
  async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (busy) throw new Error('Aguarde a operação em andamento.');
    busy = true;
    try { return await operation(); } finally { busy = false; }
  }
  return {
    async request(email: string) {
      return exclusive(async () => {
      verified = false;
      const normalized = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error('Informe um e-mail válido.');
      checkEnvironment();
      if (!await securePkceAvailable()) throw new Error('A recuperação segura não está disponível neste aparelho.');
      const { error } = await auth.resetPasswordForEmail(normalized, { redirectTo: PASSWORD_RECOVERY_REDIRECT });
      if (error) throw new Error('Não foi possível solicitar a recuperação. Confira sua conexão e tente novamente.');
      });
    },
    async openCallback(url: string) {
      return exclusive(async () => {
      verified = false;
      const code = recoveryCodeFromUrl(url);
      if (!code) throw new Error('O link de recuperação é inválido ou expirou. Solicite outro.');
      const { error } = await auth.exchangeCodeForSession(code);
      if (error) throw new Error('Não foi possível validar o link. Solicite outro no mesmo aparelho.');
      verified = true;
      });
    },
    async updatePassword(password: string, confirmation: string) {
      return exclusive(async () => {
      if (!verified) throw new Error('Abra um link de recuperação válido antes de alterar a senha.');
      if (!isValidAccountPassword(password)) throw new Error('Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.');
      if (password !== confirmation) throw new Error('As senhas não coincidem.');
      const { error } = await auth.updateUser({ password });
      if (error) throw new Error('Não foi possível alterar a senha. Tente novamente.');
      verified = false;
      // A sessão isolada não deve permanecer autenticada após a troca de senha.
      try {
        const result = await auth.signOut({ scope: 'local' });
        return { cleared: !result.error };
      } catch {
        return { cleared: false };
      }
      });
    },
    async cancel() {
      return exclusive(async () => {
      verified = false;
      try { await auth.signOut({ scope: 'local' }); } catch { /* A conta principal permanece separada. */ }
      });
    },
  };
}
