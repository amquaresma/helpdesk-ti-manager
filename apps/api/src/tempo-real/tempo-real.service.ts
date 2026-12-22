import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Server } from 'socket.io';
import { ambienteAtual, depoisDeConfirmar } from '../db/contexto';

/**
 * Avisos em tempo real para o navegador (WebSocket).
 * Tudo sai DEPOIS que a operação é gravada: ninguém recebe aviso de algo que foi desfeito.
 *
 * Salas:  u:<usuario>  (cada pessoa)   ti:<ambiente>  (equipe de TI)   c:<chamado>  (quem está com o chamado aberto)
 *         n:<usuario>  (só o sino: a conta escuta os de TODOS os espaços dela, em qualquer tela)
 *
 * Com mais de uma instância da API, é preciso o adaptador Redis do socket.io para os avisos
 * chegarem em quem está conectado na outra instância.
 */
@Injectable()
export class TempoReal {
  private readonly log = new Logger('TempoReal');
  private servidor?: Server;

  definirServidor(s: Server) {
    this.servidor = s;
  }

  paraUsuarios(ids: (string | null | undefined)[], evento: string, dados?: unknown) {
    const salas = [...new Set(ids.filter((i): i is string => !!i))].map((i) => `u:${i}`);
    if (salas.length) this.emitir(salas, evento, dados);
  }

  /** Aviso do sino: chega em qualquer tela da conta (página inicial ou outro espaço). */
  paraSino(ids: string[], dados: unknown) {
    const salas = [...new Set(ids)].map((i) => `n:${i}`);
    if (salas.length) this.emitir(salas, 'notificacao:nova', dados);
  }

  paraEquipeTi(evento: string, dados?: unknown) {
    this.emitir([`ti:${ambienteAtual()}`], evento, dados);
  }

  paraAmbiente(evento: string, dados?: unknown) {
    this.emitir([`amb:${ambienteAtual()}`], evento, dados);
  }

  paraChamado(chamadoId: string, evento: string, dados?: unknown) {
    this.emitir([`c:${chamadoId}`], evento, dados);
  }

  /** Usuário desativado: derruba as conexões abertas dele. */
  desconectar(usuarioId: string) {
    depoisDeConfirmar(() => this.servidor?.in(`u:${usuarioId}`).disconnectSockets(true));
  }

  private emitir(salas: string[], evento: string, dados?: unknown) {
    depoisDeConfirmar(() => {
      try {
        this.servidor?.to(salas).emit(evento, dados ?? {});
      } catch (e) {
        this.log.warn(`Falha ao enviar "${evento}": ${(e as Error).message}`);
      }
    });
  }
}

@Global()
@Module({ providers: [TempoReal], exports: [TempoReal] })
export class TempoRealModule {}
