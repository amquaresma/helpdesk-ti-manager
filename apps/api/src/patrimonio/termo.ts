/**
 * Texto do termo de responsabilidade (Markdown).
 * É um MODELO: ajuste o texto às regras da sua organização (de preferência com o jurídico/RH).
 * O texto é copiado para o termo no momento em que ele é gerado, então mudar
 * este arquivo não altera termos já emitidos.
 */
export function textoTermo(d: {
  organizacao: string;
  pessoa: { nome: string; email: string; cargo: string | null };
  ativo: {
    tipo: string;
    marca: string | null;
    modelo: string | null;
    numeroSerie: string | null;
    patrimonio: string | null;
    hostname: string | null;
  };
  codigo: string;
  local: string;
}) {
  const data = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
  const linha = (rotulo: string, valor: string | null) => (valor ? `| ${rotulo} | ${valor.replace(/\|/g, '/')} |\n` : '');
  return `# Termo de responsabilidade de equipamento

Eu, **${d.pessoa.nome}**${d.pessoa.cargo ? `, ${d.pessoa.cargo}` : ''} (${d.pessoa.email}), declaro ter recebido de **${d.organizacao}** o equipamento descrito abaixo, em condições de uso, e me comprometo a:

1. Usá-lo para as atividades de trabalho;
2. Zelar pela sua conservação e guarda;
3. Avisar a equipe de TI imediatamente em caso de defeito, perda, furto ou roubo;
4. Não emprestar, ceder ou modificar o equipamento sem autorização da TI;
5. Devolvê-lo quando solicitado ou no meu desligamento, nas mesmas condições, ressalvado o desgaste natural do uso.

| Equipamento | |
|---|---|
${linha('Código', d.codigo)}${linha('Patrimônio', d.ativo.patrimonio)}${linha('Tipo', d.ativo.tipo)}${linha('Marca / modelo', [d.ativo.marca, d.ativo.modelo].filter(Boolean).join(' ') || null)}${linha('Nº de série', d.ativo.numeroSerie)}${linha('Hostname', d.ativo.hostname)}${linha('Local', d.local || null)}
Emitido em ${data}.
`;
}
