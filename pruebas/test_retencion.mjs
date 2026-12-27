// Prueba de la retención del respaldo en Drive: 7 diarios + el primero de cada mes.
// Uso: EMPRESA_NOMBRE=Madiva node pruebas/test_retencion.mjs
import { retencion, nombreArchivo } from '../respaldo/subir-drive.mjs';
const dias = [];
for (let d = new Date('2026-09-25T12:00:00Z'); d <= new Date('2026-11-16T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
const files = dias.map((f, i) => ({ id: `f${i}`, name: nombreArchivo(`${f}_0300`) }));
files.push({ id: 'x', name: 'otro archivo.pdf' });
files.find((a) => a.name.includes('2026-10-01')).name = files.find((a) => a.name.includes('2026-10-01')).name.replace('.tar.gz.gpg', ' (mensual).tar.gz.gpg');
const r = retencion(files);
console.log('Nombre:', nombreArchivo('2026-11-16_0300'));
console.log('Total conservados:', r.total);
console.log('Renombrar a mensual:', r.mensuales.map((a) => a.name).join(' | '));
const borra = new Set(r.borrar.map((a) => a.name));
console.log('Conservados:', files.filter((a) => !borra.has(a.name)).map((a) => a.name.replace('Respaldo ERP Madiva ', '').replace('.tar.gz.gpg', '')).join(', '));
console.log('Borrados:', r.borrar.length, '· otro archivo intacto:', !borra.has('otro archivo.pdf'));
