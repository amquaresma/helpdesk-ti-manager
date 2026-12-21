import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, UsuarioAutenticado } from '../common/tipos';
import { depoisDeConfirmar, seDesfizer } from '../db/contexto';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { Armazenamento } from './armazenamento';
import { anexos, artigos, chamados, conversaMembros, conversas, interacoes, mensagens } from '../db/schema';

export const LIMITE_ARQUIVO = 10 * 1024 * 1024; // 10 MB
export const MAX_ARQUIVOS = 10;

/** Extensões aceitas → tipo MIME servido. SVG e HTML ficam de fora (podem carregar scripts). */
const PERMITIDOS: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.csv': 'text/csv',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip',
};


interface Destino {
  chamadoId?: string;
  interacaoId?: string;
  artigoId?: string;
  mensagemId?: string;
  contratoId?: string;
}

@Injectable()
export class AnexosService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly armazenamento: Armazenamento,
  ) {}

  /** Valida e grava os arquivos em disco; registra cada um no banco. */
  async salvar(arquivos: Express.Multer.File[] | undefined, destino: Destino, usuarioId: string) {
    if (!arquivos?.length) throw new BadRequestException('Nenhum arquivo enviado');
    for (const a of arquivos) {
      if (!PERMITIDOS[extname(a.originalname).toLowerCase()]) {
        throw new BadRequestException(
          `Tipo de arquivo não permitido: ${a.originalname}. Aceitos: ${Object.keys(PERMITIDOS).join(', ')}`,
        );
      }
    }

    // ambiente/ano/mês/arquivo — cada ambiente numa "pasta" própria do storage
    const agora = new Date();
    const subpasta = `${this.ctx.atual()}/${agora.getFullYear()}/${String(agora.getMonth() + 1).padStart(2, '0')}`;

    const gravados: string[] = [];
    try {
      const linhas = [];
      for (const a of arquivos) {
        const ext = extname(a.originalname).toLowerCase();
        const caminho = `${subpasta}/${randomUUID()}${ext}`;
        await this.armazenamento.gravar(caminho, a.buffer, PERMITIDOS[ext]);
        gravados.push(caminho);
        linhas.push({
          ...destino,
          // multer entrega o nome em latin1; converte para não estragar acentos
          nomeOriginal: Buffer.from(a.originalname, 'latin1').toString('utf8'),
          mimeType: PERMITIDOS[ext],
          tamanho: a.size,
          caminho,
          enviadoPorId: usuarioId,
        });
      }
      // Se algo depois daqui der erro e a requisição for desfeita, os arquivos saem junto
      seDesfizer(() => gravados.forEach((c) => void this.armazenamento.apagar(c)));
      return await this.db.insert(anexos).values(linhas).returning({
        id: anexos.id,
        nomeOriginal: anexos.nomeOriginal,
        mimeType: anexos.mimeType,
        tamanho: anexos.tamanho,
        interacaoId: anexos.interacaoId,
        criadoEm: anexos.criadoEm,
      });
    } catch (erro) {
      // não deixa arquivo órfão no storage se o banco falhar
      await Promise.all(gravados.map((c) => this.armazenamento.apagar(c)));
      throw erro;
    }
  }

  /** Tira um anexo de contrato (banco agora, storage depois de gravado). */
  async removerDoContrato(contratoId: string, anexoId: string) {
    const removidos = await this.db
      .delete(anexos)
      .where(and(eq(anexos.id, anexoId), eq(anexos.contratoId, contratoId)))
      .returning({ caminho: anexos.caminho });
    if (!removidos.length) throw new NotFoundException('Arquivo não encontrado');
    depoisDeConfirmar(() => removidos.forEach((r) => void this.armazenamento.apagar(r.caminho)));
  }

  /** Mensagem apagada: some do banco e, depois de gravado, do storage. */
  async removerDaMensagem(mensagemId: string) {
    const removidos = await this.db.delete(anexos).where(eq(anexos.mensagemId, mensagemId)).returning({ caminho: anexos.caminho });
    if (removidos.length) depoisDeConfirmar(() => removidos.forEach((r) => void this.armazenamento.apagar(r.caminho)));
  }

  /** Entrega o arquivo se o usuário puder ver o chamado, o artigo ou a mensagem a que ele pertence. */
  async baixar(id: string, usuario: UsuarioAutenticado, res: Response) {
    const anexo = await this.db.query.anexos.findFirst({ where: eq(anexos.id, id) });
    if (!anexo) throw new NotFoundException('Arquivo não encontrado');
    await this.validarAcesso(anexo, usuario);

    const conteudo = await this.armazenamento.ler(anexo.caminho);
    if (!conteudo) throw new NotFoundException('O arquivo não está mais no armazenamento');

    const inline = anexo.mimeType.startsWith('image/') || anexo.mimeType === 'application/pdf';
    res.setHeader('Content-Type', anexo.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(anexo.nomeOriginal)}`,
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');
    conteudo.on('error', () => res.destroy()).pipe(res);
  }

  private async validarAcesso(anexo: typeof anexos.$inferSelect, usuario: UsuarioAutenticado) {
    const ti = ehEquipeTi(usuario.perfil);
    const negado = new ForbiddenException('Você não tem acesso a este arquivo');

    if (anexo.chamadoId) {
      if (ti) return;
      const chamado = await this.db.query.chamados.findFirst({ where: eq(chamados.id, anexo.chamadoId) });
      if (!chamado) throw negado;
      const dono = chamado.solicitanteId === usuario.id;
      const gestorDoCliente = usuario.perfil === 'GESTOR' && chamado.clienteId === usuario.clienteId;
      if (!dono && !gestorDoCliente) throw negado;
      if (anexo.interacaoId) {
        const interacao = await this.db.query.interacoes.findFirst({
          where: eq(interacoes.id, anexo.interacaoId),
        });
        if (interacao?.tipo === 'NOTA_INTERNA') throw negado;
      }
      return;
    }

    if (anexo.artigoId) {
      const artigo = await this.db.query.artigos.findFirst({ where: eq(artigos.id, anexo.artigoId) });
      if (!artigo) throw negado;
      if (!ti && (artigo.visibilidade !== 'TODOS' || artigo.status !== 'PUBLICADO')) throw negado;
      return;
    }
    if (anexo.contratoId) {
      // Contrato é documento de gestão: só a equipe de TI
      if (ti) return;
      throw negado;
    }

    if (anexo.mensagemId) {
      // Mesma regra do chat: membro da conversa, ou canal público do escopo da pessoa
      const m = await this.db.query.mensagens.findFirst({ where: eq(mensagens.id, anexo.mensagemId) });
      if (!m || m.apagadaEm) throw negado;
      const membro = await this.db.query.conversaMembros.findFirst({
        where: and(eq(conversaMembros.conversaId, m.conversaId), eq(conversaMembros.usuarioId, usuario.id)),
      });
      if (membro) return;
      const c = await this.db.query.conversas.findFirst({ where: eq(conversas.id, m.conversaId) });
      const publicoDoEscopo = c?.tipo === 'CANAL' && !c.privado && (ti || (!!c.clienteId && c.clienteId === usuario.clienteId));
      if (publicoDoEscopo) return;
      throw negado;
    }
    throw negado;
  }
}

@Controller('anexos')
export class AnexosController {
  constructor(private readonly anexos: AnexosService) {}

  @Get(':id')
  baixar(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Res() res: Response,
  ) {
    return this.anexos.baixar(id, u, res);
  }
}

@Global()
@Module({
  controllers: [AnexosController],
  providers: [AnexosService, Armazenamento],
  exports: [AnexosService, Armazenamento],
})
export class AnexosModule {}
