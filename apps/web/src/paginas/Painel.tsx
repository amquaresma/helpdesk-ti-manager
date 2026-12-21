import { FileSignature, MapPin, Plus, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Botao, Cabecalho, Cartao, SeloStatus, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { EQUIPE_TI, Indicadores, MembroEquipe, NOMES_PERFIL, StatusDisponibilidade } from '../tipos';

const DISPONIBILIDADE: { status: StatusDisponibilidade[]; rotulo: string; cor: string }[] = [
  { status: ['DISPONIVEL'], rotulo: 'Disponíveis', cor: 'bg-emerald-500' },
  { status: ['EM_ATENDIMENTO', 'OCUPADO'], rotulo: 'Em atendimento', cor: 'bg-blue-500' },
  { status: ['EM_DESLOCAMENTO'], rotulo: 'Em deslocamento', cor: 'bg-violet-500' },
  { status: ['AUSENTE', 'OFFLINE'], rotulo: 'Ausentes', cor: 'bg-slate-300' },
];

function tempoDesde(data: string | null) {
  if (!data) return '';
  const min = Math.round((Date.now() - new Date(data).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

function CartaoNumero({ rotulo, valor, para, destaque }: { rotulo: string; valor: number | string; para?: string; destaque?: 'alerta' | 'perigo' }) {
  const cor = destaque === 'perigo' ? 'text-red-600' : destaque === 'alerta' ? 'text-amber-700' : 'text-slate-900';
  const conteudo = (
    <Cartao className={`h-full p-5 ${para ? 'transition hover:border-primaria/40 hover:shadow-md' : ''}`}>
      <p className="text-sm text-slate-500">{rotulo}</p>
      <p className={`mt-1 text-3xl font-semibold ${cor}`}>{valor}</p>
    </Cartao>
  );
  return para ? <Link to={para}>{conteudo}</Link> : conteudo;
}

export default function Painel() {
  const { usuario } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [equipeCarregada, setEquipeCarregada] = useState(false);
  const [ind, setInd] = useState<Indicadores | null>(null);
  const [ativosResumo, setAtivosResumo] = useState<{ garantiaVencendo: number; emManutencao: number; termosPendentes: number } | null>(null);
  const [estoqueResumo, setEstoqueResumo] = useState<{ abaixoMinimo: number } | null>(null);

  useEffect(() => {
    const carregar = () => {
      api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe).catch(() => {}).finally(() => setEquipeCarregada(true));
      api<Indicadores>('/chamados/indicadores').then(setInd).catch(() => {});
      api<typeof ativosResumo>('/ativos/resumo').then(setAtivosResumo).catch(() => {});
      if (ti) api<typeof estoqueResumo>('/estoque/resumo').then(setEstoqueResumo).catch(() => {});
    };
    carregar();
    const intervalo = setInterval(carregar, 30_000); // vira WebSocket na fase do chat
    return () => clearInterval(intervalo);
  }, [usuario?.status, ti]);

  return (
    <>
      <Cabecalho
        titulo={`Olá, ${usuario?.nome.split(' ')[0]}`}
        descricao={ti ? 'Visão geral do atendimento' : 'Precisa de ajuda da TI? Abra um chamado.'}
        acoes={<Link to="/chamados/novo"><Botao><Plus size={16} /> Abrir chamado</Botao></Link>}
      />

      {ativosResumo && ativosResumo.termosPendentes > 0 && (
        <Link to="/conta" className="mb-6 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 hover:bg-amber-100">
          <FileSignature size={18} />
          Você tem {ativosResumo.termosPendentes} termo(s) de responsabilidade de equipamento para aceitar.
        </Link>
      )}

      {ind && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {ti ? (
            <>
              <CartaoNumero rotulo="Sem técnico" valor={ind.semTecnico} para="/chamados?fila=sem_tecnico" destaque={ind.semTecnico ? 'alerta' : undefined} />
              <CartaoNumero rotulo="Atrasados" valor={ind.atrasados} para="/chamados?fila=atrasados" destaque={ind.atrasados ? 'perigo' : undefined} />
              <CartaoNumero rotulo="Comigo" valor={ind.meusEmAndamento} para="/chamados?fila=meus" />
              <CartaoNumero rotulo="Em andamento" valor={ind.emAndamento} para="/chamados?fila=abertos" />
            </>
          ) : (
            <>
              <CartaoNumero rotulo="Meus chamados em aberto" valor={ind.abertos} para="/chamados" />
              <CartaoNumero rotulo="A TI aguarda você" valor={ind.aguardandoVoce} para="/chamados" destaque={ind.aguardandoVoce ? 'alerta' : undefined} />
              <CartaoNumero rotulo="Para confirmar solução" valor={ind.paraConfirmar} para="/chamados" destaque={ind.paraConfirmar ? 'alerta' : undefined} />
              <CartaoNumero rotulo="Resolvidos (24 h)" valor={ind.resolvidos24h} />
            </>
          )}
        </div>
      )}

      {ti && ativosResumo && estoqueResumo && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <CartaoNumero rotulo="Estoque abaixo do mínimo" valor={estoqueResumo.abaixoMinimo} para="/estoque?abaixo=1" destaque={estoqueResumo.abaixoMinimo ? 'alerta' : undefined} />
          <CartaoNumero rotulo="Garantias vencendo (30 dias)" valor={ativosResumo.garantiaVencendo} para="/patrimonio?garantia=vencendo" destaque={ativosResumo.garantiaVencendo ? 'alerta' : undefined} />
          <CartaoNumero rotulo="Equipamentos em manutenção" valor={ativosResumo.emManutencao} para="/patrimonio?status=EM_MANUTENCAO" />
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Cartao className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Equipe de TI</h2>
            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
              {DISPONIBILIDADE.map((d) => (
                <span key={d.rotulo} className="inline-flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${d.cor}`} /> {equipe.filter((m) => d.status.includes(m.status)).length} {d.rotulo.toLowerCase()}
                </span>
              ))}
            </div>
          </div>
          {!equipeCarregada ? (
            <p className="p-5 text-sm text-slate-500" role="status">Carregando…</p>
          ) : equipe.length === 0 ? (
            <Vazio>Nenhum membro da equipe de TI cadastrado ainda.</Vazio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {equipe.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-medium text-slate-600">
                    {m.nome.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{m.nome}</p>
                    <p className="text-xs text-slate-500">{m.cargo ?? NOMES_PERFIL[m.perfil]}</p>
                    {(m.setor || m.sala) && (
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin size={12} className="shrink-0" />
                        {[m.setor?.unidade.nome, m.setor?.nome, m.sala?.nome].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <SeloStatus status={m.status} />
                    <p className="text-xs text-slate-500">
                      {m.statusMensagem ? `${m.statusMensagem} · ` : ''}
                      {tempoDesde(m.statusAtualizadoEm)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        {ind && (
          <div className="space-y-4">
            {ti && <CartaoNumero rotulo="Resolvidos nas últimas 24 h" valor={ind.resolvidos24h} para="/chamados?fila=concluidos" />}
            <Cartao className="p-5">
              <p className="text-sm text-slate-500">Satisfação{ti ? '' : ' com seus atendimentos'}</p>
              {ind.notaMedia === null ? (
                <p className="mt-2 text-sm text-slate-500">Ainda sem avaliações</p>
              ) : (
                <p className="mt-1 flex items-center gap-2 text-3xl font-semibold text-slate-900">
                  {ind.notaMedia.toLocaleString('pt-BR')} <Star size={22} className="fill-amber-400 text-amber-400" />
                </p>
              )}
            </Cartao>
          </div>
        )}
      </div>
    </>
  );
}
