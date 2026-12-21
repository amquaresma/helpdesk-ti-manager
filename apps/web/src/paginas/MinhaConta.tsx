import { CheckCircle2, FileSignature, KeyRound, Mail, Monitor, Network } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dataHora } from '../componentes/chamados';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';
import { AtivoResumo, codigoAtivo, descricaoAtivo, NOMES_PERFIL, TermoResumo } from '../tipos';

export default function MinhaConta() {
  const { usuario, recarregarUsuario } = useSessao();
  const [senhas, setSenhas] = useState({ atual: '', nova: '', confirmacao: '' });
  const [msgSenha, setMsgSenha] = useState<{ ok: boolean; texto: string } | null>(null);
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

  async function trocarSenha(e: FormEvent) {
    e.preventDefault();
    if (senhas.nova !== senhas.confirmacao) return setMsgSenha({ ok: false, texto: 'A confirmação não confere com a nova senha' });
    try {
      await api('/usuarios/me/senha', { metodo: 'PATCH', corpo: { senhaAtual: senhas.atual, novaSenha: senhas.nova } });
      setSenhas({ atual: '', nova: '', confirmacao: '' });
      setMsgSenha({ ok: true, texto: 'Senha alterada.' });
    } catch (e) {
      setMsgSenha({ ok: false, texto: (e as Error).message });
    }
  }

  async function alternarEmail() {
    setSalvandoEmail(true);
    await api('/usuarios/me/preferencias', { metodo: 'PATCH', corpo: { receberEmail: !usuario!.receberEmail } }).catch(() => {});
    await recarregarUsuario();
    setSalvandoEmail(false);
  }

  return (
    <>
      <Cabecalho titulo="Minha conta" />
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

          <Cartao className="p-5">
            <p className="mb-3 flex items-center gap-2 font-medium text-slate-900"><KeyRound size={16} /> Senha</p>
            {rede ? (
              <p className="text-sm text-slate-500">Sua senha é a mesma do computador (rede). Para trocá-la, use o Windows ou fale com a TI.</p>
            ) : (
              <form onSubmit={trocarSenha} className="space-y-3">
                <Campo rotulo="Senha atual">
                  <Entrada type="password" autoComplete="current-password" required value={senhas.atual} onChange={(e) => setSenhas({ ...senhas, atual: e.target.value })} />
                </Campo>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Nova senha" dica="Mínimo de 8 caracteres">
                    <Entrada type="password" autoComplete="new-password" required minLength={8} value={senhas.nova} onChange={(e) => setSenhas({ ...senhas, nova: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Confirmar">
                    <Entrada type="password" autoComplete="new-password" required value={senhas.confirmacao} onChange={(e) => setSenhas({ ...senhas, confirmacao: e.target.value })} />
                  </Campo>
                </div>
                {msgSenha &&
                  (msgSenha.ok ? (
                    <p className="flex items-center gap-1.5 text-sm text-emerald-700"><CheckCircle2 size={16} /> {msgSenha.texto}</p>
                  ) : (
                    <Alerta>{msgSenha.texto}</Alerta>
                  ))}
                <Botao type="submit">Trocar senha</Botao>
              </form>
            )}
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
