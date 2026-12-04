import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { BrandLogo, Button, Field, Screen, Txt } from '../ui/components';
import { colors } from '../ui/theme';

type Props = {
  mode: 'request' | 'reset';
  onBack: () => void;
  onRequest: (email: string) => Promise<void>;
  onUpdate: (password: string, confirmation: string) => Promise<{ cleared: boolean }>;
};

/** Tela preparada para o fluxo de recuperação; a navegação ainda não a utiliza. */
export function PasswordRecoveryScreen({ mode, onBack, onRequest, onUpdate }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'request') {
        await onRequest(email);
        Alert.alert('Confira seu e-mail', 'Se houver uma conta para esse endereço, você receberá instruções. Confira também a pasta de spam e abra o link neste mesmo aparelho.');
      } else {
        const result = await onUpdate(password, confirmation);
        setPassword(''); setConfirmation('');
        Alert.alert('Senha alterada', result.cleared ? 'Use sua nova senha para entrar.' : 'A senha foi alterada, mas não foi possível encerrar a sessão temporária neste aparelho.', [{ text: 'OK', onPress: onBack }]);
      }
    } catch (error) {
      Alert.alert('Não foi possível continuar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally { setBusy(false); }
  };

  return <Screen keyboardAware>
    <BrandLogo />
    <View style={{ gap: 8 }}>
      <Txt variant="title">{mode === 'request' ? 'Recuperar senha' : 'Crie uma nova senha'}</Txt>
      <Txt color={colors.muted}>{mode === 'request' ? 'Informe o e-mail usado no cadastro para receber as instruções.' : 'Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.'}</Txt>
    </View>
    {mode === 'request'
      ? <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      : <View style={{ gap: 16 }}><Field label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" /><Field label="Confirmar nova senha" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoCapitalize="none" autoComplete="new-password" /></View>}
    <Button title={busy ? 'Aguarde…' : mode === 'request' ? 'Enviar instruções' : 'Salvar nova senha'} disabled={busy} onPress={submit} />
    <Button title="Voltar" variant="secondary" disabled={busy} onPress={onBack} />
  </Screen>;
}
