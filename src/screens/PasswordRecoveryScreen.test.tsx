import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { PasswordRecoveryScreen } from './PasswordRecoveryScreen';

afterEach(() => { jest.restoreAllMocks(); });

it('solicita recuperação sem revelar se uma conta existe', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const onRequest = jest.fn(async (_email: string) => undefined);
  const screen = render(<PasswordRecoveryScreen mode="request" onBack={jest.fn()} onRequest={onRequest} onUpdate={jest.fn(async () => ({ cleared: true }))} />);
  fireEvent.changeText(screen.getByLabelText('E-mail'), 'pessoa@exemplo.com');
  await act(async () => { fireEvent.press(screen.getByText('Enviar instruções')); });
  expect(onRequest).toHaveBeenCalledWith('pessoa@exemplo.com');
  expect(alert).toHaveBeenCalledWith('Confira seu e-mail', expect.stringContaining('Se houver uma conta'));
});

it('mostra falha da validação e não confirma alteração', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const onUpdate = jest.fn(async (_password: string, _confirmation: string): Promise<{ cleared: boolean }> => { throw new Error('As senhas não coincidem.'); });
  const screen = render(<PasswordRecoveryScreen mode="reset" onBack={jest.fn()} onRequest={jest.fn(async () => undefined)} onUpdate={onUpdate} />);
  fireEvent.changeText(screen.getByLabelText('Nova senha'), 'Senha123!');
  fireEvent.changeText(screen.getByLabelText('Confirmar nova senha'), 'Senha1234!');
  await act(async () => { fireEvent.press(screen.getByText('Salvar nova senha')); });
  expect(alert).toHaveBeenCalledWith('Não foi possível continuar', 'As senhas não coincidem.');
});
