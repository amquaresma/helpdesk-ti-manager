/**
 * Duas sessões:
 *  - a da CONTA (localStorage): página inicial, minha conta, notificações de todos os espaços;
 *  - a do ESPAÇO aberto nesta aba (sessionStorage): tudo de dentro do espaço (/e/<espaço>/…).
 *    Assim cada aba pode estar num espaço diferente.
 */
const CHAVE_CONTA = 'helpdesk.conta';
const PREFIXO_ESPACO = 'helpdesk.espaco.';
const CHAVE_ULTIMO = 'helpdesk.ultimoEspaco';

let espacoDaAba: string | null = null;

/** Chamado uma vez no início: em qual tipo de tela esta aba está. */
export function definirEspacoDaAba(slug: string | null) {
  espacoDaAba = slug;
  try {
    localStorage.removeItem('helpdesk.token'); // sessão da versão anterior (um ambiente só)
  } catch {
    /* sem storage */
  }
}

export function espacoAtual() {
  return espacoDaAba;
}

function ler(armazem: () => Storage, chave: string): string | null {
  try {
    return armazem().getItem(chave);
  } catch {
    return null;
  }
}
function gravar(armazem: () => Storage, chave: string, valor: string | null) {
  try {
    if (valor) armazem().setItem(chave, valor);
    else armazem().removeItem(chave);
  } catch {
    /* navegador sem storage: a sessão vale só enquanto a aba estiver aberta */
  }
}

export const lerTokenConta = () => ler(() => localStorage, CHAVE_CONTA);
export const salvarTokenConta = (t: string | null) => gravar(() => localStorage, CHAVE_CONTA, t);
export const lerTokenEspaco = (slug: string) => ler(() => sessionStorage, PREFIXO_ESPACO + slug);
export const salvarTokenEspaco = (slug: string, t: string | null) => gravar(() => sessionStorage, PREFIXO_ESPACO + slug, t);
export const lerUltimoEspaco = () => ler(() => localStorage, CHAVE_ULTIMO);
export const salvarUltimoEspaco = (slug: string | null) => gravar(() => localStorage, CHAVE_ULTIMO, slug);

/** O token que esta aba usa nas chamadas: o do espaço (dentro de /e/…) ou o da conta. */
export function lerToken(): string | null {
  return espacoDaAba ? lerTokenEspaco(espacoDaAba) : lerTokenConta();
}

export function salvarToken(token: string | null) {
  if (espacoDaAba) salvarTokenEspaco(espacoDaAba, token);
  else salvarTokenConta(token);
}

/** Sair da conta: apaga todas as sessões deste navegador. */
export function sairDeTudo() {
  salvarTokenConta(null);
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIXO_ESPACO)) sessionStorage.removeItem(k);
  } catch {
    /* sem storage */
  }
}

/** Vai para outra parte da plataforma (outra árvore de telas): carrega a página de novo. */
export function irPara(caminho: string) {
  window.location.assign(caminho);
}

/** Leva para o login e, depois dele, de volta para onde a pessoa estava. */
export function irParaLogin(volta = window.location.pathname + window.location.search) {
  const destino = volta && volta !== '/' ? `?volta=${encodeURIComponent(volta)}` : '';
  irPara(`/entrar${destino}`);
}

/** Endereço seguro para voltar depois do login (só caminhos deste site). */
export function voltaSegura(volta: string | null | undefined): string | null {
  return volta && volta.startsWith('/') && !volta.startsWith('//') ? volta : null;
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

export async function api<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown; token?: string | null } = {}): Promise<T> {
  const token = opcoes.token !== undefined ? opcoes.token : lerToken();
  const resposta = await fetch(`/api${caminho}`, {
    method: opcoes.metodo ?? 'GET',
    headers: {
      ...(opcoes.corpo !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
  });

  if (resposta.status === 401 && token && lerToken() === token) {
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
