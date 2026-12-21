"""Fase 4: chat, comunicados, incidentes e tempo real. Roda depois de fase2/fase21/fase3 (modo único)."""
import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, subprocess, time, uuid, urllib.request
exec(open(os.path.join(PASTA, 'ambientes.py')).read().split("print('— cadastro público')")[0])

def entrar(login, senha='senha1234'):
    s, r = req('POST', '/auth/login', {'login': login, 'senha': senha})
    assert s == 200, (login, r)
    return r['token'], r['usuario']

def ouvir(token, seg=4, digitar=None, acompanhar=None):
    args = ['node', os.path.join(PASTA, 'ouvinte.js'), token, str(seg), digitar or '', acompanhar or '']
    return subprocess.Popen(args, stdout=subprocess.PIPE, text=True)

def eventos(p):
    p.wait()
    return [json.loads(l) for l in p.stdout if l.strip()]

def nomes(evs):
    return [e['evento'] for e in evs]

TA, ADM = entrar('admin@t.local'); TC, CAR = entrar('carlos@t.local'); TJ, JOAO = entrar('joao@t.local')
TM, MARIA = entrar('maria@t.local'); TG, JUL = entrar('jul@t.local')
s, r = req('POST', '/usuarios', {'nome': 'Ana Técnica', 'email': 'ana4@t.local', 'senha': 'senha1234', 'perfil': 'TECNICO'}, TA)
TN, ANA = entrar('ana4@t.local')

print('— canais padrão')
conv = lambda t: req('GET', '/chat/conversas', None, t)[1]
porNome = lambda t, n: next((c for c in conv(t) if c['nome'] == n), None)
ok({c['nome'] for c in conv(TA) if c['participando']} >= {'geral', 'equipe-ti'}, 'admin está em #geral e #equipe-ti')
ok(porNome(TJ, 'equipe-ti') is None and porNome(TJ, 'geral')['participando'], 'colaborador só vê #geral')
GERAL, EQUIPE = porNome(TA, 'geral')['id'], porNome(TA, 'equipe-ti')['id']
ok(req('GET', f'/chat/conversas/{EQUIPE}/mensagens', None, TJ)[0] == 404, 'colaborador não lê #equipe-ti (404)')
membrosGeral = {m['id'] for m in req('GET', f'/chat/canais/{GERAL}/membros', None, TA)[1]}
ativos = int(sql('select count(*) from usuarios where ativo'))
ativosNoGeral = int(sql(f"select count(*) from conversa_membros m join usuarios u on u.id=m.usuario_id where u.ativo and m.conversa_id='{GERAL}'"))
ok(ativosNoGeral == ativos, f'todo mundo ativo está no #geral, inclusive quem entrou pelo AD ({ativosNoGeral}/{ativos})')
ok(ANA['id'] in membrosGeral and porNome(TN, 'equipe-ti')['participando'], 'usuário novo entra sozinho nos canais automáticos')

print('— criar canais')
ok(req('POST', '/chat/canais', {'nome': 'bagunça'}, TJ)[0] == 403, 'colaborador não cria canal')
ok(req('POST', '/chat/canais', {'nome': 'rh'}, TG)[0] == 403, 'gestor não cria canal só da TI')
CLI = sql("select id from clientes where principal")
s, rh = req('POST', '/chat/canais', {'nome': 'RH Avisos!', 'descricao': 'do RH', 'clienteId': CLI}, TG)
ok(s == 201 and rh['nome'] == 'rh-avisos' and rh['souAdministrador'], 'gestor cria canal da organização (nome normalizado: rh-avisos)')
ok(req('POST', '/chat/canais', {'nome': 'rh avisos', 'clienteId': CLI}, TC)[0] == 400, 'nome repetido recusado')
s, px = req('POST', '/chat/canais', {'nome': 'projeto-x', 'privado': True, 'membros': [ANA['id']]}, TC)
ok(s == 201, 'TI cria canal privado com uma pessoa')
ok(porNome(TJ, 'projeto-x') is None and porNome(TA, 'projeto-x') is None, 'canal privado some da lista de quem não é membro (nem o admin vê)')
ok(req('GET', f"/chat/conversas/{px['id']}/mensagens", None, TA)[0] == 404, 'admin do sistema não lê canal privado sem ser membro')
ok(req('POST', f"/chat/canais/{px['id']}/membros", {'usuarioIds': [JOAO['id']]}, TC)[0] == 400, 'canal só da TI não aceita colaborador')
ok(porNome(TM, 'rh-avisos')['participando'] is False, 'maria vê o canal público, ainda sem participar')
ok(req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': 'oi'}, TM)[0] == 403, 'sem entrar, não manda mensagem')
ok(req('GET', f"/chat/conversas/{rh['id']}/mensagens", None, TM)[0] == 200, '...mas pode ler o canal público')
req('POST', f"/chat/canais/{rh['id']}/entrar", None, TM); req('POST', f"/chat/canais/{rh['id']}/entrar", None, TJ)
ok(len(req('GET', f"/chat/canais/{rh['id']}/membros", None, TG)[1]) == 3, 'maria e joão entram no #rh-avisos')

print('— mensagens em tempo real')
pm, pa = ouvir(TM, 3), ouvir(TA, 3); time.sleep(1.2)
s, m1 = req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': 'Reunião às 15h'}, TG)
em, ea = eventos(pm), eventos(pa)
ok(any(e['evento'] == 'chat:mensagem' and e['dados']['texto'] == 'Reunião às 15h' for e in em), 'maria recebe a mensagem na hora')
ok(not any(e['evento'] == 'chat:mensagem' and e['dados'].get('conversaId') == rh['id'] for e in ea), 'admin (fora do canal) não recebe')
nl = porNome(TM, 'rh-avisos')['naoLidas']
req('POST', f"/chat/conversas/{rh['id']}/lida", None, TM)
ok(nl == 1 and porNome(TM, 'rh-avisos')['naoLidas'] == 0, f'1 não lida (avisos automáticos não contam) → 0 depois de abrir ({nl})')
s, m2 = req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': 'Posso levar café?', 'respostaAId': m1['id']}, TJ)
ok(s == 201 and m2['respostaA']['texto'] == 'Reunião às 15h', 'resposta a uma mensagem')
ok(req('PATCH', f"/chat/mensagens/{m1['id']}", {'texto': 'hack'}, TJ)[0] == 403, 'não edita mensagem dos outros')
s, ed = req('PATCH', f"/chat/mensagens/{m2['id']}", {'texto': 'Posso levar café e bolo?'}, TJ)
ok(s == 200 and ed['editadaEm'], 'edita a própria')
s, ap = req('DELETE', f"/chat/mensagens/{m2['id']}", None, TG)
ok(s == 200 and ap['apagadaEm'] and ap['texto'] == '', 'quem administra o canal apaga mensagem de outro')
ok(req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': 'x' * 4001}, TJ)[0] == 400, 'mensagem longa demais recusada')
ok(req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': '   '}, TJ)[0] == 400, 'mensagem vazia recusada')

print('— arquivos no chat')
png = b'\x89PNG\r\n\x1a\n' + b'1' * 80
s, ma = req('POST', f"/chat/conversas/{rh['id']}/mensagens", None, TM, arquivos=[('escala.png', png, 'image/png')])
ok(s == 201 and len(ma['anexos']) == 1, 'manda arquivo sem texto')
AN = ma['anexos'][0]['id']
ok(req('GET', f'/anexos/{AN}', None, TJ)[0] == 200, 'membro baixa o arquivo')
ok(req('GET', f'/anexos/{AN}', None, TC)[0] == 200, 'TI baixa (canal público da organização)')
s, dm = req('POST', '/chat/diretas', {'usuarioId': MARIA['id']}, TJ)
ok(s == 201 and dm['tipo'] == 'DIRETA' and dm['outro']['nome'], 'conversa direta joão ↔ maria')
ok(req('POST', '/chat/diretas', {'usuarioId': MARIA['id']}, TJ)[1]['id'] == dm['id'] == req('POST', '/chat/diretas', {'usuarioId': JOAO['id']}, TM)[1]['id'], 'a mesma conversa, de qualquer lado')
s, md = req('POST', f"/chat/conversas/{dm['id']}/mensagens", {'texto': 'segredo'}, TJ, arquivos=[('doc.png', png, 'image/png')])
ok(req('GET', f"/anexos/{md['anexos'][0]['id']}", None, TA)[0] in (403, 404), 'admin não baixa arquivo de conversa direta')
ok(req('GET', f"/chat/conversas/{dm['id']}/mensagens", None, TA)[0] == 404, 'admin não lê conversa direta')
ok(req('POST', '/chat/diretas', {'usuarioId': JOAO['id']}, TJ)[0] == 400, 'não conversa consigo mesmo')
req('DELETE', f"/chat/mensagens/{md['id']}", None, TJ)
ok(req('GET', f"/anexos/{md['anexos'][0]['id']}", None, TM)[0] == 404, 'apagou a mensagem, o arquivo some')

print('— digitando e chamado ao vivo')
pm, pa = ouvir(TM, 2.5), ouvir(TA, 2.5); time.sleep(1.2)
pj = ouvir(TJ, 1.2, digitar=dm['id']); eventos(pj)
em, ea = eventos(pm), eventos(pa)
ok(any(e['evento'] == 'chat:digitando' and e['dados']['usuario']['id'] == JOAO['id'] for e in em), 'maria vê "joão está digitando"')
ok('chat:digitando' not in nomes(ea), 'admin não')
pf = ouvir(TM, 1.5, digitar=px['id']); eventos(pf)  # maria não é membro do projeto-x
ch = req('POST', '/chamados', {'titulo': 'Monitor piscando', 'descricao': 'O monitor fica piscando desde ontem', 'criticidade': 'BAIXA', 'tentouReiniciar': 'SIM'}, TJ)[1]
pj = ouvir(TJ, 3, acompanhar=ch['id']); pm = ouvir(TM, 3, acompanhar=ch['id']); pt = ouvir(TC, 3); time.sleep(1.2)
req('POST', f"/chamados/{ch['id']}/comentarios", {'texto': 'Vou passar aí'}, TC)
ej, em, et = eventos(pj), eventos(pm), eventos(pt)
ok({'evento': 'acompanhar', 'dados': {'ok': True}} in ej and 'chamado:atualizado' in nomes(ej), 'solicitante com o chamado aberto recebe a atualização')
ok({'evento': 'acompanhar', 'dados': {'ok': False}} in em and 'chamado:atualizado' not in nomes(em), 'outra pessoa não consegue acompanhar o chamado de joão')
ok('chamados:alterados' in nomes(et), 'filas da TI se atualizam')
ok('notificacao:nova' in nomes(ej), 'sino do joão atualiza na hora')

print('— comunicados')
SETOR_RH = sql("select id from setores where nome='RH'"); SEDE = sql("select id from unidades where nome='Sede'")
ok(req('POST', '/comunicados', {'titulo': 'Teste', 'conteudo': 'x', 'alcance': 'CLIENTE'}, TJ)[0] == 403, 'colaborador não publica')
ok(req('POST', '/comunicados', {'titulo': 'Para todos', 'conteudo': 'x', 'alcance': 'TODOS'}, TG)[0] == 403, 'gestor não publica para todos')
pj = ouvir(TJ, 3); time.sleep(1.2)
s, crh = req('POST', '/comunicados', {'titulo': 'Nova política de férias', 'conteudo': '## Regras\n\nLeia com atenção.', 'alcance': 'SETOR', 'setorId': SETOR_RH, 'exigeConfirmacao': True}, TG)
ok(s == 201, 'gestora publica para o setor RH pedindo confirmação')
ej = eventos(pj)
ok('comunicados:alterados' in nomes(ej) and 'notificacao:nova' in nomes(ej), 'joão é avisado na hora')
rel = req('GET', f"/comunicados/{crh['id']}/leituras", None, TG)[1]
ok(sorted(r['nome'] for r in rel) == sorted([JOAO['nome'], MARIA['nome']]), f'destinatários: só o RH, sem a autora ({[r["nome"] for r in rel]})')
s, urg = req('POST', '/comunicados', {'titulo': 'Queda de energia às 18h', 'conteudo': 'Salvem tudo.', 'alcance': 'TODOS', 'importancia': 'URGENTE'}, TC)
ativosNaoCarlos = int(sql("select count(*) from usuarios where ativo and email <> 'carlos@t.local'"))
ok(len(req('GET', f"/comunicados/{urg['id']}/leituras", None, TC)[1]) == ativosNaoCarlos, 'urgente para todos os ativos')
pend = req('GET', '/comunicados/pendentes', None, TJ)[1]
ok({p['id'] for p in pend} == {crh['id'], urg['id']}, 'joão tem 2 pendências (confirmar + urgente)')
req('GET', f"/comunicados/{urg['id']}", None, TJ)
ok({p['id'] for p in req('GET', '/comunicados/pendentes', None, TJ)[1]} == {crh['id']}, 'abrir o urgente tira da lista')
ok(req('POST', f"/comunicados/{urg['id']}/confirmar", None, TJ)[0] == 400, 'confirmar o que não pede confirmação → 400')
s, cf = req('POST', f"/comunicados/{crh['id']}/confirmar", None, TJ); ok(s == 201 and cf['confirmadoEm'], 'joão confirma a leitura')
ok(req('GET', '/comunicados/pendentes', None, TJ)[1] == [], 'sem pendências')
rel = {r['nome']: r for r in req('GET', f"/comunicados/{crh['id']}/leituras", None, TG)[1]}
ok(rel[JOAO['nome']]['confirmadoEm'] and not rel[MARIA['nome']]['lidoEm'], 'relatório: joão confirmou, maria nem abriu')
antes = int(sql(f"select count(*) from notificacoes where usuario_id='{MARIA['id']}'"))
ok(req('POST', f"/comunicados/{crh['id']}/lembrar", None, TG)[1]['lembrados'] == 1, 'lembrete vai só para quem falta (maria)')
ok(int(sql(f"select count(*) from notificacoes where usuario_id='{MARIA['id']}'")) == antes + 1, 'maria recebeu o lembrete')
ok(req('GET', f"/comunicados/{crh['id']}/leituras", None, TA)[0] == 200, 'admin vê o relatório')
ok(req('GET', f"/comunicados/{crh['id']}/leituras", None, TN)[0] == 404, 'técnico não vê o relatório')
ok(req('GET', f"/comunicados/{crh['id']}", None, TN)[0] == 404, 'quem não é destinatário não abre')
s, und = req('POST', '/comunicados', {'titulo': 'Obras na Sede', 'conteudo': 'Barulho amanhã.', 'alcance': 'UNIDADE', 'unidadeId': SEDE}, TA)
esperado = int(sql(f"select count(*) from usuarios u join setores s on s.id=u.setor_id where u.ativo and s.unidade_id='{SEDE}' and u.email<>'admin@t.local'"))
ok(s == 201 and len(req('GET', f"/comunicados/{und['id']}/leituras", None, TA)[1]) == esperado, f'público por unidade ({esperado} pessoas)')
s, exp = req('POST', '/comunicados', {'titulo': 'Já passou', 'conteudo': 'x', 'alcance': 'TODOS', 'expiraEm': '2020-01-01T00:00:00Z'}, TA)
ok(s == 400, 'expiração no passado recusada')
req('POST', f"/comunicados/{crh['id']}/cancelar", None, TG)
ok(all(c['id'] != crh['id'] for c in req('GET', '/comunicados', None, TM)[1]['recebidos']) and req('GET', '/comunicados/pendentes', None, TM)[1] == [r for r in req('GET', '/comunicados/pendentes', None, TM)[1] if r['id'] != crh['id']], 'cancelado some para os destinatários')

print('— incidentes')
ok(req('POST', '/incidentes', {'titulo': 'Internet fora', 'descricao': 'Sem internet no prédio'}, TJ)[0] == 403, 'colaborador não abre incidente')
outro = req('POST', '/chamados', {'titulo': 'Sem internet', 'descricao': 'Caiu a internet aqui no RH', 'criticidade': 'ALTA', 'tentouReiniciar': 'SIM'}, TM)[1]
pj = ouvir(TJ, 3); time.sleep(1.2)
s, inc = req('POST', '/incidentes', {'titulo': 'Internet fora na Sede', 'descricao': 'Link principal caiu; operadora acionada.', 'criticidade': 'CRITICA', 'chamadoIds': [outro['id']]}, TC)
ok(s == 201 and inc['status'] == 'INVESTIGANDO' and len(inc['chamados']) == 1, 'TI abre incidente já ligando o chamado da maria')
ok('incidentes:alterados' in nomes(eventos(pj)), 'aviso chega na hora para todos')
ok([i['id'] for i in req('GET', '/incidentes/ativos', None, TJ)[1]] == [inc['id']], 'joão vê o incidente ativo')
dj = req('GET', f"/incidentes/{inc['id']}", None, TJ)[1]
ok(dj['chamados'] == [] and dj['totalAfetados'] == 1 and dj['meuChamado'] is None, 'joão não vê a lista de chamados, só quantos foram afetados')
s, af = req('POST', f"/incidentes/{inc['id']}/me-afeta", None, TJ)
ok(s == 201 and not af['jaExistia'], f"'isso me afeta' abre o chamado #{af.get('numero')} ligado")
ok(req('POST', f"/incidentes/{inc['id']}/me-afeta", None, TJ)[1]['jaExistia'], 'clicar de novo não duplica')
ok(req('GET', f"/chamados/{af['id']}", None, TJ)[1]['incidente']['id'] == inc['id'], 'o chamado mostra o incidente')
pj = ouvir(TJ, 3, acompanhar=af['id']); time.sleep(1.2)
s, inc2 = req('POST', f"/incidentes/{inc['id']}/atualizacoes", {'texto': 'Operadora confirmou rompimento de fibra.', 'status': 'IDENTIFICADO'}, TC)
ej = eventos(pj)
ok(s == 201 and inc2['status'] == 'IDENTIFICADO', 'atualização muda a situação')
ok('chamado:atualizado' in nomes(ej) and 'notificacao:nova' in nomes(ej), 'joão é avisado e o chamado dele atualiza na tela')
hist = [i['texto'] for i in req('GET', f"/chamados/{af['id']}", None, TJ)[1]['interacoes']]
ok(any('rompimento de fibra' in (t or '') for t in hist), 'a atualização aparece no histórico do chamado')
s, fim = req('POST', f"/incidentes/{inc['id']}/atualizacoes", {'texto': 'Fibra reparada, link normalizado.', 'status': 'RESOLVIDO'}, TC)
st = {c['id']: c['status'] for c in fim['chamados']}
ok(s == 201 and st == {outro['id']: 'RESOLVIDO', af['id']: 'RESOLVIDO'}, 'resolver o incidente resolve os 2 chamados ligados')
ok(req('GET', '/incidentes/ativos', None, TJ)[1] == [], 'aviso some')
ok(req('POST', f"/incidentes/{inc['id']}/atualizacoes", {'texto': 'mais uma'}, TC)[0] == 400, 'incidente resolvido não recebe atualização sem reabrir')
ok(req('POST', f"/incidentes/{inc['id']}/me-afeta", None, TJ)[0] == 400, '"isso me afeta" em incidente resolvido → 400')
s, re = req('POST', f"/incidentes/{inc['id']}/atualizacoes", {'texto': 'Caiu de novo.', 'status': 'INVESTIGANDO'}, TC)
ok(s == 201 and re['status'] == 'INVESTIGANDO' and re['resolvidoEm'] is None, 'reabrir funciona')
ok(len(req('DELETE', f"/incidentes/{inc['id']}/chamados/{outro['id']}", None, TC)[1]['chamados']) == 1, 'desligar um chamado')

print('— auditoria e desativação')
aud = sql("select string_agg(descricao, ' | ') from auditoria where criado_em > now() - interval '10 minutes'")
ok('#rh-avisos' in aud and 'Nova política de férias' in aud and 'Internet fora na Sede' in aud, 'canal, comunicado e incidente na auditoria')
ok('Reunião às 15h' not in aud and 'segredo' not in aud, 'conteúdo de mensagem nunca vai para a auditoria')
pm = ouvir(TM, 3); time.sleep(1.2)
req('PATCH', f"/usuarios/{MARIA['id']}", {'ativo': False}, TA)
ok('desconectado' in nomes(eventos(pm)), 'desativar a maria derruba a conexão em tempo real dela')
req('PATCH', f"/usuarios/{MARIA['id']}", {'ativo': True}, TA)
p = ouvir('token-falso', 1.5); ok(eventos(p)[0]['evento'] == 'erro', 'token inválido não conecta')

print('— paginação')
for i in range(55):
    req('POST', f"/chat/conversas/{px['id']}/mensagens", {'texto': f'msg {i}'}, TN)
p1 = req('GET', f"/chat/conversas/{px['id']}/mensagens", None, TN)[1]
p2 = req('GET', f"/chat/conversas/{px['id']}/mensagens?antes={p1['mensagens'][0]['criadoEm']}", None, TN)[1]
ok(len(p1['mensagens']) == 50 and p1['temMais'] and p1['mensagens'][-1]['texto'] == 'msg 54', 'primeira página: 50 mais recentes')
ok(not p2['temMais'] and len(p1['mensagens']) + len(p2['mensagens']) == 57, 'segunda página traz o resto (com as do sistema)')
req('POST', f"/chat/canais/{px['id']}/sair", None, TC)
ok([m for m in req('GET', f"/chat/canais/{px['id']}/membros", None, TN)[1] if m['id'] == ANA['id']][0]['administrador'], 'o último administrador saiu: a ana assume')
req('PATCH', f"/chat/canais/{rh['id']}", {'arquivado': True}, TG)
ok(req('POST', f"/chat/conversas/{rh['id']}/mensagens", {'texto': 'oi'}, TJ)[0] == 400, 'canal arquivado não recebe mensagem')
req('PATCH', f"/chat/conversas/{GERAL}/preferencias", {'silenciada': True}, TJ); base = req('GET', '/chat/nao-lidas', None, TJ)[1]['total']
req('POST', f'/chat/conversas/{GERAL}/mensagens', {'texto': 'oi geral'}, TA)
ok(req('GET', '/chat/nao-lidas', None, TJ)[1]['total'] == base, 'conversa silenciada não conta no selo')

print('\nFALHAS:', len(falhas))
for f in falhas: print('  -', f)
