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
