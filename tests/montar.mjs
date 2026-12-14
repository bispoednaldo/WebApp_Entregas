// monta o index.html com os scripts locais embutidos (o jsdom não busca arquivos); as bibliotecas pesadas (PDF/Excel) são carregadas sob demanda
import fs from 'node:fs';
const pub = (p) => new URL('../public/' + p, import.meta.url);
export function montarHtml() {
  return fs.readFileSync(pub('index.html'), 'utf8').replace(/<script src="((?:js|lib)\/[^"]+)"><\/script>/g, (m, f) => '<script>' + fs.readFileSync(pub(f), 'utf8').replace(/<\/script>/g, '<\\/script>') + '</script>');
}
