import os, re
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, urllib.request, time, subprocess
A='http://localhost:3000/api'; falhas=[]
def req(m,p,corpo=None,t=None):
    h={'Content-Type':'application/json'} if corpo is not None else {}
    if t: h['Authorization']='Bearer '+t
    r=urllib.request.Request(A+p,data=json.dumps(corpo).encode() if corpo is not None else None,method=m,headers=h)
    try:
        with urllib.request.urlopen(r) as x: raw=x.read(); return x.status,(json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw=e.read()
        try: return e.code,json.loads(raw)
        except: return e.code,raw
def ok(c,msg):
    print(('✓ ' if c else '✗ ')+msg)
    if not c: falhas.append(msg)
def entrar(login,senha='senha1234'): return req('POST','/auth/login',{'login':login,'senha':senha})
sql=lambda q: subprocess.run(['psql','-h','localhost','-U','helpdesk','-d', BANCO,'-tAc',q],capture_output=True,text=True).stdout.strip()
ADM=entrar('admin@t.local')[1]['token']; CAR=entrar('carlos@t.local')[1]['token']; JOAO=entrar('joao@t.local')[1]['token']; MARIA=entrar('maria@t.local')[1]['token']
LD={'ativo':True,'url':'ldap://127.0.0.1:1389','bindDn':'cn=svc-helpdesk,ou=servicos,dc=pgm,dc=local','baseDn':'dc=pgm,dc=local','atributoLogin':'sAMAccountName','ignorarCertificado':False,'criarUsuarios':True,'perfilPadrao':'COLABORADOR','grupos':{'TECNICO':'TI-Tecnicos'}}

print('— AD/LDAP: configuração')
ok(req('GET','/integracoes/ldap',None,CAR)[0]==403,'gestor de TI não vê config do AD')
s,r=req('GET','/integracoes/ldap',None,ADM); ok(r['ativo'] is False and r['senhaDefinida'] is False and 'senhaCifrada' not in r,'config inicial: desativado, sem senha')
ok(entrar('joao.rede','Rede@123')[0]==401,'AD desligado: usuário de rede não entra')
s,r=req('POST','/integracoes/ldap/testar',{**LD,'senha':'errada'},ADM); ok(r['ok'] is False and 'conta de serviço' in r['etapas'][0]['detalhe'],'teste: senha de serviço errada → '+r['etapas'][0]['detalhe'])
s,r=req('POST','/integracoes/ldap/testar',{**LD,'url':'ldap://127.0.0.1:1','senha':'x'},ADM); ok('recusada' in r['etapas'][0]['detalhe'],'teste: porta errada → '+r['etapas'][0]['detalhe'])
s,r=req('POST','/integracoes/ldap/testar',{**LD,'senha':'Servico@123','loginTeste':'tec.rede','senhaTeste':'Rede@123'},ADM)
ok(r['ok'] and [e['detalhe'] for e in r['etapas'] if 'Perfil' in e['etapa']]==['TECNICO'],'teste completo ok, grupo TI-Tecnicos → TECNICO')
for e in r['etapas']: print('    ', e['etapa'], '→', e['detalhe'])
ok(req('PUT','/integracoes/ldap',LD,ADM)[0]==400,'ativar sem senha recusado')
s,r=req('PUT','/integracoes/ldap',{**LD,'senha':'Servico@123'},ADM); ok(s==200 and r['senhaDefinida'] and 'senhaCifrada' not in r,'salvo; resposta não traz a senha')
gravado=sql("select valor->>'senhaCifrada' from parametros where chave='ldap'"); ok(gravado.startswith('v1:') and 'Servico' not in gravado,'senha guardada criptografada no banco')
s,r=req('PUT','/integracoes/ldap',LD,ADM); ok(sql("select valor->>'senhaCifrada' from parametros where chave='ldap'")==gravado,'salvar sem senha mantém a senha antiga')
ok(req('GET','/setup/status')[1]['loginRede'] is True,'tela de login sabe que o AD está ativo')

print('\n— AD/LDAP: login')
s,r=entrar('joao.rede','Rede@123'); u=r['usuario']
ok(s==200 and u['perfil']=='COLABORADOR' and u['origemAuth']=='LDAP' and u['cargo']=='Analista Fiscal' and u['nome']=='João da Rede' and u['clienteId'],'1º login cria a conta (colaborador, cargo e nome do AD)')
JR=r['token']; JRID=u['id']
ok(entrar('PGM\\joao.rede','Rede@123')[1]['usuario']['id']==JRID,'login "PGM\\joao.rede" é a mesma conta')
ok(entrar('Joao.Rede@pgm.local','Rede@123')[1]['usuario']['id']==JRID,'login pelo e-mail é a mesma conta')
ok(sql("select count(*) from usuarios where usuario_rede='joao.rede'")=='1','sem conta duplicada')
ok(entrar('joao.rede','errada')[0]==401,'senha errada → 401')
ok(entrar('joao.rede','')[0]==400,'senha vazia recusada (não faz bind anônimo)')
ok(entrar('*','x')[0]==401 and entrar('joao.rede)(|(cn=*','Rede@123')[0]==401,'tentativa de LDAP injection não passa')
s,r=entrar('tec.rede','Rede@123'); ok(r['usuario']['perfil']=='TECNICO' and r['usuario']['clienteId'] is None,'tec.rede entra como TÉCNICO (pelo grupo)')
s,r=entrar('semmail','Rede@123'); ok(r['usuario']['email']=='semmail@sem-email.local' and r['usuario']['receberEmail'] is False,'sem e-mail no AD: e-mail substituto, sem avisos')
s,r=entrar('colide','Rede@123'); ok(s==401 and 'vincular' in str(r.get('message')),'e-mail igual a conta local não "toma" a conta: '+str(r.get('message'))[:60])
anaid=sql("select id from usuarios where email='ana@t.local'")
ok(req('PATCH',f'/usuarios/{anaid}',{'usuarioRede':'ana.ad'},CAR)[0]==403,'gestor de TI não vincula usuário de rede')
s,r=req('PATCH',f'/usuarios/{anaid}',{'usuarioRede':'ANA.AD'},ADM); ok(r['usuarioRede']=='ana.ad' and r['origemAuth']=='LDAP','admin vincula a Ana ao "ana.ad"')
s,r=entrar('ana.ad','Rede@123'); ok(r['usuario']['id']==anaid and r['usuario']['email']=='ana.ad@pgm.local','Ana entra pela rede na MESMA conta (histórico preservado)')
ok(entrar('ana@t.local','senha1234')[0]==401,'senha local antiga da Ana não vale mais')
s,r=req('PATCH','/usuarios/me/senha',{'senhaAtual':'x','novaSenha':'12345678'},JR); ok(s==400 and 'rede' in r['message'],'usuário de rede não troca senha aqui')
req('PATCH',f'/usuarios/{JRID}',{'ativo':False},ADM); s,r=entrar('joao.rede','Rede@123'); ok(s==401 and 'desativada' in r['message'],'conta desativada no sistema não entra mesmo com AD ok')
for _ in range(9): s,_r=entrar('ninguem','x')
ok(s==429,'muitas tentativas → 429')
req('PUT','/integracoes/ldap',{**LD,'url':'ldap://127.0.0.1:1'},ADM)
ok(entrar('admin@t.local')[0]==200,'AD fora do ar: admin local continua entrando')
s,r=entrar('tec.rede','Rede@123'); ok(s==503 and 'servidor de rede' in r['message'],'AD fora do ar: usuário de rede recebe 503 claro')
req('PUT','/integracoes/ldap',LD,ADM)

print('\n— E-mail')
EM={'ativo':True,'host':'127.0.0.1','porta':2525,'seguro':False,'usuario':'teste','remetente':'Helpdesk TI <helpdesk@t.local>','urlSistema':'http://helpdesk.local/','ignorarCertificado':True}
open(CAIXA,'w').close()
caixa=lambda: [json.loads(l) for l in open(CAIXA) if l.strip()]
s,r=req('POST','/integracoes/email/testar',{**EM,'senha':'errada','para':'adm@t.local'},ADM); ok(r['ok'] is False and 'recusados' in r['detalhe'],'teste com senha errada → '+r['detalhe'])
s,r=req('POST','/integracoes/email/testar',{**EM,'senha':'teste123','para':'adm@t.local'},ADM); ok(r['ok'] and caixa()[-1]['para']==['adm@t.local'],'e-mail de teste chegou')
s,r=req('PUT','/integracoes/email',{**EM,'senha':'teste123'},ADM); ok(r['urlSistema']=='http://helpdesk.local' and r['senhaDefinida'],'config de e-mail salva (barra final removida)')
open(CAIXA,'w').close()
s,c=req('POST','/chamados',{'titulo':'Teclado sem funcionar','descricao':'Várias teclas não respondem','criticidade':'MEDIA','tentouReiniciar':'SIM'},MARIA)
time.sleep(1.5); cx=caixa(); dest=sorted(sum([m['para'] for m in cx],[]))
ok('carlos@t.local' in dest and 'ana.ad@pgm.local' in dest and 'maria@t.local' not in dest,f'novo chamado: e-mail para a equipe de TI {dest}')
ok(all(len(m['para'])==1 for m in cx),'um e-mail por pessoa (ninguém vê o endereço dos outros)')
corpo=[m['dados'] for m in cx if 'carlos@t.local' in m['para']][0]
ok(re.search(r'http://helpdesk\.local/e/[a-z0-9-]+/chamados/'+c['id'], corpo.replace('=\r\n','').replace('=3D','=')) is not None,'e-mail traz o link do chamado (dentro do espaço)')
s,r=req('PATCH','/usuarios/me/preferencias',{'receberEmail':False},CAR); ok(r['receberEmail'] is False,'Carlos desliga os e-mails')
open(CAIXA,'w').close()
req('POST','/chamados',{'titulo':'Monitor piscando','descricao':'O monitor pisca de tempos em tempos','criticidade':'BAIXA','tentouReiniciar':'NAO'},MARIA); time.sleep(1.5)
dest=sum([m['para'] for m in caixa()],[]); ok('carlos@t.local' not in dest and 'ana.ad@pgm.local' in dest,'Carlos não recebe mais; Ana recebe')
ok(req('GET','/notificacoes',None,CAR)[1]['naoLidas']>0,'Carlos continua recebendo o aviso no sino')
ok(req('POST','/integracoes/email/testar',{**EM,'host':'127.0.0.1','porta':1,'para':'x@t.local'},ADM)[1]['ok'] is False,'servidor fora do ar: teste mostra erro (não derruba)')

print('\n— Fechamento automático')
ok(req('GET','/integracoes/chamados',None,JOAO)[1]['fecharResolvidosAposDias']==3,'padrão: 3 dias (visível a todos)')
ok(req('PUT','/integracoes/chamados',{'fecharResolvidosAposDias':1},JOAO)[0]==403,'colaborador não altera')
s,r=req('PUT','/integracoes/chamados',{'fecharResolvidosAposDias':2},CAR); ok(r['fecharResolvidosAposDias']==2,'gestor de TI define 2 dias')
ANA=entrar('ana.ad','Rede@123')[1]['token']
req('POST',f'/chamados/{c["id"]}/assumir',None,ANA); req('POST',f'/chamados/{c["id"]}/status',{'status':'RESOLVIDO','texto':'Teclado trocado'},ANA)
sql(f"update chamados set resolvido_em = now() - interval '1 day' where id='{c['id']}'")
ok(req('POST','/chamados/rotinas/fechar-resolvidos',None,CAR)[1]['fechados']==0,'resolvido há 1 dia: não fecha')
sql(f"update chamados set resolvido_em = now() - interval '3 days' where id='{c['id']}'")
ok(req('POST','/chamados/rotinas/fechar-resolvidos',None,JOAO)[0]==403,'colaborador não dispara a rotina')
ok(req('POST','/chamados/rotinas/fechar-resolvidos',None,CAR)[1]['fechados']==1,'resolvido há 3 dias: fecha')
d=req('GET',f'/chamados/{c["id"]}',None,MARIA)[1]; ok(d['status']=='FECHADO' and 'automaticamente' in d['interacoes'][-1]['dados']['frase'],'histórico: "Fechado automaticamente…"')
ok(any('fechado automaticamente' in n['titulo'] for n in req('GET','/notificacoes',None,MARIA)[1]['itens']),'Maria notificada')
ok(req('POST','/chamados/rotinas/fechar-resolvidos',None,CAR)[1]['fechados']==0,'rodar de novo não fecha nada (idempotente)')

print('\n— Auditoria')
for x in [i['descricao'] for i in req('GET','/auditoria?porPagina=200',None,ADM)[1]['itens'] if i['descricao'] and ('rede' in i['descricao'].lower() or 'automaticamente' in i['descricao'] or 'e-mails' in i['descricao'] or 'Perfil' in i['descricao'])][:8]: print('    ',x)
print('\nFALHAS:',len(falhas)); [print('  -',f) for f in falhas]
