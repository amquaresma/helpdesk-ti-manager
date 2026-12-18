import { BadRequestException, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClientesService } from '../clientes/clientes.service';
import { UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';
import { ativos, salas, setores, StatusAtivo, unidades, usuarios } from '../db/schema';
import { PatrimonioService } from './patrimonio.service';

/** Cabeçalhos aceitos na planilha (comparados sem acento, maiúsculas, espaço ou pontuação). */
const ALIASES: Record<string, string[]> = {
  patrimonio: ['patrimonio', 'npatrimonio', 'numeropatrimonio', 'plaqueta', 'tombamento'],
  tipo: ['tipo', 'equipamento', 'categoria'],
  marca: ['marca', 'fabricante'],
  modelo: ['modelo'],
  numeroSerie: ['numeroserie', 'nserie', 'serie', 'serial', 'numerodeserie', 'sn'],
  hostname: ['hostname', 'nomedamaquina', 'nomemaquina', 'host'],
  status: ['status', 'situacao', 'estado'],
  responsavel: ['responsavel', 'usuario', 'emailresponsavel', 'responsavelemail'],
  unidade: ['unidade', 'filial', 'predio'],
  setor: ['setor', 'departamento'],
  sala: ['sala', 'local', 'localizacao'],
  garantiaAte: ['garantia', 'garantiaate', 'fimgarantia', 'vencimentogarantia'],
  dataAquisicao: ['dataaquisicao', 'aquisicao', 'datacompra', 'compra'],
  valorAquisicao: ['valor', 'valoraquisicao', 'preco', 'custo'],
  fornecedor: ['fornecedor'],
  notaFiscal: ['notafiscal', 'nf', 'nfe'],
  especificacoes: ['especificacoes', 'configuracao', 'specs'],
  observacoes: ['observacoes', 'obs', 'observacao'],
};

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const MAPA_CABECALHO = new Map<string, string>(
  Object.entries(ALIASES).flatMap(([campo, nomes]) => nomes.map((n) => [n, campo] as [string, string])),
);

const STATUS: Record<string, StatusAtivo> = {
  emuso: 'EM_USO', uso: 'EM_USO', ativo: 'EM_USO', alocado: 'EM_USO',
  disponivel: 'DISPONIVEL', estoque: 'DISPONIVEL', reserva: 'DISPONIVEL', livre: 'DISPONIVEL',
  manutencao: 'EM_MANUTENCAO', emmanutencao: 'EM_MANUTENCAO', conserto: 'EM_MANUTENCAO', defeito: 'EM_MANUTENCAO',
  emprestado: 'EMPRESTADO', emprestimo: 'EMPRESTADO',
  descartado: 'DESCARTADO', baixa: 'DESCARTADO', descarte: 'DESCARTADO', inservivel: 'DESCARTADO',
};

/** 31/12/2027, 2027-12-31 → 2027-12-31 */
function data(v: string): string | null | undefined {
  if (!v) return undefined;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return valida(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function valida(a: number, mes: number, d: number) {
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "R$ 1.234,56" → "1234.56"; "1234.5" → "1234.50" */
function valor(v: string): string | null | undefined {
  if (!v) return undefined;
  let s = v.replace(/[R$\s]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : null;
}

interface LinhaValida {
  linha: number;
  valores: Record<string, string | null | undefined> & { tipo: string; status: StatusAtivo };
  vinculos: { responsavelId: string | null; setorId: string | null; salaId: string | null };
}

@Injectable()
export class ImportacaoService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly patrimonio: PatrimonioService,
    private readonly clientes: ClientesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /**
   * Valida a planilha inteira. Com simular=false e nenhum erro, grava tudo numa transação
   * (ou nada, se algo falhar no meio).
   */
  async importar(linhasBrutas: Record<string, unknown>[], simular: boolean, clienteIdInformado: string | undefined, u: UsuarioAutenticado) {
    this.patrimonio.exigirTi(u);
    if (linhasBrutas.length === 0) throw new BadRequestException('A planilha está vazia');
    const clienteId = await this.clientes.resolverClienteId(clienteIdInformado);

    // Cabeçalhos reconhecidos e ignorados
    const cabecalhos = Object.keys(linhasBrutas[0] ?? {});
    const reconhecidos = Object.fromEntries(cabecalhos.map((c) => [c, MAPA_CABECALHO.get(normalizar(c))]).filter(([, v]) => v));
    const ignorados = cabecalhos.filter((c) => !MAPA_CABECALHO.get(normalizar(c)));
    if (!Object.values(reconhecidos).includes('tipo')) {
      throw new BadRequestException('A planilha precisa de uma coluna "Tipo" (ex.: Notebook, Monitor)');
    }

    const linhas = linhasBrutas.map((bruta) => {
      const v: Record<string, string> = {};
      for (const [col, campo] of Object.entries(reconhecidos)) {
        const x = bruta[col];
        v[campo as string] = x === null || x === undefined ? '' : String(x).trim();
      }
      return v;
    });

    // Dados para resolver nomes → ids, carregados uma vez
    const pessoas = await this.db.query.usuarios.findMany({
      where: eq(usuarios.ativo, true),
      columns: { id: true, nome: true, email: true, usuarioRede: true, clienteId: true, perfil: true },
    });
    const estrutura = await this.db
      .select({ setorId: setores.id, setor: setores.nome, unidade: unidades.nome, sala: salas.nome, salaId: salas.id })
      .from(setores)
      .innerJoin(unidades, eq(unidades.id, setores.unidadeId))
      .leftJoin(salas, eq(salas.setorId, setores.id))
      .where(eq(unidades.clienteId, clienteId));
    const patrimoniosInformados = linhas.map((l) => l.patrimonio).filter(Boolean);
    const existentes = new Set(
      patrimoniosInformados.length
        ? (
            await this.db
              .select({ p: ativos.patrimonio })
              .from(ativos)
              .where(and(isNotNull(ativos.patrimonio), inArray(ativos.patrimonio, patrimoniosInformados)))
          ).map((x) => x.p!.toLowerCase())
        : [],
    );

    const validas: LinhaValida[] = [];
    const erros: { linha: number; mensagens: string[] }[] = [];
    const vistos = new Map<string, number>();

    linhas.forEach((v, i) => {
      const n = i + 2; // linha 1 é o cabeçalho
      if (Object.values(v).every((x) => !x)) return; // linha em branco
      const msgs: string[] = [];

      if (!v.tipo) msgs.push('Tipo vazio');
      if (v.patrimonio) {
        const chave = v.patrimonio.toLowerCase();
        if (existentes.has(chave)) msgs.push(`Patrimônio ${v.patrimonio} já cadastrado`);
        if (vistos.has(chave)) msgs.push(`Patrimônio ${v.patrimonio} repetido (linha ${vistos.get(chave)})`);
        vistos.set(chave, n);
      }

      let status: StatusAtivo | undefined;
      if (v.status) {
        status = STATUS[normalizar(v.status)];
        if (!status) msgs.push(`Situação "${v.status}" não reconhecida (use: em uso, disponível, manutenção, emprestado, descartado)`);
      }

      const garantiaAte = data(v.garantiaAte);
      if (garantiaAte === null) msgs.push(`Garantia "${v.garantiaAte}" não é uma data (use 31/12/2027)`);
      const dataAquisicao = data(v.dataAquisicao);
      if (dataAquisicao === null) msgs.push(`Data de aquisição "${v.dataAquisicao}" inválida`);
      const valorAquisicao = valor(v.valorAquisicao);
      if (valorAquisicao === null) msgs.push(`Valor "${v.valorAquisicao}" inválido`);

      // Responsável: e-mail, usuário de rede ou nome exato (se único)
      let responsavelId: string | null = null;
      if (v.responsavel) {
        const alvo = v.responsavel.toLowerCase();
        let achados = pessoas.filter((p) => p.email === alvo || p.usuarioRede === alvo);
        if (!achados.length) achados = pessoas.filter((p) => p.nome.toLowerCase() === alvo);
        if (achados.length === 1) {
          const p = achados[0];
          if (p.clienteId && p.clienteId !== clienteId) msgs.push(`Responsável "${v.responsavel}" é de outro cliente`);
          else responsavelId = p.id;
        } else msgs.push(achados.length ? `Mais de uma pessoa chamada "${v.responsavel}" (use o e-mail)` : `Responsável "${v.responsavel}" não encontrado`);
      }

      // Local: setor (com unidade, se houver ambiguidade) e sala
      let setorId: string | null = null;
      let salaId: string | null = null;
      if (v.setor || v.sala) {
        let candidatos = estrutura.filter((e) => !v.setor || normalizar(e.setor) === normalizar(v.setor));
        if (v.unidade) candidatos = candidatos.filter((e) => normalizar(e.unidade) === normalizar(v.unidade));
        const setoresAchados = [...new Set(candidatos.map((c) => c.setorId))];
        if (v.setor && setoresAchados.length === 0) msgs.push(`Setor "${v.setor}"${v.unidade ? ` na unidade "${v.unidade}"` : ''} não existe`);
        else if (v.setor && setoresAchados.length > 1) msgs.push(`Existe setor "${v.setor}" em mais de uma unidade: preencha a coluna Unidade`);
        else {
          if (v.setor) setorId = setoresAchados[0];
          if (v.sala) {
            const salasAchadas = candidatos.filter((c) => c.sala && normalizar(c.sala) === normalizar(v.sala));
            if (salasAchadas.length === 1) {
              salaId = salasAchadas[0].salaId;
              setorId = salasAchadas[0].setorId;
            } else msgs.push(salasAchadas.length ? `Sala "${v.sala}" existe em mais de um setor: preencha a coluna Setor` : `Sala "${v.sala}" não existe${v.setor ? ` no setor "${v.setor}"` : ''}`);
          }
        }
      }

      if (msgs.length) erros.push({ linha: n, mensagens: msgs });
      else {
        validas.push({
          linha: n,
          valores: {
            ...v,
            tipo: v.tipo,
            garantiaAte,
            dataAquisicao,
            valorAquisicao,
            status: status ?? (responsavelId ? 'EM_USO' : 'DISPONIVEL'),
          },
          vinculos: { responsavelId, setorId, salaId },
        });
      }
    });

    const resumo = {
      total: validas.length + erros.length,
      validas: validas.length,
      comErro: erros.length,
      colunasReconhecidas: reconhecidos,
      colunasIgnoradas: ignorados,
      previa: validas.slice(0, 20).map((l) => ({ linha: l.linha, ...l.valores })),
    };
    if (simular) return { ...resumo, erros, importados: 0 };
    if (erros.length) throw new BadRequestException(`Corrija as ${erros.length} linha(s) com erro antes de importar`);

    await this.db.transaction(async (tx) => {
      for (const l of validas) {
        const [novo] = await tx
          .insert(ativos)
          .values({ ...this.patrimonio.campos(l.valores), tipo: l.valores.tipo, status: l.valores.status, clienteId, ...l.vinculos })
          .returning({ id: ativos.id });
        await this.patrimonio.historico(tx, novo.id, 'CADASTRO', `Importado da planilha por ${u.nome} (linha ${l.linha})`, u.id);
      }
    });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'IMPORTAR',
      entidade: 'Ativo',
      descricao: `Importou ${validas.length} equipamento(s) de planilha`,
    });
    return { ...resumo, erros: [], importados: validas.length };
  }
}
