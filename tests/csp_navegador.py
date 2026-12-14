"""Teste em navegador real (Chromium) com a política de conteúdo (CSP) do _headers ligada.
Confere: o app abre, o PDF e o Excel são gerados, nada é bloqueado, e a CSP realmente barra script de fora.
Uso: pip install playwright && playwright install chromium && python3 tests/csp_navegador.py"""
import json, mimetypes, pathlib, re, sys
from playwright.sync_api import sync_playwright

RAIZ = pathlib.Path(__file__).resolve().parent.parent
PUB = RAIZ / 'public'
CSP = re.search(r'Content-Security-Policy: (.+)', (PUB / '_headers').read_text()).group(1).strip()
EMP = [{"id": "e1", "nome": "J&T Mooca", "un": 2.5, "fx": 0, "metaGanho": 5000, "metaSuc": 98, "regras": []}]

def boot(gestor):
    me = {"id": "u1", "email": "a@x.com", "nome": "Teste", "gestor": gestor, "motorista": not gestor, "veic": "", "placa": "", "emps": ["e1"], "ativo": True}
    us = [me] if not gestor else [me, {**me, "id": "u2", "gestor": False, "motorista": True, "nome": "Zeddie", "email": "z@x.com"}]
    mot = "u2" if gestor else "u1"
    def dia(n, f): return {"ent": n, "fal": f, "par": 0, "km": 20, "hr": 6, "gan": n * 2.5, "dep": 0, "bon": 0, "desp": [], "bonL": [], "bonE": {},
                           "rotas": [{"emp": "e1", "en": "J&T Mooca", "mot": mot, "mn": "Z", "un": 2.5, "ent": n, "fal": f, "km": 20, "hr": 6, "ini": "08:00", "fim": "14:00"}]}
    dias = [{"mot": mot, "data": d, "dia": dia(n, f)} for d, n, f in [("2026-12-02", 120, 6), ("2026-12-03", 125, 9), ("2026-12-13", 200, 10)]]
    return {"eu": me, "config": {"empresas": EMP}, "usuarios": us, "dias": dias, "desde": "2026-09-15", "meses": ["2026-12"], "fechamento": {"fechados": [], "liberacoes": []}}

def servir(r, gestor):
    url = r.request.url
    if '/api/' in url:
        corpo = boot(gestor) if '/api/boot' in url else ({"dias": []} if '/api/dias' in url else {"ok": True, "itens": [], "mais": False})
        return r.fulfill(status=200, content_type='application/json', body=json.dumps(corpo))
    caminho = re.sub(r'^https?://[^/]+', '', url).split('?')[0]
    f = PUB / (caminho.lstrip('/') or 'index.html')
    if not f.is_file(): return r.fulfill(status=404, body='')
    tipo = mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
    r.fulfill(status=200, body=f.read_bytes(), headers={'content-type': tipo, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff'})

ok = True
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, g in (('gestor', True), ('motorista', False)):
        ctx = b.new_context(viewport={'width': 412, 'height': 900}, accept_downloads=True, service_workers='block')
        pg = ctx.new_page(); erros = []
        pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.route('**/*', (lambda gg: (lambda r: servir(r, gg)))(g))
        pg.add_init_script("Date.now=(()=>{const o=Date.now,t=new Date('2026-12-14T12:00:00').getTime()-o();return()=>o()+t})();")
        pg.goto('http://app.test/', wait_until='load'); pg.wait_for_selector('#st:has-text("' + nome + '")', timeout=8000)
        (pg.click('#nav [data-v=mais]'), pg.click('#v-mais [data-v=rel]')) if g else pg.click('#nav [data-v=rel]'); pg.click('[data-rt=m]')
        baixados = []
        for tipo in ('pdf', 'xls'):
            with pg.expect_download(timeout=8000) as d: pg.click(f'[data-r={tipo}]')
            baixados.append(d.value.suggested_filename)
        viol = pg.evaluate("""() => new Promise(res => { document.addEventListener('securitypolicyviolation', e => res(e.violatedDirective)); const s = document.createElement('script'); s.src = 'https://evil.example/x.js'; document.head.append(s); setTimeout(() => res('NAO_BLOQUEOU'), 2000) })""")
        bloq = [e for e in erros if 'Content Security Policy' in e or 'Refused' in e]
        bom = len(baixados) == 2 and viol.startswith('script-src') and not [e for e in erros if 'evil.example' not in e]
        print(nome, '| downloads:', baixados, '| script externo barrado por:', viol, '| erros inesperados:', [e for e in erros if 'evil.example' not in e], '| OK' if bom else '| FALHOU')
        ok = ok and bom
    b.close()
sys.exit(0 if ok else 1)
