/* ===== Painel desktop do gestor: telas próprias (não é o layout de celular adaptado) =====
   Usa os mesmos dados e cálculos (calc, porMotorista, porEmpresa, equipeMot…), mas com outra estrutura:
   faixa de indicadores, gráfico largo, tabelas ordenáveis e mestre-detalhe em Motorista e Empresas. */
const isDesk=()=>document.documentElement.getAttribute('data-layout')==='desk'&&isG();
let dkMes=hoje().slice(0,7),dkDMot='';
const dkSort={mot:['ganho',-1],emp:['ganho',-1],ep:['ganho',-1],mp:['ganho',-1]};
const DKV=['res','mot','emp','dias'];
const dkTx=o=>(o.ent+o.fal)?o.ent/(o.ent+o.fal):NaN;
const dkBar=(p,cls='')=>`<div class="tb ${cls}" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,p||0)).toFixed(1)}%"></i></div>`;
const dkVal=x=>isNaN(x)?'—':brl(x);

/* ---------- barra superior: mês único para todas as telas ---------- */
function dkBarra(){
  const sel=$('#dm-sel');if(!sel)return;
  const ms=months();if(!ms.includes(dkMes))ms.push(dkMes);ms.sort().reverse();
  sel.innerHTML=ms.map(m=>`<option value="${m}"${m===dkMes?' selected':''}>${cap(mname(m))}</option>`).join('');
  const i=ms.indexOf(dkMes);$('#dm-next').disabled=i<=0||dkMes>=hoje().slice(0,7);$('#dm-prev').disabled=i>=ms.length-1;
}
function dkSetMes(m){
  dkMes=resMes=m;PF.mot.mes=PF.emp.mes=m;month=m;
  const pc=garantirMes(m);render();pc.then(ch=>{if(ch)render()});
}

/* ---------- blocos reutilizáveis ---------- */
const dkTile=(cls,l,v,s,extra='')=>`<div class="kp ${cls}"><div class="kt">${l}</div><div class="kn">${v}</div><div class="kq">${s||''}</div>${extra}</div>`;
// tabela ordenável: cols=[{k,l,al,s(o)→valor de ordenação,f(o)→html}], opts={row(o)→atributos, foot→html}
function dkTabela(id,cols,rows,opts={}){
  const [sk,sd]=dkSort[id],c=cols.find(x=>x.k===sk)||cols[0];
  const R=[...rows].sort((a,b)=>{const x=c.s(a),y=c.s(b);return(typeof x==='string'?x.localeCompare(y):((isNaN(x)?-1e18:x)-(isNaN(y)?-1e18:y)))*sd});
  const th=cols.map(x=>`<th scope="col" class="${x.al||'r'}" aria-sort="${x.k===c.k?(sd>0?'ascending':'descending'):'none'}"><button type="button" data-dx-sort="${id}:${x.k}">${x.l}${x.k===c.k?`<span class="ar">${sd>0?'↑':'↓'}</span>`:''}</button></th>`).join('');
  const tr=R.map(o=>`<tr ${opts.row?opts.row(o):''}>${cols.map(x=>`<td class="${x.al||'r'}">${x.f(o)}</td>`).join('')}</tr>`).join('');
  return `<div class="tw"><table class="dt"><thead><tr>${th}</tr></thead><tbody>${tr||`<tr><td colspan="${cols.length}" class="mut">Sem registros no período.</td></tr>`}</tbody>${opts.foot?`<tfoot>${opts.foot}</tfoot>`:''}</table></div>`;
}
// gráfico largo (SVG próprio): eixo de valores, linhas de grade, barras e área de toque com tooltip
function dkChart(rows,cur,campo,titulo,W=760,H=270){
  const ult=new Date(+cur.slice(0,4),+cur.slice(5),0).getDate(),pd=n=>cur+'-'+String(n).padStart(2,'0');
  const vDe=(a,b)=>calc(rows.filter(([k])=>k>=pd(a)&&k<=pd(b)).map(r=>r[1]))[campo];
  const V=[];
  if(evoV==='dia'){for(let n=1;n<=ult;n++)V.push({a:n,b:n,t:String(n),v:vDe(n,n)})}
  else{let a=1;for(let n=1;n<=ult;n++){const dow=(new Date(+cur.slice(0,4),+cur.slice(5)-1,n).getDay()+6)%7;if(dow===6||n===ult){V.push({a,b:n,t:a===n?String(a):a+'–'+n,v:vDe(a,n)});a=n+1}}}
  const mx0=Math.max(1,...V.map(x=>x.v)),pas=[50,100,200,250,500,1000,2000,2500,5000,10000,20000].find(p=>mx0/p<=5)||50000,mx=Math.ceil(mx0/pas)*pas;
  const L=56,T=14,B=30,ph=H-T-B,pw=W-L-8,st=pw/V.length,dia=evoV==='dia',bw=dia?Math.max(6,st-8):Math.min(54,st-24),hojeK=hoje();
  const k=n=>n>=1000?num(n/1000,1)+' mil':num(n,0);
  let g='';for(let i=0;i<=4;i++){const y=T+ph-ph*i/4;g+=`<line x1="${L}" x2="${W-8}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--bd)"/><text x="${L-8}" y="${(y+4).toFixed(1)}" text-anchor="end" font-size="13" fill="var(--mut)">${k(mx*i/4)}</text>`}
  const bars=V.map((x,i)=>{
    const h=x.v/mx*ph,cx=L+st*i+st/2,y=T+ph-h,on=hojeK>=pd(x.a)&&hojeK<=pd(x.b),fut=pd(x.a)>hojeK&&cur===hojeK.slice(0,7);
    return(!fut&&x.v>0?`<rect x="${(cx-bw/2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2,h).toFixed(1)}" rx="${dia?3:6}" fill="${on?'var(--acb)':'var(--acl)'}"/>`:'')
      +`<text x="${cx.toFixed(1)}" y="${H-8}" text-anchor="middle" font-size="13" fill="${on?'var(--tx)':'var(--mut)'}" font-weight="${on?700:500}">${x.t}</text>`
      +(!fut&&x.v>0?`<rect class="evh" data-evb="${i}" data-evt="${esc(dia?dbr(pd(x.a)):(x.a===x.b?dbr(pd(x.a)):dbr(pd(x.a))+' a '+dbr(pd(x.b))))}" data-evv="${esc(brl(x.v))}" x="${(L+st*i).toFixed(1)}" y="${T}" width="${st.toFixed(1)}" height="${ph}" fill="transparent" tabindex="0" role="button" aria-label="${esc((dia?dbr(pd(x.a)):x.t)+': '+brl(x.v))}"/>`:'');
  }).join('');
  const bt=[['dia','Diário'],['sem','Semanal']].map(([v,t])=>`<button type="button" data-dx-ev="${v}" class="${v===evoV?'on':''}" aria-pressed="${v===evoV}">${t}</button>`).join('');
  return `<section class="pn"><header class="ph"><h3>${titulo}</h3><div class="seg" role="group" aria-label="Agrupamento do gráfico">${bt}</div></header>
    <div class="evw"><svg class="dkc" role="group" aria-label="Gráfico de ${titulo.toLowerCase()}; toque numa barra para ver o valor" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}${bars}</svg><div class="evtip" role="status" hidden></div></div>
    <table class="sr"><caption>${titulo}</caption><thead><tr><th scope="col">${dia?'Dia':'Semana'}</th><th scope="col">Valor</th></tr></thead><tbody>${V.filter(x=>x.v>0).map(x=>`<tr><th scope="row">${x.t}</th><td>${brl(x.v)}</td></tr>`).join('')||'<tr><td colspan="2">Sem registros</td></tr>'}</tbody></table></section>`;
}
function dkDestaques(rows){
  if(!rows.length)return `<section class="pn"><header class="ph"><h3>Destaques do mês</h3></header><div class="mut">Sem registros no mês.</div></section>`;
  const tx=r=>r[1].ent/((r[1].ent+r[1].fal)||1),com=rows.filter(r=>r[1].ent+r[1].fal>0);
  const mt=com.reduce((a,r)=>tx(r)>tx(a)?r:a,com[0]||rows[0]),vol=rows.reduce((a,r)=>r[1].ent>a[1].ent?r:a),mi=rows.reduce((a,r)=>r[1].fal<a[1].fal?r:a);
  const it=(c,i,l,r,v)=>`<div class="dst ${c}"><span class="ico">${ic(i)}</span><div class="tx"><div style="font-weight:600">${l}</div><div class="mut">${dbr(r[0])}</div></div><b class="vv">${v}</b></div>`;
  return `<section class="pn"><header class="ph"><h3>Destaques do mês</h3></header>${it('g','check','Maior taxa de sucesso em um dia',mt,pct(tx(mt)))}${it('b','box','Maior volume entregue em um dia',vol,num(vol[1].ent,0)+' pacotes')}${it('a','alert','Menor volume de insucesso em um dia',mi,num(mi[1].fal,0)+' insucessos')}</section>`;
}
// indicadores do período (mesmos números do celular)
function dkTiles(s,metaSuc,max){
  const sucCls=isNaN(s.suc)||!(metaSuc>0)?'':(s.suc*100>=metaSuc?'pos':'neg');
  return [dkTile('','Pacotes entregues',num(s.ent,0),`${num(s.pd,1)}/dia · ${num(s.fal,0)} insucessos`)
    ,dkTile(sucCls,'Taxa de sucesso',pct(s.suc),`meta ${metaSuc>0?pf(metaSuc)+'%':'—'}`)
    ,dkTile('','Ganho por hora',dkVal(s.rh),isNaN(s.pph)?'':`${num(s.pph,1)} pacotes/h`)
    ,dkTile('','Ganho por pacote',dkVal(s.ppp),s.par?`${brl(s.ger/s.par)} por parada`:'bruto')
    ,dkTile('','Horas trabalhadas',fmtH(s.hr),s.dias?`${fmtH(s.hr/s.dias)} por dia`:'')].slice(0,max||9).join('');
}

/* ---------- Visão geral (layout Híbrido) ---------- */
// empresa selecionada nos atalhos da barra superior (mesma regra do celular)
function dkComp(){
  if(resEmp&&!((meta.empresas||[]).some(x=>x.id===resEmp)&&atalhosIds().includes(resEmp)))resEmp='';
  return resEmp;
}
function dkPills(comp){
  const box=$('#dpills');if(!box)return;const E=meta.empresas||[];
  if(view!=='res'||E.length<2){box.hidden=true;box.innerHTML='';return}
  const ids=atalhosIds(),b=(id,t,on)=>`<button type="button" class="dkp${on?' on':''}" data-dx-comp="${esc(id)}" aria-pressed="${on}">${esc(t)}</button>`;
  box.innerHTML=b('','Geral',!comp)+E.filter(x=>ids.includes(x.id)).map(x=>b(x.id,x.nome||'Empresa',x.id===comp)).join('')+`<button type="button" class="dkp ed" id="at-edit" aria-label="Escolher as empresas do acesso rápido">${ic('sliders')}</button>`;
  box.hidden=false;
}
// "Precisa de atenção" no estilo de lista com ponto colorido e ação à direita
function dkAvisos(list){
  const L=avisosItens(list),N=4;
  const row=(x,i)=>`<div class="al"${i>=N?' data-dx-x hidden':''}><i class="dot ${x.tone==='warn'?'amb':x.tone}" aria-hidden="true"></i><div class="alt"><div class="a1">${x.t}</div><div class="a2">${x.d||''}</div></div>${x.a?`<button type="button" class="alk" ${x.ak||''}>${x.a}</button>`:''}</div>`;
  if(!L.length)return `<section class="pn dka"><header class="ph"><h3>Precisa de atenção</h3><span class="bdg ok">0</span></header><div class="al"><i class="dot ok" aria-hidden="true"></i><div class="alt"><div class="a1">Tudo em dia</div><div class="a2">Nenhum aviso no momento.</div></div></div></section>`;
  return `<section class="pn dka" role="status"><header class="ph"><h3>Precisa de atenção</h3><span class="bdg">${L.length}</span></header>${L.map(row).join('')}${L.length>N?`<button type="button" class="alk all" data-dx-all aria-expanded="false">Ver todos (${L.length})</button>`:''}</section>`;
}
// ganho por dia/semana em barras + taxa de sucesso em linha (eixo à direita) + meta tracejada
function dkEvo(rows,cur,metaSuc,W=680,H=330){
  const ult=new Date(+cur.slice(0,4),+cur.slice(5),0).getDate(),pd=n=>cur+'-'+String(n).padStart(2,'0'),hojeK=hoje(),curMes=cur===hojeK.slice(0,7),dia=evoV==='dia';
  const bk=(a,b)=>calc(rows.filter(([k])=>k>=pd(a)&&k<=pd(b)).map(r=>r[1]));
  const V=[],add=(a,b,t)=>{const c=bk(a,b),n=c.ent+c.fal;V.push({a,b,t,v:c.ger,ent:c.ent,tx:n?c.ent/n:NaN})};
  if(dia){for(let n=1;n<=ult;n++)add(n,n,String(n))}
  else{let a=1;for(let n=1;n<=ult;n++){const dow=(new Date(+cur.slice(0,4),+cur.slice(5)-1,n).getDay()+6)%7;if(dow===6||n===ult){add(a,n,a===n?String(a):a+'–'+n);a=n+1}}}
  const mx0=Math.max(1,...V.map(x=>x.v)),pas=[50,100,200,250,500,1000,2000,2500,5000,10000,20000].find(p=>mx0/p<=4)||50000,mx=Math.ceil(mx0/pas)*pas;
  const tv=V.map(x=>x.tx*100).filter(x=>!isNaN(x));if(metaSuc>0)tv.push(metaSuc);
  const need=100-(tv.length?Math.min(...tv):80),R0=[20,40,60,80,100].find(r=>r>=need+2)||100,lo=100-R0;
  const L=54,Rr=50,T=16,B=30,ph=H-T-B,pw=W-L-Rr,st=pw/V.length,ym=t=>T+ph-(t-lo)/R0*ph;
  const k=n=>n>=1000?num(n/1000,1)+' mil':num(n,0);
  let g='';for(let i=0;i<=4;i++){const y=T+ph-ph*i/4;g+=`<line x1="${L}" x2="${W-Rr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--bd)"/><text x="${L-10}" y="${(y+4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--mut)">${k(mx*i/4)}</text><text x="${W-Rr+10}" y="${(y+4).toFixed(1)}" font-size="12" fill="var(--mut)">${num(lo+R0*i/4,0)}%</text>`}
  const fut=x=>curMes&&pd(x.a)>hojeK,pts=[];
  const bars=V.map((x,i)=>{
    const h=x.v/mx*ph,cx=L+st*i+st/2,y=T+ph-h,on=hojeK>=pd(x.a)&&hojeK<=pd(x.b),bw=dia?Math.max(5,st-8):Math.min(54,st-24),f=fut(x),has=!f&&(x.v>0||!isNaN(x.tx));
    if(!f&&!isNaN(x.tx))pts.push({x:cx,y:ym(x.tx*100),tx:x.tx});
    const tl=dia?(x.a===1||x.a%2===1||x.a===ult):true;
    return(!f&&x.v>0?`<rect x="${(cx-bw/2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2,h).toFixed(1)}" rx="${dia?3:6}" fill="${on?'var(--acb)':'var(--acl)'}"/>`:'')
      +(tl?`<text x="${cx.toFixed(1)}" y="${H-9}" text-anchor="middle" font-size="12" fill="${on?'var(--tx)':'var(--mut)'}" font-weight="${on?700:500}">${x.t}</text>`:'')
      +(has?`<rect class="evh" data-evb="${i}" data-evt="${esc(dia?dbr(pd(x.a)):(x.a===x.b?dbr(pd(x.a)):dbr(pd(x.a))+' a '+dbr(pd(x.b))))}" data-evv="${esc(brl(x.v)+(isNaN(x.tx)?'':' · taxa '+pct(x.tx)))}" x="${(L+st*i).toFixed(1)}" y="${T}" width="${st.toFixed(1)}" height="${ph}" fill="transparent" tabindex="0" role="button" aria-label="${esc((dia?dbr(pd(x.a)):x.t)+': '+brl(x.v)+(isNaN(x.tx)?'':', taxa '+pct(x.tx)))}"/>`:'');
  }).join('');
  const ok=t=>metaSuc>0?(t*100>=metaSuc?'var(--ok)':'var(--bad)'):'var(--tx)';
  const mt=metaSuc>0&&metaSuc>=lo?`<line x1="${L}" x2="${W-Rr}" y1="${ym(metaSuc).toFixed(1)}" y2="${ym(metaSuc).toFixed(1)}" stroke="var(--tx)" stroke-dasharray="5 5" stroke-width="1.4"/><text x="${W-Rr-4}" y="${(ym(metaSuc)-6).toFixed(1)}" text-anchor="end" font-size="12" font-weight="600" fill="var(--tx)">meta ${pf(metaSuc)}%</text>`:'';
  const ln=pts.length>1?`<polyline points="${pts.map(q=>q.x.toFixed(1)+','+q.y.toFixed(1)).join(' ')}" fill="none" stroke="var(--tx)" stroke-width="2.2" stroke-linejoin="round"/>`:'';
  const dots=pts.map(q=>`<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${dia?4:5}" fill="var(--card)" stroke="${ok(q.tx)}" stroke-width="2.4" pointer-events="none"/>`).join('');
  const bt=[['dia','Diário'],['sem','Semanal']].map(([v,t])=>`<button type="button" data-dx-ev="${v}" class="${v===evoV?'on':''}" aria-pressed="${v===evoV}">${t}</button>`).join('');
  const tit='Ganho por dia e taxa de sucesso';
  return `<section class="pn evo"><header class="ph"><h3>${tit}</h3><div class="evc"><div class="lgd"><span><i class="sw b"></i>Ganho (R$)</span><span><i class="sw l"></i>Taxa (%)</span></div><div class="seg" role="group" aria-label="Agrupamento do gráfico">${bt}</div></div></header>
    <div class="evw"><svg class="dkc" role="group" aria-label="${tit}${metaSuc>0?'; meta '+pf(metaSuc)+'%':''}; toque numa barra para ver os valores" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}${bars}${mt}${ln}${dots}</svg><div class="evtip" role="status" hidden></div></div>
    <table class="sr"><caption>${tit}</caption><thead><tr><th scope="col">${dia?'Dia':'Semana'}</th><th scope="col">Ganho</th><th scope="col">Taxa de sucesso</th></tr></thead><tbody>${V.filter(x=>x.v>0).map(x=>`<tr><th scope="row">${x.t}</th><td>${brl(x.v)}</td><td>${pct(x.tx)}</td></tr>`).join('')||'<tr><td colspan="3">Sem registros</td></tr>'}</tbody></table>
    ${dkHeat(rows,cur)}</section>`;
}
// faixa do mês: um quadrado por dia, mais escuro quanto mais pacotes entregues
function dkHeat(rows,cur){
  const ult=new Date(+cur.slice(0,4),+cur.slice(5),0).getDate(),pd=n=>cur+'-'+String(n).padStart(2,'0'),hk=hoje(),curMes=cur===hk.slice(0,7);
  const vol=[];for(let n=1;n<=ult;n++)vol.push(calc(rows.filter(([k])=>k===pd(n)).map(r=>r[1])).ent);
  const mx=Math.max(1,...vol);
  const c=vol.map((v,i)=>{const n=i+1,fut=curMes&&pd(n)>hk,on=curMes&&pd(n)===hk,t=v/mx;
    const cls=fut?'fut':v>0?'':'z',st=(!fut&&v>0)?` style="background:color-mix(in srgb,var(--acb) ${Math.round(14+86*t)}%,var(--card));color:${t>.55?'#fff':'var(--tx)'}"`:'';
    return `<div class="hc ${cls}${on?' on':''}"${st} title="${dbr(pd(n))}: ${v>0?num(v,0)+' pacotes':fut?'ainda sem registro':'sem registro'}">${n}</div>`}).join('');
  return `<div class="heat" role="img" aria-label="Pacotes entregues por dia do mês">${c}</div><div class="hft"><span>Pacotes entregues por dia · quanto mais escuro, mais volume · cinza = sem registro</span>${curMes?`<span>Hoje: dia ${+hk.slice(8)}</span>`:''}</div>`;
}
function dkKb(cls,l,v,s){return `<div class="kb ${cls||''}"><div class="kt">${l}</div><div class="kn">${v}</div><div class="kq">${s||''}</div></div>`}
function dkRes(box,m,comp){
  const E=empresas(),em=comp?E.find(x=>x.id===comp):null;
  let rows=inMonth(m);if(comp)rows=rows.map(([k,e])=>[k,visao(e,{emp:comp})]).filter(r=>r[1]);
  const list=rows.map(r=>r[1]),s=calc(list),pe=porEmpresa(list,true);
  const metaSuc=comp?(+em.metaSuc||0):metaSucPond(pe.map(o=>({m:+o.metaSuc||0,w:o.ent+o.fal})));
  const sucCls=isNaN(s.suc)||!(metaSuc>0)?'':(s.suc*100>=metaSuc?'pos':'neg'),bon=list.reduce((t,e)=>t+(+e.bon||0)+(+e.bex||0),0);
  const kSuc=`meta ${metaSuc>0?pf(metaSuc)+'%':'—'}`,vl=x=>isNaN(x)?'—':brl(x);
  const hero=`<div class="hero dkh"><div class="hl2">${comp?'Ganho bruto · '+esc(em.nome):'Ganho no mês'}</div><div class="hv">${brl(s.ger)}</div>${compHero(m,s,comp)}${projHtml(s.ger,m,comp?(+em.metaGanho||0):0)}${comp&&bon?`<div class="hl2">bônus ${brl(bon)}</div>`:''}</div>`;
  const K=[dkKb('','Pacotes entregues',num(s.ent,0),`${num(s.pd,1)}/dia · ${num(s.fal,0)} insucessos`),dkKb(sucCls,'Taxa de sucesso',pct(s.suc),kSuc)];
  if(comp)K.push(dkKb('','Ganho por pacote',vl(s.ppp),'bruto'),dkKb('','Pacotes por hora',isNaN(s.pph)?'—':num(s.pph,0),`${fmtH(s.hr)} trabalhadas`),dkKb('','Paradas',num(s.par,0),s.par?`${brl(s.ger/s.par)} brutos por parada`:''),dkKb('','Dias com rota',String(s.dias),`${s.rotas} rota(s)`));
  else K.push(dkKb('','Ganho por hora',vl(s.rh),`${isNaN(s.pph)?'—':num(s.pph,0)} pacotes/h`),dkKb('','Ganho por parada',vl(s.rpar),`${num(s.par,0)} paradas no mês`));
  box.innerHTML=`<div class="hy1">${hero}<section class="kbar" style="--n:${K.length>4?3:4}" aria-label="Indicadores do mês">${K.join('')}</section></div>
    <div class="hy2"><div class="col">${comp?'':dkAvisos(list)}${dkDestaques(rows)}</div>${dkEvo(rows,m,metaSuc)}</div>
    <div class="hy3 dkrk${comp?' one':''}">${rankingHtml(list,comp)}${comp?'':rankingHtml(list,comp,'emp')}</div>`;
}

/* ---------- Motorista (mestre-detalhe) ---------- */
function dkMaster(kind,items,selId,m){
  return `<nav class="mst" aria-label="${kind==='mot'?'Motoristas':'Empresas'}"><div class="mh">${kind==='mot'?'Motoristas':'Empresas'}</div>${items.map(o=>`<button type="button" class="mi${o.id===selId?' on':''}" data-dx-sel="${kind}:${esc(o.id)}" aria-current="${o.id===selId}"><span class="mn">${esc(o.nome)}</span><span class="mv">${brl(o.ganho)}</span><span class="ms">${num(o.ent,0)} pacotes · ${pct(dkTx(o))}</span></button>`).join('')}</nav>`;
}
function dkMot(box,m){
  const L=motoristas(),S=PF.mot;if(!L.some(x=>x.id===S.id))S.id=L[0].id;
  if(!L.length){box.innerHTML='<div class="pn mut">Nenhum motorista cadastrado. Cadastre em Configurações › Usuários.</div>';return}
  const all=inMonth(m).map(r=>r[1]),pmAll=porMotorista(all,true).sort((a,b)=>b.ganho-a.ganho);
  const rows=inMonth(m).map(([k,e])=>[k,visao(e,{mot:S.id})]).filter(r=>r[1]),list=rows.map(r=>r[1]),s=calc(list),nome=motNome(S.id);
  const metaSuc=metasMot(list)[S.id]||0,eq=equipeMot(m),ids=Object.keys(eq).filter(x=>eq[x].ent+eq[x].fal>0);
  const hero=`<div class="kp dark big"><div class="kt">Ganho no mês · ${esc(nome)}</div><div class="kn">${brl(s.ger)}</div>${compHero(m,s,{mot:S.id},'ger')}${projHtml(s.ger,m,0)}</div>`;
  // comparação com a equipe
  const T=eq,MT=[['Taxa de sucesso',o=>(o.ent+o.fal)?o.ent/(o.ent+o.fal):NaN,pct],['Pacotes por dia',o=>o.dias?o.ent/o.dias:NaN,v=>num(v,1)],['Ganho por hora',o=>o.hr?o.ganho/o.hr:NaN,brl]];
  const cmp=(T[S.id]&&ids.includes(S.id)&&ids.length>=2)?MT.map(([l,f,fm])=>{
    const vals=ids.map(x=>f(T[x])).filter(v=>!isNaN(v)),v=f(T[S.id]);if(isNaN(v))return '';
    const med=vals.reduce((a,b)=>a+b,0)/vals.length,pos=vals.filter(x=>x>v).length+1,dp=med>0?(v-med)/med*100:NaN;
    return `<tr><td class="l"><b>${l}</b></td><td class="r"><b>${fm(v)}</b></td><td class="r">${fm(med)}</td><td class="r">${pos}º de ${vals.length}</td><td class="r ${dp>=0?'pos':'neg'}">${isNaN(dp)?'—':(dp>=0?'↑ ':'↓ ')+pf(Math.abs(dp))+'%'}</td></tr>`}).join(''):'';
  const pe=porEmpresa(list,false).filter(o=>o.rotas>0),tg=pe.reduce((t,o)=>t+o.ganho,0)||1;
  const colE=[{k:'nome',l:'Empresa',al:'l',s:o=>o.nome,f:o=>`<b>${esc(o.nome)}</b>`},{k:'rotas',l:'Rotas',s:o=>o.rotas,f:o=>o.rotas},{k:'ent',l:'Entregues',s:o=>o.ent,f:o=>num(o.ent,0)},
    {k:'tx',l:'Taxa',s:o=>dkTx(o),f:o=>{const t=dkTx(o);return `<span class="${isNaN(t)||!(o.metaSuc>0)?'':t*100>=o.metaSuc?'pos':'neg'}">${pct(t)}</span>`}},
    {k:'ganho',l:'Ganho',s:o=>o.ganho,f:o=>`<b>${brl(o.ganho)}</b>`},{k:'p',l:'% do ganho',s:o=>o.ganho,f:o=>`<span class="pc">${pf(o.ganho/tg*100)}%</span>${dkBar(o.ganho/tg*100)}`}];
  box.innerHTML=`<div class="ms2">${dkMaster('mot',pmAll,S.id,m)}<div class="dt2">
    <div class="kpis">${hero}${dkTiles(s,metaSuc)}</div>
    ${rows.length?`<div class="dg2">${dkChart(rows,m,'ger','Evolução do ganho',1000,240)}<div class="col">${dkDestaques(rows)}</div></div>
    <div class="dg2 eq">${cmp?`<section class="pn"><header class="ph"><h3>Comparação com a equipe</h3><span class="mut sm">Média dos motoristas com registro no mês</span></header><div class="tw"><table class="dt"><thead><tr><th class="l">Indicador</th><th class="r">${esc(nome)}</th><th class="r">Equipe</th><th class="r">Posição</th><th class="r">Diferença</th></tr></thead><tbody>${cmp}</tbody></table></div></section>`:''}
    <section class="pn"><header class="ph"><h3>Por empresa</h3></header>${dkTabela('mp',colE,pe)}</section></div>`:`<div class="pn mut">Sem registros de ${esc(nome)} em ${mname(m)}.</div>`}
  </div></div>`;
}

/* ---------- Empresas (mestre-detalhe) ---------- */
function dkEmpPg(box,m){
  const L=meta.empresas||[],S=PF.emp;
  if(!L.length){box.innerHTML='<div class="pn mut">Nenhuma empresa cadastrada. Cadastre em Configurações › Empresas.</div>';return}
  if(!L.some(x=>x.id===S.id))S.id=L[0].id;
  const em=L.find(x=>x.id===S.id),all=inMonth(m).map(r=>r[1]),peAll=porEmpresa(all,true).sort((a,b)=>b.ganho-a.ganho);
  const rows=inMonth(m).map(([k,e])=>[k,visao(e,{emp:S.id})]).filter(r=>r[1]),list=rows.map(r=>r[1]),s=calc(list),mg=+em.metaGanho||0;
  const hero=`<div class="kp dark big"><div class="kt">Ganho no mês · ${esc(em.nome||'Empresa')}</div><div class="kn">${brl(s.ger)}</div>${compHero(m,s,{emp:S.id},'ger')}${projHtml(s.ger,m,mg)}</div>`;
  const metaT=mg>0?dkTile('','Meta de ganhos do mês',pct(s.ger/mg),`faltam ${brl(Math.max(0,mg-s.ger))} de ${brl(mg)}`,dkBar(s.ger/mg*100,s.ger>=mg?'ok':'')):'';
  const pm=porMotorista(list,false).filter(o=>o.rotas>0),tg=pm.reduce((t,o)=>t+o.ganho,0)||1,eq=equipeMot(m),mt=+em.metaSuc||0;
  const colM=[{k:'nome',l:'Motorista',al:'l',s:o=>o.nome,f:o=>`<b>${esc(o.nome)}</b>`},{k:'rotas',l:'Rotas',s:o=>o.rotas,f:o=>o.rotas},{k:'ent',l:'Entregues',s:o=>o.ent,f:o=>num(o.ent,0)},{k:'fal',l:'Insucessos',s:o=>o.fal,f:o=>num(o.fal,0)},
    {k:'tx',l:'Taxa de sucesso',s:o=>dkTx(o),f:o=>{const t=dkTx(o);return `<span class="${isNaN(t)||!(mt>0)?'':t*100>=mt?'pos':'neg'}">${pct(t)}</span>`}},
    {k:'hr',l:'Horas',s:o=>o.hr,f:o=>fmtH(o.hr)},{k:'bon',l:'Bônus',s:o=>o.bon+o.bex,f:o=>brl(o.bon+o.bex)},
    {k:'ganho',l:'Ganho',s:o=>o.ganho,f:o=>`<b>${brl(o.ganho)}</b>`},{k:'p',l:'% da empresa',s:o=>o.ganho,f:o=>`<span class="pc">${pf(o.ganho/tg*100)}%</span>${dkBar(o.ganho/tg*100)}`}];
  box.innerHTML=`<div class="ms2">${dkMaster('emp',peAll,S.id,m)}<div class="dt2">
    <div class="kpis">${hero}${metaT}${dkTiles(s,mt)}</div>
    ${rows.length?`<div class="dg2">${dkChart(rows,m,'ger','Evolução do ganho',1000,240)}<div class="col">${dkDestaques(rows)}</div></div>
    <section class="pn"><header class="ph"><h3>Desempenho por motorista</h3></header>${dkTabela('ep',colM,pm)}</section>`:`<div class="pn mut">Sem registros de ${esc(em.nome||'Empresa')} em ${mname(m)}.</div>`}
  </div></div>`;
}

/* ---------- Dias: tabela de registros ---------- */
function dkDias(box,m){
  const docsM=docsMonth(m),mots=[...new Set(docsM.map(d=>d[1]))];
  if(dkDMot&&!mots.includes(dkDMot))dkDMot='';
  const L=docsM.filter(d=>!dkDMot||d[1]===dkDMot);
  const T=L.reduce((a,[,,e])=>({ent:a.ent+(+e.ent||0),fal:a.fal+(+e.fal||0),hr:a.hr+(+e.hr||0),bon:a.bon+(+e.bon||0)+(+e.bex||0),l:a.l+(+e.gan||0)-(+e.dep||0)}),{ent:0,fal:0,hr:0,bon:0,l:0});
  const emps=e=>[...new Set(rotasDe(e).map(r=>empNome(r.emp,r)))].join(', ')||'—';
  const tr=L.map(([k,mot,e])=>{const t=(+e.ent||0)+(+e.fal||0),lk=travado(k,mot);
    return `<tr class="lk-row" tabindex="0" role="button" data-dx-dia="${k}" data-m="${esc(mot)}"><td class="l"><b>${lk?ic('lock','sm')+' ':''}${fd(k)}</b>${lk&&pedAberto(k)?'<span class="mut sm"> · pedido enviado</span>':''}</td><td class="l">${esc(motNome(mot,(e.rotas||[])[0]))}</td><td class="l mut">${esc(emps(e))}</td><td class="r">${num(e.ent,0)}</td><td class="r">${num(e.fal,0)}</td><td class="r">${t?pf(e.ent/t*100)+'%':'—'}</td><td class="r">${+e.hr?fmtH(e.hr):'—'}</td><td class="r">${(+e.bon||+e.bex)?brl((+e.bon||0)+(+e.bex||0)):'—'}</td><td class="r"><b>${brl((+e.gan||0)-(+e.dep||0))}</b></td></tr>`}).join('');
  box.innerHTML=`<div class="tbar"><label for="dx-dmot">Motorista</label><select id="dx-dmot"><option value="">Todos os motoristas</option>${mots.map(x=>`<option value="${esc(x)}"${x===dkDMot?' selected':''}>${esc(motNome(x))}</option>`).join('')}</select><span class="mut">${L.length} registro(s) em ${mname(m)}</span></div>
    ${bannerMes()?`<div class="pn banner">${bannerMes()}</div>`:''}
    <section class="pn flush"><div class="tw"><table class="dt"><thead><tr><th class="l">Data</th><th class="l">Motorista</th><th class="l">Empresas</th><th class="r">Entregues</th><th class="r">Insucessos</th><th class="r">Taxa</th><th class="r">Horas</th><th class="r">Bônus</th><th class="r">Ganho</th></tr></thead>
    <tbody>${tr||'<tr><td colspan="9" class="mut">Nenhum registro neste mês.</td></tr>'}</tbody>
    ${L.length?`<tfoot><tr><td class="l" colspan="3"><b>Total</b></td><td class="r">${num(T.ent,0)}</td><td class="r">${num(T.fal,0)}</td><td class="r">${(T.ent+T.fal)?pf(T.ent/(T.ent+T.fal)*100)+'%':'—'}</td><td class="r">${fmtH(T.hr)}</td><td class="r">${T.bon?brl(T.bon):'—'}</td><td class="r"><b>${brl(T.l)}</b></td></tr></tfoot>`:''}</table></div></section>`;
}

/* ---------- despacho e eventos ---------- */
function dkRender(){
  dkBarra();const m=dkMes,comp=dkComp();carregaAnt(m);dkPills(comp);
  let box=$('#v-'+view);
  if(view==='dias'){ // preserva os controles do celular (#mes, #dias-list): o desktop usa um contêiner próprio
    let d=$('#dk-dias');if(!d){d=document.createElement('div');d.id='dk-dias';box.appendChild(d)}box=d}
  const est=estadoMes(m);
  if(est){box.innerHTML=est;return}
  ({res:dkRes,mot:dkMot,emp:dkEmpPg,dias:dkDias})[view](box,m,comp);
}
document.addEventListener('click',ev=>{
  if(!isDesk())return;
  const t=ev.target,pl=t.closest('[data-dx-comp]'),al=t.closest('[data-dx-all]'),so=t.closest('[data-dx-sort]'),sl=t.closest('[data-dx-sel]'),mo=t.closest('[data-dx-mot]'),em=t.closest('[data-dx-emp]'),vv=t.closest('[data-dx-ev]'),di=t.closest('[data-dx-dia]');
  if(pl){resEmp=pl.dataset.dxComp;render();const f=document.querySelector('#dpills [data-dx-comp="'+resEmp+'"]');if(f)f.focus({preventScroll:true});return}
  if(al){const ab=al.getAttribute('aria-expanded')!=='true';document.querySelectorAll('#v-res [data-dx-x]').forEach(x=>x.hidden=!ab);al.setAttribute('aria-expanded',String(ab));al.textContent=ab?'Ver menos':'Ver todos';return}
  if(t.closest('#at-edit')){abrirAtalhos();return}
  if(so){const[id,k]=so.dataset.dxSort.split(':'),c=dkSort[id];dkSort[id]=[k,c[0]===k?-c[1]:(k==='nome'?1:-1)];render();return}
  if(sl){const[kind,id]=sl.dataset.dxSel.split(':');PF[kind].id=id;render();return}
  if(mo){abrirMot(mo.dataset.dxMot,dkMes);return}
  if(em){setView('emp');PF.emp.id=em.dataset.dxEmp;PF.emp.mes=dkMes;render();return}
  if(vv){evoV=vv.dataset.dxEv==='sem'?'sem':'dia';try{localStorage.setItem(EVOK,evoV)}catch(e){}render();return}
  if(di){const k=di.dataset.dxDia,mot=di.dataset.m;if(travado(k,mot))bloqueioAcao(k);else openForm(k,mot);return}
  if(t.closest('#dm-prev'))dkSetMes(dMes(dkMes,-1));else if(t.closest('#dm-next'))dkSetMes(dMes(dkMes,1));
});
document.addEventListener('keydown',ev=>{
  if(!isDesk()||(ev.key!=='Enter'&&ev.key!==' '))return;const r=ev.target.closest&&ev.target.closest('tr.lk-row');if(r){ev.preventDefault();r.click()}
});
document.addEventListener('change',ev=>{
  if(!isDesk())return;const t=ev.target;
  if(t.id==='dm-sel')dkSetMes(t.value);else if(t.id==='dx-dmot'){dkDMot=t.value;render()}
});
// ao cruzar o limite de largura (ou o perfil ser conhecido) o layout muda: redesenha a tela atual
try{new MutationObserver(()=>{if(eu)render()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-layout']})}catch(e){}
