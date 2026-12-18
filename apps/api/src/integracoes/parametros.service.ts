import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Db, InjectDb } from '../db/db.module';
import { parametros, Perfil } from '../db/schema';

export interface ConfigLdap {
  ativo: boolean;
  /** ldap://servidor:389 ou ldaps://servidor:636 */
  url: string;
  /** Conta de serviço que pode pesquisar usuários, ex.: CN=svc-helpdesk,OU=Servicos,DC=empresa,DC=local */
  bindDn: string;
  senhaCifrada?: string | null;
  /** Onde procurar usuários, ex.: OU=Usuarios,DC=empresa,DC=local */
  baseDn: string;
  /** sAMAccountName no Active Directory; uid no OpenLDAP */
  atributoLogin: 'sAMAccountName' | 'uid';
  /** Aceita certificado autoassinado (comum em AD interno). Use só em rede confiável. */
  ignorarCertificado: boolean;
  /** Cria a conta no primeiro login de quem existe no AD */
  criarUsuarios: boolean;
  perfilPadrao: Perfil;
  /** Grupos do AD (DN completo ou só o nome) que definem o perfil. Vazio = não usa grupos. */
  grupos: Partial<Record<Perfil, string>>;
  /** Modo MSP: cliente das contas criadas pelo AD */
  clienteId?: string | null;
}

export interface ConfigEmail {
  ativo: boolean;
  host: string;
  porta: number;
  /** true = SSL direto (porta 465); false = STARTTLS quando disponível (porta 587/25) */
  seguro: boolean;
  usuario: string;
  senhaCifrada?: string | null;
  /** Ex.: Helpdesk TI <helpdesk@empresa.com.br> */
  remetente: string;
  /** Endereço do sistema para os links dos e-mails, ex.: https://helpdesk.empresa.local */
  urlSistema: string;
  ignorarCertificado: boolean;
}

export interface ConfigChamados {
  /** Resolvidos sem confirmação fecham sozinhos depois de N dias. 0 = desligado. */
  fecharResolvidosAposDias: number;
}

interface Mapa {
  ldap: ConfigLdap;
  email: ConfigEmail;
  chamados: ConfigChamados;
}

const PADRAO: Mapa = {
  ldap: {
    ativo: false,
    url: '',
    bindDn: '',
    baseDn: '',
    atributoLogin: 'sAMAccountName',
    ignorarCertificado: false,
    criarUsuarios: true,
    perfilPadrao: 'COLABORADOR',
    grupos: {},
    clienteId: null,
  },
  email: {
    ativo: false,
    host: '',
    porta: 587,
    seguro: false,
    usuario: '',
    remetente: '',
    urlSistema: '',
    ignorarCertificado: false,
  },
  chamados: { fecharResolvidosAposDias: 3 },
};

@Injectable()
export class ParametrosService {
  constructor(@InjectDb() private readonly db: Db) {}

  async obter<K extends keyof Mapa>(chave: K): Promise<Mapa[K]> {
    const linha = await this.db.query.parametros.findFirst({ where: eq(parametros.chave, chave) });
    return { ...PADRAO[chave], ...((linha?.valor as Partial<Mapa[K]>) ?? {}) };
  }

  async salvar<K extends keyof Mapa>(chave: K, valor: Mapa[K]): Promise<Mapa[K]> {
    await this.db
      .insert(parametros)
      .values({ chave, valor })
      .onConflictDoUpdate({ target: [parametros.ambienteId, parametros.chave], set: { valor } });
    return valor;
  }

  /** Versão que pode sair da API: sem a senha, só dizendo se existe. */
  static publico<T extends { senhaCifrada?: string | null }>(cfg: T) {
    const { senhaCifrada, ...resto } = cfg;
    return { ...resto, senhaDefinida: !!senhaCifrada };
  }
}
