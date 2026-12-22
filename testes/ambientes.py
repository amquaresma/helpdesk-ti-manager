"""Isolamento entre ambientes (MODO_AMBIENTES=multi). Banco vazio."""
import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, urllib.request, uuid, subprocess, hmac, hashlib, base64, time, concurrent.futures as cf
A = 'http://localhost:3000/api'
falhas = []

def req(m, p, corpo=None, t=None, arquivos=None):
    h = {}
    if t: h['Authorization'] = 'Bearer ' + t
    dados = None
    if arquivos is not None:
        b = '----b' + uuid.uuid4().hex
        dados = b''.join(f'--{b}\r\nContent-Disposition: form-data; name="arquivos"; filename="{n}"\r\nContent-Type: {tp}\r\n\r\n'.encode() + c + b'\r\n' for n, c, tp in arquivos) + f'--{b}--\r\n'.encode()
        h['Content-Type'] = 'multipart/form-data; boundary=' + b
    elif corpo is not None:
        dados = json.dumps(corpo).encode(); h['Content-Type'] = 'application/json'
    if p == '/setup' and isinstance(corpo, dict):
        # modo multi exige o aceite dos termos; _semAceite testa a recusa
        corpo = {k: v for k, v in corpo.items() if k != '_semAceite'} if '_semAceite' in corpo else {'aceiteTermos': True, **corpo}
        dados = json.dumps(corpo).encode()
    r = urllib.request.Request(A + p, data=dados, method=m, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read(); ct = resp.headers.get('Content-Type', '')
            return resp.status, (json.loads(raw) if 'json' in ct and raw else raw)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw

def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond: falhas.append(msg)

def sql(q, papel=None):
    out = subprocess.run(['psql', '-h', 'localhost', '-U', 'helpdesk', '-d', BANCO, '-tAc', (f'set role {papel}; ' if papel else '') + q], capture_output=True, text=True).stdout.strip().splitlines()
    return out[-1] if out else ''

def token(sub, amb, segredo='troque-este-segredo'):
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d, separators=(',', ':')).encode()).rstrip(b'=').decode()
    corpo = b64({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64({'sub': sub, 'amb': amb, 'iat': int(time.time()), 'exp': int(time.time()) + 600})
    ass = base64.urlsafe_b64encode(hmac.new(segredo.encode(), corpo.encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
    return corpo + '.' + ass

print('— cadastro público')
s, st = req('GET', '/setup/status')
ok(st['modoInstalacao'] == 'multi' and st['cadastroAberto'] and 'slug' not in st, 'status sem ambiente: modo multi, cadastro aberto')
ok(req('GET', '/ambientes/disponivel/api')[1]['disponivel'] is False, 'endereço reservado recusado')
ok(req('GET', '/ambientes/disponivel/a_b')[1]['disponivel'] is False, 'endereço com caractere inválido recusado')
ok(req('GET', '/ambientes/disponivel/empresa-a')[1]['disponivel'] is True, 'endereço livre aceito')

s0, r0 = req('POST', '/setup', {'nomeOrganizacao': 'Sem Aceite', 'slug': 'sem-aceite', 'modo': 'INTERNO', '_semAceite': True, 'admin': {'nome': 'Fulano', 'email': 'f@x.local', 'senha': 'senha12345'}})
ok(s0 == 400 and 'termos' in str(r0), 'criar ambiente sem aceitar os termos é recusado')
novo = lambda slug, nome, modo, senha: req('POST', '/setup', {'nomeOrganizacao': nome, 'slug': slug, 'modo': modo, 'admin': {'nome': 'Admin ' + nome, 'email': 'admin@x.local', 'senha': senha}})
s, ra = novo('empresa-a', 'Empresa A', 'INTERNO', 'senhaA1234'); ok(s == 201 and ra['slug'] == 'empresa-a', 'ambiente A criado')
s, rb = novo('empresa-b', 'Empresa B', 'MSP', 'senhaA1234'); ok(s == 201, 'ambiente B criado pela MESMA conta (mesmo e-mail e senha)')
s, rx = novo('empresa-x', 'Empresa X', 'INTERNO', 'outraSenha1'); ok(s == 409 and 'conta' in rx['message'], 'mesmo e-mail com outra senha não cria espaço (a conta já existe)')
ok(novo('empresa-a', 'Outra', 'INTERNO', 'senhaC1234')[0] == 409, 'endereço repetido → 409')
ok(novo('setup', 'Reservado', 'INTERNO', 'senhaC1234')[0] == 400, 'endereço reservado no cadastro → 400')
ok(req('GET', '/ambientes/disponivel/empresa-a')[1]['disponivel'] is False, 'endereço usado deixa de estar disponível')
ok(req('GET', '/setup/status?ambiente=empresa-a')[1]['nomeOrganizacao'] == 'Empresa A', 'tela de login do A mostra o nome do A')
ok(req('GET', '/setup/status?ambiente=nao-existe')[1].get('ambienteNaoEncontrado') is True, 'endereço inexistente avisado')

print('— login por ambiente')
entrar = lambda amb, senha, login='admin@x.local': req('POST', '/auth/login', {'login': login, 'senha': senha, **({'ambiente': amb} if amb else {})})
ok(entrar(None, 'senhaA1234')[0] == 404, 'sem ambiente → 404 (modo multi exige)')
ok(entrar('empresa-a', 'senhaErrada1')[0] == 401, 'senha errada não entra')
ok(entrar('nao-existe', 'senhaA1234')[0] == 404, 'ambiente inexistente → 404')
s, la = entrar('empresa-a', 'senhaA1234'); TA = la['token']; ADMA = la['usuario']['id']
s, lb = entrar('EMPRESA-B', 'senhaA1234'); TB = lb['token']; ADMB = lb['usuario']['id']
ok(s == 200 and ADMA != ADMB, 'cada um entra no seu (endereço sem diferenciar maiúsculas)')
ok(req('GET', '/ambientes/atual', None, TA)[1]['modo'] == 'INTERNO' and req('GET', '/ambientes/atual', None, TB)[1]['modo'] == 'MSP', 'cada ambiente com o seu modo')

print('— dados separados')
s, clb = req('POST', '/clientes', {'nome': 'Cliente do B'}, TB); ok(s == 201, 'B (MSP) cadastra um cliente'); CLB = clb['id']
catsA = req('GET', '/categorias', None, TA)[1]; catsB = req('GET', '/categorias', None, TB)[1]
ok(len(catsA) == 8 and len(catsB) == 8 and not {c['id'] for c in catsA} & {c['id'] for c in catsB}, 'cada ambiente nasce com as próprias 8 categorias')
s, segredo = req('POST', '/categorias', {'nome': 'Segredo do A'}, TA); ok(s == 201, 'A cria categoria')
ok(req('POST', '/categorias', {'nome': 'Segredo do A'}, TB)[0] == 201, 'B pode ter categoria com o mesmo nome')
ok(not any(c['nome'] == 'Segredo do A' and c['id'] == segredo['id'] for c in req('GET', '/categorias', None, TB)[1]), 'B não vê a categoria do A')

s, ua = req('POST', '/usuarios', {'nome': 'Joana A', 'email': 'joana@x.local', 'senha': 'senha1234', 'perfil': 'TECNICO'}, TA); ok(s == 201, 'A cria usuário')
s, ub = req('POST', '/usuarios', {'nome': 'Joana B', 'email': 'joana@x.local', 'perfil': 'TECNICO'}, TB); ok(s == 201 and ub['contaExistente'] and ub['nome'] == 'Joana A', 'B adiciona o mesmo e-mail: é a mesma conta (sem senha, nome da conta)')
ok(all(u['id'] != ua['id'] for u in req('GET', '/usuarios', None, TB)[1]), 'B não lista usuários do A (a Joana do B é outro usuário, da mesma conta)')
ok(req('PATCH', f"/usuarios/{ua['id']}", {'nome': 'Hackeado'}, TB)[0] == 404, 'B não altera usuário do A (404)')

ch = lambda t, titulo, **k: req('POST', '/chamados', {'titulo': titulo, 'descricao': 'descrição de teste longa o bastante', 'criticidade': 'MEDIA', 'tentouReiniciar': 'NAO', **({'clienteId': CLB} if t == TB else {}), **k}, t)
s, ca = ch(TA, 'Chamado do A'); s2, cb = ch(TB, 'Chamado do B')
ok(ca['numero'] == 1 and cb['numero'] == 1, 'numeração própria: chamado #1 em cada ambiente')
ok(req('GET', f"/chamados/{ca['id']}", None, TB)[0] == 404, 'B não abre chamado do A (404)')
ok(req('POST', f"/chamados/{ca['id']}/interacoes", {'tipo': 'COMENTARIO', 'texto': 'invasão'}, TB)[0] == 404, 'B não comenta no chamado do A')
ok(all(c['id'] != ca['id'] for c in req('GET', '/chamados', None, TB)[1]['itens']), 'lista de chamados do B sem os do A')
s, r = ch(TB, 'Com categoria alheia', categoriaId=segredo['id']); ok(s in (400, 404), f'B não usa categoria do A no chamado ({s})')
s, r = req('POST', '/clientes', {'nome': 'x'}, TB); ok(ch(TB, 'Em cliente alheio', clienteId=sql("select id from clientes where principal and ambiente_id=(select id from ambientes where slug='empresa-a')"))[0] in (400, 404), 'B não abre chamado em cliente do A')

png = b'\x89PNG\r\n\x1a\n' + b'0' * 50
s, an = req('POST', f"/chamados/{ca['id']}/anexos", None, TA, arquivos=[('a.png', png, 'image/png')]); ok(s == 201, 'A anexa arquivo')
ok(req('GET', f"/anexos/{an[0]['id']}", None, TB)[0] == 404, 'B não baixa anexo do A (404)')

s, at = req('POST', '/ativos', {'tipo': 'Notebook', 'patrimonio': 'PAT-1'}, TA); s2, bt = req('POST', '/ativos', {'tipo': 'Impressora', 'patrimonio': 'PAT-1', 'clienteId': CLB}, TB)
ok(at['codigo'] == 1 and bt['codigo'] == 1 and s2 == 201, 'AT-00001 e patrimônio PAT-1 em cada ambiente')
s, porB = req('GET', '/ativos/codigo/AT-00001', None, TB); ok(porB['id'] == bt['id'], 'etiqueta AT-00001 lida pelo B abre o equipamento do B')
ok(req('GET', f"/ativos/{at['id']}", None, TB)[0] == 404, 'B não abre equipamento do A')

print('— configurações e auditoria')
EM = {'ativo': True, 'host': '127.0.0.1', 'porta': 2525, 'seguro': False, 'usuario': 'teste', 'remetente': 'Helpdesk <h@a.local>', 'urlSistema': 'http://a.local', 'ignorarCertificado': True, 'senha': 'x'}
ok(req('PUT', '/integracoes/email', EM, TA)[0] == 200, 'A liga e-mail')
ok(req('GET', '/integracoes/email', None, TB)[1]['ativo'] is False, 'e-mail do B continua desligado')
req('PATCH', '/setup/configuracao', {'nomeOrganizacao': 'Empresa B Renomeada'}, TB)
ok(req('GET', '/ambientes/atual', None, TA)[1]['nomeOrganizacao'] == 'Empresa A', 'B renomear não mexe no A')
audB = req('GET', '/auditoria', None, TB)[1]; itens = audB['itens'] if isinstance(audB, dict) else audB
ok(itens and all('Empresa A' not in (i.get('descricao') or '') and i.get('entidadeId') not in (ua['id'], ADMA) for i in itens), 'auditoria do B só com eventos do B')

print('— tentativas de burlar')
IDA = sql("select id from ambientes where slug='empresa-a'"); IDB = sql("select id from ambientes where slug='empresa-b'")
ok(req('GET', '/chamados', None, token(ADMB, IDA))[0] == 401, 'token com ambiente A e usuário do B → 401')
ok(req('GET', '/chamados', None, token(ADMA, IDB))[0] == 401, 'token com ambiente B e usuário do A → 401')
ok(req('GET', '/chamados', None, token(ADMA, IDA, 'segredo-errado'))[0] == 401, 'token assinado com outro segredo → 401')
ok(sql('select count(*) from chamados', 'helpdesk_app') == '0', 'direto no banco, o papel da API sem ambiente não vê nenhum chamado')
ok(sql('select count(*) from chamados') == '2', '(superusuário vê os 2)')

print('— numeração e rotinas')
res = list(cf.ThreadPoolExecutor(10).map(lambda i: ch(TA, f'simultâneo {i}'), range(10)))
nums = sorted(r[1]['numero'] for r in res)
ok(nums == list(range(2, 12)), f'10 chamados simultâneos no A: #2..#11 sem repetir nem pular ({nums})')
ok(ch(TB, 'segundo do B')[1]['numero'] == 2, 'B segue no #2, independente do A')
ok(ch(TA, 'x' * 300)[0] == 400 and ch(TA, 'depois do erro')[1]['numero'] == 12, 'pedido recusado não "queima" número')

req('PUT', '/integracoes/chamados', {'fecharResolvidosAposDias': 1}, TA); req('PUT', '/integracoes/chamados', {'fecharResolvidosAposDias': 1}, TB)
sql(f"update chamados set status='RESOLVIDO', resolvido_em = now() - interval '3 days' where id in ('{ca['id']}','{cb['id']}')")
s, r = req('POST', '/chamados/rotinas/fechar-resolvidos', None, TA)
ok(r['fechados'] == 1 and sql(f"select status from chamados where id='{cb['id']}'") == 'RESOLVIDO', 'fechar resolvidos no A não toca no B')

print('— fase 4 entre ambientes')
import subprocess
def ouvir(t, seg=3): return subprocess.Popen(['node', os.path.join(PASTA, 'ouvinte.js'), t, str(seg), '', ''], stdout=subprocess.PIPE, text=True)
def evs(p): p.wait(); return [json.loads(l)['evento'] for l in p.stdout if l.strip()]
convA = req('GET', '/chat/conversas', None, TA)[1]; convB = req('GET', '/chat/conversas', None, TB)[1]
ok({c['nome'] for c in convA} >= {'geral', 'equipe-ti'} and {c['nome'] for c in convB} == {'equipe-ti'}, 'A (TI interna) tem #geral e #equipe-ti; B (MSP) só #equipe-ti')
ok(not {c['id'] for c in convA} & {c['id'] for c in convB}, 'os #equipe-ti são conversas diferentes')
geralA = next(c['id'] for c in convA if c['nome'] == 'geral')
pa, pb = ouvir(TA), ouvir(TB); time.sleep(1.2)
req('POST', f'/chat/conversas/{geralA}/mensagens', {'texto': 'só para o A'}, TA)
ea, eb = evs(pa), evs(pb)
ok('chat:mensagem' in ea and 'chat:mensagem' not in eb, 'mensagem do A chega no A e não no B (tempo real separado)')
ok(req('GET', f'/chat/conversas/{geralA}/mensagens', None, TB)[0] == 404, 'B não lê conversa do A')
ok(req('POST', '/chat/diretas', {'usuarioId': ADMA}, TB)[0] == 400, 'B não abre conversa direta com usuário do A')
ok(all(p['id'] not in (ADMA, ua['id']) for p in req('GET', '/chat/pessoas', None, TB)[1]), 'B não acha pessoas do A')
s, incA = req('POST', '/incidentes', {'titulo': 'Servidor de arquivos fora', 'descricao': 'Investigando o servidor'}, TA)
ok(req('GET', '/incidentes/ativos', None, TB)[1] == [] and req('GET', f"/incidentes/{incA['id']}", None, TB)[0] == 404, 'incidente do A não aparece no B')
ok(req('POST', f"/incidentes/{incA['id']}/me-afeta", None, TB)[0] == 404, 'B não se diz afetado por incidente do A')
s, comA = req('POST', '/comunicados', {'titulo': 'Aviso do A', 'conteudo': 'texto', 'alcance': 'TODOS'}, TA)
ok(s == 201 and req('GET', f"/comunicados/{comA['id']}", None, TB)[0] == 404 and req('GET', '/comunicados', None, TB)[1]['recebidos'] == [], 'comunicado do A não chega no B')

print('— limite de cadastro')
cods = [novo(f'extra-{i}', f'Extra {i}', 'INTERNO', 'senhaA1234')[0] for i in range(4)]
ok(cods == [201, 429, 429, 429], f'mais de 5 tentativas de cadastro por hora do mesmo IP → 429, contando as que falharam ({cods})')

print('\nFALHAS:', len(falhas))
for f in falhas: print('  -', f)
