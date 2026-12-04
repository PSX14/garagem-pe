import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

type CryptoSurface = {
  getRandomValues?: <T extends Uint32Array>(array: T) => T;
  subtle?: { digest?: (algorithm: string, data: BufferSource) => Promise<ArrayBuffer> };
};
type Runtime = { crypto?: CryptoSurface; TextEncoder?: typeof TextEncoder };
type NativeCrypto = {
  random: <T extends Uint32Array>(array: T) => T;
  sha256: (data: BufferSource) => Promise<ArrayBuffer>;
};

/** Prepara apenas as duas operações usadas pelo SDK; nunca substitui uma implementação existente. */
export async function preparePkceCrypto(runtime: Runtime, native: NativeCrypto): Promise<boolean> {
  if (typeof runtime.TextEncoder !== 'function') return false;
  try {
    const encoder = new runtime.TextEncoder();
    const abc = encoder.encode('abc');
    const hash = new Uint8Array(await native.sha256(abc));
    const hex = Array.from(hash, value => value.toString(16).padStart(2, '0')).join('');
    if (hex !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') return false;
    // A chamada nativa lança uma exceção quando o módulo não está disponível.
    native.random(new Uint32Array(1));
    if (!runtime.crypto) runtime.crypto = {};
    if (!runtime.crypto.getRandomValues) runtime.crypto.getRandomValues = native.random;
    if (!runtime.crypto.subtle) runtime.crypto.subtle = {};
    if (!runtime.crypto.subtle.digest) runtime.crypto.subtle.digest = (algorithm, data) => {
      if (algorithm !== 'SHA-256') return Promise.reject(new Error('Algoritmo não disponível.'));
      return native.sha256(data);
    };
    runtime.crypto.getRandomValues(new Uint32Array(1));
    const activeHash = new Uint8Array(await runtime.crypto.subtle.digest('SHA-256', abc));
    return Array.from(activeHash, value => value.toString(16).padStart(2, '0')).join('') === hex;
  } catch { return false; }
}

export function prepareExpoPkceCrypto(): Promise<boolean> {
  return preparePkceCrypto(globalThis as unknown as Runtime, {
    random: array => getRandomValues(array),
    sha256: data => digest(CryptoDigestAlgorithm.SHA256, data),
  });
}
