# Respaldo ERP

Herramienta de respaldo del ERP de **CABP BUSINESS**. Contiene solo el procedimiento: no tiene datos, llaves ni código del ERP.

Cada empresa la ejecuta desde **su propia cuenta de GitHub** (organización gratuita a nombre de la empresa), con un repositorio privado que tiene un solo archivo: `ejemplo/respaldo.yml` copiado como `.github/workflows/respaldo.yml`. Así, los minutos de ejecución y el espacio los consume la cuenta de la empresa.

## Qué hace
Todos los días (03:17, hora de Lima) y cuando se pulsa «Respaldar ahora» en el ERP:
1. Exporta la base de datos, los usuarios de acceso y la lista de archivos adjuntos; descarga exactamente esa lista y verifica cada archivo por nombre.
2. Comprime y **cifra** todo con la frase de la empresa (AES-256).
3. Lo guarda en el **Google Drive de la empresa** (carpeta «Respaldos ERP»: 7 recientes y uno por mes para siempre) y como copia adicional en GitHub por 7 días.
4. Registra el resultado en el ERP (Sistema → Exportar / respaldo).

## Secretos de la empresa
En el repositorio de operación: **Settings → Secrets and variables → Actions → New repository secret**.

| Secreto | Contenido |
|---|---|
| `DB_URL` | Cadena «Session pooler» de su base (Supabase → Connect) |
| `SUPABASE_SECRET_KEY` | Clave *secret* de Supabase (Settings → API Keys) |
| `RESPALDO_CLAVE` | Frase de cifrado (guardarla también en un lugar propio de la empresa) |
| `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `DRIVE_REFRESH_TOKEN` | Autorización OAuth de la cuenta de Google de la empresa (permiso `drive.file`) |
| `GH_USO_TOKEN` | Opcional: llave de la organización con «Administration: read» para informar el uso del mes |

«Respaldar ahora» (ERP): en Supabase → Edge Functions → Secrets, `GITHUB_RESPALDO_REPO` = `<organización>/<repositorio>` y `GITHUB_RESPALDO_TOKEN` = llave *fine-grained* de la organización limitada a ese repositorio, con **Actions: Read and write**.

## Restaurar
1. Descargar el respaldo de Drive (`Respaldo ERP <empresa> AAAA-MM-DD HH.MM.tar.gz.gpg`).
2. Descifrar: `gpg -d "<archivo>.tar.gz.gpg" | tar xz` (pide la frase de cifrado).
3. Contenido: `erp.dump` (estructura y datos, esquemas `public` y `app`), `acceso_y_archivos.dump` (usuarios de acceso con contraseñas cifradas y fichas de archivos), `archivos/` (adjuntos con su ruta original) y `resumen_tablas.txt` (registros por tabla, para revisar sin restaurar).
4. En un proyecto de Supabase con las migraciones del ERP aplicadas o vacío:
   1. `pg_restore --no-owner --disable-triggers -d <conexión> acceso_y_archivos.dump` (primero los usuarios).
   2. `pg_restore --no-owner -d <conexión> erp.dump` (si el proyecto ya tiene las migraciones, agregar `--data-only --disable-triggers`).
   3. Subir la carpeta `archivos/` al depósito `archivos` con las mismas rutas.

## Pruebas
`EMPRESA_NOMBRE=Madiva node pruebas/test_retencion.mjs`: retención de Drive (7 recientes + el primero de cada mes; no toca archivos de otra empresa ni ajenos).
