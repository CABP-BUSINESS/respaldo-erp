#!/usr/bin/env bash
# Informa al ERP la etapa del respaldo en curso (barra de avance). Nunca hace fallar la tarea.
# Uso: SUPABASE_URL=… SUPABASE_SECRET=… respaldo/avance.sh "<etapa>" <porcentaje> ["<detalle>"]
[ -n "$SUPABASE_URL" ] && [ -n "$SUPABASE_SECRET" ] || exit 0
CUERPO=$(jq -nc --arg e "$1" --argjson p "${2:-0}" --arg d "${3:-}" '{p: {etapa: $e, pct: $p, detalle: $d}}')
AUT=(); [[ "$SUPABASE_SECRET" == eyJ* ]] && AUT=(-H "Authorization: Bearer $SUPABASE_SECRET")
COD=$(curl -s -m 15 -o /dev/null -w "%{http_code}" -X POST "$SUPABASE_URL/rest/v1/rpc/avance_respaldo" \
  -H "apikey: $SUPABASE_SECRET" "${AUT[@]}" -H "content-type: application/json" -d "$CUERPO") || true
echo "Avance informado al ERP: $1 ($COD)"
exit 0
