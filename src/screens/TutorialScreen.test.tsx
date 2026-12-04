import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { expect, it, jest } from '@jest/globals';
import { TutorialScreen } from './TutorialScreen';

it('apresenta os dois perfis e permite avançar, voltar e concluir', async () => {
  const finish = jest.fn<() => void>();
  render(<TutorialScreen onFinish={finish} />);
  expect(screen.getByText('Encontre uma vaga')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Próximo'));
  expect(await screen.findByText('Experimente uma reserva')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Voltar'));
  expect(await screen.findByText('Encontre uma vaga')).toBeTruthy();
  for (let index = 0; index < 3; index += 1) {
    fireEvent.press(screen.getByLabelText('Próximo'));
    await waitFor(() => expect(screen.getByText(`PASSO ${index + 2} DE 4`)).toBeTruthy());
  }
  fireEvent.press(screen.getByLabelText('Começar'));
  await waitFor(() => expect(finish).toHaveBeenCalledTimes(1));
});

it('permite pular o tutorial', () => {
  const finish = jest.fn<() => void>();
  render(<TutorialScreen onFinish={finish} />);
  fireEvent.press(screen.getByLabelText('Pular tutorial'));
  expect(finish).toHaveBeenCalledTimes(1);
});
