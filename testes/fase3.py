import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, urllib.request, subprocess, concurrent.futures as cf, datetime as dt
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
entrar=lambda l,s='senha1234': req('POST','/auth/login',{'login':l,'senha':s})[1]
sql=lambda q: subprocess.run(['psql','-h','localhost','-U','helpdesk','-d', BANCO,'-tAc',q],capture_output=True,text=True).stdout.strip()
ADMs=entrar('admin@t.local'); ADM=ADMs['token']; CAR=entrar('carlos@t.local')['token']; ANA=entrar('ana.ad','Rede@123')['token']
J=entrar('joao@t.local'); JOAO=J['token']; JID=J['usuario']['id']; M=entrar('maria@t.local'); MARIA=M['token']; MID=M['usuario']['id']; JUL=entrar('jul@t.local')['token']
SALA=sql("select id from salas where nome='Sala 3'"); RH=sql("select id from setores where nome='RH'"); TI=sql("select id from setores where nome='TI'")
n=lambda t: req('GET','/notificacoes',None,t)[1]
hist=lambda aid: [h['texto'] for h in req('GET',f'/ativos/{aid}',None,CAR)[1]['historico']]

print('— Patrimônio')
ok(req('POST','/ativos',{'tipo':'Notebook'},JOAO)[0]==403,'colaborador não cadastra')
s,nb=req('POST','/ativos',{'tipo':'Notebook','marca':'Dell','modelo':'Latitude 5440','numeroSerie':'SN-123','patrimonio':'PAT-001','responsavelId':JID,'salaId':SALA,'garantiaAte':'2028-01-31','valorAquisicao':'4599.90'},CAR)
ok(s==201 and nb['codigo']==1 and nb['status']=='EM_USO' and nb['setor']['nome']=='RH' and nb['valorAquisicao']=='4599.90','notebook cadastrado: AT-00001, em uso, setor deduzido da sala')
NB=nb['id']
ok(req('POST','/ativos',{'tipo':'Notebook','patrimonio':'PAT-001'},ANA)[0]==409,'patrimônio repetido → 409')
ok(req('POST','/ativos',{'tipo':'Monitor','setorId':TI,'salaId':SALA},ANA)[0]==400,'sala de outro setor → 400')
ok(req('POST','/ativos',{'tipo':'Monitor','garantiaAte':'31/12/2027'},ANA)[0]==400,'data fora do formato → 400')
s,mon=req('POST','/ativos',{'tipo':'Monitor','marca':'LG','modelo':'24MK430'},ANA); MON=mon['id']; ok(mon['status']=='DISPONIVEL','sem responsável → disponível')
ok(req('GET','/ativos',None,JOAO)[1]['total']==1,'João vê só o que está com ele (1)')
ok(req('GET','/ativos',None,MARIA)[1]['total']==0,'Maria não vê nada (0)')
ok(req('GET','/ativos',None,JUL)[1]['total']==2,'gestora vê os do cliente (2)')
ok(req('GET',f'/ativos/{MON}',None,JOAO)[0]==404,'João não abre a ficha do monitor')
d=req('GET',f'/ativos/{NB}',None,JOAO)[1]; ok(d['historico']==[] and d['licencas']==[],'João vê a ficha sem histórico interno')

print('\n— Transferência, termo e histórico')
s,r=req('PATCH',f'/ativos/{NB}',{'responsavelId':MID,'gerarTermo':True},CAR)
h=hist(NB); ok(any('Transferido de João Silva · Sede · RH · Sala 3 para Maria Souza · Sede · RH · Sala 3' in x for x in h),'histórico de transferência: '+[x for x in h if 'Transferido' in x][0])
ok(any('Termo' in x['titulo'] for x in n(MARIA)['itens']),'Maria notificada do termo')
ok(req('GET','/ativos',None,JOAO)[1]['total']==0 and req('GET','/ativos',None,MARIA)[1]['total']==1,'agora o notebook aparece para a Maria, não para o João')
tm=req('GET','/termos/meus',None,MARIA)[1]; ok(len(tm)==1 and tm[0]['aceitoEm'] is None,'Maria tem 1 termo pendente')
T=tm[0]['id']; t=req('GET',f'/termos/{T}',None,MARIA)[1]
ok('Maria Souza' in t['conteudo'] and 'AT-00001' in t['conteudo'] and 'PAT-001' in t['conteudo'],'termo traz nome, código e patrimônio')
ok(req('GET',f'/termos/{T}',None,JOAO)[0]==403,'João não vê o termo da Maria')
ok(req('POST',f'/termos/{T}/aceite',None,ANA)[0]==403,'só a responsável aceita')
s,r=req('POST',f'/termos/{T}/aceite',None,MARIA); ok(r['aceitoEm'] is not None,'Maria aceita')
ok(any('Maria Souza aceitou' in x for x in hist(NB)),'aceite vai para o histórico')
ok(req('GET','/ativos/resumo',None,MARIA)[1]['termosPendentes']==0,'nenhum termo pendente depois do aceite')
req('POST',f'/ativos/{NB}/termo',None,CAR); req('POST',f'/ativos/{NB}/termo',None,CAR)
ok(sql(f"select count(*) from termos where ativo_id='{NB}' and aceito_em is null and cancelado_em is null")=='1','gerar de novo: só 1 termo pendente (o anterior é cancelado)')
req('PATCH',f'/ativos/{NB}',{'status':'EM_MANUTENCAO','modelo':'Latitude 5450'},CAR)
h=hist(NB); ok(any('Em uso → Em manutenção' in x for x in h) and any(x=='Alterou modelo' for x in h),'status e edição no histórico')
req('POST',f'/ativos/{NB}/anotacoes',{'texto':'Formatado e Windows reinstalado'},ANA); ok('Formatado e Windows reinstalado' in hist(NB),'anotação de manutenção')

print('\n— Busca, garantia e QR')
ok(req('GET','/ativos?busca=AT-1',None,CAR)[1]['itens'][0]['id']==NB,'busca "AT-1"')
ok(req('GET','/ativos?busca=pat-001',None,CAR)[1]['total']==1 and req('GET','/ativos?busca=5450',None,CAR)[1]['total']==1,'busca por patrimônio e modelo')
em10=(dt.date.today()+dt.timedelta(days=10)).isoformat(); req('PATCH',f'/ativos/{MON}',{'garantiaAte':em10},CAR)
ok(req('GET','/ativos/resumo',None,CAR)[1]['garantiaVencendo']==1 and req('GET','/ativos?garantia=vencendo',None,CAR)[1]['total']==1,'garantia vencendo em 30 dias')
s,r=req('GET','/ativos/codigo/AT-00001',None,JOAO); ok(s==200 and r['podeVer'] is False,'QR lido pelo João: pode abrir chamado, não vê a ficha')
s,r=req('GET','/ativos/codigo/AT-00001',None,MARIA); ok(r['podeVer'] is True,'QR lido pela Maria: vê a ficha')
ok(req('GET','/ativos/codigo/XYZ',None,CAR)[0]==404,'código inválido → 404')

print('\n— Importação de planilha')
cab={'Patrimônio':'','Tipo':'','Marca':'','Modelo':'','Nº Série':'','Responsável':'','Setor':'','Sala':'','Garantia':'','Valor':'','Situação':'','Coluna Estranha':''}
L=lambda **k: {**cab, **{ {'pat':'Patrimônio','tipo':'Tipo','marca':'Marca','modelo':'Modelo','serie':'Nº Série','resp':'Responsável','setor':'Setor','sala':'Sala','gar':'Garantia','valor':'Valor','sit':'Situação'}[a]:b for a,b in k.items()}}
linhas=[L(pat='PAT-100',tipo='Desktop',marca='HP',modelo='ProDesk 400',resp='joao@t.local',setor='RH',sala='Sala 3',gar='31/12/2027',valor='R$ 3.499,90',sit='em uso'),
 L(pat='PAT-001',tipo='Desktop'),
 L(pat='PAT-102',tipo='Impressora',gar='32/13/2027'),
 L(tipo='Monitor',resp='fulano@x.com'),
 L(tipo='Monitor',setor='Financeiro'),
 {k:'' for k in cab},
 L(pat='PAT-100',tipo='Desktop'),
 L(pat='PAT-103',tipo='Nobreak',sit='estoque',valor='899.5')]
s,r=req('POST','/ativos/importar',{'linhas':linhas,'simular':True},ANA)
ok(r['validas']==2 and r['comErro']==5,f"simulação: {r['validas']} válidas, {r['comErro']} com erro (linha em branco ignorada)")
for e in r['erros']: print(f"     linha {e['linha']}: {'; '.join(e['mensagens'])}")
ok(r['colunasIgnoradas']==['Coluna Estranha'],'coluna desconhecida é ignorada e avisada')
p=r['previa'][0]; ok(p['valorAquisicao']=='3499.90' and p['garantiaAte']=='2027-12-31' and p['status']=='EM_USO','valores convertidos: R$ 3.499,90 → 3499.90; 31/12/2027 → 2027-12-31')
ok(req('POST','/ativos/importar',{'linhas':linhas,'simular':False},ANA)[0]==400,'com erro não importa nada')
s,r=req('POST','/ativos/importar',{'linhas':[linhas[0],linhas[7]],'simular':False},ANA); ok(r['importados']==2,'importa as 2 válidas')
ok(req('GET','/ativos?busca=PAT-103',None,CAR)[1]['itens'][0]['status']=='DISPONIVEL','"estoque" vira Disponível')
ok(req('POST','/ativos/importar',{'linhas':[{'Marca':'x'}],'simular':True},ANA)[0]==400,'sem coluna Tipo → 400')
ok(req('POST','/ativos/importar',{'linhas':linhas,'simular':True},JOAO)[0]==403,'colaborador não importa')

print('\n— Licenças')
ok(req('POST','/licencas',{'nome':'Office','tipo':'ASSINATURA','quantidade':2},ANA)[0]==403,'técnico não cadastra licença')
s,lic=req('POST','/licencas',{'nome':'Microsoft 365','fabricante':'Microsoft','tipo':'ASSINATURA','quantidade':2,'validade':em10,'chave':'ABCDE-12345'},CAR); LIC=lic['id']
ok(s==201 and 'chave' not in json.dumps(lic).lower().replace('chavecifrada',''),'licença criada; resposta não traz a chave')
ok(sql(f"select chave_cifrada from licencas where id='{LIC}'").startswith('v1:'),'chave criptografada no banco')
ids=[x['id'] for x in req('GET','/ativos?pagina=1',None,CAR)[1]['itens']][:3]
req('POST',f'/licencas/{LIC}/ativos',{'ativoId':ids[0]},ANA); req('POST',f'/licencas/{LIC}/ativos',{'ativoId':ids[1]},ANA)
s,r=req('POST',f'/licencas/{LIC}/ativos',{'ativoId':ids[2]},ANA); ok(s==400 and 'Todas as 2' in r['message'],'terceira instalação recusada: '+r['message'])
ok(req('POST',f'/licencas/{LIC}/ativos',{'ativoId':ids[0]},ANA)[0]==400,'instalar duas vezes na mesma máquina → 400')
ok(req('PATCH',f'/licencas/{LIC}',{'nome':'Microsoft 365','tipo':'ASSINATURA','quantidade':1},CAR)[0]==400,'não reduz abaixo do que está em uso')
ok(req('POST',f'/licencas/{LIC}/chave',None,ANA)[0]==403,'técnico não vê a chave')
ok(req('POST',f'/licencas/{LIC}/chave',None,CAR)[1]['chave']=='ABCDE-12345','gestor vê a chave')
ok(any('Visualizou a chave' in (x['descricao'] or '') for x in req('GET','/auditoria',None,ADM)[1]['itens']),'quem viu a chave fica na auditoria')
ok(req('GET','/licencas',None,JOAO)[0]==403,'colaborador não vê licenças')
ok([x for x in req('GET','/licencas',None,ANA)[1] if x['id']==LIC][0]['emUso']==2,'lista mostra 2 em uso')

print('\n— Estoque')
ok(req('GET','/estoque',None,JOAO)[0]==403,'colaborador não vê estoque')
s,ssd=req('POST','/estoque',{'nome':'SSD 480GB SATA','categoria':'Armazenamento','estoqueMinimo':2,'quantidadeInicial':3,'localizacao':'Armário 2'},ANA); SSD=ssd['id']
ok(ssd['quantidade']==3 and ssd['movimentacoes'][0]['motivo']=='Saldo inicial','item criado com saldo inicial 3')
req('POST','/notificacoes/ler-todas',None,ADM)
s,r=req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'SAIDA','quantidade':2,'motivo':'Upgrade'},ANA); ok(r['quantidade']==1,'saída de 2 → saldo 1')
ok(any('Estoque baixo' in x['titulo'] for x in n(ADM)['itens']),'cruzou o mínimo → admin avisado')
s,r=req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'SAIDA','quantidade':5},ANA); ok(s==400 and 'Saldo insuficiente' in r['message'],'saída maior que o saldo → '+r['message'])
req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'ENTRADA','quantidade':2,'custoUnitario':'289.90','notaFiscal':'NF 555'},ANA)
with cf.ThreadPoolExecutor(6) as ex: res=list(ex.map(lambda _: req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'SAIDA','quantidade':1},ANA)[0], range(6)))
ok(res.count(201)==3 and sql(f"select quantidade from itens_estoque where id='{SSD}'")=='0','6 retiradas simultâneas com saldo 3: exatamente 3 passam, saldo 0 (nunca negativo)')
ok(req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'AJUSTE','quantidade':10,'motivo':'x'},ANA)[0]==403,'técnico não faz ajuste')
ok(req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'AJUSTE','quantidade':10},CAR)[0]==400,'ajuste exige motivo')
s,r=req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'AJUSTE','quantidade':10,'motivo':'Inventário de dezembro'},CAR); ok(r['quantidade']==10 and r['movimentacoes'][0]['quantidade']==10,'ajuste para 10 (variação +10 registrada)')

print('\n— Integração com chamados')
s,c=req('POST','/chamados',{'titulo':'Notebook não liga','descricao':'Apertei o botão e nada acontece','criticidade':'ALTA','tentouReiniciar':'SIM','ativoId':NB},MARIA)
ok(s==201 and c['ativoId']==NB,'Maria abre chamado ligado ao notebook dela')
ok(any(x.startswith(f"Chamado #{c['numero']} aberto") for x in hist(NB)),'chamado aparece na vida do notebook')
s,r=req('POST','/chamados',{'titulo':'Monitor piscando','descricao':'Monitor que não é meu','criticidade':'BAIXA','tentouReiniciar':'NAO','ativoId':MON},JOAO)
ok(s==201,'João (mesma organização) liga chamado ao monitor pelo QR')
s,r=req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'SAIDA','quantidade':1,'chamadoId':c['id']},ANA)
det=req('GET',f"/chamados/{c['id']}",None,ANA)[1]
ok(any('usou 1 un de "SSD 480GB SATA" do estoque' in (i['texto'] or '') for i in det['interacoes']),'peça aparece no histórico do chamado')
ok(any(x.startswith('Peça do estoque: 1 un de "SSD 480GB SATA" (chamado #') for x in hist(NB)),'peça aparece na vida do notebook (pegou o equipamento do chamado)')
ok(det['ativo']['codigo']==1,'detalhe do chamado traz o equipamento')
ok(len(req('GET',f"/estoque/chamado/{c['id']}",None,ANA)[1])==1,'lista de peças do chamado')
req('POST',f"/chamados/{c['id']}/status",{'status':'CANCELADO','texto':'teste'},ANA)
ok(req('POST',f'/estoque/{SSD}/movimentar',{'tipo':'SAIDA','quantidade':1,'chamadoId':c['id']},ANA)[0]==400,'não usa peça em chamado encerrado')
s,r=req('PATCH',f"/chamados/{sql('select id from chamados where status <> '+chr(39)+'CANCELADO'+chr(39)+' and status <> '+chr(39)+'FECHADO'+chr(39)+' limit 1')}",{'ativoId':MON},ANA)
ok(s==200 and r['ativo']['id']==MON,'técnico troca o equipamento de um chamado')

s,imp=req('POST','/ativos',{'tipo':'Impressora','marca':'HP','setorId':TI},CAR)
s,c2=req('POST','/chamados',{'titulo':'Impressora da TI travada','descricao':'Escaneei o QR da impressora do corredor','criticidade':'MEDIA','tentouReiniciar':'NAO','ativoId':imp['id']},MARIA)
ok(c2['setorId']==TI,'sem local informado, o chamado vai para o local do equipamento (setor TI), não o da Maria (RH)')
print('\n— Resumos e descarte')
ok(req('GET','/estoque/resumo',None,ANA)[1]['itens']==1,'resumo do estoque')
req('PATCH',f'/ativos/{MON}',{'status':'DESCARTADO'},CAR)
ok(req('POST','/chamados',{'titulo':'Monitor descartado','descricao':'teste de descartado','criticidade':'BAIXA','tentouReiniciar':'NAO','ativoId':MON},JOAO)[0]==400,'não abre chamado para equipamento descartado')
ok(all(x['id']!=MON for x in req('GET','/ativos',None,CAR)[1]['itens']) and req('GET','/ativos?status=DESCARTADO',None,CAR)[1]['total']==1,'descartado some da lista padrão, aparece no filtro')
print('\nFALHAS:',len(falhas)); [print('  -',f) for f in falhas]
