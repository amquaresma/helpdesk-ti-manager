import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Perfil } from '../db/schema';
import { ContaAutenticada, UsuarioAutenticado } from './tipos';

export const CHAVE_PUBLICO = 'rotaPublica';
/** Libera a rota sem login. */
export const Publico = () => SetMetadata(CHAVE_PUBLICO, true);

export const CHAVE_PERFIS = 'perfisPermitidos';
/** Restringe a rota aos perfis informados. */
export const Perfis = (...perfis: Perfil[]) => SetMetadata(CHAVE_PERFIS, perfis);

export const CHAVE_CONTA = 'rotaDaConta';
/** Rota da plataforma: aceita a sessão da conta (ou a de um espaço, que leva a conta junto). */
export const DaConta = () => SetMetadata(CHAVE_CONTA, true);

/** Injeta a conta logada (rotas @DaConta). */
export const ContaAtual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): ContaAutenticada => ctx.switchToHttp().getRequest().conta,
);

/** Injeta o usuário logado no parâmetro do controller. */
export const UsuarioAtual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioAutenticado => ctx.switchToHttp().getRequest().usuario,
);
