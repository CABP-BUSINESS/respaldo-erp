// Sube el respaldo cifrado a la carpeta «Respaldos ERP» del Google Drive de la empresa y aplica la retención:
// se conservan los 7 respaldos más recientes y el primero de cada mes (renombrado «(mensual)»), para siempre.
// Usa OAuth de la cuenta de la empresa con el permiso mínimo drive.file: solo ve los archivos y carpetas que
// esta tarea crea. La carpeta se identifica por su ID (puede moverse o renombrarse); si no existe, se crea.
//
// Uso: DRIVE_CLIENT_ID=… DRIVE_CLIENT_SECRET=… DRIVE_REFRESH_TOKEN=… [DRIVE_CARPETA_ID=…]
//      node subir-drive.mjs <archivo.tar.gz.gpg> <AAAA-MM-DD_HHMM> <resultado.json>
import { readFile, writeFile, stat } from 'node:fs/promises';

const [ARCHIVO, FECHA, SALIDA] = process.argv.slice(2);
const { DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN } = process.env;
const API = 'https://www.googleapis.com/drive/v3';
const NOMBRE_CARPETA = 'Respaldos ERP';
const DIARIOS = 7;
const EMPRESA = (process.env.EMPRESA_NOMBRE || 'Empresa').trim();
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATRON = new RegExp(String.raw`^Respaldo ERP ${esc(EMPRESA)} (\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2})( \(mensual\))?\.tar\.gz\.gpg$`);
const resultado = { drive_ok: false };
const guardar = () => writeFile(SALIDA, JSON.stringify(resultado));

export const nombreArchivo = (f) => `Respaldo ERP ${EMPRESA} ${f.slice(0, 10)} ${f.slice(11, 13)}.${f.slice(13, 15)}.tar.gz.gpg`;

// Decide qué conservar: los DIARIOS más recientes y el primero de cada mes. Devuelve {borrar, mensuales}.
export function retencion(archivos) {
  const l = archivos.map((a) => ({ ...a, m: a.name.match(PATRON) })).filter((a) => a.m)
    .map((a) => ({ ...a, clave: `${a.m[1]}-${a.m[2]}-${a.m[3]} ${a.m[4]}${a.m[5]}`, mes: `${a.m[1]}-${a.m[2]}`, mensual: !!a.m[6] }))
    .sort((a, b) => (a.clave < b.clave ? 1 : a.clave > b.clave ? -1 : 0));
  const recientes = new Set(l.slice(0, DIARIOS).map((a) => a.id));
  const primeros = new Map();
  for (const a of l) primeros.set(a.mes, a);            // recorre de más nuevo a más antiguo: queda el primero del mes
  const mensuales = [...primeros.values()];
  const conservar = new Set([...recientes, ...mensuales.map((a) => a.id)]);
  return { borrar: l.filter((a) => !conservar.has(a.id)), mensuales: mensuales.filter((a) => !a.mensual), total: conservar.size };
}

async function token() {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: DRIVE_CLIENT_ID, client_secret: DRIVE_CLIENT_SECRET, refresh_token: DRIVE_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Autorización de Drive rechazada (${j.error || r.status}): vuelva a generar el token de renovación`);
  return j.access_token;
}

async function main() {
  if (!DRIVE_CLIENT_ID || !DRIVE_CLIENT_SECRET || !DRIVE_REFRESH_TOKEN) {
    console.log('Drive no configurado: faltan los secretos DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET o DRIVE_REFRESH_TOKEN.');
    resultado.drive_ok = null; return guardar();
  }
  const auth = { Authorization: `Bearer ${await token()}` };
  const api = async (ruta, op = {}) => {
    const r = await fetch(ruta.startsWith('http') ? ruta : `${API}${ruta}`, { ...op, headers: { ...auth, ...(op.headers || {}) } });
    if (!r.ok && !(op.permitir || []).includes(r.status)) throw new Error(`Drive ${op.method || 'GET'} ${ruta.split('?')[0]}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    return r;
  };
  // Carpeta por su ID; si fue borrada o no existe, se crea de nuevo
  let carpeta = process.env.DRIVE_CARPETA_ID || '';
  if (carpeta) {
    const r = await api(`/files/${carpeta}?fields=id,name,trashed`, { permitir: [404] });
    const j = r.ok ? await r.json() : null;
    if (!j || j.trashed) { console.log('La carpeta registrada ya no existe: se creará una nueva.'); carpeta = ''; }
    else console.log(`Carpeta: ${j.name} (${carpeta})`);
  }
  if (!carpeta) {
    const r = await api('/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: NOMBRE_CARPETA, mimeType: 'application/vnd.google-apps.folder' }) });
    carpeta = (await r.json()).id;
    console.log(`Carpeta creada: ${NOMBRE_CARPETA} (${carpeta})`);
  }
  resultado.drive_carpeta_id = carpeta;
  // Subida reanudable (sirve para archivos grandes)
  const nombre = nombreArchivo(FECHA);
  const tam = (await stat(ARCHIVO)).size;
  const ini = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(tam) },
    body: JSON.stringify({ name: nombre, parents: [carpeta] }) });
  const subida = await fetch(ini.headers.get('location'), { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: await readFile(ARCHIVO) });
  if (!subida.ok) throw new Error(`Subida a Drive: ${subida.status} ${(await subida.text()).slice(0, 300)}`);
  const subido = await subida.json();
  const verif = await (await api(`/files/${subido.id}?fields=size`)).json();
  if (+verif.size !== tam) throw new Error(`El archivo en Drive no tiene el tamaño esperado (${verif.size} de ${tam} bytes)`);
  console.log(`Subido: ${nombre} (${(tam / 1048576).toFixed(1)} MB)`);
  resultado.drive_archivo = nombre;
  // Retención
  const lista = await (await api(`/files?q=${encodeURIComponent(`'${carpeta}' in parents and trashed = false`)}&fields=files(id,name)&pageSize=1000`)).json();
  const { borrar, mensuales, total } = retencion(lista.files || []);
  for (const a of mensuales) {
    await api(`/files/${a.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: a.name.replace('.tar.gz.gpg', ' (mensual).tar.gz.gpg') }) });
    console.log(`Respaldo mensual: ${a.name}`);
  }
  for (const a of borrar) { await api(`/files/${a.id}`, { method: 'DELETE' }); console.log(`Borrado (retención): ${a.name}`); }
  resultado.drive_total = total;
  resultado.drive_ok = true;
  console.log(`Respaldos en Drive: ${total}`);
  return guardar();
}

if (process.argv[1]?.endsWith('subir-drive.mjs')) {
  main().catch(async (e) => {
    console.log(`::error::${e.message}`);
    resultado.error = `Drive: ${e.message}`;
    await guardar(); process.exit(1);
  });
}
