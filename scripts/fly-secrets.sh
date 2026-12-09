#!/usr/bin/env bash
#
# Genera los secretos de Posnic y los guarda en Fly.io junto con la URI de MongoDB Atlas.
#
#   ./scripts/fly-secrets.sh "mongodb+srv://USUARIO:PASSWORD@cluster0.xxxxx.mongodb.net/Posnic?retryWrites=true&w=majority"
#
# Ejecútalo UNA sola vez. Volver a generar JWT_SECRET/SESSION_SECRET cierra todas
# las sesiones, y cambiar ENCRYPTION_KEY/ENCRYPTION_IV hace ilegibles los datos
# cifrados existentes. Para cambiar solo la URI de Atlas usa:
#   fly secrets set MONGODB_URI="..."
#
set -euo pipefail

URI="${1:-}"
if [[ -z "$URI" ]]; then
  echo "Uso: $0 \"mongodb+srv://usuario:password@cluster.mongodb.net/Posnic?retryWrites=true&w=majority\"" >&2
  exit 1
fi
if [[ "$URI" != mongodb+srv://* && "$URI" != mongodb://* ]]; then
  echo "La URI debe empezar por mongodb+srv:// o mongodb://" >&2
  exit 1
fi

if fly secrets list 2>/dev/null | grep -q '^JWT_SECRET'; then
  echo "Esta app ya tiene secretos. Para cambiar solo la base de datos:" >&2
  echo "  fly secrets set MONGODB_URI=\"...\"" >&2
  exit 1
fi

hex() { node -e "process.stdout.write(require('crypto').randomBytes($1).toString('hex'))"; }

fly secrets set --stage \
  JWT_SECRET="$(hex 48)" \
  SESSION_SECRET="$(hex 48)" \
  ENCRYPTION_KEY="$(hex 16)" \
  ENCRYPTION_IV="$(hex 8)" \
  KIOSK_API_KEY="$(hex 32)" \
  POSNIC_KEY="$(hex 24)" \
  POSNIC_SECRET="$(hex 24)" \
  MONGODB_URI="$URI"

echo "Secretos guardados en Fly (se aplican en el próximo 'fly deploy')."
