// 30/11/2026: Anthropic retira modelos (claude-sonnet-4-5 se retiró el 30/11/2026 y dejó a Daniela sin IA).
// Este módulo evita que vuelva a pasar: si el modelo configurado ya no existe (error 404), consulta la lista
// de modelos de la cuenta y usa el más nuevo de la misma familia (sonnet / haiku / opus). Lo recuerda en memoria.
// Para fijar uno a mano: variables de Render WASAPI_MODELO, CHAT_ANALISIS_MODELO, ANTHROPIC_MODEL.
const API = 'https://api.anthropic.com/v1';
const reemplazos = {}; // modelo retirado → modelo vigente
const familia = (m) => (/haiku/i.test(m) ? 'haiku' : /opus/i.test(m) ? 'opus' : 'sonnet');
const cabeceras = () => ({ 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' });

async function modeloVigente(retirado) {
  if (reemplazos[retirado]) return reemplazos[retirado];
  const r = await fetch(API + '/models?limit=100', { headers: cabeceras() });
  const j = await r.json().catch(() => ({}));
  const lista = (j.data || []).filter((m) => m && m.id).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const f = familia(retirado);
  const elegido = (lista.find((m) => m.id.includes(f)) || lista.find((m) => m.id.includes('sonnet')) || lista[0] || {}).id;
  if (!elegido) throw new Error('El modelo ' + retirado + ' ya no existe y no pude consultar los modelos vigentes de Anthropic.');
  reemplazos[retirado] = elegido;
  console.warn(`[modelo_ia] ${retirado} ya no existe; uso ${elegido}`);
  return elegido;
}
const esModeloRetirado = (status, msg) => status === 404 && /model/i.test(String(msg || ''));

// POST /v1/messages con reintento automático si el modelo fue retirado. Devuelve el JSON de la respuesta.
async function mensajes(body) {
  if (reemplazos[body.model]) body = Object.assign({}, body, { model: reemplazos[body.model] });
  for (let intento = 0; intento < 2; intento++) {
    const r = await fetch(API + '/messages', { method: 'POST', headers: cabeceras(), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const msg = (j.error && j.error.message) || ('IA ' + r.status);
    if (intento === 0 && esModeloRetirado(r.status, msg)) { body = Object.assign({}, body, { model: await modeloVigente(body.model) }); continue; }
    throw new Error(msg);
  }
}
module.exports = { mensajes, modeloVigente, esModeloRetirado, reemplazos };
