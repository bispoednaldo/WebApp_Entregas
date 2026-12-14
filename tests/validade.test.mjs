import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { JSDOM } = createRequire(import.meta.url)('jsdom');
import { handle } from '../server/api.js';
import { novoD1 } from './d1shim.mjs';
import { criarEmissor } from './jwt.mjs';
const TEAM='e.cloudflareaccess.com',AUD='a',em=criarEmissor(TEAM,AUD);
const rf=globalThis.fetch;globalThis.fetch=async(u,...r)=>String(u).includes('certs')?new Response(JSON.stringify(em.jwks)):rf(u,...r);
const env={DB:novoD1(new URL('../schema.sql',import.meta.url).pathname),TEAM_DOMAIN:TEAM,POLICY_AUD:AUD,GESTOR_INICIAL:'g@x.com'};
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8').replace('<script src="lib/calc.js"></script>', () => '<script>' + fs.readFileSync(new URL('../public/lib/calc.js', import.meta.url), 'utf8') + '</script>').replace(/<script src=[^>]*><\/script>/g,'');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://app.exemplo.com/',pretendToBeVisual:true,beforeParse(w){
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};w.scrollTo=()=>{};
  w.fetch=async(url,o={})=>{const r=await handle(new Request('https://app.exemplo.com'+url,{method:o.method||'GET',headers:{...(o.headers||{}),'cf-access-jwt-assertion':em.emitir('g@x.com')},body:o.body}),env);return{type:'basic',status:r.status,ok:r.ok,headers:r.headers,json:()=>r.json()}}}});
const w=dom.window,d=w.document;await sleep(150);
const ev=(el,t)=>el.dispatchEvent(new w.Event(t)),type=(el,v)=>{el.value=v;ev(el,'input')},q=s=>d.querySelector(s),tab=(a,v)=>q(`[data-${a}="${v}"]`).click();
const btn=(root,t)=>[...root.querySelectorAll('button')].find(b=>b.textContent===t);
q('#nav [data-v=mais]').click();tab('ct','emp');btn(q('#ep-list'),'+ Adicionar empresa').click();type(q('#e_nome'),'Alfa');tab('st','bon');
btn(q('#l-bon'),'+ Adicionar regra').click();
assert.match(q('#l-bon').textContent,/acumulativa ou condicional/);
q('#l-bon button[data-modo=acum]').click();
assert.match(q('#l-bon').textContent,/tem validade/);
q('#l-bon button[data-val=sim]').click();
let r=q('#l-bon .f2');const ins=[...r.querySelectorAll('input')].filter(i=>i.type==='number'||i.inputMode==='decimal');type(r.querySelector('input[type=text]'),'Campanha de Natal');
assert.equal(r.querySelectorAll('input[type=date]').length,2);
type(ins[0],70);const se=r.querySelectorAll('select');se[1].value='fixo';ev(se[1],'change');type(ins[1],50);
// salvar sem datas -> bloqueia
q('#ep-edit .csave').click();await sleep(100);
assert.match(q('#ep-edit .cmsg').textContent,/início e fim/);
const dts=[...q('#l-bon .f2').querySelectorAll('input[type=date]')];type(dts[0],'2026-12-10');type(dts[1],'2026-12-20');
// segunda regra recorrente
btn(q('#l-bon'),'+ Adicionar regra').click();q('#l-bon button[data-modo=acum]').click();q('#l-bon button[data-val=nao]').click();
const rr=[...d.querySelectorAll('#l-bon .f2')][1];assert.equal(rr.querySelectorAll('input[type=date]').length,0);
const rin=[...rr.querySelectorAll('input')].filter(i=>i.type==='number'||i.inputMode==='decimal');type(rr.querySelector('input[type=text]'),'Meta mensal');type(rin[0],100);const s2=rr.querySelectorAll('select');s2[1].value='fixo';ev(s2[1],'change');type(rin[1],10);
tab('st','val');tab('vt','pct');type(q('#l-pct input'),'4.5');
q('#ep-edit .csave').click();await sleep(200);
const regras=w.eval('meta.empresas[0].regras');
assert.equal(regras[0].ini,'2026-12-10');assert.equal(regras[0].fim,'2026-12-20');assert.equal(regras[1].ini,undefined);
const b=k=>w.eval(`bonusAuto('${k}',120,meta.empresas[0].regras)`);
assert.equal(regras[0].nome,'Campanha de Natal');assert.equal(regras[1].nome,'Meta mensal');
assert.deepEqual(w.eval("regrasAplicadas('2026-12-15',120,meta.empresas[0].regras).map(r=>r.nome)"),['Campanha de Natal','Meta mensal']);
assert.equal(b('2026-12-09'),10);  // antes do período: só a recorrente
assert.equal(b('2026-12-10'),60);  // início inclusivo
assert.equal(b('2026-12-20'),60);  // fim inclusivo
assert.equal(b('2026-12-21'),10);  // depois
console.log('validade de bonificação OK');process.exit(0);
