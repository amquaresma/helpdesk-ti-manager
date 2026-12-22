import { FileSignature, KeyRound, Mail, Monitor, Network } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dataHora } from '../componentes/chamados';
import { api } from '../api';
import { Cabecalho, Cartao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { AtivoResumo, codigoAtivo, descricaoAtivo, NOMES_PERFIL, TermoResumo } from '../tipos';

/** Meu perfil DENTRO do espaço: perfil, local, equipamentos e avisos daqui. Nome, e-mail e senha ficam em Minha conta. */
export default function MeuPerfil() {
  const { usuario, recarregarUsuario } = useSessao();
  const [salvandoEmail, setSalvandoEmail] = useState(false);
  const [equipamentos, setEquipamentos] = useState<AtivoResumo[]>([]);
  const [termos, setTermos] = useState<TermoResumo[]>([]);

  useEffect(() => {
    if (!usuario) return;
    api<{ itens: AtivoResumo[] }>(`/ativos?responsavelId=${usuario.id}`).then((r) => setEquipamentos(r.itens)).catch(() => {});
    api<TermoResumo[]>('/termos/meus').then(setTermos).catch(() => {});
  }, [usuario]);

  if (!usuario) return null;
  const rede = usuario.origemAuth === 'LDAP';
  const semEmail = usuario.email.endsWith('@sem-email.local');

  async function alternarEmail() {
    setSalvandoEmail(true);
    await api('/usuarios/me/preferencias', { metodo: 'PATCH', corpo: { receberEmail: !usuario!.receberEmail } }).catch(() => {});
    await recarregarUsuario();
    setSalvandoEmail(false);
  }

  return (
    <>
      <Cabecalho titulo="Meu perfil neste espaço" descricao="Seu perfil, local e equipamentos aqui. Nome, e-mail e senha são da sua conta e valem em todos os espaços." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Cartao className="divide-y divide-slate-100 text-sm">
          <Linha rotulo="Nome" valor={usuario.nome} />
          <Linha rotulo="E-mail" valor={semEmail ? 'Sem e-mail cadastrado no AD' : usuario.email} />
          <Linha rotulo="Perfil" valor={NOMES_PERFIL[usuario.perfil]} />
          {usuario.cargo && <Linha rotulo="Cargo" valor={usuario.cargo} />}
          <Linha rotulo="Local" valor={[usuario.setor?.nome, usuario.sala?.nome].filter(Boolean).join(' · ') || 'Não informado'} />
          <div className="flex items-center gap-2 px-5 py-3 text-slate-600">
            {rede ? <Network size={15} /> : <KeyRound size={15} />}
            {rede ? <>Você entra com o usuário de rede <strong>{usuario.usuarioRede}</strong></> : 'Você entra com e-mail e senha do sistema'}
          </div>
        </Cartao>

        <div className="space-y-6">
          <Cartao>
            <p className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 font-medium text-slate-900"><Monitor size={16} /> Equipamentos comigo</p>
            {equipamentos.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">Nenhum equipamento sob sua responsabilidade.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {equipamentos.map((a) => {
                  const termo = termos.find((t) => t.ativo?.id === a.id && !t.aceitoEm);
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <Link to={`/patrimonio/${a.id}`} className="text-slate-800 hover:text-primaria">
                        <span className="font-mono text-xs text-slate-500">{codigoAtivo(a.codigo)}</span> {descricaoAtivo(a)}
                      </Link>
                      {termo && (
                        <Link to={`/termos/${termo.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline">
                          <FileSignature size={13} /> Aceitar termo
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {termos.some((t) => t.aceitoEm) && (
              <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
                Termos aceitos: {termos.filter((t) => t.aceitoEm).map((t) => `${t.ativo ? codigoAtivo(t.ativo.codigo) : ''} em ${dataHora(t.aceitoEm!)}`).join(' · ')}
              </p>
            )}
          </Cartao>

          <Cartao className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 font-medium text-slate-900"><Mail size={16} /> Avisos por e-mail</p>
                <p className="mt-1 text-sm text-slate-500">
                  {semEmail
                    ? 'Seu cadastro no AD não tem e-mail, então os avisos aparecem só no sino.'
                    : 'Receber por e-mail os mesmos avisos do sino (chamado novo, resposta, resolução…).'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={usuario.receberEmail}
                disabled={semEmail || salvandoEmail}
                onClick={alternarEmail}
                className="disabled:opacity-40"
                aria-label="Receber avisos por e-mail"
              >
                <span className={`relative block h-6 w-11 rounded-full transition ${usuario.receberEmail && !semEmail ? 'bg-primaria' : 'bg-slate-300'}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${usuario.receberEmail && !semEmail ? 'left-[22px]' : 'left-0.5'}`} />
                </span>
              </button>
            </div>
          </Cartao>

          <Cartao className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="flex items-center gap-2 font-medium text-slate-900"><KeyRound size={16} /> Nome, e-mail e senha</p>
              <p className="mt-1 text-sm text-slate-600">São da sua conta e valem em todos os seus espaços.</p>
            </div>
            <a href="/conta" className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Minha conta</a>
          </Cartao>
        </div>
      </div>
    </>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="px-5 py-3">
      <p className="text-xs uppercase tracking-wide text-slate-500">{rotulo}</p>
      <p className="text-slate-800">{valor}</p>
    </div>
  );
}
