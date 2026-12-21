"""Fase 5: preventiva, fornecedores/contratos, escalação, horas, relatórios e planta. Roda depois de fase2..fase4 (modo único, TI interna)."""
import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import io, json, uuid, datetime, urllib.request
from PIL import Image
exec(open(os.path.join(PASTA, 'ambientes.py')).read().split("print('— cadastro público')")[0])

def entrar(login, senha='senha1234'):
    s, r = req('POST', '/auth/login', {'login': login, 'senha': senha}); assert s == 200, (login, r); return r['token'], r['usuario']

def multipart(m, p, campos, arquivo, t, campo='imagem'):
    b = '----b' + uuid.uuid4().hex
    partes = [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in campos.items()]
    if arquivo:
        n, c, tp = arquivo
        partes.append(f'--{b}\r\nContent-Disposition: form-data; name="{campo}"; filename="{n}"\r\nContent-Type: {tp}\r\n\r\n'.encode() + c + b'\r\n')
    dados = b''.join(partes) + f'--{b}--\r\n'.encode()
    r = urllib.request.Request(A + p, data=dados, method=m, headers={'Authorization': 'Bearer ' + t, 'Content-Type': 'multipart/form-data; boundary=' + b})
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.loads(x.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')

def png(w, h, fmt='PNG'):
    bio = io.BytesIO(); Image.new('RGB', (w, h), (240, 240, 235)).save(bio, fmt); return bio.getvalue()

HOJE = datetime.date.today().isoformat()
def dias(n): return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()
notifs = lambda uid: int(sql(f"select count(*) from notificacoes where usuario_id='{uid}'"))

TA, ADM = entrar('admin@t.local'); TC, CAR = entrar('carlos@t.local'); TJ, JOAO = entrar('joao@t.local')
TN, ANA = entrar('ana4@t.local'); TG, JUL = entrar('jul@t.local')
rodar = lambda: req('POST', '/rotinas/executar', None, TC)[1]

print('— manutenção preventiva')
imp2 = req('POST', '/ativos', {'tipo': 'Impressora', 'marca': 'HP', 'modelo': 'LaserJet 400'}, TC)[1]
impressoras = [a['id'] for a in req('GET', '/ativos?busca=Impressora', None, TC)[1]['itens'] if a['tipo'] == 'Impressora']
plano = {'titulo': 'Limpeza das impressoras', 'instrucoes': 'Limpar rolos e fusor.', 'checklist': ['Limpar rolos', 'Aspirar interior', 'Imprimir página de teste'],
         'frequencia': 'MESES', 'intervalo': 3, 'proximaEm': HOJE, 'tipoAtivo': 'impressora', 'tecnicoId': ANA['id']}
ok(req('POST', '/preventivas', plano, TN)[0] == 403, 'técnico não cria plano')
ok(req('POST', '/preventivas', plano, TJ)[0] == 403, 'colaborador não cria plano')
ok(req('POST', '/preventivas', {**plano, 'ativoId': imp2['id']}, TC)[0] == 400, 'equipamento E tipo ao mesmo tempo → 400')
s, pl = req('POST', '/preventivas', plano, TC); ok(s == 201 and len(pl['alvos']) == len(impressoras) >= 2, f"plano por tipo cobre as {len(impressoras)} impressoras")
ok(req('GET', '/preventivas', None, TN)[0] == 200, 'técnico vê os planos')
r1 = rodar()
ger = req('GET', f"/preventivas/{pl['id']}", None, TC)[1]
ok(r1['preventivas'] == len(impressoras) and len(ger['historico']) == len(impressoras), f"rotina abriu {r1['preventivas']} chamados (um por impressora)")
import calendar
def mais_meses(d, n):
    t = d.year * 12 + d.month - 1 + n; a, m = divmod(t, 12); m += 1
    return datetime.date(a, m, min(d.day, calendar.monthrange(a, m)[1])).isoformat()
ok(ger['proximaEm'] == mais_meses(datetime.date.today(), 3), f"próxima data em 3 meses ({ger['proximaEm']})")
ok(rodar()['preventivas'] == 0, 'rodar de novo não duplica')
ch = req('GET', f"/chamados/{ger['historico'][0]['id']}", None, TN)[1]
ok(ch['tecnico']['id'] == ANA['id'] and len(ch['checklist']) == 3 and ch['preventiva']['id'] == pl['id'] and ch['titulo'].startswith('Preventiva: '), 'chamado já atribuído à Ana, com checklist e ligado ao plano')
s, c2 = req('PATCH', f"/chamados/{ch['id']}/checklist/0", {'feito': True}, TN)
ok(s == 200 and c2['checklist'][0]['feito'] and c2['checklist'][0]['feitoPor'] == ANA['nome'], 'técnica marca item do checklist (com nome)')
ok(req('PATCH', f"/chamados/{ch['id']}/checklist/0", {'feito': True}, TJ)[0] == 403, 'colaborador não marca checklist')
ok(req('PATCH', f"/chamados/{ch['id']}/checklist/9", {'feito': True}, TN)[0] == 404, 'item inexistente → 404')
req('POST', f"/chamados/{ch['id']}/status", {'status': 'RESOLVIDO', 'texto': 'Rolos limpos.'}, TN)
hist = req('GET', f"/ativos/{ch['ativo']['id']}", None, TC)[1]['historico']
ok(any('Manutenção preventiva concluída' in h['texto'] and '1/3' in h['texto'] for h in hist), 'vida útil do equipamento registra a preventiva (checklist 1/3)')
s, ga = req('POST', f"/preventivas/{pl['id']}/gerar", None, TN)
ok(s == 201 and ga['abertos'] == 1 and ga['proximaEm'] > ger['proximaEm'], 'gerar agora: só a impressora sem preventiva em aberto ganha chamado, e avança a data')
s, ga2 = req('POST', f"/preventivas/{pl['id']}/gerar", None, TN)
ok(ga2['abertos'] == 0 and ga2['proximaEm'] == ga['proximaEm'] and 'motivo' in ga2, 'tudo pendente: não abre nem pula a próxima data')
s, p2 = req('POST', '/preventivas', {'titulo': 'Teste do nobreak', 'frequencia': 'SEMANAS', 'intervalo': 2, 'proximaEm': dias(3), 'antecedenciaDias': 5, 'ativoId': imp2['id'], 'criticidade': 'MEDIA'}, TC)
ok(rodar()['preventivas'] == 1 and req('GET', f"/preventivas/{p2['id']}", None, TC)[1]['proximaEm'] == dias(17), 'antecedência: abre 3 dias antes e agenda +2 semanas')
s, p3 = req('POST', '/preventivas', {'titulo': 'Teste de backup', 'checklist': ['Restaurar um arquivo'], 'frequencia': 'MESES', 'intervalo': 1, 'proximaEm': '2025-01-31'}, TC)
r = rodar(); d3 = req('GET', f"/preventivas/{p3['id']}", None, TC)[1]
ok(r['preventivas'] == 1 and d3['proximaEm'] > HOJE and d3['proximaEm'][8:] in ('28', '29', '30', '31'), f"atrasado desde 2025: abre um só e pula para a próxima data futura ({d3['proximaEm']})")
ok(d3['historico'][0]['titulo'] == 'Preventiva: Teste de backup', 'tarefa sem equipamento vira um chamado só')
req('PATCH', f"/preventivas/{p3['id']}", {'ativo': False, 'proximaEm': HOJE}, TC)
ok(rodar()['preventivas'] == 0, 'plano pausado não gera')
ag = req('GET', f"/preventivas/agenda?de={HOJE[:8]}01&ate={dias(200)}", None, TN)[1]
ok(any(a['planoId'] == pl['id'] for a in ag['previstas']) and len([g for g in ag['geradas'] if g['planoId'] == pl['id']]) >= 3, 'agenda mostra o que está previsto e o que já foi gerado')
lp = {p['titulo']: p for p in req('GET', '/preventivas', None, TC)[1]}
ok(lp['Limpeza das impressoras']['abertos'] >= 1 and lp['Limpeza das impressoras']['concluidos'] == 1, 'lista mostra chamados em aberto e concluídos por plano')

print('— fornecedores e contratos')
ok(req('POST', '/fornecedores', {'nome': 'X'}, TN)[0] == 403, 'técnico não cadastra fornecedor')
ok(req('GET', '/fornecedores', None, TJ)[0] == 403, 'colaborador não vê fornecedores')
s, vivo = req('POST', '/fornecedores', {'nome': 'Vivo Empresas', 'documento': '02.558.157/0001-62', 'servicos': 'Link de internet', 'suporte': '0800 ...', 'email': 'Suporte@Vivo.com'}, TC)
ok(s == 201 and vivo['documento'] == '02558157000162' and vivo['email'] == 'suporte@vivo.com', 'fornecedor salvo (CNPJ só dígitos, e-mail minúsculo)')
ok(req('POST', '/fornecedores', {'nome': 'vivo empresas'}, TC)[0] == 400, 'nome repetido (sem diferenciar maiúsculas) → 400')
s, simpress = req('POST', '/fornecedores', {'nome': 'Simpress'}, TC)
base = {'fornecedorId': vivo['id'], 'titulo': 'Link dedicado 200 Mb', 'tipo': 'TELECOM', 'valorMensal': 1500.5, 'inicio': dias(-345), 'fim': dias(20), 'avisoDias': 30, 'slaHoras': 4}
ok(req('POST', '/contratos', {**base, 'fim': dias(-400)}, TC)[0] == 400, 'fim antes do início → 400')
antes = notifs(CAR['id'])
s, ct = req('POST', '/contratos', base, TC)
ok(s == 201 and ct['situacao'] == 'VENCENDO' and ct['diasParaVencer'] == 20 and ct['valorMensal'] == '1500.50', 'contrato a 20 dias do fim aparece como "vencendo"')
ok(req('POST', f"/contratos/{ct['id']}/vinculos", {'ativoIds': [imp2['id']], 'licencaIds': [sql('select id from licencas limit 1')]}, TC)[0] == 201, 'liga equipamento e licença ao contrato')
ok(req('GET', f"/contratos/de-ativo/{imp2['id']}", None, TN)[1][0]['fornecedor'] == 'Vivo Empresas', 'ficha do equipamento mostra o contrato e o fornecedor')
r = rodar(); n1 = notifs(CAR['id'])
ok(r['contratos']['avisos'] == 1 and n1 == antes + 1, 'rotina avisa a gestão: vence em 20 dias')
rodar(); ok(notifs(CAR['id']) == n1, 'aviso não se repete')
req('PATCH', f"/contratos/{ct['id']}", {'fim': dias(5)}, TC); rodar()
ok(notifs(CAR['id']) == n1 + 1, 'nova data (5 dias): avisa de novo (marco de 7 dias)')
s, auto = req('POST', '/contratos', {'fornecedorId': simpress['id'], 'titulo': 'Locação de impressoras', 'tipo': 'LOCACAO', 'inicio': dias(-365), 'fim': dias(-1), 'renovacaoAutomatica': True}, TC)
ok(auto['situacao'] == 'VENCIDO', 'contrato vencido ontem')
rodar(); a2 = req('GET', f"/contratos/{auto['id']}", None, TC)[1]
ok(a2['situacao'] == 'VIGENTE' and a2['inicio'] == HOJE and a2['fim'] == dias(364), f"renovação automática por mais um período ({a2['inicio']} a {a2['fim']})")
ok('renovado automaticamente' in sql("select string_agg(descricao, '|') from auditoria where entidade='Contrato'"), 'renovação na auditoria')
s, ca = multipart('POST', f"/contratos/{ct['id']}/anexos", {}, ('contrato.pdf', b'%PDF-1.4 teste', 'application/pdf'), TC, campo='arquivos')
an = ca['anexos'][0]['id']
ok(s == 201 and req('GET', f'/anexos/{an}', None, TN)[0] == 200 and req('GET', f'/anexos/{an}', None, TJ)[0] == 403, 'PDF do contrato: TI baixa, colaborador não')
ok(len(req('DELETE', f"/contratos/{ct['id']}/anexos/{an}", None, TC)[1]['anexos']) == 0, 'remove o PDF')

print('— escalação para fornecedor')
chj = req('POST', '/chamados', {'titulo': 'Internet lenta no RH', 'descricao': 'Muito lenta desde cedo', 'criticidade': 'ALTA', 'tentouReiniciar': 'SIM'}, TJ)[1]
ok(req('POST', f"/chamados/{chj['id']}/escalacoes", {'fornecedorId': vivo['id'], 'contratoId': auto['id']}, TN)[0] == 400, 'contrato de outro fornecedor → 400')
ok(req('POST', f"/chamados/{chj['id']}/escalacoes", {'fornecedorId': vivo['id']}, TJ)[0] == 403, 'colaborador não escala')
s, esc = req('POST', f"/chamados/{chj['id']}/escalacoes", {'fornecedorId': vivo['id'], 'contratoId': ct['id'], 'protocolo': 'VIVO-778899'}, TN)
ok(s == 201, 'técnica escala para a Vivo com o protocolo')
dt = req('GET', f"/chamados/{chj['id']}", None, TN)[1]; dj = req('GET', f"/chamados/{chj['id']}", None, TJ)[1]
ok(dt['escalacoes'][0]['fornecedor']['nome'] == 'Vivo Empresas', 'TI vê a escalação no chamado')
ok(dj['escalacoes'] == [] and not any('VIVO-778899' in (i['texto'] or '') for i in dj['interacoes']), 'solicitante não vê fornecedor nem protocolo')
sql(f"update escalacoes set aberto_em = now() - interval '3 hours' where id = '{esc['id']}'")
s, er = req('PATCH', f"/escalacoes/{esc['id']}", {'resolvido': True}, TN)
fc = req('GET', f"/fornecedores/{vivo['id']}", None, TC)[1]; cd = req('GET', f"/contratos/{ct['id']}", None, TC)[1]
ok(er['resolvidoEm'] and 2.9 < fc['tempoMedioHoras'] < 3.2, f"fornecedor resolveu: tempo médio {fc['tempoMedioHoras']:.1f} h")
ok(cd['escalacoes']['resolvidas'] == 1 and cd['escalacoes']['percentualSla'] == 100, 'dentro do SLA de 4 h do contrato')
req('PATCH', f"/contratos/{ct['id']}", {'encerradoEm': HOJE}, TC)
ok(req('GET', f"/contratos/{ct['id']}", None, TC)[1]['situacao'] == 'ENCERRADO', 'encerrar contrato')

print('— horas trabalhadas')
s, h1 = req('POST', '/apontamentos', {'chamadoId': chj['id'], 'minutos': 90, 'descricao': 'Teste de velocidade e contato com a operadora'}, TN)
ok(s == 201 and h1['clienteId'] == sql("select cliente_id from chamados where id='%s'" % chj['id']), 'técnica registra 1h30 no chamado (cliente vem do chamado)')
ok(req('POST', '/apontamentos', {'minutos': 30, 'descricao': 'xx', 'tecnicoId': CAR['id']}, TN)[0] in (400, 403), 'técnica não registra hora no nome de outro')
ok(req('POST', '/apontamentos', {'minutos': 30, 'descricao': 'Teste'}, TJ)[0] == 403, 'colaborador não registra horas')
ok(req('POST', '/apontamentos', {'minutos': 30, 'descricao': 'Futuro', 'data': dias(2)}, TN)[0] == 400, 'data futura → 400')
ok(req('POST', '/apontamentos', {'minutos': 2000, 'descricao': 'Demais'}, TN)[0] == 400, 'mais de 24 h num registro → 400')
s, h2 = req('POST', '/apontamentos', {'minutos': 45, 'descricao': 'Organização do rack', 'tecnicoId': ANA['id'], 'faturavel': False}, TC)
ok(s == 201, 'gestor registra hora avulsa para a técnica')
ok(req('GET', '/apontamentos', None, TN)[1]['totalMinutos'] == 135, 'técnica vê as próprias horas (2h15)')
ok(req('PATCH', f"/apontamentos/{h1['id']}", {'minutos': 120}, TN)[0] == 200, 'edita o próprio registro')
hc = req('POST', '/apontamentos', {'minutos': 30, 'descricao': 'Reunião'}, TC)[1]
ok(req('DELETE', f"/apontamentos/{hc['id']}", None, TN)[0] == 403, 'técnica não apaga registro do gestor')
ok(req('GET', '/horas/pacotes', None, TC)[0] == 400, 'pacote de horas só no modo MSP')
ok(sum(a['minutos'] for a in req('GET', f"/chamados/{chj['id']}", None, TN)[1]['apontamentos']) == 120, 'horas aparecem no chamado para a TI')

print('— relatórios')
ok(req('GET', '/relatorios/chamados', None, TJ)[0] == 403, 'colaborador não vê relatórios')
ok(req('GET', '/relatorios/chamados?de=2026-12-10&ate=2026-12-01', None, TC)[0] == 400, 'período invertido → 400')
s, rel = req('GET', '/relatorios/chamados', None, TC)
abertos30 = int(sql("select count(*) from chamados where criado_em >= ((current_date - 29)::timestamp at time zone 'America/Sao_Paulo')"))
backlog = int(sql("select count(*) from chamados where status in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE')"))
ok(s == 200 and rel['resumo']['abertos'] == abertos30 and rel['resumo']['backlog'] == backlog, f"números batem com o banco (abertos {abertos30}, em aberto {backlog})")
ok(len(rel['serie']) == 30 and rel['periodo']['granularidade'] == 'dia' and sum(x['abertos'] for x in rel['serie']) == abertos30, 'série diária de 30 dias soma o total')
tec = {t['nome']: t for t in rel['porTecnico']}
ok(tec[ANA['nome']]['minutosApontados'] == 120 + 45 and tec[ANA['nome']]['resolvidos'] >= 1, 'por técnico: resolvidos e horas registradas')
ok(rel['resumo']['preventivas']['geradas'] >= 4 and rel['resumo']['preventivas']['concluidas'] == 1, 'preventivas geradas/concluídas no período')
ok(rel['escalacoes'][0]['nome'] == 'Vivo Empresas', 'escalações por fornecedor')
ok(sum(x['abertos'] for x in rel['porCategoria']) == abertos30, 'por categoria soma o total')
s, rg = req('GET', '/relatorios/chamados', None, TG)
ok(s == 200 and rg['porCliente'] == [] and rg['escalacoes'] == [], 'gestora vê o relatório da organização, sem dados internos da TI')
s, rs = req('GET', f'/relatorios/chamados?de={HOJE}&ate={HOJE}', None, TC)
ok(rs['resumo']['abertos'] == int(sql("select count(*) from chamados where (criado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date")), 'período de um dia só')
s, ry = req('GET', f'/relatorios/chamados?de={dias(-400)}&ate={HOJE}', None, TC); ok(ry['periodo']['granularidade'] == 'mes', 'período longo agrupa por mês')
lista = req('GET', '/relatorios/chamados/lista', None, TC)[1]
ok(len(lista) >= abertos30 and {'numero', 'dentro_sla', 'minutos_apontados'} <= set(lista[0]), 'lista para exportar com as colunas')
s, ges = req('GET', '/relatorios/gestao', None, TC)
ok(s == 200 and ges['contratos']['custoMensal'] >= 0 and 'abaixoDoMinimo' in ges['estoque'] and ges['patrimonio']['total'] == int(sql("select count(*) from ativos where status <> 'DESCARTADO'")), 'relatório de gestão: patrimônio, estoque, contratos, horas')
ok(req('GET', '/relatorios/gestao', None, TG)[0] == 403, 'gestora não vê o relatório de gestão da TI')

print('— planta baixa')
SEDE = sql("select id from unidades where nome='Sede'"); SALA = sql("select id from salas where nome='Sala 3'")
ok(multipart('POST', '/plantas', {'unidadeId': SEDE, 'nome': '1º andar'}, ('p.png', png(1200, 800), 'image/png'), TJ)[0] == 403, 'colaborador não cria planta')
ok(multipart('POST', '/plantas', {'unidadeId': SEDE, 'nome': 'X'}, ('p.svg', b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml'), TC)[0] == 400, 'SVG recusado')
ok(multipart('POST', '/plantas', {'unidadeId': SEDE, 'nome': 'X'}, ('p.png', png(50, 50), 'image/png'), TC)[0] == 400, 'imagem pequena demais recusada')
s, pj = multipart('POST', '/plantas', {'unidadeId': SEDE, 'nome': 'Térreo', 'ordem': '0'}, ('t.jpg', png(1600, 900, 'JPEG'), 'image/jpeg'), TC)
ok(s == 201 and (pj['largura'], pj['altura']) == (1600, 900), 'JPEG aceito, tamanho lido da imagem (1600×900)')
s, pp = multipart('POST', '/plantas', {'unidadeId': SEDE, 'nome': '1º andar', 'ordem': '1'}, ('a.png', png(1200, 800), 'image/png'), TC)
ok(s == 201 and (pp['largura'], pp['altura']) == (1200, 800), 'PNG aceito (1200×800)')
ok(req('POST', f"/plantas/{pp['id']}/marcadores", {'ativoId': imp2['id'], 'x': 1.5, 'y': 0.2}, TC)[0] == 400, 'posição fora da imagem → 400')
s, d = req('POST', f"/plantas/{pp['id']}/marcadores", {'ativoId': imp2['id'], 'x': 0.25, 'y': 0.4}, TN)
s, d = req('POST', f"/plantas/{pp['id']}/marcadores", {'salaId': SALA, 'x': 0.6, 'y': 0.5}, TN)
ok(s == 201 and len(d['marcadores']) == 2, 'técnica marca a impressora e a sala do RH')
mi = next(m for m in d['marcadores'] if m['ativo'])
ok(mi['chamadosAbertos']['abertos'] >= 1, f"marcador da impressora mostra {mi['chamadosAbertos']['abertos']} chamado(s) em aberto")
d2 = req('POST', f"/plantas/{pj['id']}/marcadores", {'ativoId': imp2['id'], 'x': 0.1, 'y': 0.1}, TN)[1]
ok(len(d2['marcadores']) == 1 and len(req('GET', f"/plantas/{pp['id']}", None, TN)[1]['marcadores']) == 1, 'marcar de novo em outra planta move o equipamento (aparece em um lugar só)')
ok(req('GET', f"/plantas/localizar?ativo={imp2['id']}", None, TJ)[1]['plantaId'] == pj['id'], '"ver na planta" acha onde está')
dj = req('GET', f"/plantas/{pj['id']}", None, TJ)[1]
ok(dj['podeEditar'] is False and 'patrimonio' not in dj['marcadores'][0]['ativo'] and 'hostname' not in dj['marcadores'][0]['ativo'], 'colaborador vê a planta, sem dados internos do equipamento')
ok(len(req('GET', '/plantas', None, TJ)[1]) == 2, 'colaborador lista as plantas da organização')
r = urllib.request.Request(A + f"/plantas/{pp['id']}/imagem", headers={'Authorization': 'Bearer ' + TJ})
with urllib.request.urlopen(r) as x: ok(x.headers['Content-Type'] == 'image/png' and x.read()[:4] == b'\x89PNG', 'imagem servida com login')
ok(req('PATCH', f"/plantas/marcadores/{d2['marcadores'][0]['id']}", {'x': 0.9, 'y': 0.9}, TN)[0] == 200, 'arrastar marcador')
ok(req('DELETE', f"/plantas/{pj['id']}", None, TN)[0] == 403, 'técnica não apaga planta')
ok(req('DELETE', f"/plantas/{pj['id']}", None, TC)[0] == 200 and req('GET', f"/plantas/{pj['id']}", None, TC)[0] == 404, 'gestor apaga a planta (marcadores vão junto)')
ok(req('GET', f"/plantas/localizar?ativo={imp2['id']}", None, TC)[1]['plantaId'] is None, 'equipamento sem planta')

print('\nFALHAS:', len(falhas))
for f in falhas: print('  -', f)
