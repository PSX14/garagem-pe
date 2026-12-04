/** Mensagens seguras para falhas de autenticação sem expor detalhes internos. */
export function authErrorMessage(error: { code?: string; name?: string; status?: number }, operation: 'signup' | 'login'): string {
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || (error.status !== undefined && error.status >= 500)) {
    return 'Não foi possível conectar ao serviço. Verifique sua internet e tente novamente em alguns minutos.';
  }
  if (error.status === 429 || error.code === 'over_request_rate_limit' || error.code === 'over_email_send_rate_limit') {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos antes de tentar novamente.';
  }
  if (operation === 'login' && error.code === 'email_not_confirmed') {
    return 'Confirme seu e-mail pelo link enviado antes de entrar. Confira também a pasta de spam.';
  }
  if (operation === 'login' && error.code === 'invalid_credentials') {
    return 'Confira o e-mail e a senha. Se você já tinha uma conta, use a senha cadastrada anteriormente.';
  }
  return operation === 'signup'
    ? 'Não foi possível concluir o cadastro agora. Confira os dados e tente novamente.'
    : 'Não foi possível entrar agora. Tente novamente em alguns minutos.';
}
