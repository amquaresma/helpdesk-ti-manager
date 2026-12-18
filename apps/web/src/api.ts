const CHAVE_TOKEN = 'helpdesk.token';

export function lerToken(): string | null {
  try {
    return localStorage.getItem(CHAVE_TOKEN);
  } catch {
    return null;
  }
}

export function salvarToken(token: string | null) {
  try {
    if (token) localStorage.setItem(CHAVE_TOKEN, token);
    else localStorage.removeItem(CHAVE_TOKEN);
  } catch {
    /* navegador sem storage: a sessão vale só enquanto a aba estiver aberta */
  }
}

export class ErroApi extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const CHAVE_AMBIENTE = 'helpdesk.ambiente';

/** Último ambiente usado neste navegador (modo multi): a próxima visita já cai no login dele. */
export function lerAmbienteSalvo(): string | null {
  try {
    return localStorage.getItem(CHAVE_AMBIENTE);
  } catch {
    return null;
  }
}

export function salvarAmbiente(slug: string | null) {
  try {
    if (slug) localStorage.setItem(CHAVE_AMBIENTE, slug);
    else localStorage.removeItem(CHAVE_AMBIENTE);
  } catch {
    /* sem storage: escolhe o ambiente de novo na próxima visita */
  }
}

/** Ouvido pelo AuthProvider para deslogar quando a sessão expira. */
export const eventoSessaoExpirada = new EventTarget();

export async function api<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown } = {}): Promise<T> {
  const token = lerToken();
  const resposta = await fetch(`/api${caminho}`, {
    method: opcoes.metodo ?? 'GET',
    headers: {
      ...(opcoes.corpo !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
  });

  if (resposta.status === 401 && token) {
    salvarToken(null);
    eventoSessaoExpirada.dispatchEvent(new Event('expirou'));
  }

  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const msg = dados?.message;
    throw new ErroApi(Array.isArray(msg) ? msg.join(' · ') : (msg ?? 'Erro inesperado'), resposta.status);
  }
  return dados as T;
}

/** Envia arquivos (multipart). O campo dos arquivos é sempre "arquivos". */
export async function enviarArquivos<T>(caminho: string, arquivos: File[], campos: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.append(k, v);
  for (const a of arquivos) form.append('arquivos', a);
  const token = lerToken();
  const resposta = await fetch(`/api${caminho}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const msg = dados?.message;
    const texto = resposta.status === 413 ? 'Arquivo grande demais (máximo 10 MB cada)' : msg;
    throw new ErroApi(Array.isArray(texto) ? texto.join(' · ') : (texto ?? 'Erro ao enviar arquivos'), resposta.status);
  }
  return dados as T;
}

/** Baixa um anexo com o token (img e links comuns não mandam o cabeçalho de login). */
export async function baixarBlob(caminho: string): Promise<Blob> {
  const token = lerToken();
  const resposta = await fetch(`/api${caminho}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resposta.ok) throw new ErroApi('Não foi possível baixar o arquivo', resposta.status);
  return resposta.blob();
}

export const LIMITE_ARQUIVO = 10 * 1024 * 1024;
