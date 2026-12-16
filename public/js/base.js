const $=s=>document.querySelector(s);
const ic=(n,c='')=>`<svg class="ic ${c}" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
// campos de valor/percentual: texto com vírgula, sempre exibidos com duas casas (2,50)
const parseBR=x=>{let t=String(x==null?'':x).replace(/[\sR$%]/g,'');if(!t)return 0;if(t.includes(','))t=t.replace(/\./g,'').replace(',','.');const v=parseFloat(t);return isFinite(v)?v:0};
function moeda(n,v,set){
  n.type='text';n.inputMode='decimal';n.autocomplete='off';n.removeAttribute('step');n.removeAttribute('min');n.removeAttribute('max');
  n.value=(v===''||v==null||!(+v))?'':(+v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  n.addEventListener('input',()=>set(parseBR(n.value)));
  n.addEventListener('blur',()=>{if(n.value.trim()!=='')n.value=(parseBR(n.value)).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})});
  return n;
}
const pf=n=>(+n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const plu=(n,a,p)=>(typeof num==='function'?num(n,0):String(n))+' '+(+n===1?a:p);
const pct=n=>isFinite(n)?pf(n*100)+'%':'—';
const brl=n=>(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const num=(n,d=1)=>(n||0).toLocaleString('pt-BR',{maximumFractionDigits:d});

// "hoje" é sempre o de Brasília (UTC-3), igual ao do servidor, e corrigido pela diferença entre o relógio do aparelho e o do servidor
let SKEW=0,PEDIDOS=[],ultAtu=0;
function hoje(){return new Date(Date.now()+SKEW-3*3600e3).toISOString().slice(0,10)}
let entries={}, meta={ganho:0,suc:98,empresas:[],motoristas:[]}, month=hoje().slice(0,7), tab='res';
let eu=null, docs={}, USERS=[], formMot=null, lastMot=null;
let desde='', mesesSrv=[], fech={fechados:[],liberacoes:[]}, carregados=new Set();
// usuário com os dois perfis escolhe, em Conta, se usa o app como gestor ou como motorista ("meu painel")
const MODOK='entregas_modo';let modoP=false,ultBoot=null;
const isG=()=>!!(eu&&eu.gestor&&!modoP);
/* despesas são do motorista: ficam SÓ neste aparelho (nunca vão ao servidor nem ao gestor) */
const DK='entregas_desp_';let DESPL={};
const dkey=()=>DK+(eu&&eu.id);
const BKD=()=>'entregas_bkp_desp_'+(eu&&eu.id);
const ultBkpDesp=()=>{try{return localStorage.getItem(BKD())||''}catch(e){return ''}};
// backup automático semanal: se há despesas lançadas e a última cópia automática tem 7 dias ou mais, guarda uma nova cópia
// (mantém as 4 últimas). As cópias ficam só neste aparelho, como as próprias despesas: nada vai ao servidor nem ao gestor.
const BKA=()=>'entregas_bkpauto_desp_'+(eu&&eu.id);
function bkpAutoLer(){try{const a=JSON.parse(localStorage.getItem(BKA())||'[]');return Array.isArray(a)?a:[]}catch(e){return []}}
function bkpAuto(){
  try{
    if(!eu||!eu.motorista||isG()||!Object.keys(DESPL).length)return false;
    const L=bkpAutoLer(),u=L.length?L[L.length-1].d:'';
    if(u&&(new Date(hoje()+'T12:00:00')-new Date(u+'T12:00:00'))/864e5<7)return false;
    L.push({d:hoje(),x:JSON.parse(JSON.stringify(DESPL))});
    localStorage.setItem(BKA(),JSON.stringify(L.slice(-4)));return true;
  }catch(e){return false}   // sem espaço/armazenamento indisponível: não atrapalha o app
}
function lerDesp(){try{DESPL=JSON.parse(localStorage.getItem(dkey())||'{}')||{}}catch(e){DESPL={}}}
function gravDesp(){try{localStorage.setItem(dkey(),JSON.stringify(DESPL))}catch(e){aviso('Não foi possível guardar as despesas neste aparelho.')}}
const despDoDia=k=>{const L=DESPL[k]||[];return {desp:L.map(d=>({cat:d.cat,val:+d.val,mot:eu.id})),dep:L.reduce((a,d)=>a+(+d.val||0),0)}};
// só os dias do próprio motorista recebem as despesas guardadas; o gestor nunca as vê
const comDesp=(k,mot,d)=>(d&&eu&&mot===eu.id&&!isG())?{...d,...despDoDia(k)}:d;

/* ---------- API (Cloudflare Pages Functions + D1; login pelo Zero Trust Access) ---------- */
class ApiErr extends Error{constructor(tipo,codigo,dados){super(codigo||tipo);this.tipo=tipo;this.codigo=codigo;this.dados=dados||{}}}
async function api(method,path,body){
  let r;
  try{r=await fetch('/api'+path,{method,headers:{'x-app':'1','content-type':'application/json'},body:body==null?undefined:JSON.stringify(body),credentials:'same-origin',redirect:'manual',cache:'no-store'})}
  catch(e){throw new ApiErr('rede')}
  if(r.type==='opaqueredirect'||r.status===401)throw new ApiErr('sessao');
  if(r.status===429)throw new ApiErr('rede'); // limite de envios: o item fica na fila e sai no próximo envio
  const ct=(r.headers&&r.headers.get('content-type'))||'';
  if(!ct.includes('json'))throw new ApiErr(r.ok?'sessao':'rede'); // página de login do Access no lugar do JSON
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new ApiErr('http',j.erro||('http_'+r.status),j);
  return j;
}
const MSG={email_invalido:'E-mail inválido.',sem_perfil:'Marque pelo menos um perfil: gestor ou motorista.',motorista_sem_empresa:'Associe pelo menos uma empresa ao motorista.',
  email_ja_cadastrado:'Já existe um usuário com esse e-mail.',nao_remover_proprio_gestor:'Você não pode tirar o seu próprio perfil de gestor, nem desativar ou excluir a si mesmo.',
  ultimo_gestor:'É preciso manter pelo menos um gestor ativo.',tem_registros:'Este usuário já tem registros lançados. Desative-o em vez de excluir.',
  empresa_nao_liberada:'Esta empresa não está liberada para o motorista.',empresa_invalida:'Empresa inexistente. Atualize a página.',so_gestor:'Apenas gestores podem fazer isso.',
  so_proprios_dados:'Você só pode alterar os seus próprios registros.',sem_rotas:'Inclua ao menos uma rota.',backup_invalido:'Backup inválido.',motorista_inexistente:'Motorista não encontrado.',
  motivo_obrigatorio:'Informe o motivo do pedido.',mes_fechado:'Este mês está fechado. Peça ao gestor para liberar a edição.',retroativo:'Lançamento retroativo: peça ao gestor para liberar este dia.',periodo_invalido:'Período inválido.',mes_invalido:'Mês inválido.',escopo_invalido:'Escolha dia, semana ou mês.',data_invalida:'Data inválida.',
  csrf:'Requisição recusada. Atualize a página.',grande:'Arquivo grande demais.'};
const errMsg=e=>e.tipo==='rede'?'Sem conexão. A alteração fica pendente e é enviada quando a conexão voltar.':e.tipo==='sessao'?'Sua sessão expirou. Recarregue a página para entrar de novo.':(MSG[e.codigo]||'Não foi possível concluir ('+(e.codigo||'erro')+').');
let toastT;
// anuncia mudanças de tela/mês para leitores de tela
function anunciar(t){const l=document.getElementById('live');if(!l)return;l.textContent='';setTimeout(()=>{l.textContent=t},30)}
function aviso(t){const x=$('#toast');x.textContent=t;x.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>x.hidden=true,6000)}
// aviso com uma ação (ex.: Desfazer); a ação vale enquanto o aviso está na tela
function avisoAcao(t,rotulo,fn,ms=9000){
  const x=$('#toast');x.textContent='';const s=document.createElement('span');s.textContent=t;
  const bt=document.createElement('button');bt.type='button';bt.className='ta';bt.textContent=rotulo;
  bt.onclick=()=>{clearTimeout(toastT);x.hidden=true;fn()};
  x.append(s,bt);x.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>x.hidden=true,ms);
}

/* envios pendentes (sem conexão ou sessão vencida) ficam guardados neste aparelho */
const OBK='entregas_pendentes';
const obAll=()=>{try{return JSON.parse(localStorage.getItem(OBK)||'[]')}catch(e){return[]}};
const obSave=l=>{try{localStorage.setItem(OBK,JSON.stringify(l))}catch(e){}};
const obMeus=()=>obAll().filter(x=>eu&&x.u===eu.id);
let flushing=false;
async function flush(){
  if(flushing||!eu)return 0;flushing=true;let n=0;
  try{
    for(;;){
      const l=obAll(),i=l.findIndex(x=>x.u===eu.id);if(i<0)break;
      try{await api(l[i].method,l[i].path,l[i].body);l.splice(i,1);obSave(l);n++}
      catch(e){
        if(e.tipo==='rede'||e.tipo==='sessao')break;
        l.splice(i,1);obSave(l);aviso('Um envio pendente foi recusado: '+errMsg(e));
      }
    }
  }finally{flushing=false;setSt()}
  return n;
}
window.addEventListener('online',async()=>{if(await flush())carregar(true)});
async function enviar(method,path,body){
  if(obMeus().length){const l=obAll();l.push({u:eu.id,method,path,body});obSave(l);await flush();return}
  try{return await api(method,path,body)}
  catch(e){
    if(e.tipo==='rede'||e.tipo==='sessao'){const l=obAll();l.push({u:eu.id,method,path,body});obSave(l);setSt();if(e.tipo==='sessao')showGate('sessao');else aviso(errMsg(e));return}
    aviso(errMsg(e));await carregar(true);
  }
}

