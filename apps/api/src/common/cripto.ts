import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Criptografia das senhas de integração (conta de serviço do AD, SMTP) guardadas no banco.
 *
 * A chave vem de CHAVE_CRIPTOGRAFIA (ou, se ela não existir, do JWT_SECRET).
 * Se a chave mudar, as senhas salvas deixam de abrir: basta digitá-las de novo em Configurações.
 */
function chave(): Buffer {
  const segredo = process.env.CHAVE_CRIPTOGRAFIA || process.env.JWT_SECRET;
  if (!segredo) throw new Error('Defina CHAVE_CRIPTOGRAFIA ou JWT_SECRET');
  return createHash('sha256').update(segredo).digest();
}

/** AES-256-GCM → "v1:<base64 de iv|tag|texto cifrado>" */
export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  const cifrado = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), cifrado]).toString('base64')}`;
}

/** Devolve null se o texto não abrir (chave trocada ou dado corrompido). */
export function decifrar(valor: string | null | undefined): string | null {
  if (!valor?.startsWith('v1:')) return null;
  try {
    const bruto = Buffer.from(valor.slice(3), 'base64');
    const d = createDecipheriv('aes-256-gcm', chave(), bruto.subarray(0, 12));
    d.setAuthTag(bruto.subarray(12, 28));
    return Buffer.concat([d.update(bruto.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
