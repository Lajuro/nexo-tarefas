#!/usr/bin/env bash
# shellcheck disable=SC2034
if grep -q $'\r' "$0" 2>/dev/null; then _lf="$(mktemp 2>/dev/null || echo "$0.lf")"; tr -d '\r' <"$0" >"$_lf" && NEXO_LF_COPY="$_lf" exec bash "$_lf" "$@"; fi #
# =============================================================================
#  baixar-nexo.sh · instala ou atualiza o Nexo sem "git clone"
#
#  Para redes corporativas em que o GitHub abre no navegador, mas o git é
#  bloqueado. Tenta, nesta ordem, até um funcionar:
#    1. archive  → o pacote .tar.gz/.zip do repositório (um download só)
#    2. api      → a lista de arquivos pela API do GitHub e um por um
#    3. manifest → a lista embutida neste script e um por um
#  Nos dois últimos, cada arquivo é conferido pelo hash do git.
#
#    bash baixar-nexo.sh -i nexo-app     # instala em ./nexo-app e já faz o build
#    bash baixar-nexo.sh -fi nexo-app    # atualiza sem perguntar e faz o build
#    bash baixar-nexo.sh -h              # todas as opções
#
#  Os blocos ">>> COMUM" e ">>> MANIFESTO" são gerados por
#  scripts/gerar-scripts-de-copia.sh: edite scripts/copia/comum.sh e gere de novo.
# =============================================================================
set -euo pipefail

NOME_SCRIPT="baixar-nexo.sh"
REPO="${NEXO_REPO:-Lajuro/nexo-tarefas}"
ARCHIVE_BASE="${NEXO_ARCHIVE_BASE:-https://codeload.github.com}"
RAW_BASE="${NEXO_RAW_BASE:-https://raw.githubusercontent.com}"
API_BASE="${NEXO_API_BASE:-https://api.github.com}"
WEB_BASE="${NEXO_WEB_BASE:-https://github.com}"
AGENTE="nexo-baixar/2.0"
SEM_COR=0 QUIET=0

# >>> COMUM
# (gerado de scripts/copia/comum.sh: não edite aqui, edite lá e gere de novo)

# ----------------------------------------------------------- saída e cores ----
MARCA=".nexo-instalacao"
NODE_MINIMO="20.9"
PORTA_DO_APP=3210

usar_cores() {
  if [ "${SEM_COR:-0}" = 1 ] || [ -n "${NO_COLOR:-}" ] || [ "${TERM:-}" = dumb ] ||
    { [ ! -t 1 ] && [ ! -t 2 ] && [ -z "${FORCE_COLOR:-}" ]; }; then
    C_0="" C_B="" C_D="" C_OK="" C_AV="" C_ER="" C_AC="" C_IN=""
  else
    C_0=$'\033[0m' C_B=$'\033[1m' C_D=$'\033[2m' C_OK=$'\033[32m'
    C_AV=$'\033[33m' C_ER=$'\033[31m' C_AC=$'\033[35m' C_IN=$'\033[36m'
  fi
}
usar_cores

diga() { [ "$QUIET" = 1 ] || printf '  %s\n' "$*"; }
passo() { [ "$QUIET" = 1 ] || printf '  %s %s\n' "${C_AC}›${C_0}" "$*"; }
ok() { [ "$QUIET" = 1 ] || printf '  %s %s\n' "${C_OK}✓${C_0}" "$*"; }
sutil() { [ "$QUIET" = 1 ] || printf '  %s\n' "${C_D}$*${C_0}"; }
aviso() { printf '  %s %s\n' "${C_AV}!${C_0}" "$*" >&2; }
dica() { printf '    %s\n' "${C_D}$*${C_0}" >&2; }
linha() { [ "$QUIET" = 1 ] || printf '\n'; }
plural() { if [ "$1" = 1 ]; then printf '%s %s' "$1" "$2"; else printf '%s %s' "$1" "$3"; fi; }

# falha "o que aconteceu" ["o que fazer" ...]: mostra e sai com código 1
falha() {
  local m="$1" d
  shift
  printf '\n  %s %s\n' "${C_ER}✗${C_0}" "${C_B}$m${C_0}" >&2
  for d in "$@"; do printf '    %s\n' "$d" >&2; done
  printf '\n' >&2
  exit 1
}

cabecalho() { # título [detalhe]
  [ "$QUIET" = 1 ] && return 0
  printf '\n  %s %s\n' "${C_AC}${C_B}◆${C_0}" "${C_B}$1${C_0}"
  [ -n "${2:-}" ] && printf '    %s\n' "${C_D}$2${C_0}"
  printf '\n'
}

# ------------------------------------------------------------------ flags ----
# Deixa as flags no jeito de sempre antes de ler: "-fi" vira "-f -i" e
# "-rmain" vira "-r main" (as letras em $1 levam valor). O resultado fica em ARGS.
normalizar_args() {
  local com_valor="$1" a i c
  shift
  ARGS=()
  while [ $# -gt 0 ]; do
    a="$1"
    shift
    case "$a" in
      --)
        ARGS+=("--" "$@")
        return 0
        ;;
      --* | - | -? | [!-]*) ARGS+=("$a") ;;
      -*)
        for ((i = 1; i < ${#a}; i++)); do
          c="${a:i:1}"
          ARGS+=("-$c")
          if [ -n "$com_valor" ] && [[ "$com_valor" == *"$c"* ]]; then
            [ $((i + 1)) -lt ${#a} ] && ARGS+=("${a:i+1}")
            break
          fi
        done
        ;;
    esac
  done
}

definir_destino() {
  [ -z "${DEST:-}" ] || falha "Informe uma pasta só (recebi \"$DEST\" e \"$1\")." \
    "Pasta com espaço no nome vai entre aspas: bash $NOME_SCRIPT \"minha pasta\""
  DEST="$1"
}

opcao_desconhecida() {
  falha "Opção desconhecida: $1" "Veja as opções com: bash $NOME_SCRIPT -h"
}

# --------------------------------------------------------------- perguntas ----
# perguntar "pergunta" s|n  →  0 = sim, 1 = não, 2 = não dá para perguntar.
# Lê do /dev/tty, então também funciona com "curl ... | bash". Em automação
# (variável CI, como no GitHub Actions) nunca pergunta.
perguntar() {
  local q="$1" padrao="$2" op resp
  [ "$ASSUME_YES" = 1 ] && return 0
  case "${CI:-}" in "" | 0 | false) ;; *) return 2 ;; esac
  { : </dev/tty; } 2>/dev/null || return 2
  if [ "$padrao" = s ]; then op="[S/n]"; else op="[s/N]"; fi
  while :; do
    printf '  %s %s %s ' "${C_IN}?${C_0}" "${C_B}$q${C_0}" "${C_D}$op${C_0}" >/dev/tty
    if ! IFS= read -r resp </dev/tty; then
      resp=""
      printf '\n' >/dev/tty
    fi
    case "$resp" in
      "") [ "$padrao" = s ] && return 0 || return 1 ;;
      [sSyY] | [sS][iI][mM] | [yY][eE][sS]) return 0 ;;
      n | N | nao | Nao | NAO | não | Não | NÃO | no | No | NO) return 1 ;;
      *) printf '    %s\n' "${C_D}Responda s (sim) ou n (não).${C_0}" >/dev/tty ;;
    esac
  done
}

# ----------------------------------------------------------------- pastas ----
caminho_absoluto() { # pasta (existente ou não) → caminho absoluto
  local p="$1" pai base
  if [ -d "$p" ]; then
    (cd "$p" && pwd -P)
    return 0
  fi
  pai="$(dirname "$p")"
  base="$(basename "$p")"
  if [ -d "$pai" ]; then
    pai="$(cd "$pai" && pwd -P)"
    printf '%s/%s\n' "${pai%/}" "$base"
  else
    printf '%s\n' "$p"
  fi
}

# Caminho do jeito que a pessoa reconhece: no Git Bash, C:\Users\... em vez de /c/Users/...
para_mostrar() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$1" 2>/dev/null || printf '%s\n' "$1"
  else
    printf '%s\n' "$1"
  fi
}

avisar_se_wsl() {
  if [ -r /proc/version ] && grep -qi microsoft /proc/version 2>/dev/null; then
    aviso "Este terminal é do WSL (o Linux dentro do Windows): o Nexo vai ficar dentro do WSL."
    dica "Para usar o Nexo no Windows, rode no Git Bash."
  fi
}

preparar_trabalho() {
  TRABALHO="$(mktemp -d 2>/dev/null || mktemp -d -t nexo)"
  trap limpar EXIT
  trap interrompido INT TERM
}

limpar() {
  [ -n "${TRABALHO:-}" ] && rm -rf "$TRABALHO"
  [ -n "${NEXO_LF_COPY:-}" ] && rm -f "$NEXO_LF_COPY"
  return 0
}

interrompido() {
  printf '\n' >&2
  if [ "${ETAPA:-}" = copiando ]; then
    falha "Interrompido no meio da cópia: a pasta $(para_mostrar "$DEST") pode ter ficado pela metade." \
      "A versão anterior está em $(para_mostrar "$ANTERIOR"). Rode de novo para terminar."
  fi
  aviso "Cancelado. Nada foi mudado."
  exit 130
}

versao_em() { # pasta → versão do Nexo que está nela (vazio se não for o Nexo)
  local pj="$1/package.json"
  [ -f "$pj" ] || return 0
  grep -q '"name": *"nexo-tarefas"' "$pj" 2>/dev/null || return 0
  sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p;/"version"/q' "$pj"
}

ler_marca() { # pasta campo → valor gravado no arquivo de instalação
  [ -f "$1/$MARCA" ] || return 0
  sed -n "/^--- arquivos\$/q;s/^$2=//p" "$1/$MARCA"
}

arquivos_da_marca() { # pasta → arquivos que a instalação anterior pôs lá
  [ -f "$1/$MARCA" ] || return 0
  sed -n '/^--- arquivos$/,$p' "$1/$MARCA" | sed '1d'
}

# Olha a pasta de destino. DEST_ESTADO: nova (não existe ou vazia), nexo ou outra.
analisar_destino() {
  DEST_ESTADO=nova DEST_VERSAO="" DEST_CONTEUDO="" DEST_QTD=0
  DEST_ABS="$(caminho_absoluto "$DEST")"
  ANTERIOR="${DEST_ABS%/}-anterior"
  if [ -e "$DEST" ] && [ ! -d "$DEST" ]; then
    falha "\"$DEST\" já existe e não é uma pasta." "Escolha outro nome para a pasta."
  fi
  [ -d "$DEST" ] || return 0
  [ -n "$(ls -A "$DEST" 2>/dev/null)" ] || return 0
  DEST_VERSAO="$(versao_em "$DEST")"
  if [ -n "$DEST_VERSAO" ] || [ -f "$DEST/$MARCA" ]; then
    DEST_ESTADO=nexo
    DEST_CONTEUDO="$(ler_marca "$DEST" conteudo)"
  else
    DEST_ESTADO=outra
    DEST_QTD="$(find "$DEST" -mindepth 1 -maxdepth 1 | wc -l | tr -d ' ')"
  fi
}

# Pasta com arquivos: pergunta se pode usar (ou segue com -f / -y).
# $1 = o que vai entrar ("o Nexo 3.24.0"), $2 = conteúdo novo (vazio se não se sabe).
# Deixa SO_NPM=1 quando a pasta já está em dia e não há o que copiar.
confirmar_destino() {
  local novo="$1" conteudo="${2:-}" mostrar r q
  case "$DEST" in . | ./) mostrar="$(para_mostrar "$DEST_ABS")" ;; *) mostrar="$DEST" ;; esac
  SO_NPM=0
  case "$DEST_ESTADO" in
    nova) return 0 ;;
    nexo)
      if [ -n "$conteudo" ] && [ "$DEST_CONTEUDO" = "$conteudo" ] && [ "$FORCE" = 0 ]; then
        ok "A pasta $mostrar já tem ${novo}, com este mesmo conteúdo."
        perguntar "Instalar de novo mesmo assim?" n && return 0 || r=$?
        [ "$r" = 2 ] && sutil "  Para instalar de novo, use -f."
        SO_NPM=1
        return 0
      fi
      diga "A pasta ${C_B}$mostrar${C_0} já tem o Nexo ${DEST_VERSAO:-de uma versão antiga}."
      [ "$FORCE" = 1 ] && return 0
      if [ "$NO_BACKUP" = 0 ]; then q="Atualizar para ${novo}? (a versão atual fica guardada)"; else q="Atualizar para ${novo}?"; fi
      perguntar "$q" s && return 0 || r=$?
      [ "$r" = 1 ] && {
        aviso "Cancelado. Nada foi mudado."
        exit 1
      }
      falha "A pasta $mostrar já tem o Nexo ${DEST_VERSAO:-de uma versão antiga}." \
        "Para atualizar, rode de novo com -f (ex.: bash $NOME_SCRIPT -f \"$DEST\")." \
        "A versão atual fica guardada em $(para_mostrar "$ANTERIOR") antes de qualquer mudança."
      ;;
    outra)
      diga "A pasta ${C_B}$mostrar${C_0} já tem $DEST_QTD itens e não parece ser do Nexo."
      if [ "$FORCE" = 1 ]; then
        aviso "Usando mesmo assim (-f): arquivos com o mesmo nome serão substituídos."
        return 0
      fi
      perguntar "Pôr o Nexo nela mesmo assim? Arquivos com o mesmo nome serão substituídos." n && return 0 || r=$?
      [ "$r" = 1 ] && {
        aviso "Cancelado. Nada foi mudado."
        exit 1
      }
      falha "A pasta $mostrar já tem arquivos e não parece ser do Nexo." \
        "Escolha uma pasta vazia (ex.: bash $NOME_SCRIPT nexo-app)" \
        "ou use -f para usar esta mesmo assim."
      ;;
  esac
}

# ------------------------------------------------- a pasta de dados é sagrada ----
pasta_de_dados() { # imprime a pasta de dados configurada no app, se houver
  local cfg dd
  if [ -n "${NEXO_DATA_DIR:-}" ]; then
    printf '%s\n' "$NEXO_DATA_DIR"
    return 0
  fi
  for cfg in "${HOME:-}/.nexo/config.json" "${USERPROFILE:-}/.nexo/config.json"; do
    [ -n "${cfg%/.nexo/config.json}" ] || continue
    if [ ! -f "$cfg" ] && command -v cygpath >/dev/null 2>&1; then
      cfg="$(cygpath -u "$cfg" 2>/dev/null || true)"
    fi
    [ -f "$cfg" ] || continue
    dd="$(sed -n 's/.*"dataDir"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$cfg" | sed -n '1{s/\\\\/\\/g;p;}')"
    if [ -n "$dd" ]; then
      printf '%s\n' "$dd"
      return 0
    fi
  done
}

# Recusa instalar numa pasta que contém a pasta de dados (mesma regra do app e
# do instalar-nexo.ps1): atualizar o app nunca pode chegar perto dos dados.
conferir_pasta_de_dados() {
  local dd a b
  dd="$(pasta_de_dados)"
  [ -n "$dd" ] || return 0
  if command -v cygpath >/dev/null 2>&1; then dd="$(cygpath -u "$dd" 2>/dev/null || printf '%s' "$dd")"; fi
  a="$(caminho_absoluto "$dd")"
  b="$DEST_ABS"
  if command -v cygpath >/dev/null 2>&1; then # Windows: maiúsculas não contam
    a="$(printf '%s' "$a" | tr '[:upper:]' '[:lower:]')"
    b="$(printf '%s' "$b" | tr '[:upper:]' '[:lower:]')"
  fi
  case "${a%/}/" in
    "${b%/}"/*)
      falha "Sua pasta de dados ($(para_mostrar "$dd")) fica dentro de $(para_mostrar "$DEST_ABS")." \
        "Instalar aqui poderia mexer nos seus dados, então parei antes de tocar em qualquer coisa." \
        "Mude a pasta de dados para fora da pasta do app (no Nexo: Configurações > Pasta de dados)" \
        "ou escolha outra pasta para o app."
      ;;
  esac
}

# ------------------------------------------------------------- instalação ----
lista_de_arquivos() { # pasta → arquivos (caminho relativo), ordenados
  (cd "$1" && find . -type f ! -name "$MARCA" -print) | sed 's|^\./||' | LC_ALL=C sort
}

# Arquivos que a versão anterior pôs na pasta e que não existem na nova.
# Com o arquivo de instalação, a lista é exata. Sem ele (instalação feita por um
# script antigo), vale o que está nas pastas de código, e só com a cópia em
# <pasta>-anterior garantida.
arquivos_que_sairam() { # lista nova
  local antigos="$TRABALHO/antigos.txt" d
  if [ -f "$DEST/$MARCA" ]; then
    arquivos_da_marca "$DEST" >"$antigos"
  elif [ "$DEST_ESTADO" = nexo ] && [ "$NO_BACKUP" = 0 ]; then
    : >"$antigos"
    for d in app components lib scripts testes .github; do
      [ -d "$DEST/$d" ] && (cd "$DEST" && find "$d" -type f -print) >>"$antigos"
    done
  else
    return 0
  fi
  LC_ALL=C sort -u "$antigos" -o "$antigos"
  LC_ALL=C comm -23 "$antigos" "$1" | grep -v -x -e 'scripts/nexo-offline.sh' -e '' || true
}

# Só apaga o que fica de verdade dentro da pasta (o arquivo de instalação é
# texto: um caminho com ".." ou que passa por um atalho para fora é ignorado).
dentro_do_destino() {
  local f="$1" pai
  case "/$f/" in */../* | */./* | *//*) return 1 ;; esac
  case "$f" in /*) return 1 ;; esac
  pai="$(cd "$DEST/$(dirname "$f")" 2>/dev/null && pwd -P)" || return 1
  case "${pai%/}/" in "${DEST_ABS%/}"/*) return 0 ;; esac
  return 1
}

guardar_anterior() {
  passo "Guardando a versão atual em ${DEST%/}-anterior"
  rm -rf "$ANTERIOR"
  mkdir -p "$ANTERIOR"
  if ! (cd "$DEST" && tar --exclude=node_modules --exclude=.next --exclude=.git -cf - .) | (cd "$ANTERIOR" && tar -xf -); then
    falha "Não consegui guardar a versão atual em $(para_mostrar "$ANTERIOR")." \
      "Nada foi mudado em $(para_mostrar "$DEST_ABS"). Confira o espaço em disco e as permissões."
  fi
  ok "Versão atual guardada"
}

# Põe na pasta o que está em $1 (já conferido). Também usada no -n: aí só conta.
# $2 versão, $3 commit, $4 conteúdo, $5 de onde veio.
instalar_na_pasta() {
  local stage="$1" versao="$2" commit="$3" conteudo="$4" metodo="$5"
  local novos="$TRABALHO/novos.txt" saem="$TRABALHO/saem.txt"
  local total n_novos=0 n_mudam=0 n_saem iguais f d partes=() juntas
  lista_de_arquivos "$stage" >"$novos"
  arquivos_que_sairam "$novos" >"$saem"
  total="$(grep -c . "$novos" || true)"
  n_saem="$(grep -c . "$saem" || true)"
  if [ "$DEST_ESTADO" != nova ]; then
    while IFS= read -r f; do [ -e "$DEST/$f" ] || n_novos=$((n_novos + 1)); done <"$novos"
    if command -v diff >/dev/null 2>&1; then
      n_mudam="$({ diff -rq -x node_modules -x .next -x .git -x "$MARCA" "$stage" "$DEST" 2>/dev/null || true; } | grep -c '^Files ' || true)"
    fi
  else
    n_novos="$total"
  fi
  iguais=$((total - n_novos - n_mudam))
  if [ "$DEST_ESTADO" = nova ]; then
    RESUMO="$(plural "$total" "arquivo copiado" "arquivos copiados")"
  else
    [ "$n_novos" -gt 0 ] && partes+=("$(plural "$n_novos" novo novos)")
    [ "$n_mudam" -gt 0 ] && partes+=("$(plural "$n_mudam" atualizado atualizados)")
    [ "$n_saem" -gt 0 ] && partes+=("$(plural "$n_saem" retirado retirados)")
    if [ "${#partes[@]}" -eq 0 ]; then
      RESUMO="Nenhum arquivo mudou ($total iguais)"
    else
      printf -v juntas '%s, ' "${partes[@]}"
      RESUMO="${juntas%, }"
      [ "$iguais" = 0 ] || RESUMO="$RESUMO ${C_D}($iguais iguais)${C_0}"
    fi
  fi

  if [ "$DRY_RUN" = 1 ]; then
    linha
    diga "${C_B}O que mudaria em $(para_mostrar "$DEST_ABS")${C_0}"
    diga "  • $RESUMO"
    [ "$DEST_ESTADO" = outra ] && diga "  • a pasta não parece ser do Nexo: para usar mesmo assim, -f"
    if [ "$n_saem" -gt 0 ]; then
      diga "  • sairiam (não existem mais no Nexo):"
      head -n 10 "$saem" | while IFS= read -r f; do sutil "      $f"; done
      [ "$n_saem" -gt 10 ] && sutil "        e mais $((n_saem - 10))"
    fi
    if [ "$DEST_ESTADO" = nexo ] && [ "$NO_BACKUP" = 0 ]; then
      diga "  • a versão atual iria para ${DEST%/}-anterior"
    fi
    linha
    ok "Nada foi gravado (-n, --dry-run)."
    return 0
  fi

  BACKUP_FEITO=0
  if [ "$DEST_ESTADO" = nexo ] && [ "$NO_BACKUP" = 0 ]; then
    guardar_anterior
    BACKUP_FEITO=1
  fi

  if [ "$DEST_ESTADO" = nexo ]; then passo "Atualizando $DEST"; else passo "Copiando para $DEST"; fi
  ETAPA=copiando
  mkdir -p "$DEST"
  if ! cp -R "$stage"/. "$DEST"/; then
    if [ "$BACKUP_FEITO" = 1 ]; then
      falha "A cópia para $(para_mostrar "$DEST_ABS") falhou no meio." \
        "A versão anterior está inteira em $(para_mostrar "$ANTERIOR"). Rode de novo para terminar."
    fi
    falha "A cópia para $(para_mostrar "$DEST_ABS") falhou." "Confira o espaço em disco e as permissões e rode de novo."
  fi
  if [ "$n_saem" -gt 0 ]; then
    while IFS= read -r f; do
      if [ -z "$f" ] || ! dentro_do_destino "$f"; then continue; fi
      if [ -f "$DEST/$f" ] && [ ! -L "$DEST/$f" ]; then rm -f -- "$DEST/$f"; fi
      d="$(dirname "$f")"
      while [ "$d" != . ] && rmdir -- "$DEST/$d" 2>/dev/null; do d="$(dirname "$d")"; done
    done <"$saem"
  fi
  {
    echo "# Gravado pelo instalador do Nexo. Não apague: é por ele que a próxima"
    echo "# atualização sabe quais arquivos são do Nexo e tira os que saíram."
    echo "versao=$versao"
    echo "commit=$commit"
    echo "conteudo=$conteudo"
    echo "metodo=$metodo"
    echo "instalado=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "--- arquivos"
    cat "$novos"
  } >"$DEST/$MARCA"
  ETAPA=""
  ok "$RESUMO"
}

# ---------------------------------------------------------------- npm ----
nexo_aberto() { # o servidor do Nexo está respondendo nesta máquina?
  local limite=()
  command -v timeout >/dev/null 2>&1 && limite=(timeout 2)
  "${limite[@]+"${limite[@]}"}" bash -c "exec 3<>/dev/tcp/127.0.0.1/$PORTA_DO_APP" 2>/dev/null
}

node_atende() { # versão do Node instalada é a que o Next pede?
  local v maj min
  v="$(node -v 2>/dev/null || true)"
  v="${v#v}"
  maj="${v%%.*}"
  min="${v#*.}"
  min="${min%%.*}"
  case "$maj$min" in '' | *[!0-9]*) return 0 ;; esac
  [ "$maj" -gt 20 ] || { [ "$maj" -eq 20 ] && [ "$min" -ge 9 ]; }
}

rodar_npm_passo() { # rótulo comando...
  local rotulo="$1" log="$TRABALHO/npm.log"
  shift
  passo "$rotulo"
  if [ "$QUIET" = 1 ]; then
    if (cd "$DEST" && "$@") >"$log" 2>&1; then return 0; fi
    tail -n 30 "$log" >&2
    return 1
  fi
  (cd "$DEST" && "$@")
}

rodar_npm() {
  NPM_RODOU=0
  if ! command -v npm >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
    aviso "Não achei o Node.js (node e npm): pulei o npm install e o build."
    dica "Instale o Node.js $NODE_MINIMO ou mais novo e rode npm install e npm run build na pasta."
    return 0
  fi
  if ! node_atende; then
    falha "O Nexo precisa do Node.js $NODE_MINIMO ou mais novo, e este computador tem o $(node -v)." \
      "Os arquivos já estão na pasta. Atualize o Node.js e rode npm install e npm run build nela."
  fi
  if nexo_aberto; then
    aviso "O Nexo está aberto (http://127.0.0.1:$PORTA_DO_APP)."
    dica "Feche a janela do Nexo antes do build: com ele aberto, o Windows trava arquivos e o build pode falhar."
    local r=0
    perguntar "Já fechei. Continuar?" s || r=$?
    if [ "$r" = 1 ]; then
      falha "Parei antes do npm install." "Os arquivos já estão na pasta. Feche o Nexo e rode npm install e npm run build nela."
    fi
  fi
  linha
  rodar_npm_passo "npm install ${C_D}(na primeira vez demora alguns minutos)${C_0}" npm install --no-audit --no-fund ||
    falha "O npm install falhou." "Confira a mensagem acima (proxy, rede ou versão do Node)" \
      "e rode de novo dentro da pasta: npm install && npm run build"
  if ! rodar_npm_passo "npm run build" npm run build; then
    if [ "${BACKUP_FEITO:-0}" = 1 ]; then
      falha "O build falhou." "Confira a mensagem acima e rode de novo dentro da pasta: npm run build" \
        "A versão anterior está inteira em $(para_mostrar "$ANTERIOR")."
    fi
    falha "O build falhou." "Confira a mensagem acima e rode de novo dentro da pasta: npm run build"
  fi
  ok "Dependências instaladas e build feito"
  NPM_RODOU=1
}

proximos_passos() { # versão
  local versao="$1" mostrar
  mostrar="$(para_mostrar "$DEST_ABS")"
  if [ "$QUIET" = 1 ]; then
    printf 'Nexo %s em %s\n' "$versao" "$mostrar"
    return 0
  fi
  printf '\n  %s %s %s\n' "${C_OK}${C_B}✓${C_0}" "${C_B}Nexo $versao pronto em $mostrar${C_0}" "${C_D}(${SECONDS}s)${C_0}"
  [ "${BACKUP_FEITO:-0}" = 1 ] && sutil "  A versão anterior ficou em $(para_mostrar "$ANTERIOR")"
  printf '\n  %s\n' "${C_B}Próximos passos${C_0}"
  printf '    cd "%s"\n' "$DEST"
  if [ "${NPM_RODOU:-0}" != 1 ]; then
    printf '    npm install\n'
    printf '    npm run build\n'
  fi
  printf '    npm start      %s\n' "${C_D}# abre em http://127.0.0.1:$PORTA_DO_APP (no Windows: \"Iniciar Nexo.cmd\")${C_0}"
  if [ "${NPM_RODOU:-0}" = 1 ] && nexo_aberto; then
    printf '\n'
    aviso "O Nexo está aberto: feche e abra de novo para usar a versão nova."
  fi
  printf '\n'
  sutil "Seus dados ficam na pasta escolhida no app (ex.: OneDrive\\Nexo), fora desta pasta."
  sutil "Para atualizar depois, rode o mesmo comando de novo."
  printf '\n'
}
# <<< COMUM

ajuda() {
  cat <<EOF

  ${C_B}baixar-nexo.sh${C_0} ${C_D}· instala ou atualiza o Nexo sem git clone${C_0}

  ${C_B}Uso${C_0}
    bash baixar-nexo.sh [opções] [pasta]

  Sem pasta, instala em ./${REPO##*/}. Se a pasta já tem o Nexo, atualiza:
  a versão atual fica guardada em <pasta>-anterior e os arquivos que saíram
  do Nexo são retirados. node_modules e o build ficam onde estão.

  ${C_B}Opções${C_0}
    -r, --ref <ref>       branch, tag ou commit a baixar (padrão: main)
    -m, --method <modo>   auto, archive, api ou manifest (padrão: auto)
    -i, --install         roda npm install e npm run build no fim
    -f, --force           usa a pasta mesmo que já tenha arquivos, sem perguntar
    -y, --yes             responde "sim" a todas as perguntas
    -n, --dry-run         baixa, confere e mostra o que mudaria, sem gravar nada
    -g, --git             cria (ou atualiza) um repositório git local com a cópia
    -k, --insecure        não confere o certificado HTTPS (proxy que intercepta)
    -q, --quiet           mostra só avisos, erros e o resultado
        --no-backup       não guarda a versão atual em <pasta>-anterior
        --no-color        sem cores (também vale NO_COLOR=1)
    -v, --version         mostra de qual versão é a lista embutida e sai
    -h, --help            mostra esta ajuda

  As letras podem ir juntas: -fi é o mesmo que -f -i.

  ${C_B}Exemplos${C_0}
    bash baixar-nexo.sh -i nexo-app      ${C_D}# primeira vez: baixa, instala e faz o build${C_0}
    bash baixar-nexo.sh -fi nexo-app     ${C_D}# atualiza sem perguntar e faz o build${C_0}
    bash baixar-nexo.sh -n nexo-app      ${C_D}# só mostra o que mudaria${C_0}
    bash baixar-nexo.sh -k -m api app    ${C_D}# proxy que intercepta HTTPS, arquivo por arquivo${C_0}

  ${C_B}Variáveis${C_0} ${C_D}(opcionais)${C_0}
    HTTPS_PROXY      proxy da empresa (ex.: http://proxy:8080)
    GITHUB_TOKEN     token para a API do GitHub, se o limite de pedidos acabar
    NEXO_REPO, NEXO_REF, NEXO_ARCHIVE_BASE, NEXO_RAW_BASE, NEXO_API_BASE,
    NEXO_WEB_BASE    outro repositório, versão ou espelho interno do GitHub

  No Windows, rode no Git Bash. Sem rede nenhuma, use o nexo-offline.sh.

EOF
}

ler_opcoes() {
  normalizar_args "rm" "$@"
  set -- "${ARGS[@]+"${ARGS[@]}"}"
  while [ $# -gt 0 ]; do
    case "$1" in
      -r | --ref)
        [ $# -gt 1 ] || falha "Falta dizer a versão depois de $1 (ex.: $1 main)."
        REF="$2"
        shift
        ;;
      --ref=*) REF="${1#*=}" ;;
      -m | --method | --metodo)
        [ $# -gt 1 ] || falha "Falta dizer o modo depois de $1 (auto, archive, api ou manifest)."
        METHOD="$2"
        shift
        ;;
      --method=* | --metodo=*) METHOD="${1#*=}" ;;
      -i | --install | --instalar) DO_INSTALL=1 ;;
      -f | --force | --forcar) FORCE=1 ;;
      -y | --yes) ASSUME_YES=1 ;;
      -n | --dry-run) DRY_RUN=1 ;;
      -g | --git) DO_GIT=1 ;;
      -k | --insecure | --inseguro) INSECURE=1 ;;
      -q | --quiet) QUIET=1 ;;
      --no-backup) NO_BACKUP=1 ;;
      --no-color) SEM_COR=1 ;;
      -v | --version) ACAO=versao ;;
      -h | --help | --ajuda) ACAO=ajuda ;;
      --)
        shift
        while [ $# -gt 0 ]; do
          definir_destino "$1"
          shift
        done
        break
        ;;
      -*) opcao_desconhecida "$1" ;;
      *) definir_destino "$1" ;;
    esac
    shift
  done
  case "$METHOD" in
    auto | archive | api | manifest) ;;
    zip | pacote) METHOD=archive ;;
    lista) METHOD=manifest ;;
    *) falha "Modo inválido: $METHOD" "Use auto, archive, api ou manifest." ;;
  esac
}

# ------------------------------------------------------------- download ----
preparar_download() {
  if command -v curl >/dev/null 2>&1; then
    DL=curl
    DL_OPTS=(-fsSL --retry 2 --connect-timeout 20 --max-time 600 -A "$AGENTE")
    [ "$INSECURE" = 1 ] && DL_OPTS+=(-k)
  elif command -v wget >/dev/null 2>&1; then
    DL=wget
    DL_OPTS=(-q --tries=2 --timeout=60 -U "$AGENTE")
    [ "$INSECURE" = 1 ] && DL_OPTS+=(--no-check-certificate)
  else
    falha "Preciso do curl ou do wget." "No Windows, rode no Git Bash: ele já traz o curl."
  fi
  TEM_GIT=0
  command -v git >/dev/null 2>&1 && TEM_GIT=1
  return 0
}

baixar() { # url destino [api]
  local extra=()
  if [ "${3:-}" = api ] && [ -n "${GITHUB_TOKEN:-}" ]; then
    if [ "$DL" = curl ]; then extra=(-H "Authorization: Bearer $GITHUB_TOKEN"); else extra=(--header="Authorization: Bearer $GITHUB_TOKEN"); fi
  fi
  mkdir -p "$(dirname "$2")"
  if [ "$DL" = curl ]; then
    curl "${DL_OPTS[@]}" "${extra[@]+"${extra[@]}"}" -o "$2" "$1" 2>"$TRABALHO/ultimo-erro.txt"
  else
    wget "${DL_OPTS[@]}" "${extra[@]+"${extra[@]}"}" -O "$2" "$1" 2>"$TRABALHO/ultimo-erro.txt"
  fi
}

ultimo_erro() {
  [ -s "$TRABALHO/ultimo-erro.txt" ] && head -c 300 "$TRABALHO/ultimo-erro.txt" | tr '\n' ' '
  return 0
}

codificar_url() {
  local LC_ALL=C s="$1" out="" c i
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in
      [A-Za-z0-9._~/-]) out+="$c" ;;
      *) out+=$(printf '%%%02X' "'$c") ;;
    esac
  done
  printf '%s' "$out"
}

# Barra de progresso numa linha só (só em terminal e fora do -q).
barra() { # feitos total texto
  if [ "$QUIET" = 1 ] || [ ! -t 1 ]; then return 0; fi
  local n="$1" t="$2" txt="$3" larg=24 cheio pct cols max b v
  cheio=$((n * larg / t))
  pct=$((n * 100 / t))
  printf -v b '%*s' "$cheio" ''
  printf -v v '%*s' $((larg - cheio)) ''
  cols="${COLUNAS:-80}"
  max=$((cols - larg - 22))
  [ "$max" -lt 10 ] && max=10
  [ "${#txt}" -gt "$max" ] && txt="…${txt: -$((max - 1))}"
  printf '\r\033[K  %s%s%s%s%s %3d%% %s%d/%d%s %s' "$C_AC" "${b// /█}" "$C_D" "${v// /░}" "$C_0" \
    "$pct" "$C_D" "$n" "$t" "$C_0" "$txt"
}
fim_da_barra() { [ "$QUIET" = 1 ] || [ ! -t 1 ] || printf '\r\033[K'; }

# Hash do git (SHA-1 de "blob <tamanho>\0<conteúdo>") de cada arquivo da lista.
# Com git, uma chamada só para todos; sem ele, sha1sum arquivo por arquivo.
hashes_do_git() { # pasta lista-de-caminhos
  if [ "$TEM_GIT" = 1 ]; then
    (cd "$1" && git hash-object --no-filters --stdin-paths <"$2")
    return
  fi
  local p tam
  while IFS= read -r p; do
    tam="$(wc -c <"$1/$p" | tr -d '[:space:]')"
    if command -v sha1sum >/dev/null 2>&1; then
      { printf 'blob %s\0' "$tam"; cat -- "$1/$p"; } | sha1sum | cut -d' ' -f1
    elif command -v shasum >/dev/null 2>&1; then
      { printf 'blob %s\0' "$tam"; cat -- "$1/$p"; } | shasum -a 1 | cut -d' ' -f1
    else
      echo "?"
    fi
  done <"$2"
}

# ------------------------------------------------ modo 1: o pacote inteiro ----
tentar_archive() {
  local url
  passo "Baixando o pacote do repositório"
  for url in "$ARCHIVE_BASE/$REPO/tar.gz/$REF" "$WEB_BASE/$REPO/archive/$REF.tar.gz"; do
    sutil "  $url"
    if baixar "$url" "$TRABALHO/repo.tar.gz" && tar -tzf "$TRABALHO/repo.tar.gz" >/dev/null 2>&1; then
      rm -rf "$STAGE" && mkdir -p "$STAGE"
      if tar -xzf "$TRABALHO/repo.tar.gz" -C "$STAGE" --strip-components=1 2>/dev/null && [ -f "$STAGE/package.json" ]; then
        ORIGEM="$({ gzip -dc "$TRABALHO/repo.tar.gz" 2>/dev/null | head -c 4096 | LC_ALL=C grep -aoE 'comment=[0-9a-f]{40}' || true; } | sed -n '1s/comment=\(.......\).*/\1/p')"
        ok "Pacote .tar.gz baixado"
        return 0
      fi
    else
      sutil "  não deu: $(ultimo_erro)"
    fi
  done
  if command -v unzip >/dev/null 2>&1; then
    for url in "$ARCHIVE_BASE/$REPO/zip/$REF" "$WEB_BASE/$REPO/archive/$REF.zip"; do
      sutil "  $url"
      if baixar "$url" "$TRABALHO/repo.zip"; then
        rm -rf "$TRABALHO/unzip" && mkdir -p "$TRABALHO/unzip"
        if unzip -q -o "$TRABALHO/repo.zip" -d "$TRABALHO/unzip" 2>/dev/null; then
          local dentro
          dentro="$(find "$TRABALHO/unzip" -mindepth 1 -maxdepth 1 -type d | sed -n 1p)"
          if [ -n "$dentro" ] && [ -f "$dentro/package.json" ]; then
            rm -rf "$STAGE" && mv "$dentro" "$STAGE"
            ok "Pacote .zip baixado"
            return 0
          fi
        fi
      else
        sutil "  não deu: $(ultimo_erro)"
      fi
    done
  fi
  return 1
}

# ----------------------------------------- modos 2 e 3: arquivo por arquivo ----
FALHARAM=()
DIFERENTES=()

baixar_lista() { # arquivo com linhas "modo sha caminho"
  local lista="$1" total n=0 modo sha caminho enc base veio esperado
  total="$(grep -c . "$lista" || true)"
  [ "$total" -gt 0 ] || return 1
  rm -rf "$STAGE" && mkdir -p "$STAGE"
  FALHARAM=()
  DIFERENTES=()
  : >"$TRABALHO/conferir-caminhos.txt"
  : >"$TRABALHO/conferir-hashes.txt"
  while read -r modo sha caminho <&3; do
    [ -n "${caminho:-}" ] || continue
    n=$((n + 1))
    barra "$n" "$total" "$caminho"
    enc="$(codificar_url "$caminho")"
    veio=0
    for base in "$RAW_BASE/$REPO/$REF" "$WEB_BASE/$REPO/raw/$REF"; do
      if baixar "$base/$enc" "$STAGE/$caminho"; then
        veio=1
        break
      fi
    done
    if [ "$veio" = 0 ]; then
      FALHARAM+=("$caminho")
      # se os primeiros já falham, não adianta insistir
      if [ "$n" -ge 3 ] && [ "${#FALHARAM[@]}" -eq "$n" ]; then
        fim_da_barra
        sutil "  não deu: $(ultimo_erro)"
        return 1
      fi
      continue
    fi
    [ "$modo" = "100755" ] && chmod +x "$STAGE/$caminho"
    if [ "$sha" != "-" ]; then
      printf '%s\n' "$caminho" >>"$TRABALHO/conferir-caminhos.txt"
      printf '%s\n' "$sha" >>"$TRABALHO/conferir-hashes.txt"
    fi
  done 3<"$lista"
  fim_da_barra
  if [ -s "$TRABALHO/conferir-caminhos.txt" ]; then
    hashes_do_git "$STAGE" "$TRABALHO/conferir-caminhos.txt" >"$TRABALHO/hashes-reais.txt"
    while IFS=$'\t' read -r caminho esperado sha; do
      [ "$sha" = "?" ] || [ "$sha" = "$esperado" ] || DIFERENTES+=("$caminho")
    done < <(paste "$TRABALHO/conferir-caminhos.txt" "$TRABALHO/conferir-hashes.txt" "$TRABALHO/hashes-reais.txt")
  fi
  if [ "${#FALHARAM[@]}" -gt 0 ]; then
    aviso "$((n - ${#FALHARAM[@]})) de $n arquivos baixados. Faltaram: ${FALHARAM[*]:0:5}"
    return 1
  fi
  ok "$n arquivos baixados"
}

lista_pela_api() {
  passo "Pedindo a lista de arquivos à API do GitHub"
  local url
  url="$API_BASE/repos/$REPO/git/trees/$(codificar_url "$REF")?recursive=1"
  sutil "  $url"
  if ! baixar "$url" "$TRABALHO/arvore.json" api; then
    sutil "  não deu: $(ultimo_erro)"
    return 1
  fi
  if command -v node >/dev/null 2>&1; then
    # shellcheck disable=SC2016
    node -e '
      const t = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
      if (t.truncated) process.exit(3)
      for (const e of t.tree || []) if (e.type === "blob") console.log(`${e.mode} ${e.sha} ${e.path}`)
    ' "$TRABALHO/arvore.json" >"$TRABALHO/lista-api.txt" 2>/dev/null || return 1
  else
    local py=""
    command -v python3 >/dev/null 2>&1 && py=python3
    [ -z "$py" ] && command -v python >/dev/null 2>&1 && py=python
    if [ -z "$py" ]; then
      sutil "  sem node nem python para ler a resposta"
      return 1
    fi
    "$py" -c '
import json, sys
t = json.load(open(sys.argv[1], encoding="utf-8"))
if t.get("truncated"): sys.exit(3)
for e in t.get("tree", []):
    if e.get("type") == "blob": print(e["mode"], e["sha"], e["path"])
' "$TRABALHO/arvore.json" >"$TRABALHO/lista-api.txt" 2>/dev/null || return 1
  fi
  [ -s "$TRABALHO/lista-api.txt" ]
}

tentar_api() {
  lista_pela_api || return 1
  ok "$(grep -c . "$TRABALHO/lista-api.txt") arquivos na lista"
  passo "Baixando arquivo por arquivo"
  baixar_lista "$TRABALHO/lista-api.txt" || return 1
  if [ "${#DIFERENTES[@]}" -gt 0 ]; then
    aviso "Chegou diferente do esperado: ${DIFERENTES[*]:0:5}"
    return 1
  fi
  ok "Todos conferidos pelo hash do git"
}

tentar_manifest() {
  passo "Usando a lista embutida neste script ${C_D}(Nexo $MANIFEST_VERSAO, commit $MANIFEST_COMMIT)${C_0}"
  manifest >"$TRABALHO/lista-embutida.txt"
  baixar_lista "$TRABALHO/lista-embutida.txt" || return 1
  if [ "${#DIFERENTES[@]}" -gt 0 ]; then
    aviso "${#DIFERENTES[@]} arquivo(s) mudaram depois que esta lista foi gerada e vieram na versão de agora:"
    printf '      %s\n' "${DIFERENTES[@]:0:10}" >&2
    dica "Arquivos novos podem ter ficado de fora. Para a cópia exata, use o nexo-offline.sh."
  else
    ok "Todos conferidos pelo hash do git"
  fi
}

nada_funcionou() {
  falha "Não consegui baixar o Nexo por nenhum caminho." \
    "O que tentar:" \
    "  • Erro de certificado ou SSL: rode de novo com -k (o proxy da empresa intercepta o HTTPS)." \
    "  • Proxy da empresa: export HTTPS_PROXY=http://proxy:porta e rode de novo." \
    "  • Confira se o repositório abre no navegador: $WEB_BASE/$REPO" \
    "  • Sem rede: baixe o scripts/nexo-offline.sh pelo navegador e rode com bash."
}

criar_git() {
  if [ "$TEM_GIT" = 0 ]; then
    aviso "git não encontrado: pulei o -g (--git)."
    return 0
  fi
  (
    cd "$DEST"
    if [ ! -d .git ]; then
      git init -q
      git checkout -q -b main 2>/dev/null || true
    fi
    git add -A
    if [ -z "$(git config user.name || true)" ]; then export GIT_AUTHOR_NAME="Nexo" GIT_COMMITTER_NAME="Nexo"; fi
    if [ -z "$(git config user.email || true)" ]; then export GIT_AUTHOR_EMAIL="nexo@local" GIT_COMMITTER_EMAIL="nexo@local"; fi
    git diff --cached --quiet || git commit -q -m "Nexo $VERSAO ($REF), copiado sem git clone"
    git remote get-url origin >/dev/null 2>&1 || git remote add origin "$WEB_BASE/$REPO.git"
  )
  ok "Repositório git local em dia (branch main, remote origin)"
}

# --------------------------------------------------------------- execução ----
main() {
  ACAO=baixar DEST="" REF="${NEXO_REF:-main}" METHOD=auto
  FORCE=0 ASSUME_YES=0 DRY_RUN=0 QUIET=0 DO_INSTALL=0 NO_BACKUP=0 DO_GIT=0 INSECURE=0
  ORIGEM=""
  ler_opcoes "$@"
  usar_cores
  case "$ACAO" in
    ajuda)
      ajuda
      exit 0
      ;;
    versao)
      printf 'baixar-nexo.sh 2 · lista embutida do Nexo %s (commit %s)\n' "$MANIFEST_VERSAO" "$MANIFEST_COMMIT"
      exit 0
      ;;
  esac
  [ -n "$DEST" ] || DEST="${REPO##*/}"
  COLUNAS="$(tput cols 2>/dev/null || echo 80)"
  case "$COLUNAS" in '' | *[!0-9]*) COLUNAS=80 ;; esac
  preparar_download
  preparar_trabalho
  STAGE="$TRABALHO/repo"
  mkdir -p "$STAGE"

  cabecalho "Nexo · instalar sem git clone" "repositório $REPO · versão $REF · pasta $DEST"
  avisar_se_wsl
  [ "$INSECURE" = 1 ] && aviso "Sem conferir o certificado HTTPS (-k, --insecure)."
  analisar_destino
  conferir_pasta_de_dados
  if [ "$DRY_RUN" = 0 ]; then
    if [ "$REF" = main ]; then
      confirmar_destino "a versão mais nova do Nexo" ""
    else
      confirmar_destino "a versão $REF do Nexo" ""
    fi
  fi

  local usado=""
  case "$METHOD" in
    archive) tentar_archive && usado=archive ;;
    api) tentar_api && usado=api ;;
    manifest) tentar_manifest && usado=manifest ;;
    auto)
      if tentar_archive; then
        usado=archive
      elif tentar_api; then
        usado=api
      elif tentar_manifest; then
        usado=manifest
      fi
      ;;
  esac
  [ -n "$usado" ] || nada_funcionou
  local essencial
  for essencial in package.json app/page.tsx; do
    [ -f "$STAGE/$essencial" ] || falha "A cópia ficou incompleta (faltou $essencial)." "Rode de novo; se repetir, use o nexo-offline.sh."
  done

  VERSAO="$(versao_em "$STAGE")"
  [ -n "$VERSAO" ] || VERSAO="?"
  [ -n "$ORIGEM" ] || [ "$usado" != manifest ] || ORIGEM="$MANIFEST_COMMIT"
  instalar_na_pasta "$STAGE" "$VERSAO" "$ORIGEM" "" "$usado"
  [ "$DRY_RUN" = 1 ] && exit 0
  [ "$DO_GIT" = 1 ] && criar_git
  [ "$DO_INSTALL" = 1 ] && rodar_npm
  proximos_passos "$VERSAO"
}

# >>> MANIFESTO
MANIFEST_COMMIT="dede2ed"
MANIFEST_VERSAO="4.6.0"
MANIFEST_CONTEUDO="23c6b91ad6984bb271c650a095a15b9f8e4ecb07"
manifest() {
  cat <<'MANIFESTO'
100755 ec44197cc92dfb24c38d88f7a17e02e26d461cf9 .githooks/pre-push
100644 0ba0211040a56a69364d257781eeef239b46d91a .github/workflows/scripts-de-copia.yml
100644 767a6f46e98ed37466cb0dad15f79dd98cfac96f .gitignore
100644 0654c1d207cfd8b42e1a2a86d9aaa4654f160453 AGENTS.md
100644 196085c3989738657934bf5aa4547b1c27161d01 CLAUDE.md
100644 c8e208f1f27f1045381a6cb7ee047bea044c7bf7 Iniciar Nexo.cmd
100644 9f406419b417297342c29804f835c5ea27e900f2 README.md
100644 e8373f9e0382d0cf2096fc5d93012520da468b6a app/api/agente/atividade/route.ts
100644 7a6755038faacae9899eb580eb08dd193deda3c8 app/api/agente/caixa/route.ts
100644 551dfa2954e6c8ff8e3fcad000c0d0d84c1f20f1 app/api/agente/route.ts
100644 c16f1f9142b738295128fd1f5b5669de4a8717de app/api/arquivos/route.ts
100644 64c261461a542d2bc15dd6962e9e95ddb28b7aa5 app/api/assistente/route.ts
100644 4ff6063b6877106221de3fccfdf6bbf0b8c86e17 app/api/assuntos/route.ts
100644 83dd22f13bd37936d542901525e190cd4bec8323 app/api/backup/restaurar/route.ts
100644 7072e6be9423a1196f20e069dd1c98814d981ce3 app/api/backup/route.ts
100644 c28578efe9be7694957478263f3c8a387e3a3bbb app/api/categorias/route.ts
100644 dc390bd3abe6e2d536f0b519dad280099d9fc9ac app/api/config/route.ts
100644 a75bbb80bc95d1acdbeb898807df1136241c1078 app/api/conversas/route.ts
100644 3ffaef10ce558c9538adc74d897d6455db5b06dd app/api/copia-extra/route.ts
100644 8075b987581de276f2da2f50d6db87847495b871 app/api/dados/route.ts
100644 b46621e477758df584374185b49985124466a3f6 app/api/estado/route.ts
100644 dcbf425e66e43e77003ad712ef8feee145e11c04 app/api/exemplo/route.ts
100644 e3d908679acd8dea4c5b38920d42b9441b61dda2 app/api/exportar/paginas/route.ts
100644 a107bb9bedd857f1f989405d51392ee9396dc2a7 app/api/exportar/route.ts
100644 46a206a4a4d820308756d87ed3ada6337f1c5699 app/api/importar/route.ts
100644 2073d6857a82e8f3c1a54bbcc8e2867411e6e205 app/api/jornada/route.ts
100644 0aa3a525b99939e81777ab96654037e3c1f04841 app/api/links/route.ts
100644 9516a379fb5f1a299e1648d21db38c352688f709 app/api/lixeira/route.ts
100644 019c654b883edd78d5542f8e7451575b9a683186 app/api/marca/route.ts
100644 79b01aa019ba1e3a27e73d892a28766f2934a3fa app/api/midia/route.ts
100644 34766422d7652d6f3d1a09a4440e581982743ef6 app/api/modelos/route.ts
100644 3cf931a5679ceeea68cda8cb444f022fcb99714b app/api/notas/route.ts
100644 cece95c1906b1c0f386e3399f4ea29ce2eadd84c app/api/paginas/historico/route.ts
100644 5883b3ad441ef8666f5453688d5b231774a8ca87 app/api/paginas/route.ts
100644 e17331e21f1b39f6e9e7cd35711eddc5fa87d036 app/api/pessoas/route.ts
100644 82779c0744c5361147140c7d72a70038000237ea app/api/prompts/route.ts
100644 a8b84873f269149c8d9b3e64427f093cf2f472b2 app/api/tarefas/[id]/route.ts
100644 598b5c2091632d1bd12a4be1e754a3679a247c67 app/api/times/route.ts
100644 941f483574db493e236276c8643bfba6ed48dd81 app/api/transcricoes/route.ts
100644 442c39f1efe7b775ef67ecf703154f6d07091cbb app/api/verificar/route.ts
100644 79ad4c01bb902c1cf7bddb481cb98533f19d1677 app/assistente/page.tsx
100644 627ba74dce2dc46fe5b01c5052c0a3392a4a01a8 app/busca/page.tsx
100644 cb818cc0909d9a69f1120801a85fc5c303cb536a app/categorias/[id]/page.tsx
100644 52e93542aae9e9a37eaefa89d3cf2b2ad88a023e app/categorias/page.tsx
100644 943bcdfe9c99257fda7b881b610ae392da6daf32 app/configuracoes/page.tsx
100644 32bc0b4ff323a082b392cdcca258c3a2e1587a1d app/conquistas/page.tsx
100644 280bdfe0024e1b9721bff44bb6b5d21570726e0a app/decisoes/page.tsx
100644 d67a510223df98ca6e4c3856c62f76f90c4b1275 app/diario/page.tsx
100644 9766a6f8151480b4c1ecc9c7db89a6f2785ae84d app/fontes/figtree.OFL.txt
100644 05ce657de89207cf12c6a6457c4a1c83ea520626 app/fontes/figtree.woff2
100644 fd6728bb6d808b9f1d6f3abb1a6049ea8696de8a app/fontes/mona-sans.OFL.txt
100644 f6e67b1a8fa172f32a6a8085da9f578907898c02 app/fontes/mona-sans.woff2
100644 6048b48230221c5b20494b692a3855eb311d5adf app/globals.css
100644 314684907ed8f33fd74039c3a2d62805b56ad974 app/icon.svg
100644 7ee05cbb8cb7199701ef2991d011dec3215860e7 app/layout.tsx
100644 0ac1fca46b83056122bd0f73569aee4ed725d035 app/links/page.tsx
100644 0d402fdde973d79361413b1b7e7ac454b0f305d1 app/manifest.ts
100644 dde7f215c26a19ece4079fb207df778b6dcb80e0 app/notas/page.tsx
100644 1c618c7a2284a046d1df14681036ee7e71fe75c5 app/page.tsx
100644 12e6baab12b42904a53be92014fee53dc8c098dd app/paginas/page.tsx
100644 affe7b79f2b6b45e08e13c4db55d33acb058825e app/pendencias/page.tsx
100644 8d145ff8e2741d447ee3ea7c6bc3fbe928c58ec5 app/perguntar/page.tsx
100644 5ba2a44feb3bf975cd2c5f733d703010f259d947 app/pessoas/page.tsx
100644 b30007f301445225ecbfaaefacaa45e8dbaefac5 app/prompts/page.tsx
100644 61df697fd31042ce0aad2eb32a0a623f5491f186 app/radar/page.tsx
100644 08296906c055159ad36b20bc9c50ab51ad291112 app/relatorios/page.tsx
100644 e98b62ca87336b4cbefd9ec03581c675937633b9 app/revisao/page.tsx
100644 294fd495318db9121622575062d7eca8a65109bb app/rotina/page.tsx
100644 6bf2fc7b9aba3f84fe8923bf442710d4889616f1 app/tarefas/[id]/page.tsx
100644 47d2020f89b95b686ea1607179621708fa7566ab app/tarefas/[id]/reuniao/page.tsx
100644 f0c6317fde41343e6279515b7f8da5593fef4326 app/tarefas/page.tsx
100644 f580316fc46d384d0219ffa08ad4e6773e251b64 app/template.tsx
100644 de75a0b4bb49f3e74eceaeb4db039a6fcb1aef67 components.json
100644 963fb9c7194d2bf2aa4f73a36a7e8dd10011c898 components/Assuntos.tsx
100644 1eef4d8a5b3e9b04c5938d8d03375c168e45a55b components/AvisosDoSistema.tsx
100644 d558dfd56fe12a63c108f3acef798fb7fa9c9d42 components/CardTarefa.tsx
100644 8c792336bcffc46725e395cb964e9eb9f4a02d1a components/CategoriaForm.tsx
100644 c16c63f5dc6b58707e456b3ba7e3a0342bc9879a components/Citacoes.tsx
100644 fc27ecac926f25aa92cb319fc83bddfad3e24182 components/Criar.tsx
100644 e8ce42700e057cd65ee3d81e3348f793fd8684e6 components/Esperando.tsx
100644 719e8f01e73d6555204851447f8d098bc15c7400 components/Impressao.tsx
100644 e025f3a3e09154b0656de2a87d85af5d99566bb8 components/LinkForm.tsx
100644 1b85bd124512eff6778f0f36133a8b74cb14361c components/MenuTarefa.tsx
100644 4c046df39053dfff2909205ea2dcef238fa60785 components/Modelos.tsx
100644 d4167448d82f45f2e4759ca35bc4c6ae9d52d791 components/MoverEJuntar.tsx
100644 ada15f9e6fe0e7fa6ee92bc0ab8cb125c7e12745 components/PromptModal.tsx
100644 124f04b66dd17cf2747a386130cda980efa96ac7 components/Provider.tsx
100644 0787a476e3beaa1cdf5bc2868ea0248119f8de26 components/Raiz.tsx
100644 9504fa24c401ae693d42e485689cbdb778aaf5f2 components/RegistroEditor.tsx
100644 804796033d9c50dce73eafa90966a5631d278e52 components/Shell.tsx
100644 7ea128bb0a0332f499593c9191fd85894f1e0d5d components/TarefaForm.tsx
100644 321c3b702978ccf738cf03772baded5f91491d5c components/VisorDeArquivo.tsx
100644 8856b60234ee8cda275a624f7423fcfd565584b9 components/VisorDeImagem.tsx
100644 99ea6c56a42ad8ffd3fb7a5aa6497da7874f6c45 components/agente/CaixaDoAgente.tsx
100644 d07ebe29698ce6d46d2e6501eadcdda1206a98e0 components/agente/PainelAgente.tsx
100644 22a2a81abfdaad89ffba6942274a697185064b10 components/assistente/Deixado.tsx
100644 5c805746f8f6af670c1df7ac0080dc088824d28b components/assistente/DiaFechado.tsx
100644 defb3cdfd713d98434c97b2d5d62a17361d839ff components/assistente/Etapa.tsx
100644 3d563bc6c81015a8e57011798fb2db8765be235a components/assistente/FluxoDoDia.tsx
100644 0d1a63581cb87ffa1562f84aa274ef2f3a969835 components/assistente/Habito.tsx
100644 45f6441214a6e414eb72e1342188fea92055e283 components/assistente/PlanoDeHoje.tsx
100644 611079d8276f0954c0041bd3f7ea6895d80f8f28 components/assistente/Previa.tsx
100644 9a60f0a1f89202be56018deaad4d74e5f35dc28b components/assistente/plano.ts
100644 21a03c7d4f897d3aec5652120fb683176a64ee69 components/assistente/useHabito.ts
100644 74f7358f93a9395d5a5f8d75fc8e8384efa1dab7 components/assistentes/Assistentes.tsx
100644 befed7544e0c95e2ea619be2ab3a060991db3d8a components/assistentes/Destravar.tsx
100644 dd4d5fbe7b2f899b4aa36a6b59e1d5db09bff432 components/assistentes/Janela.tsx
100644 b698ac1d20f7cd206bd2bf28d65520eb7c4d1f70 components/assistentes/Limpar.tsx
100644 5fb8c36f69e79fc629a18e1ea98bab9bd3b6f860 components/assistentes/Quebrar.tsx
100644 9c09cc16d02cc522d5bd8fb766ed95f6db073be5 components/assistentes/Revisao.tsx
100644 e1af782bfc0ae63415f7a9968161c99cce741c35 components/assistentes/Semana.tsx
100644 79d64bdc1912789fd034dc939b1d75fd48240d51 components/assistentes/evento.ts
100644 91261675fae8103365ef356596695600b2c12b07 components/atrasados/DecidirEmLote.tsx
100644 fd2bc7da4da0c35ee0df24f6e0dc2b3273d5f0da components/atrasados/useLote.ts
100644 853b57ea933d3108e61b2f0a42b3d35c2dd88083 components/busca/CampoBusca.tsx
100644 f489dfa0e2a7fb24c244bbc70a1f29fc5eda5231 components/carga/CargaDoDia.tsx
100644 11c6414422f5fd7e2a0d36368ff7bdda34016ea4 components/carga/Tempo.tsx
100644 e2521313bceb884b14c18a9d2af40184f2c779f9 components/categorias/CartaoCategoria.tsx
100644 95fee2178db26f2e1a016e464ddfa37108e7e430 components/categorias/EmblemaCategoria.tsx
100644 a8f6c2e9eddb78d45c4cd648c610d594a11cb0cd components/categorias/Escolher.tsx
100644 a72a024898c1af98cfa1cd57bac3148cc8e39e4c components/categorias/acoes.ts
100644 58ae66ca88ae39d8152b7a09b699612898fcbd7c components/comum.tsx
100644 375f0cf6a83a2aec4c0adeb0439e03111eae7c37 components/configuracoes/Notificacoes.tsx
100644 e5d4c820848fa0bbe21e0292af1f2e9a25a24a5f components/configuracoes/dados.tsx
100644 156984617140d46f427212e2e045524565c40529 components/configuracoes/preferencias.tsx
100644 c1a226cc216e6712977f9df7e10cb96f0fe2e5bd components/criar-evento.ts
100644 c69808143ad7aba9c27da66e23a9ac2d981bd22a components/desfazer.ts
100644 bfe50299272e7ca748d67cc18a5e20eed1c3da74 components/editor/EditorRico.tsx
100644 b932b6aa0165203018ca095a3477d44de86bf022 components/editor/JanelaSvg.tsx
100644 8c19a098fd4b0b8fae5313915fe61e88f49cd06e components/editor/extensoes.ts
100644 3b7cbe51f0723c2b02b91472013fa820056075ad components/editor/svg.ts
100644 5e6f279d8f3e1dce3d7fe337882f09e8b65a523e components/hoje/CapturaRapida.tsx
100644 4752d24543587cbf8740ac7d4dd35f5ed7d6916e components/hoje/Depois.tsx
100644 d6757cc8c610ff61ae8b35219d4aa7d0fa1acece components/hoje/FocoHoje.tsx
100644 99043df40ca2ce14450801d4200df834b9d5fe7b components/hoje/Horizonte.tsx
100644 14bfb6b57947bf300fd115b7b8e18b7f3cbe14c7 components/hoje/Laterais.tsx
100644 f395f48e7782e245d17dc874e8c08dad5d717f12 components/hoje/PrimeirosPassos.tsx
100644 f0e2c02264256dfcb765e0ee72d402de5125fa52 components/hoje/ProximaAcao.tsx
100644 aa139fd56d7c2b342a731804898ada12703dbef9 components/hoje/Resto.tsx
100644 68b509935295b7d5e50a947abfb30ac327003cdb components/hoje/ReunioesDeHoje.tsx
100644 d247a655f4b267769f9da63664760f410eb639ee components/hoje/SeSobrarTempo.tsx
100644 3a25a6e4bbaaebd24257b180c999e7029cf515c0 components/hoje/Semana.tsx
100644 4d6c7adf5fb590da55a66e6e9c75869a19ed356f components/hoje/apoio.tsx
100644 a8fff59a4ef4d2079394d10fb88148608cbb169f components/hoje/ceu.ts
100644 4608d2531ccb620fe9e0aa25062d94ee103cfcb0 components/hoje/useListaDoDia.ts
100644 86c29a5f6a61de975361b833a1db8fc2d1151a6e components/jogo/Celebracao.tsx
100644 3f9acfc0906ef716bf06e3c55b050c433ddb8f38 components/jogo/NivelLateral.tsx
100644 d24f3137b1cef5f5d8ef5a934eaee8adc5c632c7 components/jogo/pecas.tsx
100644 4d000eec3c5c4a608ea45bc5ce92bc640c63e525 components/jogo/useJogo.ts
100644 53d8abca9ebe7e4255013b8ba79ac1a637759453 components/jornada/BancoDeHoras.tsx
100644 ace3985cad70c76d10c19971b316a4ea08f74cec components/jornada/ComoFoi.tsx
100644 dc401c4f9c3530ee82115b4b764e3e23c61a077e components/jornada/FaixaDaSemana.tsx
100644 93ae2c82bf414e96393b73e2777d3e775f03b2e1 components/jornada/Ferramenta.tsx
100644 0389889eb513ed4e8490f1131632e079147df26c components/jornada/Formularios.tsx
100644 34737dcfeaaca6da2b07fed2fe7f4baf78bf1581 components/jornada/LancarDias.tsx
100644 ecdc7fb8d502b8476a632fe4a3c9558f0569d0ca components/jornada/LinhaDoDia.tsx
100644 1982f284f0a9b1c9ae1119e956cc32342effc1db components/jornada/MenuDoBloco.tsx
100644 57b9ae94e43eb9afeca1da3d31bec44bf19a7979 components/jornada/NumeroDoBanco.tsx
100644 3e457a26b33a041dd03f1cd069c114b08879efe2 components/jornada/Paineis.tsx
100644 e685a401deeeb7c4d846fe0c3f542b801370a6f3 components/jornada/PainelDaJornada.tsx
100644 e674d7fd877b70f29f0077d2bccc8de5be99b0f1 components/jornada/VisaoSemana.tsx
100644 877c60594f7ad0ee274a79c3b79bdaeff0d492b6 components/jornada/pecas.tsx
100644 bf607bdc2b5d50e1ee223c9204f6dd37b6035512 components/jornada/situacao.tsx
100644 d494c0e597f98a643c2d45f946b06a27e680693a components/jornada/useDesfecho.ts
100644 1c706fdcf3a756e74c836c8f60b8479addb31495 components/jornada/useRegistrarBloco.ts
100644 160c61acd3c91e146c1aea21c8eeb440af81feb5 components/links/EstadoLink.tsx
100644 a9219bb38a12a80d304c651252e431b0c3a8355d components/links/IconeLink.tsx
100644 2c9fc2f155dcecbb89840e9383edb398c08e566a components/links/SeletorDeTarefas.tsx
100644 1f2176bcdcebec94fc35da7eb9fcf3e0cf323c59 components/mermaid.ts
100644 6b25a65691fbc6931e691d24ea5514ac4824dc2b components/notas/EditorNota.tsx
100644 9088e8332615d74fc4a244cbec1b027b4c3eeca1 components/notas/OrganizarNota.tsx
100644 d780958fb2c55d3a0cbe9fb77a41babd2f900450 components/paginas/Abas.tsx
100644 f8fab84c70fc62ca0449df7a37151aa9f03f4235 components/paginas/BaixarPaginas.tsx
100644 c5ae539b90c1d1a056738c028c26a14c44e37c43 components/paginas/EditorPagina.tsx
100644 b4e16cc283642f0046e2e50070e454e47e9cf2a4 components/paginas/Explorador.tsx
100644 22676243c761bd47d84200c37dc918df79f899ca components/paginas/Historico.tsx
100644 137f09b5c49128de31405c202601fcd68be92b8e components/paginas/ListaPaginas.tsx
100644 08610395ce3f1089c903ddc5ea5e7986582dd3e0 components/paginas/MapaDePaginas.tsx
100644 f33a66715d1035bc5964ff9f7c776c0fa6ee551f components/paginas/MoverPagina.tsx
100644 51da7dde2ada522345c1a8d025013d384bc877af components/paginas/QuadroPaginas.tsx
100644 d65dbe65b14f3ea95d3403ce1d28505ee8e53767 components/paginas/baixar.ts
100644 ad00d75717c037db11888a5b6c7506c57ef64268 components/paginas/pecas.tsx
100644 26addcdaa31391c609753bb432084a566b4ab168 components/paginas/video/GaleriaDeVideos.tsx
100644 f9d647deb801c4a349e6f78078f5c475a5bc727e components/paginas/video/Player.tsx
100644 bf26a619a56fe8e3c91281a3347bffe1c078a907 components/paginas/video/Transcricao.tsx
100644 249363bed32ecd744605422bf2b7b0b79ec557d3 components/paginas/video/VisaoDeVideo.tsx
100644 9ac3dc9859d98bff07178e0e575553d0ecc0c1c7 components/pendencias/GrupoPendencias.tsx
100644 ea7c3ee49bb83256e6256d6a6bbf4d659d57762b components/pendencias/Lateral.tsx
100644 d8d3b4232818c10958b122444a6a71423c133b53 components/pendencias/LinhaPendencia.tsx
100644 2411f6a77844a9c09e92a5717401f4452bc36ec3 components/pendencias/Selecao.tsx
100644 9c79e3a6789b1f4252c89797e80c135dfb2d8504 components/pendencias/agrupar.ts
100644 68f29b21ae09009b673f132874a4c5e505547d54 components/perguntar/Comecar.tsx
100644 66f025a6f6befa879337da877248132e51c459c1 components/perguntar/Compositor.tsx
100644 d420bf9196a103d2a49b947a4816b78be7c1c567 components/perguntar/Contexto.tsx
100644 23c9f7dabc9ebb4f7f01b9f2758d9edc0714c78c components/perguntar/LevarParaTarefa.tsx
100644 5e6b18e028eea2f34e6e2097ca9a6e854120177f components/perguntar/ListaDeConversas.tsx
100644 706dc56d208c38b190c50dcc9da98d44a88014ff components/perguntar/Mensagens.tsx
100644 d9cf52ca91c646b2929f825252ebb4d974b326a7 components/perguntar/TelaPerguntar.tsx
100644 6afc66c60a2d755986f51b9d50e2973655ebf62a components/perguntar/pecas.tsx
100644 f912a52089455563b1b6ecf1ce182a9758aa4b8e components/pessoas/AbasPessoas.tsx
100644 0b40aa5280e84f0c3d0d533ffb394eae45ff5919 components/pessoas/DetalhePessoa.tsx
100644 f40218529536b9ae057d977dc4f3251046f946b4 components/pessoas/DetalheTime.tsx
100644 f75428e6192400d9d2fedfbea2a04c17a2cec205 components/pessoas/ImportarPessoas.tsx
100644 b7ce60251758db31459f2df68fb14a1de8736bbd components/pessoas/ListaPassos.tsx
100644 612ec761adec52fbb2b52f29ea974f00ac049260 components/pessoas/ListaPessoas.tsx
100644 fe915c0b19ebec626944cc62c9825899f2e48899 components/pessoas/ListaTimes.tsx
100644 5e5a3ab3077d8164f492be3d7718015192f6004a components/pessoas/PessoaForm.tsx
100644 222f026fea659322823fd3f3e5591ffd5c85eb6f components/pessoas/SeletorCor.tsx
100644 1c0b4c82c39cac334c85d64485e2fd9600745aa6 components/pessoas/SeletorMultiplo.tsx
100644 8c2dcddfb36593a44761ea405f1552cf41a50652 components/pessoas/SemCadastro.tsx
100644 08bfd0c47b61671b9292499d05ff7fa8aab4a650 components/pessoas/TimeForm.tsx
100644 7eb0da2345d3d96abbe274f5a4d83ae8915a3692 components/pessoas/dados.ts
100644 7fae400e25cf2f2071d2bf95c5b1dfcf5c4d8532 components/pessoas/pecas.tsx
100644 05cb6e37f3f2b17ef538af92e0c8bf17bbab84aa components/prompts/Campos.tsx
100644 4153f38ee01fb8466aeabb3d757f2be61299fa1e components/prompts/EditorDePrompt.tsx
100644 36c6722da3255bb29d9e13211a6b0147b0a395e4 components/prompts/Escrever.tsx
100644 ace7a70669d26235c8f096006524f7b4cbc266e7 components/prompts/Galeria.tsx
100644 a9746dd92cf4e137d6565988b4b81dddd44ef27f components/prompts/Importar.tsx
100644 4c3ff7b334803f3d4a66dc8bd0571d8ccb2ce7e3 components/prompts/Usar.tsx
100644 a74748effc47251739675c7101488100f30b3142 components/prompts/pecas.tsx
100644 179a9696701a762d23124ab4543ca899a761a363 components/reuniao/TranscricaoDaReuniao.tsx
100644 98ea4ac756b077d9214fd4fc663cc8cc969986ef components/revisao/CartaoRevisao.tsx
100644 32ae283894ed8907d6d3db96f339d1467f869cda components/revisao/ComOCopilot.tsx
100644 0b842e9391bd0d39095a5042ba818101477b302d components/revisao/retrato.ts
100644 e9e3ec3d4d259bf2898b99cb7c6f75faf88511c5 components/rotina/ComecarDia.tsx
100644 59682a74072ff76aa29d16723e15573232f5fa31 components/rotina/EtapaAtras.tsx
100644 f12d4598cd2266d00a552a06f3e1f9760b027cfe components/rotina/EtapaComOCopilot.tsx
100644 425f143f4953401347d59a6711a7000dc554bfd1 components/rotina/EtapaFocos.tsx
100644 b6293f724b04b0f68a120018142d75bc4640312e components/rotina/EtapaPronto.tsx
100644 ee7a59dafc5376be816b8ea0047ca98fa2573068 components/rotina/FecharDia.tsx
100644 ab79442174d6fafb554a324122e2e58f154ca8ed components/rotina/Jeito.tsx
100644 ce1413187f76efb5462a8a9770349103f073f80e components/rotina/abrir.ts
100644 e394b9393059a06fa7118b146c8b1da9e13fa26b components/rotina/pecas.tsx
100644 a100bfce1a09a84908f2e91eb13f5d324194a8da components/shell/Acompanhar.tsx
100644 4173be1740adf96a155aa80fa8447716d2929df6 components/shell/Ajuda.tsx
100644 c3579aeea7efba609440be56c5dae11d7da4bb03 components/shell/Aparencia.tsx
100644 11e5151133f8e68f9984523136cbdb303c4d4f1f components/shell/BarraSuperior.tsx
100644 a9ddfd79725caf1e6a9e2cd795c99eed13277e89 components/shell/BoasVindas.tsx
100644 a872e159a31f50cc84412883cdbc433f758cb944 components/shell/Ferramentas.tsx
100644 b7d312f0f9f0d614068c2e9649a91cfeb1fb8b2f components/shell/Holofote.tsx
100644 a7fcb729fa52e0d02669d8e991ae67830bd6117f components/shell/Lateral.tsx
100644 37a2af1135803eeb6ad4fc71886e8596eff3f203 components/shell/Logo.tsx
100644 93212cdb57a5ea83b1b44f7feba42a7e03291450 components/shell/Novidades.tsx
100644 a072d239136c771c64727f64e1bd27c87e9f2060 components/shell/Paleta.tsx
100644 22d41915d0870f21665435675c562d4d4a5c7298 components/shell/Perfis.tsx
100644 531a5cb34ce98ad6ad507f4082603dd99773047a components/shell/Personalizar.tsx
100644 858fa351aefc96fecdf396edb9f47c5126839aa1 components/shell/SessaoFoco.tsx
100644 98ec7df435b801ec4bd2608d46babc5d09feabbf components/shell/Sino.tsx
100644 b3c5053f1dcfb25a0beafb4aa56a0c00f50ebc05 components/shell/Telas.tsx
100644 860b06c39d8fa67ad607c163b8796b488cac4ad4 components/shell/navegacao.ts
100644 ef82c53884453c0a48d07c61b7b92bde09cac876 components/shell/paleta/navegacao.ts
100644 fbb157c50aeb71008198de1cc31d3c731a79cc5d components/shell/paleta/pecas.tsx
100644 06f7196d2a251c2ef9193429bdd1f3de228979bd components/tags/FiltroDeTags.tsx
100644 6a42ca8ae73fd875d6135f402fffec120e52f9cf components/tags/GerenciarTags.tsx
100644 e88827a0c6a423951b80c18e829ab2de3ae651ea components/tags/useTags.ts
100644 eab03de58cfd8a5b7bf83606cf573f709981eadb components/tarefa/Checklist.tsx
100644 32b0c3dcb921b5db0cf1d7431b5e3400c6f20734 components/tarefa/ColarEmail.tsx
100644 032a2ff22cf84de5faa7f1591d5435a4bc9164ef components/tarefa/CopiarPrompt.tsx
100644 30856e253b38256d3298ee847e823b8f25bb4a71 components/tarefa/Copilot.tsx
100644 6a7b1284c52b1b4dad41b00e08520970d17fb52d components/tarefa/Dependencias.tsx
100644 70a4383348e616bb8bed69ffbf746cbd4a2f7129 components/tarefa/Diagrama.tsx
100644 3bf8c4474905bffaee3b58faafa6c577fe256d90 components/tarefa/ExibicaoDaLinha.tsx
100644 8043812530a97b0d7d4d6fb1d7e5aaa919a37274 components/tarefa/Lateral.tsx
100644 8025780e729b6a9de010d3bbc8f7f6f5082dcfd8 components/tarefa/Panorama.tsx
100644 373399981f9342a9279dd792f4bd1e24e4752c36 components/tarefa/Passos.tsx
100644 82e05b23c1e4827444d4c2dc8493ea79286e575d components/tarefa/PassosRepetidos.tsx
100644 eb108dfb99199d8c463dff172f2723bc9bd2f5b6 components/tarefa/Propriedades.tsx
100644 f0cf3fb4d9583f5604f76aaeb40aeb4f0322e0bd components/tarefa/Referencias.tsx
100644 cd18fe71093f97be2bc4b4c98235225492b2c979 components/tarefa/Texto.tsx
100644 17cd2e8ceaf1fd3590a4f8f19c4d3dc39c14a3ae components/tarefa/Timeline.tsx
100644 af28d7f6fdc7710fd04c4f1b06fdb3d99881ca84 components/tarefas/ComboCategoria.tsx
100644 2c691f073ae55e399296c087e7ed781a0223cdb7 components/tarefas/ListaTarefas.tsx
100644 a966ad952d25bff7743326a53cbe2e4daceff397 components/tarefas/Lote.tsx
100644 cba8b3f57745c5864aed7b6dc4c4165f0adf6ddd components/tarefas/QuadroTarefas.tsx
100644 edbc53849762e8a3843692398689129724c6392d components/tarefas/Visoes.tsx
100644 79cad0e8d14d1bc64d3f27ce4cb6955aa954fe56 components/tarefas/criar.ts
100644 495872d1528ec6b6638490566c6e2ae77bfadc48 components/tarefas/filtros.ts
100644 3571abe85413fcd160ee02b0e696ee0919420b22 components/ui/button.tsx
100644 9c914b109065fbd059490e197d21d9d61dec1b88 components/ui/chips.tsx
100644 cb81c638775e5f72b079dbb947b85cf86eefa914 components/ui/command.tsx
100644 5462a4642b4b8be4180ff3e004cddd05d2d63687 components/ui/controles.tsx
100644 66d6812fedba36d4eb79e36195eeddd17aea5e74 components/ui/data.tsx
100644 129f39d8a16f80bd5cd1c54aa5678b2b560227ec components/ui/desenhos.tsx
100644 b85b899fc8c55e326d2c54c323af3ca3b627e202 components/ui/dialog.tsx
100644 adf3f99566288455e6ee53330661aeb1beffa8aa components/ui/diversos.tsx
100644 890a9b49e2827ea9906fd609739bb4b35e68e57a components/ui/flutuante.tsx
100644 3d61432b48a8dfeb4e31451d2350e5de3e33ec78 components/ui/graficos.tsx
100644 917d38ca67e66ea7756ac871318cb108045d66fb components/ui/input.tsx
100644 980d323c223d60f28d554849727e5aa8545dce9a components/ui/menu.tsx
100644 7dbaaf8e6e66ee70e7c78eeb0fa9368818959301 components/ui/popover.tsx
100644 4d05ce42476a2202e8356592623b67fa7983136c components/ui/select.tsx
100644 183d40d56eeb58bf806c6ece1559c7ebb769f893 components/useGravacao.ts
100644 7c74bc378088e2976702b69195074adcd069d8d3 components/useHoje.ts
100644 8dd33995e806683372e304a0ae3eddd37d2c7dc9 components/useLembretes.ts
100644 fdb00b5b919dc2417cd19dff563c7e4374bc10e1 components/useTranscricoes.ts
100644 96dd4e63cf4fd9ae887e7753eca8811d0d4670c2 components/visor/TabelaDeDados.tsx
100644 7ce023701eaf6e5986f21b1f0575590b6de6babc docs/agente.md
100644 8ca2f2eeaea357126dc9f2b10f32200d6255b474 docs/decisoes.md
100644 f3536ec118b5db84e402864a68c652abbfe373f9 docs/estrutura.md
100644 24c7d41c5607bacb33126ac5f5087684aee8d016 docs/funcionalidades.md
100644 cf9da0535027506356cb21bd790418197ca8d91c docs/seguranca.md
100644 1b407064e8a8f0b0cbb67c964823c8d3bc2760ad lib/acoes.ts
100644 88bdffac7f9184470e9bd1abb0bf9d1ce5157e9a lib/agente-servidor.ts
100644 12709d2dd180ac9f90b00bfa95c680bf5ff074be lib/agente.ts
100644 466cb595d369b81fab62b40e6118eb2ffe16d954 lib/ajuda.ts
100644 f0990c82841493b8ee49dde70ee8f32db909e2d9 lib/animacoes.ts
100644 9432d6c4c0f9bc8c76f65cb644c13f0968c96941 lib/aparencia.ts
100644 c9eeb03982cca1dff545839b444907e50da782b9 lib/armazenamento.ts
100644 d42d84980ae51decaee9776b0a9b5fb419169cc2 lib/assistente.ts
100644 0aa2952e96230763319c683f4cdc4b9a196db99f lib/assuntos.ts
100644 885550f18584bccea762d04cc65d472dd31e8e6d lib/atrasados.ts
100644 cec698b524f67d1c02b8221e205d71669516be90 lib/biblioteca-prompts.ts
100644 0faf0b38347495fa324b3541d5885b9ad59f6d40 lib/caixa.ts
100644 f68be942daa1aec503e1bee3077a7d261a11bbed lib/carga-do-dia.ts
100644 f220bab5510b18025f82a7ff1e3f8fdffe3223b5 lib/checklist.ts
100644 ab81b6d637ba55a09b86ba913daa5a4d1c0635d6 lib/conversa.ts
100644 0ba28ca946ec3839fd44a39c7a165b627eceebc4 lib/copilot.ts
100644 1fc85ab4f420985b8e03555e22d7f18e5872b113 lib/decisoes.ts
100644 3ee97700fa0b0589b4d2e85046baaa00134944ee lib/dependencias.ts
100644 67d7b952db35fd84d194f4de8475041c3e681905 lib/desfecho.ts
100644 495fa4629ab1a5f81f64c3a116b3aae98d6f83a9 lib/destravar.ts
100644 557a3ad56bf31d88ef6985d2e90261f8caf00cc4 lib/dia.ts
100644 1db3dbeed0f90f7275a6b4fa037e8ecf72b16431 lib/diario.ts
100644 52244315c7db5a1c31efd47159140270b882ebca lib/diff.ts
100644 7912868a09599124e220d1a5b731036a286a811f lib/documento.ts
100644 4391d21880ddce8344c960ac5156213ce41ada79 lib/email.ts
100644 4d54f3f3e34220ee10492ee87e8838fe12328252 lib/espera.ts
100644 be5969276842db695e87a5417058cf670b9a3a45 lib/exemplo.ts
100644 e2009f16406809f4a6ef3c09497f6c03094ac234 lib/exportar-paginas.ts
100644 3687fb6f73f0ad2ec45d91af1e1b07dfcbc62e81 lib/fechamento.ts
100644 ded9d924db6e63faaa2cf3efaa8c722e8874bf32 lib/fechar-dia.ts
100644 0fac22fd8de9c4340f86a4326429021fdbf979ce lib/feriados.ts
100644 98b502a721913fd5ea15bbff440303b46ffd147d lib/grafo.ts
100644 dfdcb088a7ef8fc05d12b6bed1b899b0540984d3 lib/guardado.ts
100644 2913394a4f1ca81006fae0b20b52a692f280a6c4 lib/habito.ts
100644 d3bc96c974e53fc7c1520ffec6936f3178d277b1 lib/horizonte.ts
100644 a577eee05365baf46127e02f15fd8bb13716c965 lib/importar-dados.ts
100644 55a06342e9e7d3114c28c6d867021ce961b243ba lib/importar-pessoas.ts
100644 599940b0f8caf0022eba65effb0211eafd7ee692 lib/integridade.ts
100644 2174db10200b09bb91115d9593c823337fe88dc7 lib/jogo.ts
100644 964c7be44b64f4b0e689989a059e212c7d04105d lib/jornada.ts
100644 83d41ffc5345a7ba712e6b95c64756aac109b151 lib/lancamentos.ts
100644 0d46ad5c9d0d949798f04984be29caa70c87daac lib/lembretes.ts
100644 bf133d34c183ff24622468029d91aad76b93107d lib/ligacoes.ts
100644 d1da9d9f15afe3b69ac6e35744b95c7b76b7f632 lib/limpeza.ts
100644 fddf4257168c269ba8435e7a08c3c3e2d2ae5c34 lib/linha-do-tempo.ts
100644 dba772df47b7c724f017331cf9978dfa62f319d3 lib/links.ts
100644 04e04a897c7c5d20044ca21ace0f01ab84efd355 lib/lista-do-dia.ts
100644 010d296451f7e0905a5eaf4bd1656be62a3380a0 lib/markdown.ts
100644 a6433b735696a3380ed235a89ba720e44495e446 lib/mermaid.ts
100644 306cd900e20302ac2c5761ec3b0b65ebdd9a59bb lib/migracoes.ts
100644 c9ba09f5658b1bd66c62243a58b7aebcbc075b5b lib/modelos.ts
100644 c2b962e0359651441cc405903f62bfdd7cdb8330 lib/moldura.ts
100644 ade21db897cfe8259691eb13342a4ca9332e1b16 lib/notas.ts
100644 b04799c9eb521cf49046a726a3bdde948fe63ae4 lib/notificar.ts
100644 d32e3d2f97da0b6312b7467d9578aea1d8d73a79 lib/origem.ts
100644 c15f374644a9f0f8f3a31bef31524d8d0e3d6774 lib/paginas.ts
100644 6bc12afcf7bb4c46f7e19e653225fe6bd4911a25 lib/panorama.ts
100644 7560c36e12fccc40b1bb5af8fa3fdffe0453c555 lib/passos.ts
100644 dcca70dc1d758f02b677ed80e0e823d75d6d4494 lib/perfis.ts
100644 57f4a5742fb6d4486b57ce494a012ffb7f25945d lib/perguntar.ts
100644 8609332337cc1ef04af16a3eea6a7210f124dbcf lib/personalizacao.ts
100644 1980bcdb076d3f5f77a0830cf27d8fdc6fc12d9c lib/pessoas.ts
100644 71313f24d8e2fa2dcd1fd2572b10917f8fab6a82 lib/planilha.ts
100644 2d4e1a542e271a77b6603105a52db0ef39260fb3 lib/posicao-da-lista.ts
100644 8d5946c591439459f4aacc6c0ac4452393b3dfad lib/preferencias.ts
100644 f5f32167e22b87ee96b229dcd89a5b8246233cc0 lib/primeiros-passos.ts
100644 67a758681e6273e4feea24d623f3897c9d561148 lib/prompts.ts
100644 3f4bddd775f330d1d6bf4dcc00313445b1aea646 lib/proxima-acao.ts
100644 b46a3b8dc79beb63e706f86c2a2f957796c15aa7 lib/quebrar.ts
100644 ed80a138a43ce4e52d09a17fffb0417f69d354ed lib/radar.ts
100644 13853601ee70b3ee17b3714c9fc4bc050dbe0185 lib/rascunhos.ts
100644 db246d20a3ba9364fd6807cc9788c3b38e27d1ab lib/realce.ts
100644 010d60ac5e89115fdd7420a5eeb02f69287020eb lib/recorrencia.ts
100644 1e547873db8208dc03cb56acf363e9941c5c35fd lib/resposta.ts
100644 f319115a193d7366fbcb8e9fddd2e9a01c73223b lib/resumo-periodo.ts
100644 81530b4f7e0a3401b9c1466e2824a7c1d457a312 lib/reuniao.ts
100644 1c49e5f2ce4ae462952a1abac3eac67bbc4acc7f lib/revisao-semana.ts
100644 e14fb426232380e1a62d7bff12d3942de2b1a11d lib/semana.ts
100644 1041d2f878fb82c1af3c6dd1bf0eac59744b9ba5 lib/svg.ts
100644 007971a32f4bb4ac498dfea825ac93647919f394 lib/tags.ts
100644 93c6868ec7da4a044229d12a2c9ec516b52e0cdf lib/tela-hoje.ts
100644 16e4cce4c12f7879eb0e43a0ba484d8c071a9a21 lib/tema.ts
100644 cc1fc8c5b629ea4e153312d30081d1d78a8d6c16 lib/tempo-status.ts
100644 7c5f00bbe9ff590baeba811147012962b182b37e lib/texto-rico.ts
100644 dad5e07d71af27a857bdf9828c452d36899c103d lib/tipos.ts
100644 a47702cb16f36e82bf8189e0f03a1f8e4f9480e4 lib/transcricao.ts
100644 7fb86847856dc2032b595754034e1d63aadde37f lib/utils.ts
100644 a4663441e18e1e15f525fa90038cce503bc5b7d4 lib/visor.ts
100644 dc923bd63bea164f795056a2648e5cfa754caa9f lib/zip.ts
100644 80e5a6e65db8f3b060bfe8cb3160ada357dee7ae next.config.ts
100644 eaefff9ea00dfa14219e88d51ce44b9dd56673a2 package-lock.json
100644 d86a19ef82b3c43e7123317c1d648706f28cc0c4 package.json
100644 61e36849cf7cfa9f1f71b4a3964a4953e3e243d3 postcss.config.mjs
100644 d83b31bd38f3519c63b1ae93e4d413b7fdcf8954 proxy.ts
100755 - scripts/baixar-nexo.sh
100644 4b73d11bff3368eb56760acfc7f4b6f77e2776c6 scripts/copia/comum.sh
100644 b934586ede7c81281c29eeca1fe376029c81639d scripts/copia/offline.modelo.sh
100755 5a120003cd94a88ee9e274d7068bd4b0dd165cbd scripts/gerar-scripts-de-copia.sh
100644 68a98f7f69c9e9628299ea390a20f053130edc45 scripts/instalar-nexo.ps1
100755 - scripts/nexo-offline.sh
100644 c47ed0aee3c76dba298e9d99818ad5c6bd1353b2 scripts/nexo.mjs
100644 2df3e52f36ab6480a938b0e5024f52ab2fbd329c testes/acabamento.test.mjs
100644 3b3fcceff400c25348c3f8f0f5006d068fbe133c testes/agente.test.mjs
100644 833fb5bbc7a0583c6948b1c54a69cdddd19d5485 testes/ajuda.test.mjs
100644 7ec3f53252a757c840cb7173c0109fda543aa722 testes/aparencia.test.mjs
100644 529871c739575de6af3b52bcd4d43d2780a63eaa testes/api.sh
100644 55e15120df4bd7aeeff1cfabf53eac417559a4d0 testes/arquivos.test.mjs
100644 e7a8e31fd594bf4da3a998179594d13ef2378b92 testes/assistentes.test.mjs
100644 f5252dd90b2e2fcf3d788ab3f435a1c0c54db796 testes/atrasados.test.mjs
100644 57c8a9f4034916fa3432bb8bcd2aec070811ae60 testes/auditoria.cjs
100644 03545ce95c1dd0bb85f6ae91ab56d93f8164d9f0 testes/biblioteca-prompts.test.mjs
100644 0f187f2b507e6c9c28b5bb5210812cca17d4e157 testes/caixa.test.mjs
100644 af20a4d5877c1d49aaff3ed94dfb30ac81b15730 testes/carga-do-dia.test.mjs
100644 b2ba0a9257de18a7d116f8144ef018a715b12905 testes/carga.mjs
100644 d58480f07a0db2b74b3a3c9d37134ef8ec757efa testes/checklist.test.mjs
100644 63c66e745fa3fdc48e5e8df5210d1903c702b043 testes/classes.test.mjs
100644 5976fa596d11eceb8054478d780108aca05f7f2e testes/conversa.test.mjs
100644 9082d2d9a9e9814f1b61618b92a47c927d15fb0e testes/copia.test.sh
100644 a6d72a0cbe2e1a6808aa847cf3ab55745737e90c testes/copilot.test.mjs
100644 1f8bd4db1f1f83ef73754de8cd3b5768e2b95cfe testes/decisoes.test.mjs
100644 a855dfcec14616ad1656d69562094dc969d34b2f testes/dependencias.test.mjs
100644 970dd9123f549e4b0308e1998b9a5704277ac905 testes/desenhos.test.mjs
100644 fda7801991d93dd3a04930d0419d547f50553969 testes/desfecho.test.mjs
100644 81cb83e9fab8c5e878d48fa60a1a83bcbb83762b testes/dia.test.mjs
100644 afb9ca262af199cf32dbafb3ca94f6cc594d5615 testes/diario.test.mjs
100644 2fc986645350ad31e0deeda951ddf39b6808a59d testes/documentacao.test.mjs
100644 362ad0d771596d989c317c2cff5c809adba588b9 testes/e2e.cjs
100644 219e377c120090cec006827af1cbdf3e6f88f0bd testes/email.test.mjs
100644 d3b5135382ab2f10cd004c066b1cbc230868d15f testes/esperas.test.mjs
100644 4f1fe46d39db60ad15393b3037b74adaced589ad testes/exemplo.test.mjs
100644 48bd35697a33916ca641d9c1603bbe36fe0fcda8 testes/exportar-paginas.test.mjs
100644 c2d9b612a81318a174fbf4bdf2ffe818c4b95ec4 testes/fechamento.test.mjs
100644 6f70d7bf03caec88f4f6dda9e2d9dcfa76da08bf testes/grafo.test.mjs
100644 060c98626a982279083887b74c4c7e6f6c66eab7 testes/guardado.test.mjs
100644 85d7603e5b546719b12e3a3dae6149060e402f44 testes/habito.test.mjs
100644 e50473a3d26bfb2466050c3d98c223feee14368d testes/horizonte.test.mjs
100644 33992bee09fcb22bed8477d5c6303e374b14b243 testes/importar.test.mjs
100644 70b2fbfa8e3239ded8cc7f9891202b12c6ca0ba1 testes/integridade.test.mjs
100644 2037ee851993c9354f4ac9349aedc48392b37faa testes/jogo.test.mjs
100644 907ef6ea12f44e6789807c445d034c9b662e9c01 testes/jornada.test.mjs
100644 cbe35d12a114706a713c308d5086649b7a0d6ffa testes/lancamentos.test.mjs
100644 26def841d4168e58692d9b68435a8ea0b4febd89 testes/lembretes.test.mjs
100644 30dfa52ce4aef7fe06ff2e505fb0ebee51c39940 testes/ligacoes.test.mjs
100644 8962527be3983f0c4d85e3a0c2707adc3425ddf2 testes/linha-do-tempo.test.mjs
100644 f28dc3626482f550bf15e550da37c4c231214360 testes/links.test.mjs
100644 d3da73ca02616d93a86c85fe1df1aa96c2365566 testes/lista-do-dia.test.mjs
100644 8441fb8da4cbee47fa3940035582f94b5608fbb8 testes/listas.cjs
100644 fd61ecb677f68969a4f2da69b09c8f544520861a testes/mermaid.test.mjs
100644 8c80fac7316decba3ddc73edbff71849b5dfcc40 testes/nomes-de-arquivo.test.mjs
100644 def817245d35dc6684a637fd2476b7d5fae1f7f0 testes/notas.test.mjs
100644 6544c72d8e73a2c0b86a0b8074bd4030d8fce7bb testes/paginas.test.mjs
100644 02f1c127250fd65166f04fd3428079a0aa94b7f1 testes/panorama.test.mjs
100644 86bd4c7e7b8d7bd9fc276444ecd4a2dd01a98aa2 testes/passos.test.mjs
100644 38136aa52df7b2792f93fb94817db1c2dc4ba1a1 testes/perfis.test.mjs
100644 d4e54af90e1f43f08268111c7652d72ceb4b122f testes/perguntar.test.mjs
100644 0718754851c5c794f79d63cec67e175e9dfaf23b testes/pessoas.test.mjs
100644 b573dd912da230ee6c99abac6a41238dd090df72 testes/pontas-do-backlog.test.mjs
100644 986ce04fcdf3e0522d0b8e69c2d380bfbf2b75a4 testes/posicao-da-lista.test.mjs
100644 e8aa64de2bb8794f6279512038d68bb9650abd2c testes/proxima-acao.test.mjs
100644 ac8c857c070d41697de9b5203a8cdcbbe2ca4630 testes/radar.test.mjs
100644 d7271f1838ce57c58c428f9e5daf192a726ae247 testes/resumo-periodo.test.mjs
100644 35db17fa4aa9887377b8ba2f5b27e58fa4896caa testes/reuniao.test.mjs
100644 778b9cc029a7ac3f46aefeb8e0800427461b3d39 testes/revisao-semana.test.mjs
100644 a74ed031541de1d74aebe6b75dfef4c2412bae99 testes/rodar-testes.mjs
100644 1abbba773131c62c3d97a177a27c257e19b5a54b testes/semear.mjs
100644 233054981a89fbe0de92b88fad5118ce36053c04 testes/svg.test.mjs
100644 aaca604246285b2c27c2c2e26ee99ceecee9bfab testes/tags.test.mjs
100644 9b2666550d1ab598cf83d5a28ba52794e1768c7f testes/tempo-status.test.mjs
100644 1472801f1c2a693f64ba1f4b13c1c2d8ee5aa305 testes/texto-rico.test.mjs
100644 0eda418f309fd02636845b5140f2116daf623d86 testes/transcricao.test.mjs
100644 3541a0b21191d4932f2920dd0332c12ca60e93bd testes/versoes.test.mjs
100644 eb5940933f739f98b871c931d806c0039d6be8c0 testes/visor.test.mjs
100644 983af7e60682ecd1ea3da147f2fbfd0cc5eabae8 testes/zip-de-teste.mjs
100644 1a0ca4a34fe96c15554af6446dbe6aca722fa8c7 tsconfig.json
MANIFESTO
}
# <<< MANIFESTO

main "$@"
