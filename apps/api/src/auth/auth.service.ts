import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Db, InjectDb } from '../db/db.module';
import { usuarios } from '../db/schema';

/** Colunas de usuário que podem sair da API (nunca o hash da senha). */
export const COLUNAS_USUARIO_PUBLICO = {
  id: true,
  nome: true,
  email: true,
  perfil: true,
  cargo: true,
  telefone: true,
  ativo: true,
  clienteId: true,
  setorId: true,
  salaId: true,
  status: true,
  statusMensagem: true,
  statusAtualizadoEm: true,
  origemAuth: true,
  ultimoLogin: true,
  criadoEm: true,
} as const;

@Injectable()
export class AuthService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly jwt: JwtService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async login(email: string, senha: string, ip?: string) {
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.email, email.trim().toLowerCase()),
    });

    // Mesma mensagem para e-mail inexistente e senha errada (não revela quem existe)
    const erro = new UnauthorizedException('E-mail ou senha incorretos');
    if (!usuario || !usuario.ativo || !usuario.senhaHash) throw erro;
    if (!(await bcrypt.compare(senha, usuario.senhaHash))) throw erro;

    await this.db.update(usuarios).set({ ultimoLogin: new Date() }).where(eq(usuarios.id, usuario.id));
    await this.auditoria.registrar({
      usuarioId: usuario.id,
      acao: 'LOGIN',
      entidade: 'Usuario',
      entidadeId: usuario.id,
      descricao: 'Entrou no sistema',
      ip,
    });

    return this.emitirSessao(usuario.id);
  }

  async emitirSessao(usuarioId: string) {
    const usuario = await this.perfil(usuarioId);
    const token = await this.jwt.signAsync({ sub: usuario.id });
    return { token, usuario };
  }

  async perfil(usuarioId: string) {
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, usuarioId),
      columns: COLUNAS_USUARIO_PUBLICO,
      with: {
        cliente: { columns: { id: true, nome: true } },
        setor: { columns: { id: true, nome: true } },
        sala: { columns: { id: true, nome: true } },
      },
    });
    if (!usuario) throw new NotFoundException('Usuário não encontrado');
    return usuario;
  }

  static hashSenha(senha: string) {
    return bcrypt.hash(senha, 10);
  }
}
