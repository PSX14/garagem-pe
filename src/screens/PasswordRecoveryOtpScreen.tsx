import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { BrandLogo, Button, Field, Screen, Txt } from '../ui/components';
import { colors } from '../ui/theme';

type Props = {
  onBack: () => void;
  onRequest: (email: string) => Promise<void>;
  onVerify: (email: string, token: string) => Promise<void>;
  onUpdate: (password: string, confirmation: string) => Promise<{ cleared: boolean }>;
};

export function PasswordRecoveryOtpScreen({ onBack, onRequest, onVerify, onUpdate }: Props) {
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (step === 'email') {
        await onRequest(email);
        setStep('code');
        Alert.alert('Confira seu e-mail', 'Se houver uma conta para esse endereço, você receberá um código. Confira também a pasta de spam.');
      } else if (step === 'code') {
        await onVerify(email, token);
        setToken(''); setStep('password');
      } else {
        const result = await onUpdate(password, confirmation);
        setPassword(''); setConfirmation('');
        Alert.alert('Senha alterada', result.cleared ? 'Use sua nova senha para entrar.' : 'A senha foi alterada, mas a sessão temporária não pôde ser encerrada.', [{ text: 'OK', onPress: onBack }]);
      }
    } catch (error) { Alert.alert('Não foi possível continuar', error instanceof Error ? error.message : 'Tente novamente.'); }
    finally { setBusy(false); }
  };
  const description = step === 'email' ? 'Informe o e-mail usado no cadastro.' : step === 'code' ? 'Digite o código de 6 dígitos enviado por e-mail.' : 'Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.';
  return <Screen keyboardAware><BrandLogo /><View style={{ gap: 8 }}><Txt variant="title">{step === 'password' ? 'Crie uma nova senha' : 'Recuperar senha'}</Txt><Txt color={colors.muted}>{description}</Txt></View>
    {step === 'email' && <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />}
    {step === 'code' && <Field label="Código de confirmação" value={token} onChangeText={value => setToken(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} />}
    {step === 'password' && <View style={{ gap: 16 }}><Field label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" /><Field label="Confirmar nova senha" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoCapitalize="none" autoComplete="new-password" /></View>}
    <Button title={busy ? 'Aguarde…' : step === 'email' ? 'Enviar código' : step === 'code' ? 'Confirmar código' : 'Salvar nova senha'} disabled={busy} onPress={submit} />
    <Button title="Voltar" variant="secondary" disabled={busy} onPress={onBack} />
  </Screen>;
}
