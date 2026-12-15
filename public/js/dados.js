/* ---------- dados ---------- */
function aplicarBoot(b){
  ultBoot=b;eu=b.eu;USERS=b.usuarios||[];desde=b.desde||'';mesesSrv=b.meses||[];fech=b.fechamento||{fechados:[],liberacoes:[]};PEDIDOS=b.pedidos||[];carregados=new Set();
  try{modoP=!!(eu.gestor&&eu.motorista&&localStorage.getItem(MODOK)==='motorista')}catch(e){modoP=false}
  lerDesp();bkpAuto();
  meta={empresas:(b.config.empresas||[]).filter(e=>!modoP||!(eu.emps||[]).length||eu.emps.includes(e.id)),
    motoristas:USERS.filter(u=>u.motorista&&(!modoP||u.id===eu.id)).map(u=>({id:u.id,nome:u.nome,veic:u.veic,placa:u.placa,emps:u.emps||[]}))};
  docs={};(b.dias||[]).forEach(d=>{if(modoP&&d.mot!==eu.id)return;(docs[d.data]||(docs[d.data]={}))[d.mot]=comDesp(d.data,d.mot,d.dia)});
  rebuild();
}
function mesclar(L){
  const s=f=>L.reduce((a,d)=>a+(+d[f]||0),0),ent=s('ent'),bonE={};
  L.forEach(d=>(d.bonL||[]).forEach(b=>{bonE[b.e]=(bonE[b.e]||0)+(+b.v||0)}));
  return {rotas:L.flatMap(d=>d.rotas||[]),desp:L.flatMap(d=>d.desp||[]),bonL:L.flatMap(d=>d.bonL||[]),bonE,
    ent,fal:s('fal'),par:s('par'),km:s('km'),hr:Math.round(s('hr')*100)/100,bex:s('bex'),bon:s('bon'),gan:s('gan'),dep:s('dep'),
    ini:L.map(d=>d.ini).filter(Boolean).sort()[0]||'',fim:L.map(d=>d.fim).filter(Boolean).sort().slice(-1)[0]||'',
    un:ent?Math.round(L.reduce((a,d)=>a+(+d.un||0)*(+d.ent||0),0)/ent*100)/100:0};
}
// um registro por (data, motorista) no banco; para os cálculos o dia é a soma de todos os motoristas
function rebuild(){entries={};Object.keys(docs).forEach(k=>{const L=Object.values(docs[k]);if(L.length)entries[k]=L.length===1?L[0]:mesclar(L)})}
const BOOTK='entregas_ultimo_boot';
function lerCache(){try{return JSON.parse(localStorage.getItem(BOOTK)||'null')}catch(e){return null}}
async function carregar(quieto){
  try{
    let b=await api('GET','/boot');
    if(b.agora)SKEW=b.agora-Date.now();ultAtu=Date.now();
    aplicarBoot(b);
    if(await flush()){b=await api('GET','/boot');aplicarBoot(b)}
    try{localStorage.setItem(BOOTK,JSON.stringify(b))}catch(e){}
    hideGate();setSt();render();return true;
  }catch(e){
    if(e.tipo==='http'&&(e.codigo==='sem_acesso'||e.codigo==='inativo')){showGate(e.codigo,e.dados.email);return false}
    if(e.tipo==='sessao'){showGate('sessao');return false}
    if(e.tipo==='rede'){const c=lerCache();if(c){aplicarBoot(c);hideGate();setSt(true);render();aviso('Sem conexão: mostrando os últimos dados salvos neste aparelho.');return true}showGate('rede');return false}
    showGate('erro',null,errMsg(e));return false;
  }
}
function setSt(off){
  if(!eu){$('#st').textContent='carregando…';$('#hi').textContent='';$('#nm').textContent='';return}
  const p=(eu.gestor&&eu.motorista)?(modoP?'motorista':'gestor'):[eu.gestor?'gestor':'',eu.motorista?'motorista':''].filter(Boolean).join(' + ');
  const n=obMeus().length;
  const h=new Date().getHours();$('#hi').textContent=isG()?'Gestor':(h<12?'Bom dia':h<18?'Boa tarde':'Boa noite')+',';$('#nm').textContent=eu.nome||eu.email;{const sn=$('#snm');if(sn)sn.textContent=eu.nome||eu.email}
  const st=$('#st');st.textContent=p+(off?' · offline':'')+(n?' · '+n+' aguardando envio'+(off?'':' (toque para enviar)'):'');st.className=(off||n)?'':'vh';
  if(n&&!off){st.setAttribute('role','button');st.tabIndex=0}else{st.removeAttribute('role');st.removeAttribute('tabindex')}
}
function showGate(tipo,email,txt){
  const T={sem_acesso:['Acesso não liberado','O e-mail '+(email||'')+' ainda não está cadastrado. Peça ao gestor para incluí-lo em Configurações › Usuários e abra o app de novo.'],
    inativo:['Acesso desativado','O usuário '+(email||'')+' está desativado. Fale com o gestor.'],
    sessao:['Sessão expirada','Entre novamente para continuar. O que ainda não foi enviado fica guardado neste aparelho.'],
    rede:['Sem conexão','Não foi possível carregar os dados e não há uma cópia neste aparelho.'],
    erro:['Algo deu errado',txt||'Tente novamente.']}[tipo];
  const g=$('#gate');g.innerHTML='';
  const c=mk$('div',null,'card');c.style.cssText='max-width:420px;width:100%;text-align:center';
  const h=mk$('b',T[0]);h.style.fontSize='18px';
  const p=mk$('p',T[1],'mut');
  const b1=mk$('button',tipo==='sessao'?'Entrar novamente':'Tentar de novo','p');b1.onclick=()=>location.reload();
  c.append(h,p,b1);
  if(tipo==='sem_acesso'||tipo==='inativo'){const b2=mk$('button','Sair e entrar com outro e-mail');b2.style.marginLeft='8px';b2.onclick=sair;c.append(b2)}
  g.append(c);g.hidden=false;
}
const hideGate=()=>{$('#gate').hidden=true};
function sair(){try{localStorage.removeItem(BOOTK)}catch(e){}location.href='/cdn-cgi/access/logout'}
async function init(){setSt();await carregar();if(eu)urlRestaura()}
// o servidor refaz as contas; a versão dele (retornada) é a que vale
async function putDia(k,mot,v){
  if(!isG()&&mot===eu.id){ // despesas: só neste aparelho
    const L=(v.desp||[]).filter(d=>+d.val>0).map(d=>({cat:d.cat,val:+d.val}));
    if(L.length)DESPL[k]=L;else delete DESPL[k];
    gravDesp();v=comDesp(k,mot,v);
  }
  (docs[k]||(docs[k]={}))[mot]=v;rebuild();render();
  const env={...v,desp:[],dep:0}; // o servidor nunca recebe despesas
  const r=await enviar('PUT','/dias/'+mot+'/'+k,env);
  if(r&&r.dia&&docs[k]){docs[k][mot]=comDesp(k,mot,r.dia);rebuild();render()}
}
async function delDia(k,mot){
  if(!isG()&&mot===eu.id&&DESPL[k]){delete DESPL[k];gravDesp()}
  if(docs[k]){delete docs[k][mot];if(!Object.keys(docs[k]).length)delete docs[k]}rebuild();render();await enviar('DELETE','/dias/'+mot+'/'+k)
}
const saveEntry=(k,v)=>putDia(k,formMot,v);
const delEntry=k=>delDia(k,formMot);

/* ---------- cálculo ---------- */
function calc(list){
  const s={dias:list.length,rotas:list.reduce((a,e)=>a+nRotas(e),0),ger:0,ent:0,fal:0,par:0,km:0,hr:0,dep:0};
  list.forEach(e=>{s.ger+=+e.gan||0;s.ent+=+e.ent||0;s.fal+=+e.fal||0;s.par+=+e.par||0;s.km+=+e.km||0;s.hr+=+e.hr||0;s.dep+=+e.dep||0});
  s.liq=s.ger-s.dep; s.tot=s.ent+s.fal;
  s.suc=s.tot?s.ent/s.tot:NaN;
  s.ppp=s.ent?s.ger/s.ent:NaN; s.lpp=s.ent?s.liq/s.ent:NaN;
  s.rh=s.hr?s.liq/s.hr:NaN; s.rpar=s.par?s.liq/s.par:NaN;
  s.pph=s.hr?s.ent/s.hr:NaN; s.pd=s.dias?s.ent/s.dias:NaN;
  return s;
}
const inMonth=m=>Object.entries(entries).filter(([k])=>k.startsWith(m)).sort((a,b)=>a[0]<b[0]?1:-1);

/* ---------- UI ---------- */
let view='res', relMonth=hoje().slice(0,7), relTipo='q', relEsc='g', relWho='';
const cap=t=>String(t).replace(/^./,c=>c.toUpperCase());
const dbr=t=>t.slice(8,10)+'/'+t.slice(5,7);
const dhm=t=>{const d=new Date(t.replace(' ','T')+'Z');return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})};
// meses fora dos últimos 90 dias não vêm na abertura: são buscados quando alguém os escolhe
const precisaCarga=m=>!!desde&&m+'-01'<desde&&!carregados.has(m);
const mesCarregando=new Set(),mesErro={};
// cartões de estado enquanto o mês carrega (esqueleto) ou quando falha (erro + tentar de novo)
function estadoMes(m){
  if(mesCarregando.has(m))return `<div class="card sk" role="status" aria-busy="true" aria-label="Carregando ${esc(mname(m))}"><i></i><i></i><i></i><i></i></div>`;
  if(mesErro[m])return `<div class="card" role="alert"><b>Não foi possível carregar ${esc(mname(m))}</b><div class="mut" style="margin:4px 0 10px">${esc(mesErro[m])}</div><button type="button" class="p" data-retry="${m}">Tentar de novo</button></div>`;
  return '';
}
async function garantirMes(m){
  if(!precisaCarga(m))return false;
  carregados.add(m);mesCarregando.add(m);delete mesErro[m];
  const ult=new Date(+m.slice(0,4),+m.slice(5),0).getDate();
  try{
    const r=await api('GET',`/dias?de=${m}-01&ate=${m}-${String(ult).padStart(2,'0')}`);
    r.dias.forEach(d=>{if(modoP&&d.mot!==eu.id)return;(docs[d.data]||(docs[d.data]={}))[d.mot]=comDesp(d.data,d.mot,d.dia)});rebuild();mesCarregando.delete(m);return true;
  }catch(e){carregados.delete(m);mesCarregando.delete(m);mesErro[m]=e.tipo==='rede'?'Sem conexão. Verifique a internet e tente de novo.':errMsg(e);if(['res','mot','emp'].includes(view))render();return false}
}
// mês fechado: o motorista só edita o que o gestor liberou (o servidor também confere)
function travado(k,mot){
  if(isG())return false;
  const fe=fech.fechados.includes(k.slice(0,7));
  if(!fe&&k>=hoje())return false;
  return !(fech.liberacoes||[]).some(l=>(l.mot==='*'||l.mot===mot)&&k>=l.ini&&k<=l.fim&&new Date(l.expira.replace(' ','T')+'Z')>new Date());
}
// motorista: pedido de liberação de dia retroativo / de mês fechado
const pedAberto=k=>PEDIDOS.find(p=>eu&&p.mot===eu.id&&p.data===k&&p.status==='aberto');
const pedRecusado=k=>PEDIDOS.find(p=>eu&&p.mot===eu.id&&p.data===k&&p.status==='recusado');
let plData='';
function pedirLib(k){
  if(pedAberto(k)){aviso('Você já pediu a liberação de '+dbr(k)+'. Aguarde o gestor.');return}
  plData=k;$('#pl-txt').textContent=msgTrava(k).replace(' Peça ao gestor para liberar',' Envie um pedido ao gestor para liberar')+' (dia '+dbr(k)+')';
  $('#pl-motivo').value='';$('#pl-motivo').removeAttribute('aria-invalid');$('#pl-msg').textContent='';$('#dlg-pl').showModal();$('#pl-motivo').focus();
}
// dia bloqueado para o motorista: oferece o pedido; o gestor só vê o aviso
const bloqueioAcao=k=>{if(isG()||!eu.motorista){aviso(msgTrava(k));return}pedirLib(k)};
$('#pl-x').onclick=$('#pl-cancel').onclick=()=>$('#dlg-pl').close();
$('#pl-ok').onclick=async()=>{
  const mv=$('#pl-motivo');mv.value=mv.value.trim();$('#pl-msg').textContent='';
  if(mv.value.length<3){$('#pl-msg').textContent='Informe o motivo do pedido.';mv.setAttribute('aria-invalid','true');mv.focus();return}
  mv.removeAttribute('aria-invalid');const b=$('#pl-ok');b.disabled=true;
  try{await api('POST','/pedidos',{data:plData,motivo:$('#pl-motivo').value.trim()});PEDIDOS.push({id:'novo'+Date.now(),mot:eu.id,data:plData,status:'aberto',motivo:$('#pl-motivo').value.trim()});$('#dlg-pl').close();aviso('Pedido enviado ao gestor.');if(view==='dias')renderDias();chkTrava&&chkTrava()}
  catch(e){$('#pl-msg').textContent=errMsg(e)}finally{b.disabled=false}
};
const msgTrava=k=>k.slice(0,7)&&fech.fechados.includes(k.slice(0,7))?'Mês fechado. Peça ao gestor para liberar a edição deste dia.':'Lançamento retroativo. Peça ao gestor para liberar este dia.';
function bannerMes(){
  if(!fech.fechados.includes(month))return '';
  const st='style="margin-bottom:8px"';
  if(isG())return `<div class="mut" ${st}>${ic('lock','sm')} Mês fechado para os motoristas. Você pode editar normalmente.</div>`;
  const L=(fech.liberacoes||[]).filter(l=>l.ini.slice(0,7)<=month&&l.fim.slice(0,7)>=month);
  return L.length?`<div class="mut" ${st}>${ic('lock','sm')} Mês fechado. Edição liberada pelo gestor: ${L.map(l=>l.ini===l.fim?dbr(l.ini):dbr(l.ini)+' a '+dbr(l.fim)).join(', ')}.</div>`
    :`<div class="mut" ${st}>${ic('lock','sm')} Mês fechado. Para corrigir um dia, peça ao gestor para liberar a edição.</div>`;
}
function months(){
  const set=new Set([month,hoje().slice(0,7),...mesesSrv]);
  Object.keys(entries).forEach(k=>set.add(k.slice(0,7)));
  return [...set].sort().reverse();
}
const mname=m=>{const[y,mm]=m.split('-');return new Date(y,mm-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'})};
function kpi(l,v,s,cls=''){return `<div class="card kpi"><div class="l">${l}</div><div class="v ${cls}">${v}</div><div class="s">${s||''}</div></div>`}


{const st=document.getElementById('st'),go=()=>{if(st.getAttribute('role')==='button')flush().then(()=>carregar(true))};st.addEventListener('click',go);st.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}})}
