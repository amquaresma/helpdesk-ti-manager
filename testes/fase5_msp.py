"""Fase 5 no modo MSP (MODO_AMBIENTES=multi, banco vazio): pacotes de horas, saldo, relatório por cliente e escopo."""
import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import datetime, io, json, uuid, urllib.request
from PIL import Image
exec(open(os.path.join(PASTA, 'ambientes.py')).read().split("print('— cadastro público')")[0])
exec("def multipart" + open(os.path.join(PASTA, 'fase5.py')).read().split("def multipart")[1].split("def png(")[0])
def png(w, h):
    b = io.BytesIO(); Image.new('RGB', (w, h), 'white').save(b, 'PNG'); return b.getvalue()

HOJE = datetime.date.today().isoformat(); MES = HOJE[:7]
notifs = lambda uid: int(sql(f"select count(*) from notificacoes where usuario_id='{uid}'"))
s, r = req('POST', '/setup', {'nomeOrganizacao': 'TechSuporte MSP', 'slug': 'techsuporte', 'modo': 'MSP', 'admin': {'nome': 'Dono MSP', 'email': 'dono@msp.local', 'senha': 'senha12345'}})
TA, ADM = r['token'], r['usuario']
entrar = lambda e, sen='senha1234': req('POST', '/auth/login', {'login': e, 'senha': sen, 'ambiente': 'techsuporte'})[1]
CA = req('POST', '/clientes', {'nome': 'Padaria Pão Bom'}, TA)[1]['id']; CB = req('POST', '/clientes', {'nome': 'Escritório Silva'}, TA)[1]['id']
for nome, email, perfil, cli in [('Téo Técnico', 'teo@msp.local', 'TECNICO', None), ('Gil Gestor A', 'gil@a.local', 'GESTOR', CA), ('Ana Colab A', 'ana@a.local', 'COLABORADOR', CA), ('Bia Colab B', 'bia@b.local', 'COLABORADOR', CB)]:
    s, u = req('POST', '/usuarios', {'nome': nome, 'email': email, 'senha': 'senha1234', 'perfil': perfil, **({'clienteId': cli} if cli else {})}, TA); assert s == 201, u
TT = entrar('teo@msp.local'); TGA = entrar('gil@a.local'); TCA = entrar('ana@a.local'); TCB = entrar('bia@b.local')
TT, TEO = TT['token'], TT['usuario']; TGA = TGA['token']; TCA = TCA['token']; TCB = TCB['token']

print('— pacotes de horas')
ok(req('POST', '/horas/pacotes', {'clienteId': CA, 'nome': 'Plano 10h', 'minutosMensais': 600, 'inicio': '2026-01-01'}, TT)[0] == 403, 'técnico não cria pacote')
s, pa = req('POST', '/horas/pacotes', {'clienteId': CA, 'nome': 'Plano 10h', 'minutosMensais': 600, 'valorMensal': 2500, 'valorHoraExcedente': 150, 'inicio': '2026-01-01'}, TA)
ok(s == 201, 'pacote de 10 h/mês para a Padaria (hora extra R$ 150)')
ok(req('POST', '/horas/pacotes', {'clienteId': CA, 'nome': 'Outro', 'minutosMensais': 60, 'inicio': '2026-06-01'}, TA)[0] == 400, 'pacote sobreposto no mesmo cliente → 400')
ok(req('POST', '/horas/pacotes', {'clienteId': CB, 'nome': 'X', 'minutosMensais': 60, 'inicio': '2026-06-01', 'fim': '2026-01-01'}, TA)[0] == 400, 'fim antes do início → 400')

print('— horas e saldo')
ok(req('POST', '/apontamentos', {'minutos': 30, 'descricao': 'Sem cliente'}, TT)[0] == 400, 'MSP: hora avulsa precisa do cliente')
chA = req('POST', '/chamados', {'titulo': 'Caixa travando', 'descricao': 'O PDV trava toda hora', 'criticidade': 'ALTA', 'tentouReiniciar': 'SIM'}, TCA)[1]
chB = req('POST', '/chamados', {'titulo': 'Impressora offline', 'descricao': 'Não imprime desde ontem', 'criticidade': 'MEDIA', 'tentouReiniciar': 'SIM'}, TCB)[1]
ok(req('POST', '/apontamentos', {'chamadoId': chA['id'], 'clienteId': CB, 'minutos': 10, 'descricao': 'errado'}, TT)[0] == 400, 'cliente diferente do chamado → 400')
antes = notifs(ADM['id'])
req('POST', '/apontamentos', {'chamadoId': chA['id'], 'minutos': 300, 'descricao': 'Reinstalação do PDV'}, TT)
req('POST', '/apontamentos', {'clienteId': CA, 'minutos': 170, 'descricao': 'Visita preventiva'}, TT)
ok(notifs(ADM['id']) == antes, '470 min de 600 (78%): sem aviso')
req('POST', '/apontamentos', {'clienteId': CA, 'minutos': 20, 'descricao': 'Ajuste de rede'}, TT)
ok(notifs(ADM['id']) == antes + 1 and '81%' in sql(f"select titulo from notificacoes where usuario_id='{ADM['id']}' order by criado_em desc limit 1"), 'passou de 80%: gestão avisada')
req('POST', '/apontamentos', {'clienteId': CA, 'minutos': 30, 'descricao': 'Treinamento', 'faturavel': False}, TT)
ok(notifs(ADM['id']) == antes + 1, 'hora não faturável não conta no pacote')
req('POST', '/apontamentos', {'clienteId': CA, 'minutos': 170, 'descricao': 'Migração do servidor'}, TT)
ok(notifs(ADM['id']) == antes + 2 and 'passou do pacote' in sql(f"select titulo from notificacoes where usuario_id='{ADM['id']}' order by criado_em desc limit 1"), 'passou de 100%: aviso de pacote estourado')
req('POST', '/apontamentos', {'clienteId': CA, 'minutos': 10, 'descricao': 'Mais um'}, TT)
ok(notifs(ADM['id']) == antes + 2, 'não repete aviso no mesmo mês')
saldo = {x['cliente']: x for x in req('GET', f'/horas/saldo?mes={MES}', None, TA)[1]}
sa = saldo['Padaria Pão Bom']
ok(sa['usadoMinutos'] == 670 and sa['naoFaturavelMinutos'] == 30 and sa['excedenteMinutos'] == 70 and sa['percentual'] == 112, f"saldo: 670 de 600 min, 70 min além, 112% ({sa['percentual']}%)")
ok(abs(sa['valorExcedente'] - 175.0) < 0.01, f"excedente: 70 min × R$ 150/h = R$ {sa['valorExcedente']:.2f}")
ok('Escritório Silva' not in saldo, 'cliente sem pacote não aparece no saldo')
rel = req('GET', f'/horas/relatorio/{CA}?mes={MES}', None, TA)[1]
ok(len(rel['itens']) == 6 and rel['porTecnico'][0]['minutos'] == 700 and rel['chamados']['abertos'] == 1, 'relatório do mês do cliente: lançamentos, por técnico e chamados')
ok(req('GET', f'/horas/relatorio/{CA}?mes={MES}', None, TT)[0] == 403, 'técnico não vê o relatório de cobrança')

print('— relatórios por cliente')
rga = req('GET', '/relatorios/chamados', None, TGA)[1]
ok(rga['resumo']['abertos'] == 1 and rga['porCliente'] == [], 'gestor da Padaria vê só os chamados da Padaria')
rtb = req('GET', f'/relatorios/chamados?cliente={CB}', None, TA)[1]
ok(rtb['resumo']['abertos'] == 1 and rtb['porTecnico'][0]['minutosApontados'] == 0, 'TI filtrando pelo Escritório Silva (sem horas lá)')
rt = req('GET', '/relatorios/chamados', None, TA)[1]
ok({c['nome'] for c in rt['porCliente']} == {'Padaria Pão Bom', 'Escritório Silva'}, 'TI vê os dois clientes')
ok(req('GET', f'/relatorios/chamados?cliente={CB}', None, TGA)[1]['resumo']['abertos'] == 1, 'gestor não troca de cliente pelo filtro (continua vendo só o dele)')

print('— preventiva e planta no MSP')
aA = req('POST', '/ativos', {'tipo': 'Roteador', 'clienteId': CA}, TA)[1]; aB = req('POST', '/ativos', {'tipo': 'Roteador', 'clienteId': CB}, TA)[1]
s, pl = req('POST', '/preventivas', {'titulo': 'Atualizar firmware', 'frequencia': 'MESES', 'intervalo': 6, 'proximaEm': HOJE, 'tipoAtivo': 'Roteador'}, TA)
req('POST', '/rotinas/executar', None, TA)
gerados = req('GET', f"/preventivas/{pl['id']}", None, TA)[1]['historico']
clientes_dos = {sql(f"select cliente_id from chamados where id='{g['id']}'") for g in gerados}
ok(len(gerados) == 2 and clientes_dos == {CA, CB}, 'preventiva por tipo abre um chamado em cada cliente')
unB = req('POST', '/organizacao/unidades', {'nome': 'Sede Silva', 'clienteId': CB}, TA)[1]
s, plB = multipart('POST', '/plantas', {'unidadeId': unB['id'], 'nome': 'Térreo'}, ('t.png', png(800, 600), 'image/png'), TA)
ok(s == 201, 'planta do Escritório Silva')
ok(req('POST', f"/plantas/{plB['id']}/marcadores", {'ativoId': aA['id'], 'x': 0.5, 'y': 0.5}, TA)[0] == 400, 'equipamento da Padaria não entra na planta do Silva')
ok(req('GET', f"/plantas/{plB['id']}", None, TGA)[0] == 404 and req('GET', '/plantas', None, TGA)[1] == [], 'gestor da Padaria não vê a planta do Silva')

print('— outro ambiente')
s, r2 = req('POST', '/setup', {'nomeOrganizacao': 'Outra TI', 'slug': 'outra-ti', 'modo': 'INTERNO', 'admin': {'nome': 'Xavier', 'email': 'x@x.local', 'senha': 'senha12345'}})
TX = r2['token']
ok(req('GET', '/fornecedores', None, TX)[1] == [] and req('GET', '/preventivas', None, TX)[1] == [] and req('GET', '/plantas', None, TX)[1] == [], 'outro ambiente não vê fornecedores, preventivas nem plantas')
ok(req('GET', f"/plantas/{plB['id']}", None, TX)[0] == 404 and req('GET', f"/preventivas/{pl['id']}", None, TX)[0] == 404, 'nem por id')
ok(req('GET', f'/horas/relatorio/{CA}?mes={MES}', None, TX)[0] == 404, 'nem o relatório de horas de cliente alheio')

print('\nFALHAS:', len(falhas))
for f in falhas: print('  -', f)
