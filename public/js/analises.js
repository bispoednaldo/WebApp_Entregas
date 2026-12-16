/* Análises do painel desktop do gestor: dia da semana, quinzenas, rentabilidade por empresa, tendência de 4 semanas
   e dias com insucesso acima do normal. Só leem os dados já carregados (docs) e usam calc()/visao(). */
const DK_SEM=['seg','ter','qua','qui','sex','sáb','dom'];
const dkDow=k=>(new Date(k+'T12:00:00').getDay()+6)%7;

// por dia da semana: média de ganho por dia trabalhado e taxa
function dkSemDia(rows){
  const B=DK_SEM.map(()=>({dias:new Set(),ent:0,fal:0,ger:0}));
  rows.forEach(([k,e])=>{const b=B[dkDow(k)],c=calc([e]);b.dias.add(k);b.ent+=c.ent;b.fal+=c.fal;b.ger+=c.ger});
  return B.map((b,i)=>({n:DK_SEM[i],d:b.dias.size,mg:b.dias.size?b.ger/b.dias.size:NaN,tx:(b.ent+b.fal)?b.ent/(b.ent+b.fal):NaN}));
}
function dkSemDiaHtml(rows,metaSuc){
  const S=dkSemDia(rows),mx=Math.max(1,...S.filter(x=>x.d).map(x=>x.mg)),best=S.reduce((a,x)=>x.d&&(!a||x.mg>a.mg)?x:a,null);
  const linhas=S.map(x=>`<div class="wd${best&&x===best?' best':''}"><span class="wn">${x.n}</span><span class="wb" aria-hidden="true"><i style="width:${x.d?(x.mg/mx*100).toFixed(1):0}%"></i></span><span class="wv">${x.d?brl(x.mg):'—'}</span><span class="wt ${x.d&&metaSuc>0?(x.tx*100>=metaSuc?'tx pos':'tx neg'):''}">${x.d?pct(x.tx):''}</span><span class="wc mut">${x.d?x.d+(x.d===1?' dia':' dias'):'sem dados'}</span></div>`).join('');
  return `<section class="pn"><header class="ph"><h3>Por dia da semana</h3><span class="mut sm">Ganho médio por dia trabalhado${best?' · melhor: '+best.n:''}</span></header><div class="wdl" role="table" aria-label="Ganho médio e taxa por dia da semana">${linhas}</div></section>`;
}

// quinzenas do mês
function dkQuinzHtml(rows,m){
  const Q=[[],[]];rows.forEach(([k,e])=>Q[+k.slice(8)<=15?0:1].push([k,e]));
  const R=Q.map(L=>{const c=calc(L.map(r=>r[1])),dias=new Set(L.map(r=>r[0])).size;return {c,dias,mg:dias?c.ger/dias:NaN}});
  const dl=(a,b)=>(isNaN(a)||isNaN(b)||!b)?'—':(a>=b?'↑ ':'↓ ')+pf(Math.abs((a-b)/b*100))+'%';
  const rw=(t,f)=>`<tr><td class="l">${t}</td>${R.map(r=>`<td class="r">${f(r)}</td>`).join('')}</tr>`;
  const cl=R[1].dias&&R[0].dias?(R[1].mg>=R[0].mg?'pos':'neg'):'';
  return `<section class="pn"><header class="ph"><h3>Quinzenas de ${mname(m)}</h3></header><div class="tw"><table class="dt"><thead><tr><th class="l"></th><th class="r">1ª (dia 1 a 15)</th><th class="r">2ª (dia 16 em diante)</th></tr></thead><tbody>
    ${rw('Ganho bruto',r=>`<b>${brl(r.c.ger)}</b>`)}${rw('Pacotes entregues',r=>num(r.c.ent,0))}${rw('Taxa de sucesso',r=>r.c.ent+r.c.fal?pct(r.c.suc):'—')}${rw('Dias com registro',r=>r.dias)}${rw('Ganho por dia',r=>r.dias?brl(r.mg):'—')}
    </tbody><tfoot><tr><td class="l">2ª sobre a 1ª (ganho por dia)</td><td class="r"></td><td class="r ${cl}"><b>${dl(R[1].mg,R[0].mg)}</b></td></tr></tfoot></table></div></section>`;
}

// rentabilidade por empresa
function dkRentabHtml(rows){
  const E=empresas().map(em=>{const L=rows.map(([k,e])=>visao(e,{emp:em.id})).filter(Boolean);return L.length?{em,c:calc(L)}:null}).filter(Boolean);
  if(E.length<2)return ''; // com uma só empresa os mesmos números já estão nos indicadores do topo
  const f=v=>isNaN(v)?'—':brl(v);
  return `<section class="pn"><header class="ph"><h3>Rentabilidade por empresa</h3><span class="mut sm">O que cada empresa paga pelo tempo e pela rota</span></header><div class="tw"><table class="dt"><thead><tr><th class="l">Empresa</th><th class="r">Ganho por hora</th><th class="r">Ganho por parada</th><th class="r">Pacotes por hora</th><th class="r">Taxa</th></tr></thead><tbody>${E.map(({em,c})=>`<tr><td class="l"><b>${esc(em.nome)}</b></td><td class="r">${f(c.rh)}</td><td class="r">${f(c.rpar)}</td><td class="r">${isNaN(c.pph)?'—':num(c.pph,0)}</td><td class="r">${dkTxCell(c,+em.metaSuc||0)}</td></tr>`).join('')}</tbody></table></div></section>`;
}

// tendência: taxa de sucesso nas últimas 4 semanas (janelas de 7 dias terminando hoje, ou no fim do mês consultado)
function dkTendencia(pred,quem){
  const hk=hoje(),curMes=dkMes===hk.slice(0,7),fim=curMes?hk:dkMes+'-'+String(new Date(+dkMes.slice(0,4),+dkMes.slice(5),0).getDate()).padStart(2,'0');
  const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const f0=new Date(fim+'T12:00:00'),W=[0,1,2,3].map(i=>{const a=new Date(f0);a.setDate(a.getDate()-i*7-6);const b=new Date(f0);b.setDate(b.getDate()-i*7);return [iso(a),iso(b)]}).reverse();
  const ids=quem||[...new Set(Object.keys(docs).flatMap(k=>Object.keys(docs[k])))];
  return ids.map(id=>{
    const C=W.map(([a,b])=>{const L=[];Object.keys(docs).forEach(k=>{if(k>=a&&k<=b&&docs[k][id]){const v=visao(docs[k][id],{mot:id,...pred});if(v)L.push(v)}});return L.length?calc(L):null});
    return {id,nome:motNome(id),C};
  }).filter(r=>r.C.some(Boolean)).map(r=>({...r,W}));
}
function dkTendHtml(pred,quem,titulo){
  const T=dkTendencia(pred||{},quem);if(!T.length)return '';
  const W=T[0].W,ht=W.map(([a,b])=>`<th class="r">${dbr(a)} a ${dbr(b)}</th>`).join('');
  const lin=T.map(r=>{
    const v=r.C.map(c=>c&&c.ent+c.fal?c.suc:NaN),ok=v.filter(x=>!isNaN(x)),d=ok.length>1?(ok[ok.length-1]-ok[0])*100:NaN;
    return `<tr><td class="l"><b>${esc(r.nome)}</b></td>${v.map(x=>`<td class="r">${isNaN(x)?'—':pct(x)}</td>`).join('')}<td class="r ${isNaN(d)?'':d>=0?'pos':'neg'}"><b>${isNaN(d)?'—':(d>=0?'↑ ':'↓ ')+num(Math.abs(d),2)+' pp'}</b></td></tr>`}).join('');
  return `<section class="pn"><header class="ph"><h3>${titulo||'Taxa de sucesso nas últimas 4 semanas'}</h3><span class="mut sm">Janelas de 7 dias, da mais antiga para a mais recente</span></header><div class="tw"><table class="dt"><thead><tr><th class="l">${pred&&pred.mot?'Motorista':'Motorista'}</th>${ht}<th class="r">Variação</th></tr></thead><tbody>${lin}</tbody></table></div></section>`;
}

// dias com insucesso acima do normal (média + 1,5 desvio, no mínimo 3 insucessos, com pelo menos 5 dias no mês)
// calendário: dia com insucessos maiores ou iguais à média diária do mês (dias com registro), comparada já arredondada, como aparece no tooltip
function dkAcimaMedia(rows){
  const P={};rows.forEach(([k,e])=>{P[k]=(P[k]||0)+calc([e]).fal});
  const ks=Object.keys(P);if(ks.length<2)return {out:{},mu:0};
  const mu=ks.reduce((t,k)=>t+P[k],0)/ks.length,out={};
  ks.forEach(k=>{if(P[k]>0&&P[k]>=Math.round(mu))out[k]=P[k]});return {out,mu};
}
function dkOutliers(rows){
  const P={};rows.forEach(([k,e])=>{const c=calc([e]);P[k]=(P[k]||0)+c.fal});
  const ks=Object.keys(P),v=ks.map(k=>P[k]);if(ks.length<5)return {};
  const mu=v.reduce((a,b)=>a+b,0)/v.length,sd=Math.sqrt(v.reduce((a,b)=>a+(b-mu)*(b-mu),0)/v.length),out={};
  ks.forEach(k=>{if(P[k]>=3&&P[k]>mu+1.5*sd)out[k]={fal:P[k],mu}});return out;
}
