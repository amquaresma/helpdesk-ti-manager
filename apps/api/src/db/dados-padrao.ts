/** Dados com que todo ambiente novo começa (dá para mudar depois em Configurações). */
export const SLA_PADRAO = [
  { criticidade: 'CRITICA' as const, respostaMin: 30, solucaoMin: 240 },
  { criticidade: 'ALTA' as const, respostaMin: 60, solucaoMin: 480 },
  { criticidade: 'MEDIA' as const, respostaMin: 240, solucaoMin: 1440 },
  { criticidade: 'BAIXA' as const, respostaMin: 480, solucaoMin: 4320 },
];
export const CATEGORIAS_PADRAO = [
  { nome: 'Computadores e notebooks', descricao: 'Defeitos, lentidão, não liga, tela azul' },
  { nome: 'Impressoras e scanners', descricao: 'Não imprime, atolamento, toner, digitalização' },
  { nome: 'Rede e internet', descricao: 'Sem conexão, Wi-Fi, cabo, VPN' },
  { nome: 'Sistemas e softwares', descricao: 'Erros em sistemas, instalação de programas' },
  { nome: 'Acessos e senhas', descricao: 'Bloqueio de conta, troca de senha, novos acessos' },
  { nome: 'E-mail', descricao: 'Caixa cheia, envio, configuração' },
  { nome: 'Telefonia', descricao: 'Ramais e aparelhos' },
  { nome: 'Outros', descricao: null },
];
