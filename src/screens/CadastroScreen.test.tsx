import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CadastroScreen } from './CadastroScreen';

afterEach(() => { jest.restoreAllMocks(); });

it.each(['curta1!', 'senhasemnumero!', 'SenhaSemNumero!', 'SenhaSemEspecial1'])('rejects a password missing a requirement: %s', async password => {
	const screen = render(<CadastroScreen onBack={jest.fn()} />);
	fireEvent.changeText(screen.getByLabelText('Nome e sobrenome'), 'Maria');
	fireEvent.changeText(screen.getByLabelText('Senha'), password);
	await act(async () => { fireEvent.press(screen.getByTestId('create-account-submit')); });
	expect(screen.getByText('Informe seu nome e sobrenome.')).toBeTruthy();
	expect(screen.getByText('Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.')).toBeTruthy();
});

it('reports required fields', () => {
	const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
	const screen = render(<CadastroScreen onBack={jest.fn()} />);

	fireEvent.press(screen.getByTestId('create-account-submit'));
	expect(screen.getByText('Informe seu nome e sobrenome.')).toBeTruthy();
	expect(screen.getByText('Informe um e-mail válido.')).toBeTruthy();
	expect(screen.getByText('Informe um telefone com DDD.')).toBeTruthy();
	expect(screen.getByText('Use pelo menos 8 caracteres, uma letra maiúscula, um número e um caractere especial.')).toBeTruthy();
	expect(screen.getByText('Confirme sua senha.')).toBeTruthy();
	expect(alert).not.toHaveBeenCalled();
	expect(alert).not.toHaveBeenCalled();
});

it('toggles both password fields and starts account registration', async () => {
	const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
	const screen = render(<CadastroScreen onBack={jest.fn()} />);
	fireEvent.changeText(screen.getByLabelText('Nome e sobrenome'), 'Maria da Silva');
	fireEvent.changeText(screen.getByLabelText('E-mail'), 'maria@exemplo.com');
	fireEvent.changeText(screen.getByLabelText('Telefone'), '81999991234');
	expect(screen.getByLabelText('Telefone').props.value).toBe('(81) 99999-1234');
	fireEvent.changeText(screen.getByLabelText('Senha'), 'Senha-segura1!');
	fireEvent.changeText(screen.getByLabelText('Confirmar senha'), 'Senha-segura1!');

	fireEvent.press(screen.getByLabelText('Mostrar senha'));
	expect(screen.getByLabelText('Senha').props.secureTextEntry).toBe(false);
	fireEvent.press(screen.getByLabelText('Mostrar confirmar senha'));
	expect(screen.getByLabelText('Confirmar senha').props.secureTextEntry).toBe(false);

	await act(async () => { fireEvent.press(screen.getByTestId('create-account-submit')); });
	expect(alert).toHaveBeenCalledTimes(1);
	expect(alert).toHaveBeenCalledWith('Cadastro iniciado!', expect.any(String), expect.any(Array));
	expect(alert.mock.calls[0]?.[1]).toContain('confirmação por e-mail');
});

it('returns to the login screen when requested', () => {
	const onBack = jest.fn();
	const screen = render(<CadastroScreen onBack={onBack} />);
	fireEvent.press(screen.getByLabelText('Voltar para login'));
	expect(onBack).toHaveBeenCalledTimes(1);
});

