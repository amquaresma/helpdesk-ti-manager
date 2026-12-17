import {
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { asc, eq } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { categorias } from '../db/schema';

class CategoriaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  descricao?: string;
}

class AtualizarCategoriaDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  descricao?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

@Injectable()
export class CategoriasService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(incluirInativas: boolean) {
    return this.db.query.categorias.findMany({
      where: incluirInativas ? undefined : eq(categorias.ativo, true),
      orderBy: asc(categorias.nome),
    });
  }

  async criar(dto: CategoriaDto, usuarioId: string) {
    try {
      const [c] = await this.db
        .insert(categorias)
        .values({ nome: dto.nome.trim(), descricao: dto.descricao?.trim() || null })
        .returning();
      await this.auditoria.registrar({
        usuarioId,
        acao: 'CRIAR',
        entidade: 'Categoria',
        entidadeId: c.id,
        descricao: `Criou a categoria "${c.nome}"`,
      });
      return c;
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe uma categoria com esse nome');
      throw e;
    }
  }

  async atualizar(id: string, dto: AtualizarCategoriaDto, usuarioId: string) {
    try {
      const [c] = await this.db
        .update(categorias)
        .set({ ...dto, nome: dto.nome?.trim(), descricao: dto.descricao?.trim() })
        .where(eq(categorias.id, id))
        .returning();
      if (!c) throw new NotFoundException('Categoria não encontrada');
      const verbo = dto.ativo === false ? 'Desativou' : dto.ativo === true ? 'Reativou' : 'Atualizou';
      await this.auditoria.registrar({
        usuarioId,
        acao: 'ATUALIZAR',
        entidade: 'Categoria',
        entidadeId: id,
        descricao: `${verbo} a categoria "${c.nome}"`,
        dados: dto,
      });
      return c;
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe uma categoria com esse nome');
      throw e;
    }
  }
}

@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categorias: CategoriasService) {}

  @Get()
  listar(@Query('todas') todas?: string) {
    return this.categorias.listar(todas === 'true');
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Post()
  criar(@Body() dto: CategoriaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.categorias.criar(dto, u.id);
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Patch(':id')
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarCategoriaDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.categorias.atualizar(id, dto, u.id);
  }
}

@Module({
  controllers: [CategoriasController],
  providers: [CategoriasService],
})
export class CategoriasModule {}
