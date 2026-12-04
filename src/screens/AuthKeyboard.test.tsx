import React from 'react';
import { Keyboard, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { CadastroScreen } from './CadastroScreen';
import { LoginScreen } from './LoginScrenn';

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.runOnlyPendingTimers(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('solicita a rolagem ao focar a senha no login', () => {
  const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  render(<LoginScreen onBack={jest.fn()} onLogin={jest.fn()} onCreateAccount={jest.fn()} />);
  fireEvent(screen.getByLabelText('Senha'), 'focus');
  act(() => { jest.advanceTimersByTime(120); });
  expect(focused).toHaveBeenCalled();
});

it('ao focar o e-mail prepara a senha como próximo campo visível', () => {
  const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  render(<LoginScreen onBack={jest.fn()} onLogin={jest.fn()} onCreateAccount={jest.fn()} />);
  fireEvent(screen.getByLabelText('E-mail'), 'focus');
  act(() => { jest.advanceTimersByTime(120); });
  expect(focused).not.toHaveBeenCalled();
});

it('solicita a rolagem ao focar as duas senhas no cadastro', () => {
  const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  render(<CadastroScreen onBack={jest.fn()} />);
  fireEvent(screen.getByLabelText('Senha'), 'focus');
  act(() => { jest.advanceTimersByTime(120); });
  fireEvent(screen.getByLabelText('Confirmar senha'), 'focus');
  act(() => { jest.advanceTimersByTime(120); });
  expect(focused).toHaveBeenCalledTimes(2);
});

it('abre espaço de rolagem para o teclado Android e remove ao fechá-lo', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const callbacks: Record<string, (event: never) => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation((event, callback) => {
    callbacks[event] = callback as (event: never) => void;
    return { remove: jest.fn() };
  });
  render(<LoginScreen onBack={jest.fn()} onLogin={jest.fn()} onCreateAccount={jest.fn()} />);
  act(() => { callbacks.keyboardDidShow?.({ endCoordinates: { height: 300 } } as never); });
  expect(StyleSheet.flatten(screen.getByTestId('login-screen').props.contentContainerStyle)).toEqual(expect.objectContaining({ paddingBottom: 324 }));
  act(() => { callbacks.keyboardDidHide?.({} as never); });
  expect(StyleSheet.flatten(screen.getByTestId('login-screen').props.contentContainerStyle)).toEqual(expect.objectContaining({ paddingBottom: 32 }));
});
