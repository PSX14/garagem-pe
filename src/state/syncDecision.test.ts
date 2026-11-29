import { expect, test } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { decideSync, sameState } from './syncDecision';

function reverseObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reverseObjectKeys(item)]));
}

test('não cria conflito quando o banco reordena as chaves dos objetos JSON', () => {
  const local = createInitialState();
  const remote = reverseObjectKeys(local) as typeof local;
  expect(JSON.stringify(remote)).not.toBe(JSON.stringify(local));
  expect(sameState(local, remote)).toBe(true);
  expect(decideSync(local, { status: 'available', state: remote })).toBe('identical');
  remote.vehicles.reverse();
  expect(sameState(local, remote)).toBe(false);
});

test('não trata falha de rede como ausência de cópia remota', () => {
  expect(decideSync(createInitialState(), { status: 'unavailable' })).toBe('offline');
});

test('detecta conflito sem substituir reservas locais ou remotas', () => {
  const local = createInitialState();
  const remote = createInitialState();
  remote.profile.name = 'Outro nome';
  expect(decideSync(local, { status: 'available', state: remote })).toBe('conflict');
  expect(decideSync(local, { status: 'available', state: local })).toBe('identical');
  expect(decideSync(null, { status: 'available', state: remote })).toBe('use-remote');
  expect(decideSync(local, { status: 'missing' })).toBe('use-local');
  expect(decideSync(null, { status: 'missing' })).toBe('empty');
});
