import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Cabecalho, Cartao, SeloStatus, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { MembroEquipe, NOMES_PERFIL, StatusDisponibilidade } from '../tipos';

const INDICADORES: { status: StatusDisponibilidade[]; rotulo: string }[] = [
  { status: ['DISPONIVEL'], rotulo: 'Disponíveis' },
  { status: ['EM_ATENDIMENTO', 'OCUPADO'], rotulo: 'Em atendimento' },
  { status: ['EM_DESLOCAMENTO'], rotulo: 'Em deslocamento' },
  { status: ['AUSENTE', 'OFFLINE'], rotulo: 'Ausentes / offline' },
];

function tempoDesde(data: string | null) {
  if (!data) return '';
  const min = Math.round((Date.now() - new Date(data).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

export default function Painel() {
  const { usuario } = useSessao();
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);

  useEffect(() => {
    const carregar = () => api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe).catch(() => {});
    carregar();
    const intervalo = setInterval(carregar, 30_000); // vira WebSocket na fase do chat
    return () => clearInterval(intervalo);
  }, [usuario?.status]);

  return (
    <>
      <Cabecalho titulo={`Olá, ${usuario?.nome.split(' ')[0]}`} descricao="Disponibilidade da equipe de TI em tempo real" />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {INDICADORES.map(({ status, rotulo }) => (
          <Cartao key={rotulo} className="p-5">
            <p className="text-sm text-slate-500">{rotulo}</p>
            <p className="mt-1 text-3xl font-semibold text-slate-900">
              {equipe.filter((m) => status.includes(m.status)).length}
            </p>
          </Cartao>
        ))}
      </div>

      <Cartao>
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Equipe de TI</h2>
        </div>
        {equipe.length === 0 ? (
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
                    <p className="flex items-center gap-1 text-xs text-slate-400">
                      <MapPin size={12} className="shrink-0" />
                      {[m.setor?.unidade.nome, m.setor?.nome, m.sala?.nome].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <SeloStatus status={m.status} />
                  <p className="text-xs text-slate-400">
                    {m.statusMensagem ? `${m.statusMensagem} · ` : ''}
                    {tempoDesde(m.statusAtualizadoEm)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </>
  );
}
