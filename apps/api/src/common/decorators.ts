import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Perfil } from '../db/schema';
import { UsuarioAutenticado } from './tipos';

export const CHAVE_PUBLICO = 'rotaPublica';
/** Libera a rota sem login. */
export const Publico = () => SetMetadata(CHAVE_PUBLICO, true);

export const CHAVE_PERFIS = 'perfisPermitidos';
/** Restringe a rota aos perfis informados. */
export const Perfis = (...perfis: Perfil[]) => SetMetadata(CHAVE_PERFIS, perfis);

/** Injeta o usuário logado no parâmetro do controller. */
export const UsuarioAtual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioAutenticado => ctx.switchToHttp().getRequest().usuario,
);
