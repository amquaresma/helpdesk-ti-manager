"""Contas da plataforma (modo multi): uma conta, vários espaços, convites, senha e avisos de todos os espaços."""
import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, re, subprocess, time, urllib.request

A = 'http://localhost:3000/api'
falhas = []


def ok(cond, msg):
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond: falhas.append(msg)


def req(m, p, corpo=None, t=None, origem=None):
    h = {}
    if t: h['Authorization'] = 'Bearer ' + t
    if origem: h['Origin'] = origem
    dados = None
    if corpo is not None:
        dados = json.dumps(corpo).encode(); h['Content-Type'] = 'application/json'
    r = urllib.request.Request(A + p, data=dados, method=m, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw


def sql(q):
    return subprocess.run(['psql', '-h', os.environ.get('PGHOST', 'localhost'), '-U', os.environ.get('PGUSER', 'helpdesk'), '-d', BANCO, '-tAc', q],
                          capture_output=True, text=True).stdout.strip()


def caixa():
    try: return [json.loads(l) for l in open(CAIXA) if l.strip()]
    except FileNotFoundError: return []


def ouvir(token, seg):
    return subprocess.Popen(['node', os.path.join(PASTA, 'ouvinte.js'), token, str(seg)], stdout=subprocess.PIPE, text=True, cwd=PASTA)


def eventos(proc):
    out, _ = proc.communicate()
    return [json.loads(l) for l in out.splitlines() if l.strip()]


cadastro = lambda nome, email, senha='senha12345', **k: req('POST', '/conta/cadastro', {'nome': nome, 'email': email, 'senha': senha, 'aceiteTermos': True, **k})
login = lambda email, senha='senha12345': req('POST', '/conta/login', {'login': email, 'senha': senha})
entrar = lambda tc, slug: req('POST', f'/conta/espacos/{slug}/entrar', None, tc)
espaco = lambda tc, slug, nome, modo='INTERNO': req('POST', '/conta/espacos', {'nomeOrganizacao': nome, 'slug': slug, 'modo': modo, 'aceiteTermos': True}, tc)

print('— criar conta')
ok(req('POST', '/conta/cadastro', {'nome': 'Sem Termos', 'email': 's@x.local', 'senha': 'senha12345'})[0] == 400, 'sem aceitar os termos → 400')
ok(cadastro('Curta', 'c@x.local', senha='123')[0] == 400, 'senha curta → 400')
s, m = cadastro('Matheus Quaresma', 'Matheus@X.local'); ok(s == 201 and m['tokenConta'] and m['espacos'] == [], 'cadastro devolve a sessão da conta, ainda sem espaços')
TM = m['tokenConta']
ok(m['conta']['email'] == 'matheus@x.local', 'e-mail guardado em minúsculas')
ok(cadastro('Outro', 'MATHEUS@x.local')[0] == 409, 'mesmo e-mail (maiúsculas não importam) → 409')
s, r = req('GET', '/chamados', None, TM); ok(s == 401 and 'espaço' in r['message'], 'sessão da conta não abre telas de espaço (pede para escolher um)')
ok(login('matheus@x.local', 'errada123')[0] == 401, 'login com senha errada → 401')
s, l = login('MATHEUS@x.local'); ok(s == 200 and l['conta']['nome'] == 'Matheus Quaresma', 'login pela conta (e-mail sem diferenciar maiúsculas)')

print('— criar espaços')
s, e1 = espaco(TM, 'pgm-teste', 'PGM Teste'); ok(s == 201 and e1['token'] and e1['usuario']['perfil'] == 'ADMIN', 'cria o espaço 1 e já é administrador')
s, e2 = espaco(TM, 'freela', 'Freela', 'MSP'); ok(s == 201, 'cria o espaço 2 com a mesma conta')
ok(espaco(TM, 'pgm-teste', 'Repetido')[0] == 409, 'endereço repetido → 409')
s, d = req('GET', '/conta', None, TM)
ok(s == 200 and {e['slug'] for e in d['espacos']} == {'pgm-teste', 'freela'} and all(e['perfil'] == 'ADMIN' for e in d['espacos']), 'página inicial lista os 2 espaços como admin')
s, z1 = entrar(TM, 'pgm-teste'); T1 = z1['token']; ok(s == 200 and z1['espaco']['nome'] == 'PGM Teste', 'entra no espaço 1')
s, z2 = entrar(TM, 'freela'); T2 = z2['token']
ok(req('GET', '/auth/me', None, T1)[1]['id'] != req('GET', '/auth/me', None, T2)[1]['id'], 'um usuário diferente em cada espaço (mesma conta)')
ok(req('GET', '/ambientes/atual', None, T1)[1]['modo'] == 'INTERNO' and req('GET', '/ambientes/atual', None, T2)[1]['modo'] == 'MSP', 'cada espaço com o seu modo')
ok(req('GET', '/conta', None, T1)[0] == 200, 'a sessão do espaço também abre a conta (sino, minha conta)')
s, leg = req('POST', '/auth/login', {'login': 'matheus@x.local', 'senha': 'senha12345', 'ambiente': 'freela'}); ok(s == 200 and leg['tokenConta'], 'login antigo (direto no espaço) continua funcionando')

print('— admin adiciona e-mail novo (senha provisória)')
s, u = req('POST', '/usuarios', {'nome': 'Ana Nova', 'email': 'ana@x.local', 'perfil': 'TECNICO'}, T1); ok(s == 400 and 'provisória' in u['message'], 'e-mail sem conta exige senha provisória')
s, u = req('POST', '/usuarios', {'nome': 'Ana Nova', 'email': 'ana@x.local', 'senha': 'provisoria1', 'perfil': 'TECNICO'}, T1)
ok(s == 201 and u['contaExistente'] is False, 'cria a conta da Ana com senha provisória')
s, la = login('ana@x.local', 'provisoria1'); TA = la['tokenConta']; ok(s == 200 and la['conta']['senhaProvisoria'] is True, 'Ana entra e a conta avisa que a senha é provisória')
s, za = entrar(TA, 'pgm-teste'); ok(s == 200, 'com a senha provisória, entra no espaço que a criou')
ok(req('GET', '/usuarios/verificar-email?email=ana@x.local', None, T2)[1] == {'contaExistente': True, 'jaNoEspaco': False, 'ativoNoEspaco': None}, 'outro espaço vê que o e-mail já tem conta')

print('— outro espaço adiciona o mesmo e-mail (conta existente)')
s, u2 = req('POST', '/usuarios', {'nome': 'Qualquer Nome', 'email': 'ANA@x.local', 'perfil': 'GESTOR', 'clienteId': req('POST', '/clientes', {'nome': 'Cliente 1'}, T2)[1]['id']}, T2)
ok(s == 201 and u2['contaExistente'] is True and u2['nome'] == 'Ana Nova', 'liga a conta existente (nome da conta, sem senha)')
s, ea = entrar(TA, 'freela'); ok(s == 403 and 'senha' in ea['message'], 'com senha provisória, não entra em outro espaço')
ok(req('POST', f"/usuarios/{u2['id']}/redefinir-senha", {'novaSenha': 'tomada123'}, T2)[0] == 409, 'admin do espaço 2 não redefine a senha de quem está em vários espaços')
ok(req('PATCH', f"/usuarios/{u2['id']}", {'nome': 'Renomeada'}, T2)[0] == 409, 'admin não muda o nome de quem está em vários espaços')
ok(req('PATCH', f"/usuarios/{u2['id']}", {'cargo': 'Supervisora'}, T2)[0] == 200, 'mas muda o cargo dela no espaço dele')
ZA = za['token']
s, ns = req('PATCH', '/conta/senha', {'novaSenha': 'minhaSenha9'}, ZA); ok(s == 200 and ns['tokenConta'] and ns['tokenEspaco'], 'Ana cria a própria senha (sem pedir a provisória)')
ok(req('GET', '/auth/me', None, ZA)[0] == 401, 'a sessão antiga do espaço cai depois de trocar a senha')
ok(req('GET', '/auth/me', None, ns['tokenEspaco'])[0] == 200, 'a sessão nova funciona')
TA = ns['tokenConta']
ok(login('ana@x.local', 'provisoria1')[0] == 401, 'a senha provisória não vale mais')
s, ea = entrar(TA, 'freela'); ok(s == 200, 'agora entra no espaço 2 também')
ok(len(req('GET', '/conta', None, TA)[1]['espacos']) == 2, 'Ana vê os 2 espaços na página inicial')

print('— avisos de todos os espaços (sino)')
s, nt = req('GET', '/conta/notificacoes', None, TA)
ok(any(n['titulo'].startswith('Você foi adicionado') and n['espaco']['slug'] == 'freela' for n in nt['itens']), 'aviso "você foi adicionado" chega no sino, marcado com o espaço')
ouv = ouvir(TA, 4); time.sleep(1.2)
req('POST', '/chamados', {'titulo': 'Impressora sem toner', 'descricao': 'A impressora do 3º andar parou', 'criticidade': 'MEDIA', 'tentouReiniciar': 'NAO'}, T1)
ev = eventos(ouv)
ok(any(e['evento'] == 'notificacao:nova' for e in ev), 'sessão da conta (página inicial) recebe o aviso do espaço 1 em tempo real')
ok(not any(e['evento'].startswith('chamado') for e in ev), 'e não recebe os eventos internos do espaço (só o sino)')
s, nt = req('GET', '/conta/notificacoes', None, TA); ok(nt['naoLidas'] >= 2 and {n['espaco']['slug'] for n in nt['itens']} == {'pgm-teste', 'freela'}, 'o sino soma os avisos dos 2 espaços')
um = nt['itens'][0]
req('POST', '/conta/notificacoes/ler', {'itens': [{'espaco': um['espaco']['slug'], 'id': um['id']}]}, TA)
ok(req('GET', '/conta/notificacoes', None, TA)[1]['naoLidas'] == nt['naoLidas'] - 1, 'marca um aviso como lido')
req('POST', '/conta/notificacoes/ler', {}, TA); ok(req('GET', '/conta/notificacoes', None, TA)[1]['naoLidas'] == 0, 'marca todos como lidos (de todos os espaços)')

print('— minha conta (nome e e-mail valem em todos os espaços)')
ok(req('PATCH', '/conta', {'email': 'ana.nova@x.local', 'senhaAtual': 'errada999'}, TA)[0] == 400, 'trocar e-mail sem a senha certa → 400')
s, _ = req('PATCH', '/conta', {'nome': 'Ana Nova Silva', 'email': 'ana.nova@x.local', 'senhaAtual': 'minhaSenha9'}, TA); ok(s == 200, 'troca nome e e-mail')
ok(sql("select count(*) from usuarios where nome='Ana Nova Silva' and email='ana.nova@x.local'") == '2', 'nome e e-mail atualizados nos 2 espaços')
ok(req('PATCH', '/conta', {'email': 'matheus@x.local', 'senhaAtual': 'minhaSenha9'}, TA)[0] == 409, 'e-mail de outra conta → 409')
ok(login('ana.nova@x.local', 'minhaSenha9')[0] == 200, 'entra com o e-mail novo')

print('— senha definida por admin só em conta de um espaço só')
s, u3 = req('POST', '/usuarios', {'nome': 'Bia Única', 'email': 'bia@x.local', 'senha': 'provisoria1', 'perfil': 'COLABORADOR'}, T1)
ok(req('POST', f"/usuarios/{u3['id']}/redefinir-senha", {'novaSenha': 'novaProv12'}, T1)[0] == 201, 'admin redefine (conta só deste espaço)')
s, lb = login('bia@x.local', 'novaProv12'); ok(s == 200 and lb['conta']['senhaProvisoria'], 'Bia entra com a senha nova, ainda provisória')
ok(req('PATCH', f"/usuarios/{u3['id']}", {'nome': 'Beatriz Única'}, T1)[0] == 200 and sql("select nome from contas where email='bia@x.local'") == 'Beatriz Única', 'admin muda o nome (e a conta acompanha)')

print('— links de convite')
s, cv = req('POST', '/convites', {'perfil': 'COLABORADOR', 'dominio': 'pgm.local', 'dias': 7}, T1); ok(s == 201 and len(cv['codigo']) >= 10, 'admin cria link de convite (só @pgm.local, 7 dias)')
ok(req('POST', '/convites', {'perfil': 'ADMIN'}, T1)[0] == 400, 'convite não dá perfil de administrador')
ok(req('POST', '/convites', {'perfil': 'COLABORADOR'}, T2)[0] == 400, 'no modo MSP, convite de colaborador exige o cliente')
ok(req('GET', '/convites', None, za['token'])[0] in (401, 403), 'técnico não vê os convites')
s, info = req('GET', f"/conta/convites/{cv['codigo']}"); ok(s == 200 and info['espaco']['nome'] == 'PGM Teste' and info['dominio'] == 'pgm.local', 'página pública do convite mostra o espaço')
ok(cadastro('Fora do Domínio', 'z@outro.local', convite=cv['codigo'])[0] == 403, 'cadastro com convite fora do domínio → 403')
s, cc = cadastro('Carla Convidada', 'carla@pgm.local', convite=cv['codigo']); TC = cc['tokenConta']; ok(s == 201, 'Carla cria a conta pelo convite')
s, ac = req('POST', f"/conta/convites/{cv['codigo']}/aceitar", None, TC); ok(s == 200 and ac['usuario']['perfil'] == 'COLABORADOR' and ac['espaco']['slug'] == 'pgm-teste', 'aceita e já entra como colaboradora')
ok(req('POST', f"/conta/convites/{cv['codigo']}/aceitar", None, TC)[0] == 200 and sql("select count(*) from usuarios where email='carla@pgm.local'") == '1', 'aceitar de novo não duplica')
ok(req('POST', f"/conta/convites/{cv['codigo']}/aceitar", None, TM)[0] == 403, 'conta de outro domínio não usa o convite restrito')
ok(sql(f"select usos from convites where codigo='{cv['codigo']}'") == '1', 'o convite conta as entradas')
req('DELETE', f"/convites/{cv['id']}", None, T1)
ok(req('GET', f"/conta/convites/{cv['codigo']}")[0] == 404, 'link desativado não abre mais')

print('— sair de um espaço')
s, r = req('DELETE', '/conta/espacos/freela', None, TM); ok(s == 409 and 'único administrador' in r['message'], 'único admin não sai do espaço')
ZB = entrar(TA, 'freela')[1]['token']
ok(req('DELETE', '/conta/espacos/freela', None, TA)[0] == 200, 'Ana sai do espaço 2')
ok([e['slug'] for e in req('GET', '/conta', None, TA)[1]['espacos']] == ['pgm-teste'], 'ele some da página inicial dela')
ok(req('GET', '/auth/me', None, ZB)[0] == 401, 'a sessão dela no espaço 2 cai na hora')
ok(entrar(TA, 'freela')[0] == 403, 'e não entra mais (precisa de convite)')
ok(entrar(TC, 'freela')[0] == 403, 'quem não participa não entra pelo endereço')

print('— desativado pelo admin')
uc = req('GET', '/usuarios?busca=Carla', None, T1)[1][0]
req('PATCH', f"/usuarios/{uc['id']}", {'ativo': False}, T1)
s, r = entrar(TC, 'pgm-teste'); ok(s == 403 and 'desativado' in r['message'], 'usuário desativado não entra (mensagem clara)')
ok(not next(e for e in req('GET', '/conta', None, TC)[1]['espacos'] if e['slug'] == 'pgm-teste')['ativo'], 'na página inicial aparece como desativado')
req('PATCH', f"/usuarios/{uc['id']}", {'ativo': True}, T1); ok(entrar(TC, 'pgm-teste')[0] == 200, 'reativado, volta a entrar')

print('— esqueci minha senha')
try: os.remove(CAIXA)
except FileNotFoundError: pass
s, r = req('POST', '/conta/esqueci-senha', {'email': 'ninguem@x.local'}); ok(s == 200 and r == {'ok': True}, 'e-mail sem conta: mesma resposta (não revela quem tem conta)')
s, r = req('POST', '/conta/esqueci-senha', {'email': 'MATHEUS@x.local'}); ok(s == 200, 'pede o link')
ok('linkDesenvolvimento' not in r, 'com e-mail configurado, o link só vai por e-mail (nunca na resposta)')
time.sleep(1.5)
msgs = [m for m in caixa() if 'matheus@x.local' in m['para']]
ok(len(msgs) == 1 and not [m for m in caixa() if 'ninguem@x.local' in m['para']], 'só a conta existente recebe e-mail')
corpo = msgs[0]['dados'].replace('=\r\n', '').replace('=3D', '=') if msgs else ''
tk = re.search(r'redefinir-senha\?token=([\w-]+)', corpo)
ok(tk is not None and 'http://plataforma.local/redefinir-senha' in corpo, 'o e-mail traz o link da plataforma com o código')
ok(req('POST', '/conta/esqueci-senha', {'email': 'matheus@x.local'})[0] == 200 and len([m for m in caixa() if 'matheus@x.local' in m['para']]) == 1, 'pedir de novo logo em seguida não manda outro e-mail')
ok(sql("select count(*) from tokens_senha where hash like '%' and length(hash)=64") >= '1', 'no banco fica só o hash do código')
if tk:
    ok(req('POST', '/conta/redefinir-senha', {'token': 'x' * 43, 'novaSenha': 'novaSenha99'})[0] == 410, 'código inválido → 410')
    s, rd = req('POST', '/conta/redefinir-senha', {'token': tk.group(1), 'novaSenha': 'novaSenha99'}); ok(s == 200 and rd['tokenConta'], 'redefine e já entra')
    ok(req('POST', '/conta/redefinir-senha', {'token': tk.group(1), 'novaSenha': 'outraSenha9'})[0] == 410, 'o link só vale uma vez')
    ok(login('matheus@x.local')[0] == 401 and login('matheus@x.local', 'novaSenha99')[0] == 200, 'a senha antiga deixa de valer; a nova entra')
    ok(req('GET', '/conta', None, TM)[0] == 401 and req('GET', '/auth/me', None, T1)[0] == 401, 'as sessões abertas antes caem')
    TM = rd['tokenConta']
    T1 = entrar(TM, 'pgm-teste')[1]['token']

print('— primeiros passos')
s, pp = req('GET', '/conta/primeiros-passos', None, TM)
ids = {p['id']: p['feito'] for p in pp['passos']}
ok(s == 200 and ids.get('conta') and ids.get('espaco') and ids.get('equipe') and ids.get('chamado'), f'passos de quem administra: conta, espaço, equipe e chamado feitos ({ids})')
ok(ids.get('organizacao') is False, 'organização ainda por fazer')
req('PATCH', '/conta', {'passoAPassoOculto': True}, TM); ok(req('GET', '/conta/primeiros-passos', None, TM)[1]['oculto'] is True, 'dá para ocultar o passo a passo')
s, pc = req('GET', '/conta/primeiros-passos', None, TC); ok([p['id'] for p in pc['passos']] == ['conta', 'espaco', 'chamado'], 'colaborador vê só os passos dele')

print('— isolamento')
ok(req('GET', '/usuarios', None, T1)[0] == 200 and all(x['email'] != 'matheus@x.local' or x['id'] == req('GET', '/auth/me', None, T1)[1]['id'] for x in req('GET', '/usuarios', None, T1)[1]), 'cada espaço só lista os próprios usuários')

print('\nFALHAS:', len(falhas))
for f in falhas: print('  -', f)
