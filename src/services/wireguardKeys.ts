import nacl from 'tweetnacl';

const encode = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));

export function generateWireguardKeyPair(): {privateKey:string;publicKey:string} {
  const privateKey = crypto.getRandomValues(new Uint8Array(32));
  privateKey[0] &= 248;
  privateKey[31] = (privateKey[31] & 127) | 64;
  return {privateKey:encode(privateKey),publicKey:encode(nacl.scalarMult.base(privateKey))};
}

export function generateWireguardPresharedKey(): string {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}
