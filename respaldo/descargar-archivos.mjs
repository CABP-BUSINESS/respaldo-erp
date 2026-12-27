// Descarga los archivos del depósito "archivos" de Supabase a una carpeta local,
// conservando sus rutas. Lo usa el respaldo automático.
// Uso: SUPABASE_URL=... SUPABASE_SECRET=... node descargar-archivos.mjs <carpeta> [lista]
//   lista: archivo con una ruta por línea (la lista tomada junto con la exportación de la base).
//          Se descargan exactamente esas rutas, para que el respaldo sea una foto de ese momento.
//          Sin lista, se recorre todo el depósito.
//   Las rutas que ya no existen (404: eliminadas durante el respaldo) se anotan en el archivo NO_ENCONTRADOS
//   para que el flujo las verifique contra la base; no detienen la descarga.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const URL_BASE = process.env.SUPABASE_URL?.replace(/\/$/, '');
const CLAVE = process.env.SUPABASE_SECRET;
const DESTINO = process.argv[2];
const LISTA = process.argv[3];
const DEPOSITO = 'archivos';
if (!URL_BASE || !CLAVE || !DESTINO) { console.error('Faltan SUPABASE_URL, SUPABASE_SECRET o la carpeta de destino'); process.exit(1); }

// Claves nuevas (sb_secret_…) van solo en apikey; las antiguas (JWT) también como Bearer
const cab = { apikey: CLAVE, ...(CLAVE.startsWith('eyJ') ? { Authorization: `Bearer ${CLAVE}` } : {}) };

async function listar(prefijo) {
  const todo = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${URL_BASE}/storage/v1/object/list/${DEPOSITO}`, {
      method: 'POST', headers: { ...cab, 'content-type': 'application/json' },
      body: JSON.stringify({ prefix: prefijo, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    if (!r.ok) throw new Error(`Listar ${prefijo || '/'}: ${r.status} ${await r.text()}`);
    const lote = await r.json();
    todo.push(...lote);
    if (lote.length < 1000) return todo;
  }
}

let n = 0, bytes = 0;
const noEncontrados = [];
// Avance para el ERP (barra del respaldo en curso): cada 20 archivos. Si falla, no interrumpe la descarga.
const TOTAL = +process.env.AVANCE_TOTAL || 0;
async function avance() {
  if (!TOTAL) return;
  try {
    await fetch(`${URL_BASE}/rest/v1/rpc/avance_respaldo`, { method: 'POST', headers: { ...cab, 'content-type': 'application/json' },
      body: JSON.stringify({ p: { etapa: 'Descargando archivos adjuntos', pct: 50 + Math.round(15 * n / TOTAL), detalle: `${n} de ${TOTAL}` } }) });
  } catch { /* sin avance */ }
}

async function descargar(ruta) {
  const r = await fetch(`${URL_BASE}/storage/v1/object/${DEPOSITO}/${ruta.split('/').map(encodeURIComponent).join('/')}`, { headers: cab });
  if (LISTA && (r.status === 404 || r.status === 400)) { await r.arrayBuffer().catch(() => {}); noEncontrados.push(ruta); return; }
  if (!r.ok) throw new Error(`Descargar ${ruta}: ${r.status}`);
  const datos = Buffer.from(await r.arrayBuffer());
  const archivo = join(DESTINO, ruta);
  await mkdir(dirname(archivo), { recursive: true });
  await writeFile(archivo, datos);
  n++; bytes += datos.length;
  if (n % 20 === 0) await avance();
}

async function recorrer(prefijo) {
  for (const item of await listar(prefijo)) {
    const ruta = prefijo ? `${prefijo}/${item.name}` : item.name;
    if (item.id === null) { await recorrer(ruta); continue; }   // carpeta
    await descargar(ruta);
  }
}

await mkdir(DESTINO, { recursive: true });
if (LISTA) {
  const rutas = (await readFile(LISTA, 'utf8')).split('\n').filter(Boolean);
  for (const ruta of rutas) await descargar(ruta);
} else {
  await recorrer('');
}
if (process.env.NO_ENCONTRADOS) await writeFile(process.env.NO_ENCONTRADOS, noEncontrados.map((r) => r + '\n').join(''));
console.log(`Archivos descargados: ${n} (${(bytes / 1048576).toFixed(1)} MB)` + (noEncontrados.length ? ` · no encontrados: ${noEncontrados.length}` : ''));
