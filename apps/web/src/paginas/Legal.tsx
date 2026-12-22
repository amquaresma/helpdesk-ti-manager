import { ArrowLeft } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Cartao } from '../componentes/ui';
import { useContaOpcional } from '../contaSessao';
import { useSessaoOpcional } from '../sessao';

/**
 * Termos de uso e política de privacidade da instalação na nuvem (modo multi).
 * MODELO: revise com o jurídico antes de abrir o cadastro ao público.
 * Ao mudar o texto, troque também VERSAO_TERMOS em apps/api/src/setup/setup.service.ts.
 */
const VERSAO = '21/12/2026';

function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  // Dentro de um espaço aparece no meio do layout; fora, ocupa a tela
  const noEspaco = !!useSessaoOpcional();
  return (
    <div className={noEspaco ? 'mx-auto max-w-3xl' : 'min-h-screen bg-slate-50 px-4 py-10'}>
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft size={15} /> Voltar
        </Link>
        <Cartao className="p-6 sm:p-8">
          <h1 className="text-2xl font-semibold text-slate-900">{titulo}</h1>
          <p className="mt-1 text-sm text-slate-500">Versão de {VERSAO}</p>
          <div className="legal mt-6 space-y-4 text-sm leading-relaxed text-slate-700 [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
            {children}
          </div>
        </Cartao>
      </div>
    </div>
  );
}

function Contato() {
  const espaco = useSessaoOpcional();
  const plataforma = useContaOpcional();
  const contato = espaco?.config?.contato ?? plataforma?.status?.contato;
  return contato ? <strong>{contato}</strong> : <>o responsável por esta instalação</>;
}

export function TermosDeUso() {
  return (
    <Pagina titulo="Termos de uso">
      <p>
        Este sistema de gestão de TI (chamados, patrimônio, chat e afins) é oferecido gratuitamente por <Contato />. Ao criar um ambiente ou
        usar uma conta, você concorda com estes termos.
      </p>
      <h2>1. Ambientes e responsabilidades</h2>
      <ul>
        <li>Cada organização usa um <strong>ambiente</strong> separado. Os dados de um ambiente não são visíveis para outro.</li>
        <li>
          Quem cria o ambiente o administra em nome da sua organização, que é a <strong>controladora</strong> dos dados que coloca no sistema
          (pessoas, equipamentos, chamados, mensagens). Esta instalação atua como <strong>operadora</strong>: guarda e processa os dados só
          para o sistema funcionar.
        </li>
        <li>A organização decide quem tem acesso, mantém os cadastros corretos e responde pelo que os seus usuários publicam.</li>
      </ul>
      <h2>2. Uso aceitável</h2>
      <ul>
        <li>Use o sistema para a gestão de TI da sua organização.</li>
        <li>Não envie conteúdo ilegal, ofensivo ou que viole direitos de terceiros, nem tente acessar outro ambiente, burlar limites ou atacar o serviço.</li>
        <li>Ambientes usados de forma abusiva podem ser suspensos.</li>
      </ul>
      <h2>3. Disponibilidade</h2>
      <ul>
        <li>
          O serviço roda em planos gratuitos de nuvem e é oferecido <strong>como está</strong>, sem garantia de disponibilidade. Pode haver lentidão
          no primeiro acesso, manutenções e interrupções.
        </li>
        <li>Há cópias de segurança automáticas, mas mantenha também os seus próprios registros do que for essencial (use as exportações).</li>
        <li>O serviço pode ser encerrado; nesse caso, os administradores serão avisados com antecedência para exportar os dados.</li>
      </ul>
      <h2>4. Encerramento do ambiente</h2>
      <p>
        O administrador pode pedir a exclusão do ambiente a <Contato />. Os dados são apagados em até 30 dias, e as cópias de segurança deixam
        de existir conforme expiram (até 30 dias depois).
      </p>
      <h2>5. Mudanças</h2>
      <p>Estes termos podem mudar. Mudanças importantes serão avisadas dentro do sistema.</p>
      <p>
        Veja também a <Link to="/privacidade" className="text-primaria underline underline-offset-2">política de privacidade</Link>.
      </p>
    </Pagina>
  );
}

export function Privacidade() {
  return (
    <Pagina titulo="Política de privacidade">
      <p>
        Como os dados pessoais são tratados neste sistema, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018). Dúvidas e pedidos:
        procure primeiro a TI da sua organização (a controladora dos seus dados) ou <Contato />.
      </p>
      <h2>Quais dados</h2>
      <ul>
        <li><strong>Cadastro:</strong> nome, e-mail, telefone, cargo, setor e sala, perfil de acesso.</li>
        <li><strong>Uso:</strong> chamados, mensagens do chat, comunicados lidos/confirmados, anexos, horas registradas e a disponibilidade que a própria pessoa informa.</li>
        <li><strong>Patrimônio:</strong> equipamentos sob responsabilidade de cada pessoa e os termos aceitos (com data, hora e IP).</li>
        <li><strong>Segurança:</strong> registro de acessos e ações importantes (quem, o quê, quando e IP), para auditoria.</li>
      </ul>
      <p>
        O sistema <strong>não</strong> rastreia localização, não usa cookies de publicidade nem ferramentas de análise de terceiros. O navegador guarda só o
        token de acesso da sessão.
      </p>
      <h2>Para quê</h2>
      <p>
        Só para o funcionamento do sistema: atender chamados, controlar equipamentos, comunicar a equipe e auditar o uso. Os dados não são vendidos nem
        compartilhados para outras finalidades.
      </p>
      <h2>Onde ficam</h2>
      <p>
        O banco de dados e os arquivos ficam em provedores de nuvem (Supabase e Render), com servidores que podem ficar fora do Brasil (Estados Unidos).
        Esses provedores atuam como suboperadores e seguem padrões de segurança reconhecidos.
      </p>
      <h2>Como são protegidos</h2>
      <ul>
        <li>Conexão criptografada (HTTPS) e senhas guardadas só como <em>hash</em>.</li>
        <li>Senhas de integrações (e-mail, AD) e chaves de licença guardadas criptografadas.</li>
        <li>Cada ambiente é isolado no próprio banco (Row Level Security): mesmo um erro no sistema não mostra dados de outra organização.</li>
        <li>Conversas privadas do chat não são lidas por administradores; a auditoria registra ações, nunca o conteúdo das mensagens.</li>
        <li>Cópias de segurança diárias, criptografadas, guardadas por até 30 dias.</li>
      </ul>
      <h2>Por quanto tempo</h2>
      <p>
        Enquanto o ambiente existir. Usuários desligados são desativados (o histórico de chamados e de equipamentos é mantido por ser registro da
        organização). Com a exclusão do ambiente, tudo é apagado em até 30 dias.
      </p>
      <h2>Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção ou exclusão dos seus dados, e informações sobre o tratamento. Peça à TI da sua organização; se não for
        atendido, a <Contato />.
      </p>
      <p>
        Veja também os <Link to="/termos-de-uso" className="text-primaria underline underline-offset-2">termos de uso</Link>.
      </p>
    </Pagina>
  );
}

/** Rodapé com os links (telas públicas do modo multi). */
export function RodapeLegal() {
  return (
    <p className="mt-6 text-center text-xs text-slate-500">
      <Link to="/termos-de-uso" className="hover:text-slate-700 hover:underline">Termos de uso</Link>
      {' · '}
      <Link to="/privacidade" className="hover:text-slate-700 hover:underline">Privacidade</Link>
    </p>
  );
}
