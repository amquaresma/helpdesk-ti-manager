import os
PASTA = os.path.dirname(os.path.abspath(__file__))
BANCO = os.environ.get('BANCO_TESTE', 'helpdesk_teste')
CAIXA = os.environ.get('CAIXA_EMAIL', os.path.join(PASTA, 'mocks', 'caixa.jsonl'))
import json, urllib.request, uuid, io, sys
A='http://localhost:3000/api'
falhas=[]
def req(m, p, corpo=None, t=None, arquivos=None, campos=None):
    h={}
    if t: h['Authorization']='Bearer '+t
    dados=None
    if arquivos is not None:
        b='----b'+uuid.uuid4().hex; partes=[]
        for k,v in (campos or {}).items():
            partes.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        for nome,conteudo,tipo in arquivos:
            partes.append(f'--{b}\r\nContent-Disposition: form-data; name="arquivos"; filename="{nome}"\r\nContent-Type: {tipo}\r\n\r\n'.encode()+conteudo+b'\r\n')
        dados=b''.join(partes)+f'--{b}--\r\n'.encode(); h['Content-Type']='multipart/form-data; boundary='+b
    elif corpo is not None:
        dados=json.dumps(corpo).encode(); h['Content-Type']='application/json'
    r=urllib.request.Request(A+p, data=dados, method=m, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            raw=resp.read(); ct=resp.headers.get('Content-Type','')
            return resp.status, (json.loads(raw) if 'json' in ct and raw else raw)
    except urllib.error.HTTPError as e:
        raw=e.read()
        try: return e.code, json.loads(raw)
        except: return e.code, raw
def ok(cond, msg):
    print(('✓ ' if cond else '✗ ')+msg)
    if not cond: falhas.append(msg)

s,r=req('POST','/setup',{'nomeOrganizacao':'PGM Teste','modo':'INTERNO','admin':{'nome':'Admin','email':'admin@t.local','senha':'senha1234'}}); ADM=r['token']
U=req('POST','/organizacao/unidades',{'nome':'Sede'},ADM)[1]['id']
TI=req('POST','/organizacao/setores',{'unidadeId':U,'nome':'TI'},ADM)[1]['id']
RH=req('POST','/organizacao/setores',{'unidadeId':U,'nome':'RH'},ADM)[1]['id']
SALA=req('POST','/organizacao/salas',{'setorId':RH,'nome':'Sala 3','andar':'5'},ADM)[1]['id']
def novo(nome,email,perfil,**k):
    s,r=req('POST','/usuarios',{'nome':nome,'email':email,'senha':'senha1234','perfil':perfil,**k},ADM); assert s==201,(s,r)
    return req('POST','/auth/login',{'email':email,'senha':'senha1234'})[1]
ana=novo('Ana Técnica','ana@t.local','TECNICO',setorId=TI); ANA=ana['token']
carlos=novo('Carlos Gestor TI','carlos@t.local','GESTOR_TI',setorId=TI); CAR=carlos['token']
joao=novo('João Silva','joao@t.local','COLABORADOR',salaId=SALA); JOAO=joao['token']
maria=novo('Maria Souza','maria@t.local','COLABORADOR',setorId=RH); MARIA=maria['token']
jul=novo('Juliana Gestora','jul@t.local','GESTOR',setorId=RH); JUL=jul['token']
req('PATCH','/usuarios/me/status',{'status':'DISPONIVEL'},ANA)

cats=req('GET','/categorias',None,JOAO)[1]; imp=[c for c in cats if c['nome'].startswith('Impressoras')][0]['id']
ok(len(cats)==8,'8 categorias padrão')

print('\n— Abertura')
s,r=req('POST','/chamados',{'titulo':'Imp','descricao':'curto','criticidade':'X','tentouReiniciar':'SIM'},JOAO)
ok(s==400,'validação da abertura: '+str(r.get('message'))[:120])
s,c1=req('POST','/chamados',{'titulo':'Impressora do RH não imprime','descricao':'A impressora fica piscando a luz laranja e nada sai.','criticidade':'ALTA','categoriaId':imp,'tentouReiniciar':'SIM','observacoes':'Urgente pra folha'},JOAO)
ok(s==201 and c1['numero']==1 and c1['status']=='ABERTO','João abre o chamado #1')
from datetime import datetime
d=lambda x: datetime.fromisoformat(x.replace('Z','+00:00'))
ok(round((d(c1['prazoResposta'])-d(c1['criadoEm'])).total_seconds()/60)==60 and round((d(c1['prazoSolucao'])-d(c1['criadoEm'])).total_seconds()/60)==480,'SLA ALTA: resposta 1h, solução 8h')
ok(c1['salaId']==SALA,'local do problema = sala do João')
C1=c1['id']
n=lambda t: req('GET','/notificacoes',None,t)[1]
ok(n(ANA)['naoLidas']==1 and n(CAR)['naoLidas']==1 and n(ADM)['naoLidas']==0,'técnico e gestor de TI notificados; admin não (não é crítico)')
s,_=req('POST','/chamados',{'titulo':'Teste em nome','descricao':'abrindo pelo joão aqui','criticidade':'BAIXA','tentouReiniciar':'NAO','solicitanteId':maria['usuario']['id']},JOAO)
ok(s==403,'colaborador não abre em nome de outro')

print('\n— Visibilidade')
ok(req('GET','/chamados',None,MARIA)[1]['total']==0,'Maria não vê o chamado do João')
ok(req('GET',f'/chamados/{C1}',None,MARIA)[0]==403,'Maria recebe 403 no detalhe')
ok(req('GET',f'/chamados/{C1}',None,JUL)[0]==200,'gestora do cliente vê')
ok(req('GET','/chamados?fila=sem_tecnico',None,ANA)[1]['total']==1,'fila "sem técnico" tem 1')

print('\n— Atendimento')
ok(req('POST',f'/chamados/{C1}/assumir',None,JOAO)[0]==403,'colaborador não assume')
s,r=req('POST',f'/chamados/{C1}/status',{'status':'RESOLVIDO','texto':'x'},JOAO); ok(s==400,'colaborador não resolve: '+str(r.get('message')))
s,r=req('POST',f'/chamados/{C1}/assumir',None,ANA)
ok(s==201 and r['status']=='EM_ATENDIMENTO' and r['tecnico']['nome']=='Ana Técnica' and r['primeiraRespostaEm'],'Ana assume → em atendimento, 1ª resposta marcada')
eq=req('GET','/usuarios/disponibilidade',None,JOAO)[1]; a=[x for x in eq if x['nome']=='Ana Técnica'][0]
ok(a['status']=='EM_ATENDIMENTO' and a['statusMensagem']=='Chamado #1','painel: Ana "Em atendimento · Chamado #1"')
ok(any('em atendimento' in x['titulo'] for x in n(JOAO)['itens']),'João notificado')
s,ni=req('POST',f'/chamados/{C1}/comentarios',{'texto':'Provável fusor com defeito','interna':True},ANA); ok(s==201,'nota interna criada')
ok(req('POST',f'/chamados/{C1}/comentarios',{'texto':'x','interna':True},JOAO)[0]==403,'colaborador não escreve nota interna')
det=req('GET',f'/chamados/{C1}',None,JOAO)[1]; ok(not any(i['tipo']=='NOTA_INTERNA' for i in det['interacoes']),'João não vê a nota interna')
det=req('GET',f'/chamados/{C1}',None,ANA)[1]; ok(any(i['tipo']=='NOTA_INTERNA' for i in det['interacoes']),'Ana vê a nota interna')
s,r=req('POST',f'/chamados/{C1}/status',{'status':'AGUARDANDO_SOLICITANTE'},ANA); ok(s==400,'aguardar exige texto: '+str(r.get('message')))
s,r=req('POST',f'/chamados/{C1}/status',{'status':'AGUARDANDO_SOLICITANTE','texto':'Qual o modelo da impressora?'},ANA); ok(r['status']=='AGUARDANDO_SOLICITANTE','Ana pede informação')
s,r=req('POST',f'/chamados/{C1}/comentarios',{'texto':'É uma HP LaserJet M428'},JOAO)
st=req('GET',f'/chamados/{C1}',None,JOAO)[1]['status']; ok(st=='EM_ATENDIMENTO','João responde → volta para atendimento')
ok(any('Nova mensagem' in x['titulo'] for x in n(ANA)['itens']),'Ana notificada da resposta')

print('\n— Anexos')
png=bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'+'1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082')
s,r=req('POST',f'/chamados/{C1}/anexos',None,JOAO,arquivos=[('foto impressão.png',png,'image/png')]); ok(s==201 and r[0]['nomeOriginal']=='foto impressão.png','João anexa foto (nome com acento preservado)')
FOTO=r[0]['id']
s,r=req('POST',f'/chamados/{C1}/anexos',None,JOAO,arquivos=[('x.svg',b'<svg/>','image/svg+xml')]); ok(s==400,'SVG recusado')
s,b=req('GET',f'/anexos/{FOTO}',None,JOAO); ok(s==200 and b==png,'João baixa a foto (bytes iguais)')
ok(req('GET',f'/anexos/{FOTO}',None,MARIA)[0]==403,'Maria não baixa a foto')
s,r=req('POST',f'/chamados/{C1}/anexos',None,ANA,arquivos=[('diag.txt',b'log interno','text/plain')],campos={'interacaoId':ni['id']})
ok(s==201,'Ana anexa arquivo na nota interna'); INT=r[0]['id']
ok(req('GET',f'/anexos/{INT}',None,JOAO)[0]==403,'João não baixa anexo da nota interna')
ok(not any(x['id']==INT for x in req('GET',f'/chamados/{C1}',None,JOAO)[1]['anexos']),'anexo interno some do detalhe do João')

print('\n— Armário digital')
s,a1=req('POST','/artigos',{'titulo':'Impressora HP com luz laranja piscando','resumo':'Como resolver atolamento e erro de fusor','conteudo':'## Passos\n1. Desligue a impressora\n2. Abra a tampa traseira e retire o papel atolado','palavrasChave':'Impressora, HP, atolamento, HP','categoriaId':imp,'visibilidade':'TODOS'},ANA)
ok(s==201 and a1['palavrasChave']=='impressora, hp, atolamento','Ana cria artigo (palavras-chave normalizadas)')
s,a2=req('POST','/artigos',{'titulo':'Senha do painel da impressora','conteudo':'A senha de admin é guardada no cofre.','visibilidade':'EQUIPE_TI'},ANA)
ok(req('POST','/artigos',{'titulo':'xx x','conteudo':'y'},JOAO)[0]==403,'colaborador não cria artigo')
ok([x['titulo'] for x in req('GET','/artigos',None,JOAO)[1]]==[a1['titulo']],'João só vê o artigo público')
ok(len(req('GET','/artigos',None,ANA)[1])==2,'Ana vê os dois')
sug=req('GET','/artigos/sugestoes?texto='+urllib.parse.quote('minha impressora parou de imprimir'),None,JOAO)[1]
ok([x['id'] for x in sug]==[a1['id']],'sugestão ao abrir chamado acha o artigo (João não recebe o interno)')
ok(len(req('GET','/artigos?busca=impressoras',None,ANA)[1])==2,'busca no plural "impressoras" acha "impressora"')
ok(req('GET',f'/artigos/{a2["id"]}',None,JOAO)[0]==404,'João não abre artigo interno')
s,r=req('PATCH',f'/artigos/{a1["id"]}',{'conteudo':a1['conteudo']+'\n3. Se persistir, troque o fusor'},CAR); ok(r['versao']==2,'edição gera versão 2')
s,r=req('PATCH',f'/artigos/{a1["id"]}',{'visibilidade':'TODOS'},CAR); ok(r['versao']==2,'mudar só a visibilidade não gera versão')
det=req('GET',f'/artigos/{a1["id"]}',None,ANA)[1]; ok([v['versao'] for v in det['versoes']]==[2,1],'histórico: versões 2 e 1')
v1=req('GET',f'/artigos/{a1["id"]}/versoes/1',None,ANA)[1]; ok('fusor' not in v1['conteudo'],'versão 1 guarda o conteúdo antigo')
s,r=req('POST',f'/chamados/{C1}/artigos',{'artigoId':a1['id']},ANA); ok(len(r['artigos'])==1,'procedimento vinculado ao chamado')
s,r=req('POST',f'/chamados/{C1}/artigos',{'artigoId':a2['id']},ANA)
ok([x['artigo']['id'] for x in req('GET',f'/chamados/{C1}',None,JOAO)[1]['artigos']]==[a1['id']],'João não vê o artigo interno vinculado')

print('\n— Crítico, atribuição e SLA')
s,c2=req('POST','/chamados',{'titulo':'Sistema de folha fora do ar','descricao':'Ninguém do RH consegue entrar no sistema','criticidade':'CRITICA','tentouReiniciar':'NAO_SE_APLICA'},MARIA); C2=c2['id']
ok(any('🔴' in x['titulo'] for x in n(ADM)['itens']),'crítico notifica também o admin')
ok(req('POST',f'/chamados/{C2}/atribuir',{'tecnicoId':ana['usuario']['id']},ANA)[0]==403,'técnico não atribui')
ok(req('POST',f'/chamados/{C2}/atribuir',{'tecnicoId':joao['usuario']['id']},CAR)[0]==400,'não atribui a colaborador')
s,r=req('POST',f'/chamados/{C2}/atribuir',{'tecnicoId':ana['usuario']['id']},CAR); ok(r['tecnico']['nome']=='Ana Técnica' and r['status']=='EM_ATENDIMENTO','Carlos atribui à Ana')
ok(any('atribuído a você' in x['titulo'] for x in n(ANA)['itens']),'Ana notificada da atribuição')
s,r=req('PATCH',f'/chamados/{C2}',{'criticidade':'MEDIA'},CAR)
ok(round((d(r['prazoSolucao'])-d(r['criadoEm'])).total_seconds()/60)==1440,'rebaixar para MÉDIA recalcula prazo (24h)')
ok(req('PATCH',f'/chamados/{C2}',{'criticidade':'ALTA'},MARIA)[0]==403,'colaborador não muda criticidade')
s,r=req('PUT','/sla',{'itens':[{'criticidade':'ALTA','respostaMin':600,'solucaoMin':60}]},CAR); ok(s==400,'SLA inválido recusado')
s,r=req('PUT','/sla',{'itens':[{'criticidade':'BAIXA','respostaMin':480,'solucaoMin':2880}]},CAR); ok(r['BAIXA']['solucaoMin']==2880,'SLA atualizado')

print('\n— Resolução e avaliação')
s,r=req('POST',f'/chamados/{C1}/status',{'status':'RESOLVIDO'},ANA); ok(s==400,'resolver exige solução')
s,r=req('POST',f'/chamados/{C1}/status',{'status':'RESOLVIDO','texto':'Papel atolado retirado da tampa traseira'},ANA); ok(r['status']=='RESOLVIDO' and r['resolvidoEm'],'Ana resolve')
a=[x for x in req('GET','/usuarios/disponibilidade',None,ANA)[1] if x['nome']=='Ana Técnica'][0]
ok(a['status']=='EM_ATENDIMENTO','Ana continua em atendimento (ainda tem o #2)')
ok(req('POST',f'/chamados/{C1}/avaliacao',{'nota':5},MARIA)[0]==403,'só o solicitante avalia')
s,r=req('POST',f'/chamados/{C1}/avaliacao',{'nota':6},JOAO); ok(s==400,'nota 6 recusada')
s,r=req('POST',f'/chamados/{C1}/avaliacao',{'nota':5,'comentario':'Rápido!'},JOAO); ok(r['status']=='FECHADO' and r['avaliacaoNota']==5,'João avalia 5 → fechado')
ok(req('POST',f'/chamados/{C1}/comentarios',{'texto':'oi'},JOAO)[0]==400,'não comenta em chamado fechado')
s,r=req('POST',f'/chamados/{C2}/status',{'status':'RESOLVIDO','texto':'Serviço reiniciado'},ANA)
s,r=req('POST',f'/chamados/{C2}/status',{'status':'EM_ATENDIMENTO'},MARIA); ok(s==400,'reabrir exige motivo')
s,r=req('POST',f'/chamados/{C2}/status',{'status':'EM_ATENDIMENTO','texto':'Voltou a cair'},MARIA); ok(r['status']=='EM_ATENDIMENTO' and r['resolvidoEm'] is None,'Maria reabre')
s,r=req('POST',f'/chamados/{C2}/status',{'status':'CANCELADO','texto':'duplicado'},ANA); ok(r['status']=='CANCELADO','Ana cancela')
a=[x for x in req('GET','/usuarios/disponibilidade',None,ANA)[1] if x['nome']=='Ana Técnica'][0]
ok(a['status']=='DISPONIVEL' and a['statusMensagem'] is None,'sem chamados → Ana volta a "Disponível"')

print('\n— Indicadores, busca e notificações')
i=req('GET','/chamados/indicadores',None,ANA)[1]; ok(i['notaMedia']==5 and i['abertos']==0,f'indicadores TI: {i}')
ij=req('GET','/chamados/indicadores',None,JOAO)[1]; ok(ij['abertos']==0 and ij['notaMedia']==5,'indicadores do João só contam os dele')
ok(req('GET','/chamados?fila=todos&busca=%231',None,ANA)[1]['itens'][0]['numero']==1,'busca por "#1"')
ok(req('GET','/chamados?fila=todos&busca=folha',None,ANA)[1]['total']==1,'busca por título')
req('POST','/notificacoes/ler-todas',None,ANA); ok(n(ANA)['naoLidas']==0,'marcar todas como lidas')

print('\n— Auditoria legível')
aud=req('GET','/auditoria?porPagina=100',None,ADM)[1]['itens']
for x in [x['descricao'] for x in aud if x['descricao'] and 'Entrou' not in x['descricao']][:10]: print('   ',x)
ok(any(x['descricao']=='Criou a sala "Sala 3" (5º andar) no setor "RH"' for x in aud),'descrição da sala ok')
print('\nFALHAS:', len(falhas)); [print('  -',f) for f in falhas]
