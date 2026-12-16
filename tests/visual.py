# Regressão visual: compara capturas com as de referência em tests/visual/. Uso:
#   python3 tests/visual.py            compara (falha se mais de 0,6% dos pixels mudarem)
#   python3 tests/visual.py --update   regrava as referências (depois de conferir a mudança com os próprios olhos)
import sys, pathlib
from PIL import Image, ImageChops
AQUI = pathlib.Path(__file__).resolve().parent
src = (AQUI / 'desktop_navegador.py').read_text().split('with sync_playwright')[0].replace("pathlib.Path(__file__)", "pathlib.Path(r'%s')" % (AQUI / 'desktop_navegador.py'))
exec(src)
from playwright.sync_api import sync_playwright
REF = AQUI / 'visual'; REF.mkdir(exist_ok=True)
ATUALIZA = '--update' in sys.argv
CASOS = [  # nome, gestor?, largura, altura, ações
    ('m_gestor_res', True, 390, 844, "setView('res')"), ('m_gestor_dias', True, 390, 844, "setView('dias')"),
    ('m_gestor_mot', True, 390, 844, "setView('mot')"), ('m_gestor_rel', True, 390, 844, "setView('rel')"),
    ('m_motorista_res', False, 390, 844, "setView('res')"), ('m_motorista_dias', False, 390, 844, "setView('dias')"),
    ('d_gestor_res', True, 1440, 900, "setView('res')"), ('d_gestor_mot', True, 1440, 900, "setView('mot')"),
    ('d_gestor_dias', True, 1440, 900, "setView('dias')"), ('d_form', True, 1440, 900, "openForm()"),
]
falhas = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, g, w, h, acao in CASOS:
        pg, e = abrir(b, g, w, h); pg.evaluate(acao); pg.wait_for_timeout(500)
        arq = REF / (nome + '.png'); novo = REF / (nome + '.novo.png'); pg.screenshot(path=str(novo),caret='initial',animations='disabled')
        if ATUALIZA or not arq.exists():
            novo.replace(arq); print('referência gravada:', nome); continue
        a, c = Image.open(arq).convert('RGB'), Image.open(novo).convert('RGB')
        if a.size != c.size: falhas.append(f'{nome}: tamanho {a.size} -> {c.size}'); continue
        d = ImageChops.difference(a, c).convert('L').point(lambda v: 255 if v > 24 else 0)
        frac = sum(1 for v in d.getdata() if v) / (a.width * a.height)
        if frac > 0.006:
            d.save(REF / (nome + '.diff.png')); falhas.append(f'{nome}: {frac*100:.2f}% dos pixels mudaram (veja {nome}.novo.png e {nome}.diff.png)')
        else:
            novo.unlink()
    b.close()
if falhas:
    print('\n'.join(falhas)); sys.exit(1)
print('regressão visual OK' if not ATUALIZA else 'referências atualizadas')
