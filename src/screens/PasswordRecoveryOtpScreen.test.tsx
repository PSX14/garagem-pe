import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { PasswordRecoveryOtpScreen } from './PasswordRecoveryOtpScreen';

afterEach(() => { jest.restoreAllMocks(); });

it('percorre e-mail, código e alteração sem usar link', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const onRequest = jest.fn(async (_email: string) => undefined);
  const onVerify = jest.fn(async (_email: string, _token: string) => undefined);
  const onUpdate = jest.fn(async (_password: string, _confirmation: string) => ({ cleared: true }));
  const screen = render(<PasswordRecoveryOtpScreen onBack={jest.fn()} onRequest={onRequest} onVerify={onVerify} onUpdate={onUpdate} />);
  fireEvent.changeText(screen.getByLabelText('E-mail'), 'teste@exemplo.com');
  await act(async () => { fireEvent.press(screen.getByText('Enviar código')); });
  fireEvent.changeText(screen.getByLabelText('Código de confirmação'), '123456');
  await act(async () => { fireEvent.press(screen.getByText('Confirmar código')); });
  fireEvent.changeText(screen.getByLabelText('Nova senha'), 'Senha123!');
  fireEvent.changeText(screen.getByLabelText('Confirmar nova senha'), 'Senha123!');
  await act(async () => { fireEvent.press(screen.getByText('Salvar nova senha')); });
  expect(onRequest).toHaveBeenCalledWith('teste@exemplo.com');
  expect(onVerify).toHaveBeenCalledWith('teste@exemplo.com', '123456');
  expect(onUpdate).toHaveBeenCalledWith('Senha123!', 'Senha123!');
});
