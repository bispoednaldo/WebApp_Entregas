// Cálculo do dia (horas, bônus e ganho). É o MESMO arquivo no app e na API:
// o servidor recalcula tudo com estas funções, então os números não dependem do aparelho do motorista.
(function (root, factory) {
  var x = factory();
  if (typeof module === 'object' && module.exports) module.exports = x;
  else root.CALC = x;
})(typeof self !== 'undefined' ? self : this, function () {
  function horas(ini, fim) {
    if (!ini || !fim) return null;
    var a = ini.split(':').map(Number), c = fim.split(':').map(Number);
    var m = (c[0] * 60 + c[1]) - (a[0] * 60 + a[1]);
    if (m < 0) m += 1440; // virou a meia-noite
    return m / 60;
  }
  var rotaHoras = function (r) { var h = horas(r.ini, r.fim); return h != null ? h : (+r.hr || 0); };
  var valRegra = function (r, ent) {
    return r.tipo === 'fixo' ? (+r.val || 0) : r.tipo === 'todos' ? ent * (+r.val || 0) : (ent - (+r.min || 0) + 1) * (+r.val || 0);
  };
  // regras que valem no dia: acumulativas somam; entre as condicionais vale só a de maior faixa atingida
  function regrasAplicadas(k, ent, regs) {
    if (!k) return [];
    var dw = new Date(k + 'T12:00:00').getDay();
    var ap = (regs || []).filter(function (r) {
      return (+r.dia === -1 || +r.dia === dw) && ent >= (+r.min || 0) && (!r.ini || k >= r.ini) && (!r.fim || k <= r.fim);
    });
    var out = ap.filter(function (r) { return r.modo !== 'cond'; }), cs = ap.filter(function (r) { return r.modo === 'cond'; });
    if (cs.length) out.push(cs.reduce(function (a, c) {
      var ma = +a.min || 0, mc = +c.min || 0;
      return (mc > ma || (mc === ma && valRegra(c, ent) > valRegra(a, ent))) ? c : a;
    }));
    return out;
  }
  var bonusAuto = function (k, ent, regs) {
    return regrasAplicadas(k, ent, regs).reduce(function (a, r) { return a + valRegra(r, ent); }, 0);
  };
  // ctx: { E: empresas, mdef: id do motorista padrão, empNome(id, rota), motNome(id, rota) }
  function montarDia(k, rotas, desp, obs, old, ctx) {
    var E = ctx.E, def = E[0].id, mdef = ctx.mdef;
    var R = rotas.map(function (r) {
      var id = r.emp || def, mid = r.mot || mdef;
      var o = { nome: String(r.nome || '').trim().slice(0, 40), emp: id, en: ctx.empNome(id, r).slice(0, 40), mot: mid, mn: ctx.motNome(mid, r).slice(0, 40),
        un: +r.un || 0, fx: +r.fx || 0, ent: +r.ent || 0, fal: +r.fal || 0, par: +r.par || 0, km: +r.km || 0, bex: +r.bex || 0, ini: r.ini || '', fim: r.fim || '' };
      o.hr = Math.round(rotaHoras({ ini: o.ini, fim: o.fim, hr: r.hr }) * 100) / 100;
      return o;
    });
    var sum = function (f) { return R.reduce(function (a, r) { return a + (+r[f] || 0); }, 0); };
    var ent = sum('ent'), pk = R.reduce(function (a, r) { return a + r.ent * r.un; }, 0), base = pk + sum('fx');
    var grp = {};
    R.forEach(function (r) { var g = grp[r.mot + '|' + r.emp] || (grp[r.mot + '|' + r.emp] = { m: r.mot, e: r.emp, n: 0 }); g.n += r.ent; });
    var oldL = old && Array.isArray(old.bonL) ? old.bonL : null;
    var leg = old && !oldL && old.bonE && typeof old.bonE === 'object' ? Object.assign({}, old.bonE) : null;
    var bonL = Object.keys(grp).map(function (key) {
      var g = grp[key], em = E.find(function (x) { return x.id === g.e; }), v;
      if (em) v = bonusAuto(k, g.n, em.regras);
      else {
        var o = oldL && oldL.find(function (b) { return b.m === g.m && b.e === g.e; });
        var lv = leg ? (+leg[g.e] || 0) : 0;
        v = o ? (+o.v || 0) : lv;
        if (leg) delete leg[g.e];
      }
      return { m: g.m, e: g.e, v: v };
    });
    var bonE = {}; bonL.forEach(function (b) { bonE[b.e] = (bonE[b.e] || 0) + b.v; });
    var bon = bonL.reduce(function (a, b) { return a + b.v; }, 0);
    var dsp = desp.filter(function (d) { return +d.val > 0; }).map(function (d) { return { cat: d.cat, val: +d.val, mot: d.mot || mdef }; });
    var v = { rotas: R, ent: ent, fal: sum('fal'), par: sum('par'), km: sum('km'), hr: Math.round(sum('hr') * 100) / 100,
      ini: R.map(function (r) { return r.ini; }).filter(Boolean).sort()[0] || '', fim: R.map(function (r) { return r.fim; }).filter(Boolean).slice(-1)[0] || '',
      bex: sum('bex'), obs: obs || '', desp: dsp, dep: dsp.reduce(function (a, d) { return a + d.val; }, 0),
      un: ent ? Math.round(pk / ent * 100) / 100 : (R[0] ? R[0].un : 0), bon: bon, bonE: bonE, bonL: bonL };
    v.gan = base + v.bon + v.bex; v.base = base;
    return v;
  }
  return { horas: horas, rotaHoras: rotaHoras, valRegra: valRegra, regrasAplicadas: regrasAplicadas, bonusAuto: bonusAuto, montarDia: montarDia };
});
