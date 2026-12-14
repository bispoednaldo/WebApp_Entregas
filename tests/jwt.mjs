import { generateKeyPairSync, createSign } from 'node:crypto';
export function criarEmissor(team, aud) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
  const b = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const emitir = (email, extra = {}, kid = 'k1', key = privateKey) => {
    const h = b({ alg: 'RS256', kid, typ: 'JWT' });
    const p = b({ iss: `https://${team}`, aud: [aud], email, exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...extra });
    const s = createSign('RSA-SHA256').update(h + '.' + p).sign(key).toString('base64url');
    return `${h}.${p}.${s}`;
  };
  const outra = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  return { jwks: { keys: [jwk] }, emitir, outra };
}
