-- Dados padrão da Fase 2. Pode ser editado depois em Configurações.

-- Prazos de SLA por criticidade (minutos): resposta / solução
INSERT INTO "sla_criticidade" ("criticidade", "resposta_min", "solucao_min") VALUES
  ('CRITICA', 30, 240),
  ('ALTA', 60, 480),
  ('MEDIA', 240, 1440),
  ('BAIXA', 480, 4320)
ON CONFLICT ("criticidade") DO NOTHING;
--> statement-breakpoint
INSERT INTO "categorias" ("nome", "descricao") VALUES
  ('Computadores e notebooks', 'Defeitos, lentidão, não liga, tela azul'),
  ('Impressoras e scanners', 'Não imprime, atolamento, toner, digitalização'),
  ('Rede e internet', 'Sem conexão, Wi-Fi, cabo, VPN'),
  ('Sistemas e softwares', 'Erros em sistemas, instalação de programas'),
  ('Acessos e senhas', 'Bloqueio de conta, troca de senha, novos acessos'),
  ('E-mail', 'Caixa cheia, envio, configuração'),
  ('Telefonia', 'Ramais e aparelhos'),
  ('Outros', NULL)
ON CONFLICT ("nome") DO NOTHING;
