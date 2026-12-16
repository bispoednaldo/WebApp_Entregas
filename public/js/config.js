/* ---------- configurações ---------- */
let edraft=[], mdraft=[];
const cfgS={ct:'emp',eid:null,uid:null,st:'met',vt:'pct',bt:'exp'};
const cmsg=t=>document.querySelectorAll('.cmsg').forEach(x=>x.textContent=t);
const cloneEmp=e=>({...e,regras:(e.regras||[]).map(r=>({...r}))});
const empTitulo=(em,i)=>(em.nome||'').trim()||('Empresa '+(i+1));
const motTitulo=(m,i)=>(m.nome||'').trim()||('Motorista '+(i+1));
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const empAtual=()=>edraft.find(e=>e.id===cfgS.eid);
const mk$=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!=null)x.textContent=txt;if(cls)x.className=cls;return x};
function numFld(lab,em,key,ph,step){
  const w=document.createElement('div');const l=mk$('label',lab);
  const n=document.createElement('input');n.placeholder=ph||'';moeda(n,em[key],v=>{em[key]=Math.max(0,v)});
  w.append(l,n);return w;
}
function drawRegras(box,arr){
  box.innerHTML='';
  arr.forEach((r,i)=>{
    const d=document.createElement('div');d.className='f2';d.style.cssText='grid-template-columns:1fr 1fr;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--bd)';
    const sel=(opts,val,cb)=>{const s=document.createElement('select');opts.forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.append(o)});s.value=val;s.onchange=()=>cb(s.value);return s};
    const inp=(val,cb,ph)=>{const n=document.createElement('input');n.type='number';n.step='0.01';n.inputMode='decimal';n.value=val;n.placeholder=ph;n.oninput=()=>cb(n.value);return n};
    const w=(lab,el)=>{const x=document.createElement('div');x.append(mk$('label',lab),el);return x};
    d.append(
      w('Dia',sel([[-1,'Todos os dias'],...DIAS.map((t,j)=>[j,t])],r.dia,v=>r.dia=+v)),
      w('A partir de (pacotes)',inp(r.min,v=>r.min=+v,'70')),
      w('Tipo',sel([['fixo','Valor fixo (R$)'],['todos','R$ em todos os pacotes'],['pkg','R$ só nos pacotes acima do mínimo']],r.tipo,v=>r.tipo=v)),
      w('Valor (R$)',(()=>{const n=document.createElement('input');n.placeholder='0,00';return moeda(n,r.val,v=>{r.val=v})})()));
    const wm=w('Tipo de bonificação',sel([['acum','Acumulativa: soma com as outras'],['cond','Condicional: vale a de maior faixa atingida']],r.modo==='cond'?'cond':'acum',v=>r.modo=v));wm.style.gridColumn='1/-1';d.append(wm);
    const wn=w('Nome da bonificação / campanha',(()=>{const n=document.createElement('input');n.type='text';n.maxLength=40;n.placeholder='Ex.: Campanha de Natal';n.value=r.nome||'';n.oninput=()=>{r.nome=n.value};return n})());wn.style.gridColumn='1/-1';d.insertBefore(wn,d.firstChild);
    if(r.temVal==null)r.temVal=!!(r.ini||r.fim);
    const wv=w('Validade',sel([['nao','Sem validade: recorrente e automática'],['sim','Com período (início e fim)']],r.temVal?'sim':'nao',v=>{r.temVal=v==='sim';if(!r.temVal){r.ini='';r.fim=''}drawRegras(box,arr)}));wv.style.gridColumn='1/-1';d.append(wv);
    if(r.temVal){
      const dt=(val,cb)=>{const n=document.createElement('input');n.type='date';n.value=val||'';n.oninput=()=>cb(n.value);return n};
      d.append(w('Início',dt(r.ini,v=>r.ini=v)),w('Fim',dt(r.fim,v=>r.fim=v)));
    }
    const rm=mk$('button','Remover regra','g neg');rm.type='button';rm.onclick=()=>{arr.splice(i,1);drawRegras(box,arr)};
    d.append(rm);box.append(d);
  });
  if(!arr.length)box.append(mk$('div','Nenhuma regra de bônus.','mut'));
}
function resumoEmp(em){
  const p=[];
  if(+em.un)p.push(brl(+em.un)+'/pacote');
  if(+em.fx)p.push(brl(+em.fx)+' fixo/rota');
  const rg=(em.regras||[]).filter(r=>+r.val);if(rg.length)p.push('Bonificações: '+rg.map((r,n)=>r.nome||('Bonificação '+(n+1))).join(', '));
  if(+em.metaGanho)p.push('meta '+brl(+em.metaGanho));
  return p.length?p.join(' · '):'Ainda sem valores, metas ou bônus.';
}
const motsDaEmp=id=>motoristas().filter(m=>(m.emps||[]).includes(id)).map((m,i)=>motTitulo(m,i));
function drawLista(){
  const box=$('#l-emp');box.innerHTML='';
  edraft.forEach((em,i)=>{
    const c=mk$('div',null,'card');c.style.cssText='padding:12px;margin-bottom:10px';
    const head=mk$('div',null,'row sp');
    const ed=mk$('button','Editar');ed.type='button';ed.onclick=()=>{cfgS.eid=em.id;showCfg()};
    head.append(mk$('b',empTitulo(em,i)),ed);
    const ms=motsDaEmp(em.id);
    const l2=mk$('div',ms.length?'Motoristas: '+ms.join(', '):'Nenhum motorista associado. Associe na aba Usuários.','mut');l2.style.marginTop='6px';if(!ms.length)l2.classList.add('neg');
    const l1=mk$('div',resumoEmp(em),'mut');l1.style.marginTop='4px';
    c.append(head,l1,l2);box.append(c);
  });
}
function drawEdit(){
  const em=empAtual();if(!em){cfgS.eid=null;return}
  const i=edraft.indexOf(em);
  $('#e_nome').value=em.nome||'';
  $('#edel').style.display='';
  const ms=motsDaEmp(em.id);
  $('#e_mots').textContent=ms.length?'Motoristas: '+ms.join(', '):'Nenhum motorista associado. Associe na aba Usuários.';
  $('#e_mots').classList.toggle('neg',!ms.length);
  const {st,vt}=cfgS;
  if(st==='met'){const box=$('#l-met');box.innerHTML='';const g=mk$('div',null,'f2');g.style.marginBottom='0';g.style.gridTemplateColumns='1fr';
    g.append(numFld('Meta de ganhos / mês (R$, bruto)',em,'metaGanho','0,00'),numFld('Meta de taxa de sucesso (%)',em,'metaSuc','98,00'));box.append(g)}
  else if(st==='bon'){
    const box=$('#l-bon');box.innerHTML='';
    if(!Array.isArray(em.regras))em.regras=[];
    const sm=mk$('div','"Valor fixo" paga uma vez. "Em todos os pacotes": ao atingir o mínimo, cada pacote do dia recebe o adicional. "Só nos pacotes acima do mínimo": paga apenas do pacote de número mínimo em diante.','mut');
    const rb=document.createElement('div');rb.style.marginTop='8px';drawRegras(rb,em.regras);
    const ad=mk$('button','+ Adicionar regra');ad.type='button';ad.style.marginTop='6px';
    let pend='acum';
    const ask=mk$('div',null,'card');ask.hidden=true;ask.style.cssText='padding:12px;margin-top:8px;background:var(--bg)';
    ask.append(mk$('b','Esta bonificação é acumulativa ou condicional?'));
    const opt=(modo,tit,desc)=>{const b=document.createElement('button');b.type='button';b.dataset.modo=modo;b.style.cssText='display:block;width:100%;text-align:left;margin-top:8px';
      const t=mk$('b',tit);t.style.display='block';b.append(t,mk$('span',desc,'mut'));
      b.onclick=()=>{pend=modo;ask.hidden=true;ask2.hidden=false};return b};
    ask.append(opt('acum','Acumulativa','Soma com as outras bonificações. Ex.: valor fixo de R$ 50 no domingo, além do que as outras regras pagarem.'),
      opt('cond','Condicional','Funciona por faixas. Se mais de uma condicional for atingida no dia, vale só a de maior mínimo. Ex.: 70 pacotes ou mais = R$ 50 fixos; 120 ou mais = R$ 1,00 por pacote, e esta passa a valer no lugar da anterior.'));
    const cn=mk$('button','Cancelar','g');cn.type='button';cn.style.marginTop='6px';cn.onclick=()=>{ask.hidden=true;ad.hidden=false};ask.append(cn);
    const ask2=mk$('div',null,'card');ask2.hidden=true;ask2.style.cssText='padding:12px;margin-top:8px;background:var(--bg)';
    ask2.append(mk$('b','Esta bonificação tem validade?'));
    const opt2=(sim,tit,desc)=>{const b=document.createElement('button');b.type='button';b.dataset.val=sim?'sim':'nao';b.style.cssText='display:block;width:100%;text-align:left;margin-top:8px';
      const t=mk$('b',tit);t.style.display='block';b.append(t,mk$('span',desc,'mut'));
      b.onclick=()=>{em.regras.push({nome:'',dia:-1,min:0,tipo:'fixo',val:0,modo:pend,temVal:sim,ini:'',fim:''});drawRegras(rb,em.regras);ask2.hidden=true;ad.hidden=false};return b};
    ask2.append(opt2(true,'Sim, só num período','Informe a data de início e a de fim. Fora do período a regra não é aplicada.'),
      opt2(false,'Não, é recorrente','Vale sempre e é aplicada automaticamente, sem data para acabar.'));
    const cn2=mk$('button','Cancelar','g');cn2.type='button';cn2.style.marginTop='6px';cn2.onclick=()=>{ask2.hidden=true;ad.hidden=false};ask2.append(cn2);
    ad.onclick=()=>{ask.hidden=false;ad.hidden=true};
    box.append(sm,rb,ad,ask,ask2);
  }
  else if(vt==='pct'){const box=$('#l-pct');box.innerHTML='';box.append(numFld('Valor por pacote (R$)',em,'un','0,00'))}
  else {const box=$('#l-fix');box.innerHTML='';box.append(numFld('Valor fixo por rota (R$)',em,'fx','0,00'))}
}
let udraft=null;
function drawUsers(){
  if(cfgS.uid!=null){drawUserEdit();return}
  const box=$('#l-usr');box.innerHTML='';
  USERS.forEach(u=>{
    const c=mk$('div',null,'card');c.style.cssText='padding:12px;margin-bottom:10px';
    const head=mk$('div',null,'row sp');
    const ed=mk$('button','Editar');ed.type='button';ed.onclick=()=>{cfgS.uid=u.id;udraft={...u,emps:[...(u.emps||[])]};showCfg()};
    head.append(mk$('b',(u.nome||u.email)+(u.id===eu.id?' (você)':'')),ed);
    const perfis=[u.gestor?'Gestor':'',u.motorista?'Motorista':''].filter(Boolean).join(' + ');
    const l1=mk$('div',u.email+' · '+perfis+(u.ativo?'':' · DESATIVADO'),'mut');l1.style.marginTop='6px';if(!u.ativo)l1.classList.add('neg');
    c.append(head,l1);
    if(u.motorista){
      const nm=(u.emps||[]).map(id=>empNome(id)).join(', ');
      const l2=mk$('div',([u.veic,u.placa].filter(Boolean).join(' - ')?[u.veic,u.placa].filter(Boolean).join(' - ')+' · ':'')+'Empresas: '+(nm||'nenhuma'),'mut');l2.style.marginTop='4px';c.append(l2);
    }
    box.append(c);
  });
  if(!USERS.length)box.append(mk$('div','Nenhum usuário.','mut'));
}
function drawUserEdit(){
  const u=udraft,f=$('#u-form');f.innerHTML='';
  $('#udel').style.display=u.id?'':'none';
  const fld=(lab,key,ph,max,type)=>{const w=document.createElement('div');w.style.marginBottom='8px';const n=document.createElement('input');n.type=type||'text';n.maxLength=max;n.placeholder=ph;n.value=u[key]||'';n.oninput=()=>{u[key]=n.value};w.append(mk$('label',lab),n);return w};
  const chk=(txt,key,cb)=>{const row=mk$('label',null);row.style.cssText='display:flex;gap:8px;align-items:center;font-size:14px;color:var(--tx);margin:0 0 6px';const x=document.createElement('input');x.type='checkbox';x.style.width='auto';x.checked=!!u[key];x.onchange=()=>{u[key]=x.checked;if(cb)cb()};row.append(x,document.createTextNode(txt));return row};
  f.append(fld('E-mail de acesso','email','pessoa@exemplo.com',120,'email'),fld('Nome','nome','Nome',60));
  f.append(mk$('label','Perfil'),chk('Gestor: vê tudo, configura empresas e usuários','gestor'),chk('Motorista: lança as próprias rotas','motorista',drawUserEdit));
  if(u.motorista){
    const g=mk$('div',null,'f2');g.style.margin='8px 0';g.append(fld('Veículo','veic','Ex.: Fiorino',40),fld('Placa','placa','ABC1D23',10));f.append(g);
    f.append(mk$('label','Empresas liberadas (obrigatório)'));
    if(!(meta.empresas||[]).length){const a=mk$('div','Cadastre e salve pelo menos uma empresa na aba Empresas.','mut');a.classList.add('neg');f.append(a)}
    {
      const E=meta.empresas||[],dd=document.createElement('details');dd.className='dd';
      const sm=document.createElement('summary');sm.setAttribute('aria-label','Empresas liberadas');
      const res=()=>{const n=E.filter(e=>u.emps.includes(e.id)).map(e=>e.nome);sm.textContent=n.length?(n.length<=2?n.join(', '):n.length+' empresas selecionadas'):'Selecione as empresas'};
      dd.append(sm);const pn=document.createElement('div');pn.className='ddp';
      E.forEach(em=>{
        const row=mk$('label',null);row.className='ddr';
        const x=document.createElement('input');x.type='checkbox';x.style.width='auto';x.checked=u.emps.includes(em.id);
        x.onchange=()=>{u.emps=u.emps.filter(i=>i!==em.id);if(x.checked)u.emps.push(em.id);res()};
        row.append(x,document.createTextNode(em.nome));pn.append(row);
      });
      dd.append(pn);res();f.append(dd);
    }
  }
  f.append(chk('Usuário ativo (desmarque para bloquear o acesso)','ativo'));
}
$('#uadd').onclick=()=>{cfgS.uid='novo';udraft={id:'',email:'',nome:'',gestor:false,motorista:true,veic:'',placa:'',emps:[],ativo:true};showCfg()};
$('#uback').onclick=()=>{cfgS.uid=null;showCfg()};
$('#usave').onclick=async()=>{
  const u=udraft,body={email:String(u.email||'').trim(),nome:u.nome,gestor:!!u.gestor,motorista:!!u.motorista,veic:u.veic,placa:u.placa,emps:u.emps||[],ativo:u.ativo!==false};
  try{if(u.id)await api('PUT','/usuarios/'+u.id,body);else await api('POST','/usuarios',body);
    await carregar(true);cfgS.uid=null;showCfg();cmsg('Usuário salvo.')}
  catch(e){cmsg(errMsg(e))}
};
$('#udel').onclick=async()=>{
  try{await api('DELETE','/usuarios/'+udraft.id);await carregar(true);cfgS.uid=null;showCfg();cmsg('Usuário excluído.')}
  catch(e){cmsg(errMsg(e))}
};
function bkInfo(){
  const ks=Object.keys(entries).sort(),f=k=>k.slice(8)+'/'+k.slice(5,7)+'/'+k.slice(0,4);
  $('#bk_info').textContent=ks.length?`${plu(ks.length,'dia','dias')} ${ks.length===1?'registrado':'registrados'} nos últimos 90 dias (de ${f(ks[0])} a ${f(ks[ks.length-1])}). O arquivo de backup baixado inclui todos os dias.`:'Ainda não há registros para exportar.';
  const s=$('#bk_mot'),M=meta.motoristas||[];s.innerHTML='<option value="">Escolha o motorista…</option>'+M.map(x=>`<option value="${esc(x.id)}">${esc(motNome(x.id))}</option>`).join('');
}
/* ---------- fechamento de mês e liberações (gestor) ---------- */
function faixaC(esc,data){
  const d=new Date(data+'T12:00:00'),iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
  if(esc==='dia')return [data,data];
  if(esc==='mes')return [iso(new Date(d.getFullYear(),d.getMonth(),1)),iso(new Date(d.getFullYear(),d.getMonth()+1,0))];
  const a=new Date(d.getFullYear(),d.getMonth(),d.getDate()-((d.getDay()+6)%7));return [iso(a),iso(new Date(a.getFullYear(),a.getMonth(),a.getDate()+6))];
}
function lbHint(){const d=$('#lb_data').value;$('#lb_hint').textContent=d?(()=>{const[a,b]=faixaC($('#lb_esc').value,d);return a===b?'Libera o dia '+dbr(a)+'.':'Libera de '+dbr(a)+' a '+dbr(b)+'.'})():''}
function drawPed(){
  const box=$('#l-ped');box.innerHTML='';
  const L=(PEDIDOS||[]).filter(p=>p.status==='aberto');
  if(!L.length){box.append(mk$('div','Nenhum pedido aguardando.','mut'));return}
  L.forEach(p=>{
    const r=mk$('div',null,'row sp');r.style.cssText='padding:8px 0;border-top:1px solid var(--bd);flex-wrap:wrap';
    const t=mk$('div');t.style.minWidth='0';t.append(mk$('b',motNome(p.mot)),mk$('div','Dia '+dbr(p.data)+'/'+p.data.slice(0,4)+(p.motivo?' · '+p.motivo:''),'mut'));
    const a=mk$('div',null,'row');
    const ok=mk$('button','Liberar');ok.type='button';ok.className='p';ok.setAttribute('aria-label','Liberar o dia '+dbr(p.data)+' para '+motNome(p.mot));
    const no=mk$('button','Recusar');no.type='button';no.className='g neg';no.setAttribute('aria-label','Recusar o pedido do dia '+dbr(p.data)+' de '+motNome(p.mot));
    const agir=ac=>async()=>{ok.disabled=no.disabled=true;try{await api('POST','/pedidos/'+p.id,{acao:ac});await carregar(true);showCfg();cmsg(ac==='liberar'?'Edição liberada por 7 dias.':'Pedido recusado.')}catch(e){ok.disabled=no.disabled=false;cmsg(errMsg(e))}};
    ok.onclick=agir('liberar');no.onclick=agir('recusar');a.append(ok,no);r.append(t,a);box.append(r);
  });
}
// conferências antes de fechar o mês: o que ainda pode estar faltando ou fora do normal
function fechCheck(m){
  const out=[],ks=Object.keys(docs).filter(k=>k.startsWith(m)).sort(),h=hoje(),ultD=new Date(+m.slice(0,4),+m.slice(5),0).getDate();
  if(h.slice(0,7)===m&&+h.slice(8)<ultD)out.push({ok:false,t:'O mês ainda não terminou (hoje é dia '+(+h.slice(8))+' de '+ultD+'). Dias novos ainda podem ser lançados.'});
  if(!ks.length){out.push({ok:false,t:'Nenhum dia registrado neste mês.'});return out}
  const equipe=new Set(ks);
  USERS.filter(u=>u.motorista&&u.ativo).forEach(u=>{const t=ks.filter(k=>docs[k][u.id]);if(!t.length)return;
    const falta=[...equipe].filter(k=>!docs[k][u.id]&&k>=t[0]&&k<=t[t.length-1]);
    if(falta.length>0&&falta.length<=10)out.push({ok:false,t:motNome(u.id)+': sem registro em '+plu(falta.length,'dia','dias')+' em que outros motoristas trabalharam ('+falta.slice(0,6).map(dbr).join(', ')+(falta.length>6?'…':'')+').'})});
  const of=typeof dkOutliers==='function'?dkOutliers(inMonth(m)):{},ok=Object.keys(of).sort();
  if(ok.length)out.push({ok:false,t:'Dias com insucessos acima do normal: '+ok.map(k=>dbr(k)+' ('+of[k].fal+')').join(', ')+'. Vale conferir se estão corretos.'});
  const pa=(PEDIDOS||[]).filter(p=>p.status==='aberto').length;
  if(pa)out.push({ok:false,t:plu(pa,'pedido','pedidos')+' de liberação aguardando resposta.'});
  if(!out.length)out.push({ok:true,t:'Todos os dias conferidos: sem lacunas, sem insucessos fora do normal e sem pedidos pendentes.'});
  return out;
}
function drawFech(){
  drawPed();
  const box=$('#l-fech');box.innerHTML='';
  [...new Set([...months(),...fech.fechados])].sort().reverse().forEach(m=>{
    const f=fech.fechados.includes(m),r=mk$('div',null,'row sp');r.style.cssText='padding:8px 0;border-top:1px solid var(--bd)';
    const l=mk$('div');const sl=mk$('div',null,'mut');if(f){sl.innerHTML=ic('lock','sm')+' ';sl.append('Fechado para os motoristas')}else sl.textContent='Aberto';l.append(mk$('b',cap(mname(m))),sl);
    const b=mk$('button',f?'Reabrir':'Fechar mês');b.type='button';if(!f)b.className='p';
    const fecha=async()=>{try{await api('PUT','/fechamento/'+m,{fechado:!f});await carregar(true);showCfg();cmsg(f?'Mês reaberto.':'Mês fechado.')}catch(e){cmsg(errMsg(e))}};
    const pn=mk$('div',null,'fchk');pn.hidden=true;
    b.onclick=()=>{if(f){fecha();return}
      if(!pn.hidden){pn.hidden=true;b.textContent='Fechar mês';return}
      pn.innerHTML='';fechCheck(m).forEach(i=>{const d=mk$('div',null,'fci '+(i.ok?'ok':'warn'));d.append(mk$('span',i.ok?'Conferido':'Atenção','fcs'),mk$('span',i.t));pn.append(d)});
      const go=mk$('button','Fechar mesmo assim');go.type='button';go.className='p';go.onclick=fecha;pn.append(go);pn.hidden=false;b.textContent='Cancelar'};
    r.append(l,b);box.append(r,pn);
  });
  const sel=$('#lb_mot'),v=sel.value;
  sel.innerHTML='<option value="*">Todos os motoristas</option>'+(meta.motoristas||[]).map(x=>`<option value="${esc(x.id)}">${esc(motNome(x.id))}</option>`).join('');sel.value=v||'*';
  if(!$('#lb_data').value)$('#lb_data').value=hoje();
  lbHint();
  const L=$('#l-lib');L.innerHTML='';
  if(!(fech.liberacoes||[]).length)L.append(mk$('div','Nenhuma liberação ativa.','mut'));
  (fech.liberacoes||[]).forEach(l=>{
    const r=mk$('div',null,'row sp');r.style.cssText='padding:8px 0;border-top:1px solid var(--bd)';
    const t=mk$('div');t.append(mk$('b',l.mot==='*'?'Todos os motoristas':motNome(l.mot)),mk$('div',(l.ini===l.fim?'Dia '+dbr(l.ini):'De '+dbr(l.ini)+' a '+dbr(l.fim))+' · vale até '+dhm(l.expira),'mut'));
    const b=mk$('button','Revogar');b.type='button';b.className='g neg';
    b.onclick=async()=>{try{await api('DELETE','/liberacoes/'+l.id);await carregar(true);showCfg();cmsg('Liberação revogada.')}catch(e){cmsg(errMsg(e))}};
    r.append(t,b);L.append(r);
  });
}
['lb_esc','lb_data'].forEach(id=>{$('#'+id).addEventListener('input',lbHint);$('#'+id).addEventListener('change',lbHint)});
$('#lb_go').onclick=async()=>{
  const data=$('#lb_data').value;if(!data){cmsg('Escolha a data.');return}
  try{const r=await api('POST','/liberacoes',{mot:$('#lb_mot').value,escopo:$('#lb_esc').value,data});await carregar(true);showCfg();cmsg('Edição liberada de '+dbr(r.ini)+' a '+dbr(r.fim)+'. Vale por 7 dias.')}
  catch(e){cmsg(errMsg(e))}
};
/* ---------- histórico de edições (gestor) ---------- */
let hAntes=0;
function linhaHist(i,comAlvo){
  const d=mk$('div',null,'it');d.style.cursor='default';const a=mk$('div');
  a.append(mk$('b',i.resumo||i.acao),mk$('div',`por ${i.por_nome||'—'} · ${dhm(i.em)}`+(comAlvo&&i.acao==='dia'&&i.alvo_id?` · ${motNome(i.alvo_id)} · dia ${dbr(i.data)}`:''),'mut'));
  d.append(a);return d;
}
async function drawHist(mais){
  const box=$('#l-hist'),sel=$('#h_mot'),v=sel.value;
  sel.innerHTML='<option value="">Todos os motoristas</option>'+(meta.motoristas||[]).map(x=>`<option value="${esc(x.id)}">${esc(motNome(x.id))}</option>`).join('');sel.value=v;
  if(!mais){box.innerHTML='';hAntes=0}
  try{
    const r=await api('GET','/auditoria?limite=30'+(sel.value?'&mot='+encodeURIComponent(sel.value):'')+(hAntes?'&antes='+hAntes:''));
    r.itens.forEach(i=>box.append(linhaHist(i,true)));
    if(!r.itens.length&&!mais)box.append(mk$('div','Nenhuma alteração registrada ainda.','mut'));
    if(r.itens.length)hAntes=r.itens[r.itens.length-1].id;
    $('#h_mais').hidden=!r.mais;
  }catch(e){cmsg(errMsg(e))}
}
$('#h_mot').onchange=()=>drawHist(false);$('#h_mais').onclick=()=>drawHist(true);
function drawCfg(){
  const {ct}=cfgS;
  if(ct==='emp'){if(cfgS.eid&&empAtual())drawEdit();else{cfgS.eid=null;drawLista()}}
  else if(ct==='mot')drawUsers();
  else if(ct==='fech')drawFech();
  else if(ct==='hist')drawHist(false);
  else if(ct==='bkp')bkInfo();
}
function showCfg(){
  if(cfgS.eid&&!empAtual())cfgS.eid=null;
  const vis=(pre,ids,cur)=>ids.forEach(i=>{$('#'+pre+i).hidden=i!==cur});
  vis('cp-',['emp','mot','fech','hist','bkp'],cfgS.ct);vis('ep-',['list','edit'],cfgS.eid?'edit':'list');vis('up-',['list','edit'],cfgS.uid!=null?'edit':'list');
  vis('sp-',['met','bon','val'],cfgS.st);vis('vp-',['pct','fix'],cfgS.vt);vis('bp-',['exp','imp'],cfgS.bt);
  ['ct','st','vt','bt'].forEach(a=>document.querySelectorAll('[data-'+a+']').forEach(b=>b.classList.toggle('on',b.dataset[a]===cfgS[a])));
  cmsg('');drawCfg();
}
['ct','st','vt','bt'].forEach(a=>document.querySelectorAll('[data-'+a+']').forEach(b=>b.onclick=()=>{cfgS[a]=b.dataset[a];showCfg()}));
$('#e_nome').oninput=()=>{const em=empAtual();if(em)em.nome=$('#e_nome').value};
$('#eadd').onclick=()=>{const id=newId('e');edraft.push({id,nome:'',un:0,fx:0,metaGanho:0,metaSuc:0,regras:[]});cfgS.eid=id;cfgS.st='met';showCfg();$('#e_nome').focus()};
$('#eback').onclick=()=>{cfgS.eid=null;showCfg()};
$('#edel').onclick=()=>{const em=empAtual();if(!em)return;edraft=edraft.filter(e=>e!==em);cfgS.eid=null;showCfg()};
function openCfg(){
  edraft=(meta.empresas||[]).map(cloneEmp);cfgS.uid=null;udraft=null;
  showCfg();
}
async function aplicarCfg(){
  const empresas=edraft.map((e,i)=>({id:e.id,nome:empTitulo(e,i),un:+e.un||0,fx:+e.fx||0,metaGanho:+e.metaGanho||0,metaSuc:+e.metaSuc||0,regras:(e.regras||[]).filter(r=>+r.val).map((r,n)=>({nome:String(r.nome||'').trim().slice(0,40)||('Bonificação '+(n+1)),dia:+r.dia,min:+r.min||0,tipo:r.tipo,val:+r.val,modo:r.modo==='cond'?'cond':'acum',...(r.temVal?{ini:r.ini||'',fim:r.fim||''}:{})}))}));
  for(const e of empresas)for(const r of e.regras){if('ini' in r&&(!r.ini||!r.fim||r.fim<r.ini)){cfgS.ct='emp';cfgS.eid=e.id;cfgS.st='bon';showCfg();cmsg('Informe início e fim da validade (o fim não pode ser antes do início) na bonificação de '+e.nome+'.');return false}}
  try{await api('PUT','/config',{empresas});await carregar(true);return true}
  catch(e){cmsg(errMsg(e));return false}
}
document.querySelectorAll('.csave').forEach(b=>b.onclick=async()=>{if(await aplicarCfg()){openCfg();cmsg('Configurações salvas.')}});
$('#recalc').onclick=async()=>{
  if(!(await aplicarCfg()))return;
  try{const r=await api('POST','/recalcular');await carregar(true);cmsg(r.alterados?`Bônus recalculado em ${plu(r.alterados,'dia','dias')}.`:'Nenhum dia precisou de ajuste.')}
  catch(e){cmsg(errMsg(e))}
};
$('#csv').onclick=async()=>{
  const head='data,ganhos,entregues,insucessos,paradas,horas,'+(isG()?'':'despesas,').replace(/,$/,'');
  const body=Object.keys(entries).sort().map(k=>{const e=entries[k];return [k,e.gan,e.ent,e.fal,e.par,e.hr,...(isG()?[]:[e.dep])].join(',')});
  try{await navigator.clipboard.writeText([head,...body].join('\n'));cmsg('CSV copiado. Cole numa planilha.')}catch(e){cmsg('Não foi possível copiar.')}
};

/* ---------- navegação de mês ---------- */
$('#mes').onchange=e=>{month=e.target.value;render()};
function shift(d){const[y,m]=month.split('-').map(Number);const n=new Date(y,m-1+d,1);month=n.toISOString().slice(0,7).replace(/^(\d{4})-(\d{2}).*/,'$1-$2');
  const dt=new Date(y,m-1+d,1);month=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0');render()}
$('#prev').onclick=()=>shift(-1);$('#next').onclick=()=>shift(1);
