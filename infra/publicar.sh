#!/usr/bin/env bash
# Publica o app web na VPS: gera o build e troca a pasta /opt/ra-documentos-web/dist,
# que o servidor do RA Documentos serve em https://documentos.racostaconnect.com/app.
# Não precisa reiniciar o servidor. Uso:  bash infra/publicar.sh   (VPS e CHAVE podem ser trocados por variável)
set -euo pipefail
VPS="${VPS:-root@2.25.231.249}"
CHAVE="${CHAVE:-$HOME/.ssh/ra_connect_vps}"
SSH=(ssh -i "$CHAVE" -o StrictHostKeyChecking=accept-new "$VPS")
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain)" ] || echo "Aviso: há alterações não commitadas; elas vão junto no build."
echo "== Build de $(git log --oneline -1)"
npm ci
npm run build
echo "== Enviando"
tar -C dist -cf - . | "${SSH[@]}" 'set -e
  mkdir -p /opt/ra-documentos-web
  rm -rf /opt/ra-documentos-web/novo && mkdir /opt/ra-documentos-web/novo
  tar -x -C /opt/ra-documentos-web/novo
  mkdir -p /opt/ra-documentos-web/dist
  # Troca o conteúdo (e não a pasta), porque o container monta /opt/ra-documentos-web/dist
  find /opt/ra-documentos-web/dist -mindepth 1 -delete
  cp -a /opt/ra-documentos-web/novo/. /opt/ra-documentos-web/dist/
  rm -rf /opt/ra-documentos-web/novo'
echo "Pronto: https://documentos.racostaconnect.com/app"
