"""Layout por equipamento: gestor em tela larga recebe o painel desktop (menu lateral); celular/tela estreita e motorista, o layout móvel."""
import json, mimetypes, pathlib, re
from playwright.sync_api import sync_playwright
RAIZ=pathlib.Path(__file__).resolve().parent.parent;PUB=RAIZ/'public'
CSP=re.search(r'Content-Security-Policy: (.+)',(PUB/'_headers').read_text()).group(1).strip()
EMP=[{"id":"e1","nome":"J&T Mooca","un":2.5,"fx":0,"metaGanho":5000,"metaSuc":98,"regras":[]},
     {"id":"e2","nome":"Shopee Osasco","un":3,"fx":0,"metaGanho":3000,"metaSuc":96,"regras":[]},
     {"id":"e3","nome":"Loggi","un":2,"fx":0,"metaGanho":0,"metaSuc":0,"regras":[]}]
def boot(g):
    me={"id":"u1","email":"a@x.com","nome":"Ednaldo","gestor":g,"motorista":not g,"veic":"","placa":"","emps":["e1","e2","e3"],"ativo":True}
    mots=[("u2","Zeddie"),("u3","Mariana Souza"),("u4","Carlos Eduardo")]
    us=[me]+[{**me,"id":i,"gestor":False,"motorista":True,"nome":n,"email":i+"@x.com"} for i,n in mots] if g else [me]
    def dia(m,emp,n,f,un):
        return {"ent":n,"fal":f,"par":0,"km":20,"hr":6,"gan":n*un,"dep":0,"bon":0,"desp":[],"bonL":[],"bonE":{},"rotas":[{"emp":emp,"en":"x","mot":m,"mn":"Z","un":un,"ent":n,"fal":f,"km":20,"hr":6,"ini":"08:00","fim":"14:00"}]}
    dd=[("u2","e1",2.5,[("2026-12-02",120,6),("2026-12-03",125,9),("2026-12-13",200,10)]),("u3","e2",3,[("2026-12-04",150,3),("2026-12-10",160,5)]),("u4","e1",2.5,[("2026-12-05",90,14),("2026-12-11",100,12)])]
    dias=[{"mot":m,"data":d,"dia":dia(m,e,n,f,un)} for m,e,un,L in dd for d,n,f in L]
    if not g: dias=[x for x in dias if x["mot"]=="u2"]; me["id"]="u2"; me["nome"]="Zeddie"; 
    return {"eu":me,"config":{"empresas":EMP},"usuarios":us,"dias":dias,"desde":"2026-09-15","meses":["2026-12"],"fechamento":{"fechados":[],"liberacoes":[]}}
def servir(r,g):
    url=r.request.url
    if '/api/' in url:
        c=boot(g) if '/api/boot' in url else {"dias":[],"itens":[],"mais":False,"ok":True}
        return r.fulfill(status=200,content_type='application/json',body=json.dumps(c))
    caminho=re.sub(r'^https?://[^/]+','',url).split('?')[0];f=PUB/(caminho.lstrip('/') or 'index.html')
    if not f.is_file(): return r.fulfill(status=404,body='')
    r.fulfill(status=200,body=f.read_bytes(),headers={'content-type':mimetypes.guess_type(f.name)[0] or 'application/octet-stream','Content-Security-Policy':CSP})

def abrir(b,g,w,h):
    ctx=b.new_context(viewport={"width":w,"height":h},service_workers="block");pg=ctx.new_page();errs=[]
    pg.on("pageerror",lambda x,e=errs:e.append(str(x)+" @ "+str(getattr(x,"stack",""))[:600]));pg.route("**/*",lambda r:servir(r,g))
    pg.add_init_script("Date.now=(()=>{const o=Date.now,t=new Date('2026-12-14T12:00:00').getTime()-o();return()=>o()+t})();")
    pg.goto("http://app.test/");pg.wait_for_selector('#st:has-text("%s")'%("gestor" if g else "motorista"),state="attached");pg.wait_for_timeout(250);return pg,errs
with sync_playwright() as p:
    b=p.chromium.launch()
    pg,e=abrir(b,True,1440,900)
    assert pg.get_attribute('html','data-layout')=='desk'
    assert pg.is_visible('#side') and not pg.is_visible('#nav') and pg.is_visible('#ptit'),'desktop: menu lateral, sem menu inferior'
    assert pg.inner_text('#ptit')=='Início'
    for v,t in (('mot','Motorista'),('emp','Empresas'),('dias','Dias'),('rel','Relatórios'),('cfg','Configurações'),('conta','Conta'),('res','Início')):
        pg.click(f'#side [data-v={v}]');pg.wait_for_timeout(150);assert pg.inner_text('#ptit')==t and pg.is_visible(f'#v-{v}'),v
        assert 'on' in (pg.get_attribute(f'#side [data-v={v}]','class') or ''),v
    # telas próprias do desktop (não é o layout de celular adaptado)
    pg.click('#side [data-v=res]');pg.wait_for_timeout(150)
    assert pg.is_visible('#dmes') and not pg.is_visible('#mpill'),'mês global na barra superior'
    # Início (layout Híbrido): menu em dois grupos, atalhos de empresa na barra, destaque + indicadores, alertas, gráfico combinado, faixa de dias, rankings
    assert pg.locator('#side .sgrp').count()==1 and pg.locator('#side .snav .sb').count()==6,'menu: Início/Dias/Relatórios + grupo Mais'
    assert pg.is_visible('#dpills') and pg.locator('#dpills [data-dx-comp]').count()==4,'atalhos de empresa na barra superior'
    assert pg.locator('#v-res .hero.dkh').count()==1 and pg.locator('#v-res .kbar .kb').count()==4,'destaque escuro + 4 indicadores'
    assert pg.locator('#v-res .dka .al').count()>=1 and pg.locator('#v-res .dka .bdg').count()==1,'Precisa de atenção em lista'
    assert pg.locator('#v-res svg.dkc').count()==1 and pg.locator('#v-res svg.dkc polyline').count()==1 and pg.locator('#v-res svg.dkc line[stroke-dasharray]').count()==1,'gráfico combinado: barras + linha de taxa + meta'
    assert pg.locator('#v-res .heat .hc').count()==31 and pg.locator('#v-res .heat .hc.on').count()==1,'faixa de dias do mês com o dia atual marcado'
    assert pg.locator('#v-res .dkrk .card').count()==2 and pg.locator('#v-res .dkrk table.dt').count()==0,'rankings de motoristas e de empresas'
    pg.locator('#v-res .evh').first.click();pg.wait_for_timeout(100);assert pg.is_visible('#v-res .evtip') and 'taxa' in pg.inner_text('#v-res .evtip'),'tooltip com ganho e taxa'
    pg.click('#v-res [data-dx-ev=sem]');pg.wait_for_timeout(150);assert pg.locator('#v-res svg.dkc .evh').count()<=6,'semanal'
    pg.click('#v-res [data-dx-ev=dia]');pg.wait_for_timeout(100)
    pg.click('#v-res [data-rk=pac]');pg.wait_for_timeout(150);assert pg.is_visible('#v-res .dkrk') and pg.locator('#v-res .dkrk [data-rk=pac].on').count()==1,'ranking por pacotes sem sair do layout desktop'
    assert pg.locator('#v-res .hy1').count()==1,'continua no layout desktop depois de clicar no ranking'
    pg.click('#dpills [data-dx-comp=e1]');pg.wait_for_timeout(200)
    assert pg.locator('#dpills [data-dx-comp=e1].on').count()==1 and pg.locator('#v-res .dka').count()==0 and pg.locator('#v-res .kbar .kb').count()==5 and pg.locator('#v-res .dkrk .card').count()==1,'filtro por empresa'
    pg.click('#dpills [data-dx-comp=""]');pg.wait_for_timeout(150)
    pg.click('#v-res [data-dx-mot]');pg.wait_for_timeout(200);assert pg.is_visible('#v-mot'),'"Ver ficha" abre o motorista'
    pg.click('#side [data-v=res]');pg.wait_for_timeout(150)
    if pg.is_enabled('#dm-prev'):
        m0=pg.input_value('#dm-sel');pg.click('#dm-prev');pg.wait_for_timeout(300);assert pg.input_value('#dm-sel')!=m0,'mês anterior'
        pg.click('#dm-next');pg.wait_for_timeout(300);assert pg.input_value('#dm-sel')==m0,'volta ao mês atual'
    pg.click('#side [data-v=mot]');pg.wait_for_timeout(150);assert pg.locator('#dpills [data-dx-sel]').count()==3 and pg.locator('#v-mot .hy1 .kbar').count()==1 and pg.locator('#v-mot .cal .cd').count()>=28 and pg.locator('#v-mot .cal .cd.ok,#v-mot .cal .cd.bad').count()>=1 and pg.locator('#v-mot .rgr').count()==3 and pg.locator('#v-mot .rgr .gd.me').count()==3 and pg.locator('#v-mot .sp2').count()==1 and pg.locator('#v-mot tbody tr.lk-row').count()>=1,'Motorista: ficha com calendário, régua de comparação (ponto vermelho) e registros do mês'
    pg.click('#dpills [data-dx-sel]:nth-child(2)');pg.wait_for_timeout(200);assert pg.locator('#dpills [data-dx-sel].on').count()==1,'troca de motorista'
    pg.click('#side [data-v=emp]');pg.wait_for_timeout(150);assert pg.locator('#dpills [data-dx-sel]').count()==3 and pg.locator('#v-emp .hy1 .kbar').count()==1 and pg.locator('#v-emp .cal .cd').count()>=28 and pg.locator('#v-emp .sp2').count()==1 and pg.locator('#v-emp tbody tr.lk-row').count()>=1,'Empresas: seletor na barra + ficha no mesmo desenho'
    pg.click('#side [data-v=dias]');pg.wait_for_timeout(150);assert pg.locator('#v-dias table.dt tbody tr').count()>=1,'Dias: tabela'
    n0=pg.locator('#v-dias table.dt tbody tr').count();pg.click('#dpills [data-dx-dmot]:nth-child(2)');pg.wait_for_timeout(150);assert pg.locator('#v-dias table.dt tbody tr').count()<n0,'Dias: filtro por motorista'
    pg.click('#side [data-v=conta]');pg.wait_for_timeout(150);assert not pg.is_visible('#dpills'),'seletores só nas telas que os usam'
    # recursos do celular também no desktop: tema, status, sair
    assert pg.is_visible('#sstat') and pg.is_visible('#ssair') and pg.locator('#sfoot [data-dx-tema]').count()==3,'rodapé do menu: status, tema e sair'
    pg.click('#sfoot [data-dx-tema=escuro]');pg.wait_for_timeout(100);assert pg.get_attribute('html','data-tema')=='escuro' and 'on' in pg.get_attribute('#sfoot [data-dx-tema=escuro]','class'),'tema escuro pelo menu lateral'
    pg.click('#sfoot [data-dx-tema=claro]');assert pg.get_attribute('html','data-tema')=='claro'
    pg.click('#sfoot [data-dx-tema=auto]');assert pg.get_attribute('html','data-tema') is None,'tema automático'
    pg.click('#side [data-v=cfg]');pg.wait_for_timeout(150);assert pg.evaluate("getComputedStyle(document.querySelector('#v-cfg>.tabs.t1')).flexDirection")=='column','Configurações: seções em lista vertical'
    pg.click('#side [data-v=rel]');pg.wait_for_timeout(150);assert pg.evaluate("getComputedStyle(document.querySelector('#v-rel>.card')).display")=='grid','Relatórios em duas colunas'
    pg.click('#side [data-v=dias]');pg.wait_for_timeout(100)
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth"),'sem rolagem horizontal'
    pg.click('#add2');pg.wait_for_selector('#dlg[open]');pg.click('#x')
    # regressão: o formulário não pode ter conteúdo sobreposto (colisão de classes CSS do desktop com as rotas)
    pg.click('#add2');pg.wait_for_selector('#dlg[open]');pg.wait_for_timeout(200)
    assert pg.evaluate("(()=>{const r=document.querySelector('#rotas .rt');return r.scrollHeight<=r.getBoundingClientRect().height+2})()"),'rota do formulário cortada no desktop'
    assert pg.evaluate("(()=>{const d=document.querySelector('#dlg');return d.scrollHeight<=d.clientHeight+2||getComputedStyle(d).overflowY==='auto'})()")
    pg.click('#x')
    # estado na URL, atalhos de teclado e análises
    pg.click('#side [data-v=mot]');pg.wait_for_timeout(200)
    h=pg.evaluate("location.hash");assert h.startswith('#v=mot'),'URL guarda a seção: '+h
    assert pg.locator('.an2 .wdl').count()>=1,'análises na ficha do motorista'
    pg.keyboard.press('2');pg.wait_for_timeout(200);assert pg.evaluate("location.hash").startswith('#v=dias'),'atalho 2 abre Dias'
    pg.keyboard.press('/');assert pg.evaluate("document.activeElement.id")=='dx-q','/ foca a busca de Dias'
    pg.reload();pg.wait_for_selector('#st:has-text("gestor")',state="attached");pg.wait_for_timeout(400)
    assert pg.evaluate("view")=='dias','recarregar restaura a seção pela URL'
    # redimensiona: estreito vira layout móvel e volta a desktop
    pg.set_viewport_size({"width":900,"height":800});pg.wait_for_timeout(150)
    assert pg.get_attribute('html','data-layout')=='mob' and pg.is_visible('#nav') and not pg.is_visible('#side'),'abaixo de 1100 px: layout móvel'
    pg.set_viewport_size({"width":1280,"height":800});pg.wait_for_timeout(150);assert pg.get_attribute('html','data-layout')=='desk'
    assert e==[],e
    pg2,e2=abrir(b,False,1440,900)
    assert pg2.get_attribute('html','data-layout')=='mob' and not pg2.is_visible('#side'),'motorista nunca recebe o painel do gestor'
    assert e2==[],e2
    pg3,e3=abrir(b,True,390,844);assert pg3.get_attribute('html','data-layout')=='mob' and pg3.is_visible('#nav') and not pg3.is_visible('#side')
    # calendário: o tooltip nunca sai do bloco do calendário; registro do dia aberto trava a rolagem da página de trás
    pg3.evaluate("setView('emp')");pg3.wait_for_timeout(400)
    for i in range(pg3.locator('.cal [data-cal]').count()):
        c=pg3.locator('.cal [data-cal]').nth(i);c.scroll_into_view_if_needed();c.click();pg3.wait_for_timeout(50)
        r=pg3.evaluate("(()=>{const t=document.querySelector('.caltip:not([hidden])'),w=t.closest('.calw').getBoundingClientRect(),a=t.getBoundingClientRect();return a.top>=w.top-1&&a.bottom<=w.bottom+1&&a.left>=w.left-1&&a.right<=w.right+1})()")
        assert r,'tooltip do calendário saiu do bloco (dia %d)'%i
    pg3.evaluate("window.scrollTo(0,300)");pg3.evaluate("openForm()");pg3.wait_for_timeout(250)
    assert pg3.evaluate("getComputedStyle(document.documentElement).overflow")=='hidden','página de trás deve ficar sem rolagem com o registro aberto'
    pg3.mouse.move(20,400);pg3.mouse.wheel(0,500);pg3.wait_for_timeout(150);assert pg3.evaluate("scrollY")==300,'página de trás não pode rolar'
    pg3.evaluate("document.querySelector('#dlg').close()");pg3.wait_for_timeout(100)
    assert pg3.evaluate("getComputedStyle(document.documentElement).overflow")!='hidden','rolagem volta ao fechar'
    b.close()
print('layout desktop/móvel OK')
