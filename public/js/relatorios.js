/* ---------- relatórios (PDF A4 / Excel) ---------- */
let qzSel=(month===hoje().slice(0,7)&&new Date().getDate()>15)?'q2':'q1';
let dl=null; try{claude.use('downloads').then(x=>{dl=x}).catch(()=>{})}catch(e){}
const nb=t=>String(t).replace(/ /g,' ').replace(/—/g,'-');
const pad2=n=>String(n).padStart(2,'0');
const rmsg=t=>{const m=$('#rmsg');if(m)m.textContent=t};
const sgn=(x,d,suf)=>isNaN(x)?'sem base':(x>=0?'+':'-')+pf(Math.abs(x)).replace(/,00$/,'')+suf;
// texto da variação; ascii=true evita caracteres que a fonte do PDF não tem
function compTxt(c,ascii){return 'vs '+c.rotulo+': ganho '+sgn(c.dG,0,'%')+', taxa '+sgn(c.dS,0,' pp')+', pacotes '+sgn(c.dE,0,'%')}
function relData(tipo,mes,sc){
  sc=sc||{t:'g'};
  const [y,m]=mes.split('-').map(Number), last=new Date(y,m,0).getDate();
  const a=tipo==='q2'?16:1, b=tipo==='q1'?15:last;
  let rows=Object.entries(entries).filter(([k])=>k.startsWith(mes)&&+k.slice(8,10)>=a&&+k.slice(8,10)<=b).sort((p,q)=>p[0]<q[0]?-1:1);
  if(sc.t!=='g'){const pred=sc.t==='m'?{mot:sc.id}:{emp:sc.id};rows=rows.map(([k,e])=>[k,visao(e,pred)]).filter(r=>r[1])}
  const dias=rows.map(([k,e])=>{const gan=+e.gan||0,bon=(+e.bon||0)+(+e.bex||0),dep=+e.dep||0;
    return {k,e,gan,bon,bauto:+e.bon||0,bman:+e.bex||0,dep,liq:gan-dep,ent:+e.ent||0,fal:+e.fal||0,par:+e.par||0,hr:+e.hr||0,ini:e.ini||'',fim:e.fim||'',un:e.un,nRot:nRotas(e)}});
  const s=calc(rows.map(r=>r[1])); s.bonus=dias.reduce((t,d)=>t+d.bon,0); s.fixo=rows.reduce((t,[k,e])=>t+rotasDe(e).reduce((a,r)=>a+(+r.fx||0),0),0); s.base=s.ger-s.bonus-s.fixo;
  const lst=rows.map(r=>r[1]);
  let emps=porEmpresa(lst,true);
  if(sc.t!=='g')emps=emps.filter(o=>o.rotas>0).map(o=>({...o,metaGanho:0,metaSuc:0}));
  const empShow=sc.t==='e'?false:sc.t==='g'?(emps.length>1||emps.some(o=>o.metaGanho||o.metaSuc)):emps.length>1;
  const mots=porMotorista(lst,true).filter(o=>o.rotas>0), motShow=sc.t==='g'&&mots.length>1;
  const escNome=sc.t==='m'?((mots[0]||{}).nome||''):sc.t==='e'?((emps[0]||{}).nome||''):'';
  let subL='',sub='';
  if(sc.t==='m'){const M=motoristas(),i=M.findIndex(x=>x.id===sc.id);subL='Motorista';sub=i>=0?infoMot(M[i],i):escNome}
  else if(sc.t==='e'){subL='Empresa';sub=escNome}
  else if(motoristas().length===1){const m=motoristas()[0];if((m.nome||'').trim()||m.veic||m.placa){subL='Motorista';sub=infoMot(m,0)}}
  const slug=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24);
  const cats={},itens=[];rows.forEach(([k,e])=>despDe(e).forEach(d=>{cats[d.cat]=(cats[d.cat]||0)+(+d.val||0);itens.push({k,cat:d.cat,val:+d.val||0})}));
  // comparação com o período anterior (quinzena anterior ou mês anterior), mesmo recorte de motorista/empresa
  let comp=null;
  if(!sc.noAnt){
    const pm=dMes(mes,-1),t2=tipo==='q1'?'q2':tipo==='q2'?'q1':'m',m2=tipo==='q2'?mes:pm;
    const A=relData(t2,m2,{...sc,noAnt:1});
    if(A.dias.length&&dias.length){
      const bruto0=sc.t==='e'||isG(),v=x=>bruto0?x.ger:x.liq,va=v(A.s),vn=v(s);
      comp={rotulo:(t2==='m'?'mês anterior':t2==='q1'?'1ª quinzena':'2ª quinzena de '+mname(m2).split(' ')[0]),
        dG:va>0?(vn-va)/va*100:NaN,dS:(isNaN(s.suc)||isNaN(A.s.suc))?NaN:(s.suc-A.s.suc)*100,dE:A.s.ent>0?(s.ent-A.s.ent)/A.s.ent*100:NaN}}}
  return {dias,s,rows,comp,emps,empShow,mots,motShow,sc,bruto:sc.t==='e'||isG(),semDesp:isG(),sub,subL,tipo,cats:Object.entries(cats).sort((p,q)=>q[1]-p[1]),itens,
    titulo:tipo==='m'?'Relatório mensal':`Relatório quinzenal - ${tipo==='q1'?'1ª':'2ª'} quinzena`,
    periodo:`${pad2(a)}/${pad2(m)}/${y} a ${pad2(b)}/${pad2(m)}/${y}`,
    arquivo:`entregas-${tipo==='m'?'mensal':'quinzenal-'+tipo.slice(1)}-${mes}${sc.t==='g'?'':'-'+(sc.t==='m'?'motorista':'empresa')+'-'+(slug(escNome)||'x')}`};
}
const nz=v=>isNaN(v)?'-':v;
function kp(R){const s=R.s,B=R.bruto,L=B?'Bruto':'Líquido';return [
  B?['Ganho bruto',brl(s.ger)]:['Ganho líquido',brl(s.liq)],B?['Rotas',num(s.rotas,0)]:['Ganho bruto',brl(s.ger)],[s.fixo?'Pacotes + valor fixo':'Ganho dos pacotes',brl(s.base+s.fixo)],['Bônus',brl(s.bonus)],...(R.semDesp?[]:[B?['Despesas','não atribuídas']:['Despesas',brl(s.dep)]]),
  ['Pacotes entregues',num(s.ent,0)],['Insucessos',num(s.fal,0)],['Taxa de sucesso',pct(s.suc)],['Dias trabalhados',num(s.dias,0)],['Horas trabalhadas',s.hr?fmtH(s.hr):'-'],
  ['Bruto por pacote',isNaN(s.ppp)?'-':brl(s.ppp)],[L+' por hora',isNaN(s.rh)?'-':brl(s.rh)],[L+' por parada',isNaN(s.rpar)?'-':brl(s.rpar)],['Pacotes por hora',isNaN(s.pph)?'-':num(s.pph,0)],[L+' médio/dia',s.dias?brl(s.liq/s.dias):'-']
 ].map(([l,v])=>[l,nb(v)])}
function pdfRel(R){
  const {jsPDF}=window.jspdf, doc=new jsPDF({unit:'mm',format:'a4'}), s=R.s;
  const AC=[238,77,45],DK=[31,41,55],GR=[107,114,128];
  doc.setFillColor(...AC);doc.rect(0,0,210,22,'F');
  doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(R.titulo,12,10);
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Período: '+R.periodo+(R.comp?'  |  '+compTxt(R.comp,true):''),12,17);
  doc.text('Gerado em '+new Date().toLocaleDateString('pt-BR'),198,17,{align:'right'});
  if(R.sub)doc.text(nb(R.subL+': '+R.sub).slice(0,70),198,10,{align:'right'});
  const w=(186-12)/5;
  kp(R).forEach(([l,v],i)=>{const x=12+(i%5)*(w+3),y=27+Math.floor(i/5)*15.5;
    if(i===0)doc.setFillColor(255,237,233);else doc.setFillColor(246,247,249);
    doc.roundedRect(x,y,w,13,1.5,1.5,'F');
    doc.setTextColor(...GR);doc.setFontSize(6.5);doc.setFont('helvetica','normal');doc.text(l,x+2.5,y+4.5);
    doc.setTextColor(...(i===0?AC:DK));doc.setFontSize(10.5);doc.setFont('helvetica','bold');doc.text(v,x+2.5,y+10.5);});
  let cols=[['Data',16,'l'],['Horário',20,'l'],['Horas',16,'r'],['Rotas',9,'r'],['Entr.',13,'r'],['Insuc.',12,'r'],['Taxa',13,'r'],['Paradas',12,'r'],['Bruto',20,'r'],['Bônus',18,'r'],['Despesas',18,'r'],['Líquido',22,'r']];
  if(R.bruto)cols=cols.slice(0,10);
  { const f=186/cols.reduce((a,c)=>a+c[1],0);cols=cols.map(c=>[c[0],c[1]*f,c[2]]) }  // a soma das colunas é sempre 186 mm (margem a margem)
  let y=78;doc.setTextColor(...DK);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('Detalhamento diário',12,y);y+=2.5;
  const n=R.dias.length, catRes=(R.empShow?(16+R.emps.length*5):0)+(R.motShow?(16+R.mots.length*5):0);
  const rowH=Math.min(6.2,(284-catRes-(y+6))/(n+1)), fs=rowH>=5.5?8:7;
  const cell=(vals,yy)=>{let x=12;cols.forEach(([,cw,al],i)=>{doc.text(String(vals[i]),al==='r'?x+cw-1.5:x+1.5,yy,{align:al==='r'?'right':'left'});x+=cw})};
  doc.setFillColor(...DK);doc.rect(12,y,186,6,'F');doc.setTextColor(255,255,255);doc.setFontSize(7.5);doc.setFont('helvetica','bold');
  cell(cols.map(c=>c[0]),y+4.2);y+=6;
  doc.setFontSize(fs);doc.setFont('helvetica','normal');
  R.dias.forEach((d,i)=>{
    if(i%2){doc.setFillColor(246,247,249);doc.rect(12,y,186,rowH,'F')}
    doc.setTextColor(...DK);
    cell([d.k.slice(8)+'/'+d.k.slice(5,7)+' '+DIAS[new Date(d.k+'T12:00:00').getDay()],d.ini&&d.fim?d.ini+'-'+d.fim:'-',d.hr?fmtH(d.hr):'-',d.nRot,d.ent,d.fal,(d.ent+d.fal)?pct(d.ent/(d.ent+d.fal)):'-',d.par?num(d.par,0):'-',nb(brl(d.gan)),d.bon?nb(brl(d.bon)):'-',d.dep?nb(brl(d.dep)):'-',nb(brl(d.liq))],y+rowH*0.7);
    y+=rowH;
  });
  doc.setDrawColor(...DK);doc.setLineWidth(.3);doc.line(12,y,198,y);
  doc.setFont('helvetica','bold');doc.setTextColor(...DK);
  cell(['Total',plu(s.dias,'dia','dias'),s.hr?fmtH(s.hr):'-',s.rotas,num(s.ent,0),num(s.fal,0),nb(pct(s.suc)),num(s.par,0),nb(brl(s.ger)),nb(brl(s.bonus)),nb(brl(s.dep)),nb(brl(s.liq))],y+rowH*0.7);
  y+=rowH+6;
  if(R.empShow){
    doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(...DK);doc.text('Por empresa',12,y);y+=2.5;
    // a meta de ganhos só é visível ao gestor: sem meta, as colunas "Meta mensal" e "% meta" não aparecem
    const temMeta=isG()&&R.emps.some(o=>+o.metaGanho>0);
    const ec=temMeta?[['Empresa',54,'l'],['Rotas',14,'r'],['Entregues',20,'r'],['Taxa',18,'r'],['Ganho total',28,'r'],['Meta mensal',28,'r'],['% meta',24,'r']]:[['Empresa',66,'l'],['Rotas',24,'r'],['Entregues',32,'r'],['Taxa',28,'r'],['Ganho total',36,'r']];
    const erow=(vals,yy)=>{let x=12;ec.forEach(([,cw,al],i)=>{doc.text(String(vals[i]),al==='r'?x+cw-1.5:x+1.5,yy,{align:al==='r'?'right':'left'});x+=cw})};
    doc.setFillColor(...DK);doc.rect(12,y,186,5.5,'F');doc.setTextColor(255,255,255);doc.setFontSize(7.5);erow(ec.map(c=>c[0]),y+3.9);y+=5.5;
    doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...DK);
    R.emps.forEach((o,i)=>{if(i%2){doc.setFillColor(246,247,249);doc.rect(12,y,186,5,'F')}
      const tx=(o.ent+o.fal)?o.ent/(o.ent+o.fal):NaN;
      const m=+o.metaGanho>0, v=[nb(o.nome).slice(0,30),o.rotas,num(o.ent,0),nb(pct(tx)),nb(brl(o.ganho))];
      if(temMeta)v.push(m?nb(brl(o.metaGanho)):'-',m?pf(o.ganho/o.metaGanho*100)+'%':'-');
      erow(v,y+3.6);y+=5});
    if(temMeta&&R.tipo!=='m'){doc.setFontSize(6.5);doc.setTextColor(...GR);doc.text('% meta = ganho da quinzena sobre a meta mensal da empresa.',12,y+3);y+=3.5}
    y+=6;
  }
  if(R.motShow){
    doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(...DK);doc.text('Por motorista',12,y);y+=2.5;
    const mc=R.semDesp?[['Motorista',78,'l'],['Rotas',22,'r'],['Entregues',30,'r'],['Taxa',26,'r'],['Ganho bruto',30,'r']]:[['Motorista',54,'l'],['Rotas',14,'r'],['Entregues',20,'r'],['Taxa',18,'r'],['Bruto',28,'r'],['Despesas',28,'r'],['Líquido',24,'r']];
    const mrow=(vals,yy)=>{let x=12;mc.forEach(([,cw,al],i)=>{doc.text(String(vals[i]),al==='r'?x+cw-1.5:x+1.5,yy,{align:al==='r'?'right':'left'});x+=cw})};
    doc.setFillColor(...DK);doc.rect(12,y,186,5.5,'F');doc.setTextColor(255,255,255);doc.setFontSize(7.5);mrow(mc.map(c=>c[0]),y+3.9);y+=5.5;
    doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...DK);
    R.mots.forEach((o,i)=>{if(i%2){doc.setFillColor(246,247,249);doc.rect(12,y,186,5,'F')}
      const tx=(o.ent+o.fal)?o.ent/(o.ent+o.fal):NaN;
      mrow(R.semDesp?[nb(o.nome).slice(0,30),o.rotas,num(o.ent,0),nb(pct(tx)),nb(brl(o.ganho))]:[nb(o.nome).slice(0,30),o.rotas,num(o.ent,0),nb(pct(tx)),nb(brl(o.ganho)),o.dep?nb(brl(o.dep)):'-',nb(brl(o.liq))],y+3.6);y+=5});
    y+=6;
  }
  if(R.itens.length&&!R.semDesp){
    // tabela Data | Tipo | Valor | %, ordenada por data; quebra de página com cabeçalho repetido
    const dc=[['Data',34,'l'],['Tipo',92,'l'],['Valor',34,'r'],['%',26,'r']];
    const drow=(vals,yy)=>{let x=12;dc.forEach(([,cw,al],i)=>{doc.text(String(vals[i]),al==='r'?x+cw-1.5:x+1.5,yy,{align:al==='r'?'right':'left'});x+=cw})};
    const cab=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(...DK);doc.text('Despesas por categorias',12,y);y+=2.5;
      doc.setFillColor(...DK);doc.rect(12,y,186,5.5,'F');doc.setTextColor(255,255,255);doc.setFontSize(7.5);drow(dc.map(c=>c[0]),y+3.9);y+=5.5;doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...DK)};
    if(y+8+5.5*3>284){doc.addPage();y=14}
    cab();
    const tot=R.itens.reduce((t,d)=>t+d.val,0)||1;
    R.itens.forEach((d,i)=>{
      if(y+5>284){doc.addPage();y=14;cab()}
      if(i%2){doc.setFillColor(246,247,249);doc.rect(12,y,186,5,'F')}
      doc.setTextColor(...DK);drow([d.k.slice(8)+'/'+d.k.slice(5,7)+'/'+d.k.slice(0,4),nb(d.cat).slice(0,48),nb(brl(d.val)),pf(d.val/tot*100)+'%'],y+3.6);y+=5});
    if(y+6>284){doc.addPage();y=14}
    doc.setDrawColor(...DK);doc.setLineWidth(.3);doc.line(12,y,198,y);doc.setFont('helvetica','bold');drow(['Total','',nb(brl(tot===1&&!R.itens.length?0:R.itens.reduce((t,d)=>t+d.val,0))),'100,00%'],y+3.9);y+=6;
  }
  const rod=R.semDesp?'Gestão de Entregas  |  valores em reais (R$)  |  ganho bruto = pacotes x valor + valor fixo + bônus':R.bruto?'Gestão de Entregas  |  valores em reais (R$)  |  relatório por empresa: as despesas são lançadas por dia e não são atribuídas a empresas (líquido = bruto)':'Gestão de Entregas  |  valores em reais (R$)  |  líquido = ganho bruto - despesas; bruto = pacotes x valor + bônus';
  const np=doc.getNumberOfPages();for(let p=1;p<=np;p++){doc.setPage(p);doc.setFontSize(7);doc.setTextColor(...GR);doc.setFont('helvetica','normal');doc.text(rod,12,291);if(np>1)doc.text(p+'/'+np,198,291,{align:'right'})}
  return doc.output('arraybuffer');
}
function xlsRel(R){
  const X=window.XLSX, s=R.s, CUR='"R$" #,##0.00', wb=X.utils.book_new();
  const fz=(ws,c,z,r0,r1)=>{for(let r=r0;r<=r1;r++){const c0=ws[X.utils.encode_cell({r,c})];if(c0&&c0.t==='n')c0.z=z}};
  // Resumo
  const B=R.bruto, it=[B?['Ganho bruto',s.ger,CUR]:['Ganho líquido',s.liq,CUR],B?['Rotas',s.rotas,'0']:['Ganho bruto',s.ger,CUR],['Ganho dos pacotes',s.base,CUR],...(s.fixo?[['Valores fixos (por rota)',s.fixo,CUR]]:[]),['Bônus',s.bonus,CUR],...(R.semDesp?[]:[B?['Despesas','não atribuídas a empresas',null]:['Despesas',s.dep,CUR]]),
    ['Pacotes entregues',s.ent,'0'],['Insucessos',s.fal,'0'],['Taxa de sucesso',isNaN(s.suc)?null:s.suc,'0.00%'],['Dias trabalhados',s.dias,'0'],['Horas trabalhadas (decimal)',s.hr,'0.00'],['Paradas',s.par,'0'],
    ['Bruto por pacote',isNaN(s.ppp)?null:s.ppp,CUR],[(B?'Bruto':'Líquido')+' por hora',isNaN(s.rh)?null:s.rh,CUR],[(B?'Bruto':'Líquido')+' por parada',isNaN(s.rpar)?null:s.rpar,CUR],['Pacotes por hora',isNaN(s.pph)?null:Math.round(s.pph),'0'],[(B?'Bruto':'Líquido')+' médio por dia',s.dias?s.liq/s.dias:null,CUR]];
  if(R.comp){it.push(['Ganho vs '+R.comp.rotulo+' (%)',isNaN(R.comp.dG)?null:R.comp.dG/100,'0.0%'],['Taxa vs '+R.comp.rotulo+' (pontos)',isNaN(R.comp.dS)?null:R.comp.dS,'0.00'],['Pacotes vs '+R.comp.rotulo+' (%)',isNaN(R.comp.dE)?null:R.comp.dE/100,'0.0%'])}
  const off=R.sub?1:0;
  const a1=[[R.titulo],['Período',R.periodo],['Gerado em',new Date().toLocaleDateString('pt-BR')],...(R.sub?[[R.subL,R.sub]]:[]),[],['Indicador','Valor'],...it.map(x=>[x[0],x[1]])];
  const catStart=a1.length+1;
  if(!R.semDesp){a1.push([],['Despesas por categoria','Valor','%']);R.cats.forEach(([c,v])=>a1.push([c,v,s.dep?v/s.dep:null]))}
  let eh=-1;
  const temMeta=isG()&&R.emps.some(o=>+o.metaGanho>0);   // a meta de ganhos só é visível ao gestor
  if(R.empShow){a1.push([]);eh=a1.length;a1.push(['Por empresa','Rotas','Entregues','Insucessos','Taxa de sucesso','Ganho dos pacotes','Valores fixos','Bônus automático','Bônus manual','Ganho total',...(temMeta?['Meta mensal',R.tipo==='m'?'% da meta':'% da meta mensal']:[])]);
    R.emps.forEach(o=>{const m=+o.metaGanho>0;a1.push([o.nome,o.rotas,o.ent,o.fal,(o.ent+o.fal)?o.ent/(o.ent+o.fal):null,o.base,o.fx,o.bon,o.bex,o.ganho,...(temMeta?[m?o.metaGanho:null,m?o.ganho/o.metaGanho:null]:[])])})}
  let mh=-1;
  if(R.motShow){a1.push([]);mh=a1.length;a1.push(R.semDesp?['Por motorista','Rotas','Entregues','Insucessos','Taxa de sucesso','Ganho bruto']:['Por motorista','Rotas','Entregues','Insucessos','Taxa de sucesso','Ganho bruto','Despesas','Ganho líquido']);
    R.mots.forEach(o=>a1.push(R.semDesp?[o.nome,o.rotas,o.ent,o.fal,(o.ent+o.fal)?o.ent/(o.ent+o.fal):null,o.ganho]:[o.nome,o.rotas,o.ent,o.fal,(o.ent+o.fal)?o.ent/(o.ent+o.fal):null,o.ganho,o.dep,o.liq]))}
  const w1=X.utils.aoa_to_sheet(a1);
  if(mh>=0){const a=mh+1,b=mh+R.mots.length;[[1,'0'],[2,'0'],[3,'0'],[4,'0.00%'],[5,CUR],[6,CUR],[7,CUR]].forEach(([c,z])=>fz(w1,c,z,a,b))}
  it.forEach((x,i)=>{const c0=w1[X.utils.encode_cell({r:5+off+i,c:1})];if(c0&&c0.t==='n')c0.z=x[2]});
  fz(w1,1,CUR,catStart+1,catStart+R.cats.length);fz(w1,2,'0.00%',catStart+1,catStart+R.cats.length);
  if(eh>=0){const a=eh+1,b=eh+R.emps.length;[[1,'0'],[2,'0'],[3,'0'],[4,'0.00%'],[5,CUR],[6,CUR],[7,CUR],[8,CUR],[9,CUR],[10,CUR],[11,'0.00%']].forEach(([c,z])=>fz(w1,c,z,a,b))}
  w1['!cols']=[30,20,12,12,14,16,14,16,14,14,14,10].map(wch=>({wch}));
  X.utils.book_append_sheet(wb,w1,'Resumo');
  // Dias
  const H=['Data','Dia','Início','Término','Horas (decimal)','Pacotes entregues','Insucessos','Taxa de sucesso','Valor por pacote','Ganho bruto','Bônus automático','Bônus manual',B?'Despesas (não atribuídas)':'Despesas',B?'Líquido (= bruto)':'Líquido','Paradas','Rotas','Observações'];
  // gestor: sem as colunas de despesas e de líquido (posições 12 e 13)
  const keepI=R.semDesp?[0,1,2,3,4,5,6,7,8,9,10,11,14,15,16]:[...Array(17).keys()],pick=row=>keepI.map(i=>row[i]);
  const A=[];A.push(pick(H));
  R.dias.forEach((d,i)=>{const r=i+2;A.push(pick([d.k.slice(8)+'/'+d.k.slice(5,7)+'/'+d.k.slice(0,4),DIAS[new Date(d.k+'T12:00:00').getDay()],d.ini||'',d.fim||'',d.hr,d.ent,d.fal,(d.ent+d.fal)?{t:'n',f:`F${r}/(F${r}+G${r})`,v:d.ent/(d.ent+d.fal)}:null,d.un==null?null:+d.un,d.gan,d.bauto,d.bman,d.dep,{t:'n',f:`J${r}-M${r}`,v:d.liq},d.par,d.nRot,d.obs]))});
  const n=R.dias.length, T=n+2, vtot=[0,0,0,0,s.hr,s.ent,s.fal,0,0,s.ger,R.dias.reduce((t,d)=>t+d.bauto,0),R.dias.reduce((t,d)=>t+d.bman,0),s.dep,s.liq,s.par,s.rotas];
  const tot=keepI.map((ci,j)=>ci===0?'Total':(ci<4||ci>15||ci===8)?null:ci===7?(s.tot?{t:'n',f:`F${T}/(F${T}+G${T})`,v:s.suc}:null):{t:'n',f:`SUM(${X.utils.encode_col(j)}2:${X.utils.encode_col(j)}${n+1})`,v:vtot[ci]});
  A.push(tot);
  const w2=X.utils.aoa_to_sheet(A);
  const fm=R.semDesp?{4:'0.00',5:'0',6:'0',7:'0.00%',8:CUR,9:CUR,10:CUR,11:CUR,12:'0.0',13:'0'}:{4:'0.00',5:'0',6:'0',7:'0.00%',8:CUR,9:CUR,10:CUR,11:CUR,12:CUR,13:CUR,14:'0.0',15:'0'};
  Object.entries(fm).forEach(([c,z])=>fz(w2,+c,z,1,n+1));
  w2['!cols']=pick([12,6,8,9,12,12,11,12,13,13,14,12,12,13,8,7,30]).map(wch=>({wch}));
  w2['!autofilter']={ref:X.utils.encode_range({s:{r:0,c:0},e:{r:n,c:keepI.length-1}})};
  X.utils.book_append_sheet(wb,w2,'Dias');
  // Rotas
  const RT=[['Data','Dia','Rota','Início','Término','Horas (decimal)','Pacotes entregues','Insucessos','Taxa de sucesso','Valor por pacote','Ganho dos pacotes','Valor fixo','Paradas','Empresa','Motorista']];
  R.dias.forEach(d=>{rotasDe(d.e).forEach((r,i)=>{const q=RT.length+1,ent=+r.ent||0,fal=+r.fal||0;
    RT.push([d.k.slice(8)+'/'+d.k.slice(5,7)+'/'+d.k.slice(0,4),DIAS[new Date(d.k+'T12:00:00').getDay()],nomeRota(r,i),r.ini||'',r.fim||'',Math.round(rotaHoras(r)*100)/100,ent,fal,(ent+fal)?{t:'n',f:`G${q}/(G${q}+H${q})`,v:ent/(ent+fal)}:null,r.un==null||r.un===''?null:+r.un,{t:'n',f:`G${q}*J${q}`,v:ent*(+r.un||0)},+r.fx||0,+r.par||0,empNome(r.emp||empresas()[0].id,r),motNome(r.mot||motoristas()[0].id,r)])})});
  const nr=RT.length-1, TR=nr+2, sm=(c,v)=>({t:'n',f:`SUM(${c}2:${c}${nr+1})`,v});
  const rs=k=>R.dias.reduce((t,d)=>t+rotasDe(d.e).reduce((a,r)=>a+(+r[k]||0),0),0);
  if(nr)RT.push(['Total',null,null,null,null,sm('F',R.dias.reduce((t,d)=>t+rotasDe(d.e).reduce((a,r)=>a+Math.round(rotaHoras(r)*100)/100,0),0)),sm('G',rs('ent')),sm('H',rs('fal')),(rs('ent')+rs('fal'))?{t:'n',f:`G${TR}/(G${TR}+H${TR})`,v:rs('ent')/(rs('ent')+rs('fal'))}:null,null,sm('K',R.dias.reduce((t,d)=>t+rotasDe(d.e).reduce((a,r)=>a+(+r.ent||0)*(+r.un||0),0),0)),sm('L',rs('fx')),sm('M',rs('par')),null,null]);
  const w4=X.utils.aoa_to_sheet(RT);if(nr)w4['!autofilter']={ref:`A1:O${nr+1}`};
  [[5,'0.00'],[6,'0'],[7,'0'],[8,'0.00%'],[9,CUR],[10,CUR],[11,CUR],[12,'0.0']].forEach(([c,z])=>fz(w4,c,z,1,RT.length-1));
  w4['!cols']=[12,6,20,8,9,12,12,11,12,13,14,12,8,18,18].map(wch=>({wch}));
  X.utils.book_append_sheet(wb,w4,'Rotas');
  // Despesas (só no relatório do próprio motorista)
  if(!R.semDesp){
  const D=[['Data','Tipo','Valor','%']], tt=R.itens.reduce((t,d)=>t+d.val,0);
  R.itens.forEach((d,i)=>D.push([d.k.slice(8)+'/'+d.k.slice(5,7)+'/'+d.k.slice(0,4),d.cat,d.val,{t:'n',f:`IF(C$${R.itens.length+2}=0,0,C${i+2}/C$${R.itens.length+2})`,v:tt?d.val/tt:0}]));
  const m=R.itens.length; if(m)D.push(['Total','',{t:'n',f:`SUM(C2:C${m+1})`,v:tt},{t:'n',f:`SUM(D2:D${m+1})`,v:tt?1:0}]);
  const w3=X.utils.aoa_to_sheet(D);fz(w3,2,CUR,1,m+1);fz(w3,3,'0.00%',1,m+1);w3['!cols']=[{wch:12},{wch:28},{wch:14},{wch:10}];
  if(m)w3['!autofilter']={ref:`A1:D${m+1}`};
  X.utils.book_append_sheet(wb,w3,'Despesas');
  }
  return X.write(wb,{bookType:'xlsx',type:'array'});
}
async function getDl(){if(dl)return dl;try{dl=await claude.use('downloads')}catch(e){}return dl}
async function salvar(nome,data,msgf=rmsg){
  const d=await getDl();
  if(d){
    try{const r=await d.save({filename:nome,data});msgf(r.status==='saved'?'Arquivo salvo: '+nome:'Arquivo enviado.')}
    catch(e){msgf(e&&e.code==='declined'?'Download cancelado.':'Não foi possível salvar o arquivo ('+((e&&e.code)||'erro')+').')}
    return;
  }
  // este navegador não oferece o recurso de download: tenta o método comum
  try{
    const mime=nome.endsWith('.csv')?'text/csv;charset=utf-8':nome.endsWith('.pdf')?'application/pdf':nome.endsWith('.json')?'application/json':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const u=URL.createObjectURL(new Blob([data],{type:mime}));
    const a=document.createElement('a');a.href=u;a.download=nome;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),30000);
    msgf('Arquivo gerado: '+nome+'. Procure na pasta Downloads do aparelho.');
  }catch(e){msgf('Download indisponível aqui. Abra o painel pelo app do Claude, ou use "Copiar dados para planilha".')}
}
async function copiarDados(R){
  const f=n=>(Math.round(n*100)/100).toFixed(2).replace('.',',');
  const sd=R.semDesp,cut=a=>sd?a.filter((_,i)=>i!==11&&i!==12):a;
  const L=[cut(['Data','Dia','Início','Término','Horas','Entregues','Insucessos','Taxa de sucesso','Valor por pacote','Ganho bruto','Bônus','Despesas','Líquido','Paradas','Rotas']).join('\t')];
  R.dias.forEach(d=>L.push(cut([d.k.slice(8)+'/'+d.k.slice(5,7)+'/'+d.k.slice(0,4),DIAS[new Date(d.k+'T12:00:00').getDay()],d.ini,d.fim,f(d.hr),d.ent,d.fal,(d.ent+d.fal)?f(d.ent/(d.ent+d.fal)*100)+'%':'',d.un==null?'':f(+d.un),f(d.gan),f(d.bon),f(d.dep),f(d.liq),f(d.par),d.nRot]).join('\t')));
  try{await navigator.clipboard.writeText(L.join('\n'));rmsg('Dados copiados. Cole numa planilha (Google Planilhas ou Excel).')}
  catch(e){rmsg('Não foi possível copiar neste navegador.')}
}
// PDF e Excel são pesados (≈1,3 MB): só são baixados na primeira exportação (e ficam em cache para uso offline)
const LIBS={pdf:['lib/jspdf.umd.min.js',()=>window.jspdf],xls:['lib/xlsx.full.min.js',()=>window.XLSX]},libP={};
function carregarLib(k){
  const [src,ok]=LIBS[k];if(ok())return Promise.resolve(true);
  return libP[k]||(libP[k]=new Promise(res=>{const s=document.createElement('script');s.src=src;s.onload=()=>res(!!ok());s.onerror=()=>{delete libP[k];res(false)};document.head.append(s)}));
}
async function exportar(kind){
  await garantirMes(relMonth);await garantirMes(dMes(relMonth,-1));
  const R=relData(relTipo==='m'?'m':qzSel,relMonth,{t:relEsc,id:relWho});
  if(!R.dias.length){rmsg('Sem registros neste período.');return}
  if(kind==='tsv'){copiarDados(R);return}
  try{
    if(kind==='pdf'){rmsg('Preparando o PDF…');if(!await carregarLib('pdf')){rmsg('A biblioteca de PDF não carregou. Verifique a conexão e tente de novo.');return}salvar(R.arquivo+'.pdf',pdfRel(R))}
    else{rmsg('Preparando o Excel…');if(!await carregarLib('xls')){rmsg('A biblioteca de Excel não carregou. Verifique a conexão e tente de novo.');return}salvar(R.arquivo+'.xlsx',xlsRel(R))}
  }catch(e){rmsg('Erro ao gerar o relatório.')}
}

/* ---------- backup (gestor) ---------- */
const bmsg=cmsg;
$('#bk_copy').onclick=async()=>{try{const b=await api('GET','/backup');await navigator.clipboard.writeText(JSON.stringify(b));bmsg('Backup copiado. Cole em um lugar seguro.')}catch(e){bmsg(e instanceof ApiErr?errMsg(e):'Não foi possível copiar neste navegador. Use "Baixar backup".')}};
$('#bk_dl').onclick=async()=>{try{const b=await api('GET','/backup');salvar('backup-entregas-'+hoje()+'.json',JSON.stringify(b),bmsg)}catch(e){bmsg(errMsg(e))}};
async function importar(txt){
  let o,nota='';try{o=JSON.parse(txt)}catch(e){bmsg('Backup inválido.');return}
  try{
    let r;
    if(o&&o.v===3)r=await api('POST','/backup',o);
    else if(o&&o.e&&typeof o.e==='object'){
      const mot=$('#bk_mot').value;if(!mot){bmsg('Este é um backup da versão antiga. Escolha o motorista que receberá os registros.');return}
      r=await api('POST','/backup',{modo:'v2',motorista:mot,e:o.e,m:o.m});
      // despesas não vão ao servidor: se o motorista escolhido é quem está usando este aparelho, guardam-se aqui
      const src={};Object.entries(o.e).forEach(([k,v])=>{const L=despDe(v||{});if(L.length)src[k]=L});
      const lim=limparDesp(src);
      if(lim.n&&eu.motorista&&mot===eu.id){Object.assign(DESPL,lim.out);gravDesp();nota=' '+lim.n+(lim.n===1?' dia com despesas ficou':' dias com despesas ficaram')+' só neste aparelho'+(modoP?'.':' (veja em Conta › Modo de uso › Motorista).')}
      else if(lim.n)nota=' As despesas do backup não foram importadas: ficam só no aparelho de cada motorista.';
    }else{bmsg('Backup inválido.');return}
    await carregar(true);$('#bk_txt').value='';openCfg();
    bmsg((r.dias||0)+((r.dias||0)===1?' dia importado.':' dias importados.')+(r.empresas?' '+r.empresas+(r.empresas===1?' empresa importada.':' empresas importadas.'):'')+(r.ignorados?' '+r.ignorados+(r.ignorados===1?' ignorado.':' ignorados.'):'')+nota);
  }catch(e){bmsg(errMsg(e))}
}
$('#bk_imp').onclick=()=>{const t=$('#bk_txt').value.trim();if(t)importar(t);else bmsg('Cole o backup na caixa acima, ou escolha o arquivo.')};
$('#bk_file').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>importar(String(r.result));r.readAsText(f);e.target.value=''};

const TEMAK='entregas_tema';
const temaAtual=()=>{try{const t=localStorage.getItem(TEMAK);return t==='claro'||t==='escuro'?t:'auto'}catch(e){return 'auto'}};
function setTema(v){
  try{if(v==='auto')localStorage.removeItem(TEMAK);else localStorage.setItem(TEMAK,v)}catch(e){}
  if(v==='claro'||v==='escuro')document.documentElement.setAttribute('data-tema',v);else document.documentElement.removeAttribute('data-tema');
}
function limparDesp(d){
  const out={};let n=0;
  Object.entries(d||{}).forEach(([k,L])=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(k)||!Array.isArray(L))return;
    const l=L.slice(0,60).map(x=>({cat:CATS.includes(x&&x.cat)?x.cat:'Outros',val:Math.min(1e6,+(x&&x.val)||0)})).filter(x=>x.val>0);
    if(l.length){out[k]=l;n++}
  });
  return {out,n};
}
function setModo(v){
  try{if(v==='motorista')localStorage.setItem(MODOK,'motorista');else localStorage.removeItem(MODOK)}catch(e){}
  if(!ultBoot)return;
  resEmp='';aplicarBoot(ultBoot);view='conta';setSt();render();
}
function cardDesp(){
  const c=mk$('div',null,'card'),ks=Object.keys(DESPL),tot=ks.reduce((t,k)=>t+DESPL[k].reduce((a,d)=>a+(+d.val||0),0),0);
  c.append(mk$('b','Despesas deste aparelho'),
    mk$('div','Suas despesas ficam só neste aparelho: não vão para o servidor e o gestor não as vê. O app guarda uma cópia automática por semana (as 4 últimas), também só neste aparelho. Para não perder tudo se trocar de aparelho ou limpar os dados do navegador, baixe um arquivo de backup de vez em quando.','mut'),
    mk$('div',ks.length?ks.length+(ks.length===1?' dia com despesas':' dias com despesas')+' · total '+brl(tot):'Nenhuma despesa guardada ainda.','mut'),
    mk$('div',(()=>{const A=bkpAutoLer(),u=A.length?A[A.length-1].d:'';return u?'Backup automático semanal: última cópia em '+dbr(u)+'/'+u.slice(0,4)+'.':(ks.length?'Backup automático semanal: a primeira cópia será feita em breve.':'')})(),'mut'),
    mk$('div',ultBkpDesp()?'Último arquivo baixado: '+dbr(ultBkpDesp())+'/'+ultBkpDesp().slice(0,4)+'.':'','mut'));
  const msg=mk$('div',null,'mut'),r=mk$('div',null,'row bkr'),f=document.createElement('input');
  msg.style.marginTop='8px';r.style.marginTop='8px';f.type='file';f.accept='.json,application/json';f.hidden=true;
  const b1=mk$('button','Baixar backup');b1.type='button';
  b1.onclick=()=>{if(!ks.length){msg.textContent='Ainda não há despesas para guardar.';return}salvar('despesas-'+hoje()+'.json',JSON.stringify({v:1,t:'despesas',d:DESPL}),t=>{msg.textContent=t});try{localStorage.setItem(BKD(),hoje())}catch(e){}};
  const b2=mk$('button','Restaurar backup');b2.type='button';b2.onclick=()=>f.click();
  f.onchange=()=>{const fl=f.files[0];if(!fl)return;const rd=new FileReader();
    rd.onload=()=>{
      let o;try{o=JSON.parse(String(rd.result))}catch(e){msg.textContent='Arquivo inválido.';return}
      if(!o||o.t!=='despesas'||typeof o.d!=='object'){msg.textContent='Este não é um backup de despesas.';return}
      const lim=limparDesp(o.d);Object.assign(DESPL,lim.out);gravDesp();
      Object.keys(docs).forEach(k=>{if(docs[k][eu.id])docs[k][eu.id]=comDesp(k,eu.id,docs[k][eu.id])});rebuild();
      drawConta();const m2=$('#v-conta .dmsg');if(m2)m2.textContent=lim.n+(lim.n===1?' dia com despesas restaurado.':' dias com despesas restaurados.');
    };rd.readAsText(fl);f.value=''};
  const b3=mk$('button','Restaurar cópia automática');b3.type='button';
  b3.onclick=()=>{const A=bkpAutoLer();if(!A.length){msg.textContent='Ainda não há cópia automática.';return}
    const u=A[A.length-1],lim=limparDesp(u.x);Object.assign(DESPL,lim.out);gravDesp();
    Object.keys(docs).forEach(k=>{if(docs[k][eu.id])docs[k][eu.id]=comDesp(k,eu.id,docs[k][eu.id])});rebuild();
    drawConta();const m2=$('#v-conta .dmsg');if(m2)m2.textContent=lim.n+(lim.n===1?' dia com despesas restaurado':' dias com despesas restaurados')+' da cópia de '+dbr(u.d)+'/'+u.d.slice(0,4)+'.'};
  r.append(b1,b2,b3,f);msg.className='mut dmsg';c.append(r,msg);return c;
}
function drawConta(){
  const p=[eu.gestor?'Gestor':'',eu.motorista?'Motorista':''].filter(Boolean).join(' + ');
  const n=obMeus().length;
  const box=$('#v-conta');box.innerHTML='';box.append(mk$('h2','Conta'));
  const c=mk$('div',null,'card');
  c.append(mk$('b',eu.nome||eu.email),mk$('div',eu.email,'mut'),mk$('div','Perfil: '+p,'mut'));
  const vp=[eu.veic,eu.placa].filter(Boolean).join(' - ');if(eu.motorista&&vp)c.append(mk$('div','Veículo: '+vp,'mut'));
  box.append(c);
  if(n){const w=mk$('div',null,'card');w.append(mk$('div',plu(n,'alteração','alterações')+' aguardando envio. Serão enviadas quando houver conexão.','mut'));const b=mk$('button','Enviar agora');b.type='button';b.style.marginTop='8px';b.onclick=async()=>{await flush();await carregar(true);drawConta()};w.append(b);box.append(w)}
  if(eu.gestor&&eu.motorista){
    const mc=mk$('div',null,'card');mc.append(mk$('b','Modo de uso'));
    const mt=mk$('div',null,'tabs');mt.style.margin='8px 0 0';
    [['gestor','Gestor'],['motorista','Motorista']].forEach(([v,t])=>{const b=mk$('button',t);b.type='button';b.dataset.modo=v;if((v==='motorista')===modoP)b.className='on';b.onclick=()=>setModo(v);mt.append(b)});
    mc.append(mt,mk$('div','Gestor: todos os motoristas e empresas, sem despesas. Motorista: só os seus dias, com as suas despesas, que ficam neste aparelho.','mut'));box.append(mc);
  }
  if(!isG()&&eu.motorista)box.append(cardDesp());
  const tc=mk$('div',null,'card');tc.append(mk$('b','Tema'));
  const tg=mk$('div',null,'tabs');tg.style.margin='8px 0 0';
  [['claro','Claro'],['escuro','Escuro'],['auto','Automático']].forEach(([v,t])=>{const b=mk$('button',t);b.type='button';b.dataset.tema=v;if(v===temaAtual())b.className='on';b.onclick=()=>{setTema(v);tg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))};tg.append(b)});
  tc.append(tg,mk$('div','Automático segue o tema do seu aparelho. A escolha vale neste aparelho.','mut'));box.append(tc);
  const s=mk$('button','Sair');s.type='button';s.onclick=sair;box.append(s);
}

// ao voltar para o app (depois de 1 min), atualiza pedidos, liberações e dados — sem interromper quem está digitando
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&eu)bkpAuto();if(!document.hidden&&eu&&Date.now()-ultAtu>60000&&!document.querySelector('dialog[open]'))carregar(true)});
init();
