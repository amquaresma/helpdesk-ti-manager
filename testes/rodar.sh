#!/usr/bin/env bash
# Testes de ponta a ponta: sobe a API de verdade contra um Postgres de verdade e roda as suítes.
#
#   npm run build -w apps/api          # a API precisa estar compilada
#   cd testes && npm install && bash rodar.sh
#
# Precisa de: Postgres acessível (PGHOST/PGUSER/PGPASSWORD, usuário com permissão de criar banco e papéis),
# psql, python3 com Pillow e node. Usa o banco $BANCO_TESTE (padrão helpdesk_teste), que é APAGADO e recriado.
# Nunca aponte para o banco de desenvolvimento ou de produção.
set -uo pipefail
cd "$(dirname "$0")"
PASTA=$(pwd)
API_DIR="$PASTA/../apps/api"

export PGHOST=${PGHOST:-localhost} PGUSER=${PGUSER:-helpdesk} PGPASSWORD=${PGPASSWORD:-helpdesk}
export BANCO_TESTE=${BANCO_TESTE:-helpdesk_teste}
export CAIXA_EMAIL=${CAIXA_EMAIL:-$PASTA/mocks/caixa.jsonl}
LOG_API=${LOG_API:-/tmp/helpdesk-teste-api.log}
falhou=0
API_PID=""

[ "$BANCO_TESTE" = "helpdesk" ] && { echo "BANCO_TESTE=helpdesk é o banco de desenvolvimento; use outro nome."; exit 2; }
[ -f "$API_DIR/dist/main.js" ] || { echo "Compile a API antes: npm run build -w apps/api"; exit 2; }
curl -s -o /dev/null localhost:3000 && { echo "A porta 3000 já está em uso (pare o npm run dev:api antes)."; exit 2; }

# AD e SMTP falsos (fase 2.1)
node mocks/ad.js > /tmp/helpdesk-teste-ad.log 2>&1 &
AD_PID=$!
node mocks/smtp.js > /tmp/helpdesk-teste-smtp.log 2>&1 &
SMTP_PID=$!
parar_api() { [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null && wait "$API_PID" 2>/dev/null; API_PID=""; }
trap 'parar_api; kill $AD_PID $SMTP_PID 2>/dev/null' EXIT

subir() {
  local modo=$1
  parar_api
  psql -d postgres -qc "drop database if exists $BANCO_TESTE with (force)" -c "create database $BANCO_TESTE" >/dev/null || exit 2
  (
    cd "$API_DIR"
    DATABASE_URL="postgresql://$PGUSER:$PGPASSWORD@$PGHOST:${PGPORT:-5432}/$BANCO_TESTE" \
      MODO_AMBIENTES=$modo JWT_SECRET=troque-este-segredo ROTINAS=false PORT=3000 \
      ARMAZENAMENTO=disco UPLOADS_DIR=/tmp/helpdesk-teste-uploads WEB_DIR= \
      SMTP_HOST=127.0.0.1 SMTP_PORTA=2525 SMTP_USUARIO=teste SMTP_SENHA=teste123 SMTP_REMETENTE='Helpdesk <plataforma@teste.local>' \
      URL_PLATAFORMA=http://plataforma.local \
      exec node dist/main.js
  ) > "$LOG_API" 2>&1 &
  API_PID=$!
  for _ in $(seq 1 60); do
    curl -sf localhost:3000/api/saude > /dev/null && return 0
    kill -0 "$API_PID" 2>/dev/null || break
    sleep 0.5
  done
  echo "A API não subiu:"; tail -30 "$LOG_API"; exit 2
}

rodar() {
  local suite=$1 saida
  echo "::group::$suite"
  saida=$(python3 "$suite.py" 2>&1); local codigo=$?
  echo "$saida"
  echo "::endgroup::"
  local ok erros
  ok=$(grep -c '^✓' <<< "$saida")
  erros=$(grep -c ' ERROR ' "$LOG_API")
  if [ $codigo -ne 0 ] || ! grep -q '^FALHAS: 0' <<< "$saida" || [ "$erros" -gt 0 ]; then
    echo "✗ $suite: $ok ok, código $codigo, $erros erro(s) na API"
    grep '^✗' <<< "$saida"
    [ "$erros" -gt 0 ] && grep -A5 ' ERROR ' "$LOG_API" | head -40
    falhou=1
  else
    echo "✓ $suite: $ok verificações"
  fi
}

# Modo único: as suítes continuam umas das outras no mesmo banco
subir unico
for s in fase2 fase21 fase3 fase4 fase5; do rodar $s; done

# Modo multi: cada suíte num banco limpo
for s in ambientes fase5_msp contas; do subir multi; rodar $s; done

[ $falhou -eq 0 ] && echo "Tudo certo." || echo "Houve falhas."
exit $falhou
