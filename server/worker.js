// Entrada do Worker: /api/* vai para a API; o resto é servido como arquivos estáticos (pasta public/)
import { handle } from './api.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return handle(request, env);
    return env.ASSETS.fetch(request);
  },
};
