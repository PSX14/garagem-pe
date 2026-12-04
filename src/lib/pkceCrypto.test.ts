import { describe, expect, it, jest } from '@jest/globals';
import { preparePkceCrypto } from './pkceCrypto';

jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digest: jest.fn(), getRandomValues: jest.fn() }));

describe('ponte criptográfica PKCE', () => {
  const sha256 = async (data: BufferSource): Promise<ArrayBuffer> => {
    const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    if (Array.from(bytes).join(',') !== '97,98,99') throw new Error('Entrada inesperada');
    return Uint8Array.from('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'.match(/../g)!, value => parseInt(value, 16)).buffer;
  };
  const random = <T extends Uint32Array>(array: T): T => { array.fill(42); return array; };
  it('instala operações ausentes e gera o SHA-256 esperado', async () => {
    const runtime: { TextEncoder: typeof TextEncoder; crypto?: { getRandomValues?: typeof random; subtle?: { digest?: (algorithm: string, data: BufferSource) => Promise<ArrayBuffer> } } } = { TextEncoder };
    expect(await preparePkceCrypto(runtime, { random, sha256 })).toBe(true);
    expect(runtime.crypto?.getRandomValues?.(new Uint32Array(1))[0]).toBe(42);
    await expect(runtime.crypto?.subtle?.digest?.('SHA-1', new Uint8Array())).rejects.toThrow();
    expect(new Uint8Array(await runtime.crypto!.subtle!.digest!('SHA-256', new TextEncoder().encode('abc')))).toHaveLength(32);
  });
  it('preserva implementação prévia e rejeita hash incorreto', async () => {
    const existing = jest.fn(random);
    const runtime = { TextEncoder, crypto: { getRandomValues: existing, subtle: { digest: jest.fn(async (_a: string, data: BufferSource) => sha256(data)) } } };
    expect(await preparePkceCrypto(runtime, { random, sha256 })).toBe(true);
    expect(runtime.crypto.getRandomValues).toBe(existing);
    const empty = { TextEncoder };
    expect(await preparePkceCrypto(empty, { random, sha256: async () => new ArrayBuffer(32) })).toBe(false);
    expect(empty).not.toHaveProperty('crypto');
  });
  it('não habilita quando falta codificador ou módulo nativo', async () => {
    expect(await preparePkceCrypto({}, { random, sha256 })).toBe(false);
    expect(await preparePkceCrypto({ TextEncoder }, { random: () => { throw new Error('indisponível'); }, sha256 })).toBe(false);
  });
});
