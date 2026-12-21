#!/usr/bin/env bash
# Testes de fumaça da camada de dados e da segurança da API.
# Pré-requisito: npm run build.   Uso: bash testes/api.sh
# Sobe o servidor com HOME e pasta de dados temporários, roda as checagens e derruba.
set -uo pipefail
cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"; PORTA=3299; B="http://127.0.0.1:$PORTA"; FALHAS=0
set -m
HOME="$TMP/home" NEXO_DATA_DIR="$TMP/dados" node_modules/.bin/next start -p $PORTA -H 127.0.0.1 >"$TMP/server.log" 2>&1 &
PID=$!
trap 'kill -- -$PID 2>/dev/null; rm -rf "$TMP"' EXIT
for _ in $(seq 1 40); do curl -s "$B/api/estado" >/dev/null && break; sleep 0.5; done

checa() { # nome esperado obtido
  if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FALHA $1 -> esperado '$2', veio '$3'"; FALHAS=$((FALHAS+1)); fi
}
J='Content-Type: application/json'
# No Git Bash (Windows) o curl e o servidor são programas do Windows: um caminho que vai DENTRO de um argumento
# (-F "arquivo=@...") ou de um JSON precisa estar no formato deles (C:/...), senão o arquivo não é achado.
# Fora do Windows fica como está. (Argumento que é só o caminho, como --data-binary @arquivo, o Git Bash converte sozinho.)
nativo() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
TMPN="$(nativo "$TMP")"

checa "estado configurado via env" '"origem":"env"' "$(curl -s $B/api/estado)"
checa "cria tarefa" '"rev":1' "$(curl -s -X PUT $B/api/tarefas/t1 -H "$J" -d '{"tarefa":{"id":"t1","titulo":"A","campoFuturo":"x"},"revEsperada":null}')"
R=$(curl -s -X PUT $B/api/tarefas/t1 -H "$J" -d '{"tarefa":{"id":"t1","titulo":"B"},"revEsperada":1}')
checa "atualiza com rev certa" '"rev":2' "$R"
checa "preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/tarefas/t1 -H "$J" -d '{"tarefa":{"id":"t1"},"revEsperada":1}')"
checa "recusa id com path traversal" 'inválid' "$(curl -s -X PUT $B/api/tarefas/x -H "$J" -d '{"tarefa":{"id":"../x"},"revEsperada":null}')"
checa "recusa leitura fora de arquivos/" 'inválid' "$(curl -s "$B/api/arquivos?p=../nexo.json")"
checa "CSRF: recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/backup -H 'Origin: https://evil.example')"
checa "DNS rebinding: recusa Host estranho" '403' "$(curl -s -o /dev/null -w '%{http_code}' $B/api/estado -H 'Host: evil.example')"
checa "DNS rebinding: recusa Host estranho também nas telas" '403' "$(curl -s -o /dev/null -w '%{http_code}' $B/ -H 'Host: evil.example')"
checa "leitura: recusa pedido vindo de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' $B/api/dados -H 'Sec-Fetch-Site: cross-site')"
checa "leitura: recusa pedido vindo de outra porta da máquina" '403' "$(curl -s -o /dev/null -w '%{http_code}' $B/api/exportar -H 'Sec-Fetch-Site: same-site')"
checa "leitura: o próprio app continua lendo" '200' "$(curl -s -o /dev/null -w '%{http_code}' $B/api/dados -H 'Sec-Fetch-Site: same-origin')"
checa "CSRF: recusa escrita vinda de outra porta da máquina" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/backup -H 'Sec-Fetch-Site: same-site')"
CAB=$(curl -s -D - -o /dev/null $B/)
checa "telas: política de conteúdo só deixa falar com a própria máquina" "connect-src 'self'" "$CAB"
checa "telas: não podem ser embutidas em outra página" "frame-ancestors 'none'" "$CAB"
checa "telas: sem referrer" 'no-referrer' "$CAB"
checa "telas: nosniff" 'nosniff' "$CAB"
checa "telas: não anuncia o servidor" '' "$(echo "$CAB" | grep -i 'x-powered-by' || true)"
checa "pasta de dados fixada por variável não é trocada pela API" 'NEXO_DATA_DIR' "$(curl -s -X POST $B/api/config -H "$J" -d '{"dataDir":"/tmp/x"}')"
checa "backup diário criado" 'tarefas' "$(ls "$TMP/dados/_backups/"*/ 2>/dev/null)"
checa "espelho markdown" '.md' "$(ls "$TMP/dados/markdown" 2>/dev/null)"
curl -s -X DELETE $B/api/tarefas/t1 >/dev/null
checa "excluir vai para a lixeira" 'tarefa-t1-' "$(ls "$TMP/dados/_lixeira")"
echo '{ quebrado' >"$TMP/dados/categorias.json"
checa "JSON corrompido gera aviso" 'não é um JSON válido' "$(curl -s $B/api/dados)"
curl -s -X PUT $B/api/categorias -H "$J" -d '{"items":[],"revEsperada":0}' >/dev/null
checa "JSON corrompido não é sobrescrito" '{ quebrado' "$(cat "$TMP/dados/categorias.json")"

# ---------- esperando quem, sessão de foco e modelos de tarefa ----------
R=$(curl -s -X PUT $B/api/tarefas/t9 -H "$J" -d '{"tarefa":{"id":"t9","titulo":"Espera","status":"aguardando","esperando":{"quem":"  Ana Teste ","oQue":"o acesso","desde":"ontem","campoFuturo":"x"},"registros":[{"id":"r9","tipo":"atividade","titulo":"Sessão","duracaoMin":"25.4"},{"id":"r10","tipo":"nota","duracaoMin":-3}]},"revEsperada":null}')
checa "esperando: nome aparado e campo desconhecido preservado" '"quem":"Ana Teste","oQue":"o acesso"' "$R"
checa "esperando: preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "esperando: data inválida não passa" '"cobradoEm":null' "$R"
checa "sessão de foco: duração vira número inteiro" '"duracaoMin":25' "$R"
checa "sessão de foco: duração negativa vira 0" '"duracaoMin":0' "$R"
checa "espelho markdown mostra de quem se espera" 'Esperando:** Ana Teste: o acesso' "$(cat "$TMP/dados/markdown/"*--t9.md)"
R=$(curl -s -X PUT $B/api/tarefas/t9 -H "$J" -d '{"tarefa":{"id":"t9","titulo":"Espera","esperando":{"quem":"","oQue":""}},"revEsperada":1}')
checa "esperando vazio vira null" '"esperando":null' "$R"
# 3.32: várias esperas na mesma tarefa, e uma versão antiga (que só conhece esperando) mexendo na primeira
esperas() { node -e 'let d="";process.stdin.on("data",(c)=>(d+=c)).on("end",()=>{const t=JSON.parse(d).tarefa??JSON.parse(d);console.log((t.esperas||[]).map((e)=>`${e.id}:${e.quem}:${e.cobradoEm??"-"}`).join(" ")+" | "+(t.esperando?`${t.esperando.id}:${t.esperando.quem}`:"null"))})'; }
R=$(curl -s -X PUT $B/api/tarefas/t10 -H "$J" -d '{"tarefa":{"id":"t10","titulo":"Duas esperas","status":"aguardando","esperas":[{"id":"esa","quem":"Ana","oQue":"o acesso","desde":"2026-11-01"},{"id":"esb","quem":"Bruno","oQue":"o laudo","desde":"2026-11-02","campoFuturo":"y"},{"id":"esa","quem":"","oQue":""}]},"revEsperada":null}')
checa "esperas: a lista grava, a vazia sai e esperando é a primeira" 'esa:Ana:- esb:Bruno:- | esa:Ana' "$(echo "$R" | esperas)"
checa "esperas: campo desconhecido de uma espera é guardado" '"campoFuturo":"y"' "$R"
checa "espelho markdown lista cada espera" '  - Bruno: o laudo (desde 02/11/26)' "$(cat "$TMP/dados/markdown/"*--t10.md)"
# a versão antiga grava a tarefa inteira (o spread dela guarda esperas), com o esperando que ela mudou
ANTIGA=$(echo "$R" | node -e 'let d="";process.stdin.on("data",(c)=>(d+=c)).on("end",()=>{const t=JSON.parse(d).tarefa??JSON.parse(d);t.esperando={...t.esperando,cobradoEm:"2026-11-20"};console.log(JSON.stringify({tarefa:t,revEsperada:t.rev}))})')
R=$(curl -s -X PUT $B/api/tarefas/t10 -H "$J" -d "$ANTIGA")
checa "esperas: versão antiga cobrou a primeira e a do Bruno continua" 'esa:Ana:2026-11-20 esb:Bruno:- | esa:Ana' "$(echo "$R" | esperas)"
ANTIGA=$(echo "$R" | node -e 'let d="";process.stdin.on("data",(c)=>(d+=c)).on("end",()=>{const t=JSON.parse(d).tarefa??JSON.parse(d);t.esperando=null;console.log(JSON.stringify({tarefa:t,revEsperada:t.rev}))})')
R=$(curl -s -X PUT $B/api/tarefas/t10 -H "$J" -d "$ANTIGA")
checa "esperas: versão antiga limpou a primeira e a do Bruno vira a primeira" 'esb:Bruno:- | esb:Bruno' "$(echo "$R" | esperas)"
checa "dados trazem modelos vazios" '"modelos":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(curl -s -X PUT $B/api/modelos -H "$J" -d '{"items":[{"id":"mo1","nome":"Levar a ferramenta a um squad","passos":["Agendar a abertura","  ",7,"Pedir os acessos"],"prioridade":99,"prazoEmDias":"30","campoFuturo":"x"},{"id":"mo2","nome":"Outro"}],"revEsperada":0}')
checa "cria modelos" '"rev":1' "$R"
checa "modelo: passos só de texto, sem vazios" '"passos":["Agendar a abertura","Pedir os acessos"]' "$R"
checa "modelo: prioridade dentro de 1 a 10" '"prioridade":10' "$R"
checa "modelo: prazo em dias vira número" '"prazoEmDias":30' "$R"
checa "modelo preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "modelos: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/modelos -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "modelos: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/modelos -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
curl -s -X PUT $B/api/modelos -H "$J" -d '{"items":[{"id":"mo1","nome":"Levar a ferramenta a um squad"}],"revEsperada":1}' >/dev/null
checa "modelo removido vai para a lixeira" 'Outro' "$(cat "$TMP/dados/_lixeira/"modelos-removidos-*.json 2>/dev/null)"
checa "exportar inclui modelos" '"modelos": {' "$(curl -s $B/api/exportar)"
# ---------- páginas de conhecimento ----------
checa "dados trazem páginas vazias" '"paginas":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
# o corpo vai pela entrada padrão: como argumento, o curl do Windows trocaria os acentos pela página de código da máquina
R=$(printf '%s' '{"items":[{"id":"pg1","titulo":"Processo de exceção","texto":"# Passo a passo\n\nver ![print](arquivos/2026/a-print.png) e [Tarefa](nexo:tarefa/t9)","campoFuturo":"x"},{"id":"pg2","titulo":"Outra","texto":"apagar"}],"revEsperada":0}' | curl -s -X PUT $B/api/paginas -H "$J" --data-binary @-)
checa "cria páginas" '"rev":1' "$R"
checa "página preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "página: espelho em markdown" '# Processo de exceção' "$(cat "$TMP/dados/markdown/paginas/"*--pg1.md 2>/dev/null)"
checa "página: imagem do espelho aponta para a pasta de anexos" '](../../arquivos/2026/a-print.png)' "$(cat "$TMP/dados/markdown/paginas/"*--pg1.md 2>/dev/null)"
checa "páginas: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/paginas -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "páginas: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/paginas -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
curl -s -X PUT $B/api/paginas -H "$J" -d '{"items":[{"id":"pg1","titulo":"Processo de exceção"}],"revEsperada":1}' >/dev/null
checa "página removida vai para a lixeira" 'apagar' "$(cat "$TMP/dados/_lixeira/"paginas-removidos-*.json 2>/dev/null)"
checa "página removida perde o espelho" '1' "$(ls "$TMP/dados/markdown/paginas/" | wc -l | tr -d ' ')"
checa "página: gravar só o título não apaga o texto (mescla com o disco)" 'Passo a passo' "$(cat "$TMP/dados/paginas.json")"
checa "exportar inclui páginas" '"paginas": {' "$(curl -s $B/api/exportar)"

# ---------- pessoas e times ----------
checa "dados trazem pessoas e times vazios" '"pessoas":{"rev":0,"items":[]},"times":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
# ---------- bloco de notas ----------
checa "dados trazem notas vazias" '"notas":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(curl -s -X PUT $B/api/notas -H "$J" -d '{"items":[{"id":"n1","titulo":"Reunião das 10h","texto":"squad topou o piloto","campoFuturo":"x"},{"id":"n2","texto":"ideia solta"}],"revEsperada":0}')
checa "cria notas" '"rev":1' "$R"
checa "nota preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "nota ganha padrões" '"arquivadaEm":null,"gerou":[]' "$R"
checa "notas: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/notas -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "notas: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/notas -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
curl -s -X PUT $B/api/notas -H "$J" -d '{"items":[{"id":"n1","titulo":"Reunião das 10h","texto":"squad topou o piloto"}],"revEsperada":1}' >/dev/null
checa "nota removida vai para a lixeira" 'ideia solta' "$(cat "$TMP/dados/_lixeira/"notas-removidos-*.json 2>/dev/null)"
R=$(curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[{"id":"pe1","nome":"Ana Teste","email":"ana@exemplo.local","campoFuturo":"x"},{"id":"pe2","nome":"Beto Teste"}],"revEsperada":0}')
checa "cria pessoas" '"rev":1' "$R"
checa "pessoa ganha padrões" '"apelidos":[]' "$R"
checa "pessoa preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "pessoas: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/pessoas -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "pessoas: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[{"id":"../x","nome":"X"}],"revEsperada":1}')"
checa "pessoas: recusa id repetido" 'repetido' "$(curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[{"id":"pe1"},{"id":"pe1"}],"revEsperada":1}')"
checa "pessoas: id inválido não grava nada" '"rev": 1' "$(cat "$TMP/dados/pessoas.json")"
R=$(curl -s -X PUT $B/api/times -H "$J" -d '{"items":[{"id":"ti1","nome":"Time A","responsavelIds":["pe1"],"membroIds":["pe2"]}],"revEsperada":0}')
checa "cria time" '"rev":1' "$R"
checa "responsável vira membro" '"membroIds":["pe2","pe1"]' "$R"
checa "times: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/times -H "$J" -d '{"items":[],"revEsperada":5}')"
checa "times: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/times -H "$J" -d '{"items":[{"id":"a/b"}],"revEsperada":1}')"
R=$(curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[{"id":"pe1","nome":"Ana Teste 2"}],"revEsperada":1}')
checa "mescla com o disco ao gravar" '"email":"ana@exemplo.local"' "$R"
checa "pessoa removida vai para a lixeira" 'pessoas-removidos-' "$(ls "$TMP/dados/_lixeira")"
checa "lixeira guarda a pessoa removida" 'Beto Teste' "$(cat "$TMP/dados/_lixeira/"pessoas-removidos-*.json)"
curl -s -X PUT $B/api/times -H "$J" -d '{"items":[],"revEsperada":1}' >/dev/null
checa "time removido vai para a lixeira" 'times-removidos-' "$(ls "$TMP/dados/_lixeira")"
curl -s -X POST $B/api/backup >/dev/null
checa "backup manual inclui pessoas.json" 'pessoas.json' "$(ls "$TMP/dados/_backups/"manual-*/)"
checa "backup manual inclui times.json" 'times.json' "$(ls "$TMP/dados/_backups/"manual-*/)"
E=$(curl -s $B/api/exportar)
checa "exportar inclui pessoas" '"pessoas": {' "$E"
checa "exportar inclui times" '"times": {' "$E"
echo '{ quebrado' >"$TMP/dados/pessoas.json"
checa "pessoas corrompido gera aviso" 'pessoas.json não é um JSON válido' "$(curl -s $B/api/dados)"
checa "pessoas corrompido volta com rev -1" '"pessoas":{"rev":-1' "$(curl -s $B/api/dados)"
curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[],"revEsperada":2}' >/dev/null
curl -s -X PUT $B/api/pessoas -H "$J" -d '{"items":[],"revEsperada":-1}' >/dev/null
checa "pessoas corrompido não é sobrescrito" '{ quebrado' "$(cat "$TMP/dados/pessoas.json")"

# ---------- documentação: árvore, ícone, estado e favorita das páginas ----------
RP=$(curl -s $B/api/dados | sed 's/.*"paginas":{"rev":\([0-9-]*\).*/\1/')
R=$(curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgarv1\",\"titulo\":\"Mae\",\"icone\":\"livro\",\"estado\":\"publicada\",\"fixada\":true,\"ordem\":2},{\"id\":\"pgarv2\",\"titulo\":\"Filha\",\"paiId\":\"pgarv1\",\"campoFuturo\":\"fica\"},{\"id\":\"pgarv3\",\"titulo\":\"Torta\",\"paiId\":\"../../x\",\"icone\":\"<b>\",\"estado\":\"qualquer\",\"fixada\":\"sim\",\"ordem\":\"abc\"}],\"revEsperada\":$RP}")
checa "página: guarda ícone, estado, favorita e ordem" '"id":"pgarv1","titulo":"Mae","icone":"livro","estado":"publicada","fixada":true,"ordem":2' "$R"
checa "página: filha aponta para a mãe e preserva campo desconhecido" '"campoFuturo":"fica"' "$R"
checa "página: filha com a mãe gravada" '"paiId":"pgarv1"' "$R"
checa "página: mãe inválida, ícone, estado e favorita estranhos viram padrão" '"id":"pgarv3","titulo":"Torta","paiId":null,"icone":"","estado":"rascunho","fixada":false,"ordem":0' "$R"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[],\"revEsperada\":$((RP+1))}" >/dev/null

# ---------- vídeo: enviar em pedaços e tocar com Range ----------
head -c 2000 /dev/urandom >"$TMP/video.bin"
R=$(curl -s -X POST "$B/api/midia?nome=Reuni%C3%A3o%20de%20teste.mp4" --data-binary @"$TMP/video.bin" -H 'Content-Type: application/octet-stream')
checa "vídeo: envio grava na pasta de dados" '"tamanho":2000' "$R"
MIDIA=$(echo "$R" | sed 's/.*"arquivo":"\([^"]*\)".*/\1/')
MIDIA_URL=${MIDIA// /%20}
checa "vídeo: o arquivo gravado é igual ao enviado" "$(sha256sum <"$TMP/video.bin")" "$(sha256sum <"$TMP/dados/arquivos/$MIDIA")"
CAB=$(curl -s -D - -o "$TMP/pedaco.bin" "$B/api/midia?p=$MIDIA_URL" -H 'Range: bytes=100-199')
checa "vídeo: Range devolve 206" 'HTTP/1.1 206' "$CAB"
checa "vídeo: Range diz qual pedaço mandou" 'bytes 100-199/2000' "$CAB"
checa "vídeo: tipo certo e sem adivinhação" 'video/mp4' "$CAB"
checa "vídeo: o pedaço é o pedido" "$(tail -c +101 "$TMP/video.bin" | head -c 100 | sha256sum)" "$(sha256sum <"$TMP/pedaco.bin")"
checa "vídeo: Range aberto vai até o fim" 'bytes 1990-1999/2000' "$(curl -s -D - -o /dev/null "$B/api/midia?p=$MIDIA_URL" -H 'Range: bytes=1990-')"
checa "vídeo: Range do fim" 'bytes 1995-1999/2000' "$(curl -s -D - -o /dev/null "$B/api/midia?p=$MIDIA_URL" -H 'Range: bytes=-5')"
checa "vídeo: Range fora do arquivo devolve 416" '416' "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/midia?p=$MIDIA_URL" -H 'Range: bytes=5000-')"
checa "vídeo: sem Range devolve tudo e avisa que aceita Range" 'accept-ranges: bytes' "$(curl -s -D - -o /dev/null "$B/api/midia?p=$MIDIA_URL" | tr 'A-Z' 'a-z')"
checa "vídeo: recusa tipo que não é vídeo nem áudio" 'não é aceito' "$(curl -s -X POST "$B/api/midia?nome=virus.exe" --data-binary @"$TMP/video.bin")"
checa "vídeo: recusa envio vazio" 'vazio' "$(curl -s -X POST "$B/api/midia?nome=vazio.mp4" --data-binary '')"
curl -s -X POST "$B/api/midia?nome=..%2F..%2Ffora.mp4" --data-binary @"$TMP/video.bin" >/dev/null
checa "vídeo: nome com ../ não sai da pasta de anexos" '' "$(ls "$TMP/dados" "$TMP" | grep -x 'fora.mp4' || true)"
checa "vídeo: CSRF recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/api/midia?nome=x.mp4" -H 'Origin: https://evil.example' --data-binary @"$TMP/video.bin")"
checa "vídeo: recusa caminho fora de arquivos/" 'inválid' "$(curl -s "$B/api/midia?p=../nexo.json")"
# Envio grande chega inteiro (3.24.2). Com o proxy.ts no caminho, o Next guardava só os primeiros 10 MB do corpo e o
# vídeo era gravado cortado, sem erro nenhum. As três rotas de envio ficam fora do proxy (lib/origem.ts) e se protegem sozinhas.
head -c 25000000 /dev/urandom >"$TMP/grande.mp4"
R=$(curl -s -X POST "$B/api/midia?nome=grande.mp4" --data-binary @"$TMP/grande.mp4" -H 'Content-Type: application/octet-stream')
checa "vídeo de 25 MB: o servidor conta os 25 MB" '"tamanho":25000000' "$R"
GRANDE="$(echo "$R" | sed -n 's/.*"arquivo":"\([^"]*\)".*/\1/p')"
checa "vídeo de 25 MB: o arquivo gravado é igual ao enviado" "$(sha256sum <"$TMP/grande.mp4" | cut -d' ' -f1)" "$(sha256sum <"$TMP/dados/arquivos/$GRANDE" 2>/dev/null | cut -d' ' -f1)"
checa "vídeo de 25 MB: toca até o último byte" 'bytes 24999990-24999999/25000000' "$(curl -s -D - -o /dev/null "$B/api/midia?p=$GRANDE" -H 'Range: bytes=24999990-')"
head -c 15000000 /dev/urandom >"$TMP/grande.pdf"
checa "anexo de 15 MB chega inteiro" '"tamanho":15000000' "$(curl -s -F "arquivo=@$(nativo "$TMP/grande.pdf")" $B/api/arquivos)"
checa "nenhum envio foi cortado pelo proxy" '' "$(grep -i 'body exceeded' "$TMP/server.log" || true)"
# envio que chega com menos bytes do que anunciou: não fica arquivo pela metade
node -e '
  const s = require("net").connect(Number(process.argv[1]), "127.0.0.1", () => {
    s.end("POST /api/midia?nome=pela-metade.mp4 HTTP/1.1\r\nHost: 127.0.0.1:" + process.argv[1] + "\r\nContent-Type: application/octet-stream\r\nContent-Length: 5000\r\n\r\n" + "x".repeat(1000));
  });
  s.on("data", () => {}); s.on("close", () => process.exit(0)); s.on("error", () => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
' "$PORTA"
sleep 0.5
checa "vídeo cortado no caminho: nada fica gravado" '' "$(find "$TMP/dados/arquivos" -name '*pela-metade*' 2>/dev/null)"
# as rotas fora do proxy aplicam a mesma regra dele, em leitura e em escrita
for ROTA in "/api/midia?p=$GRANDE" "/api/arquivos?p=$GRANDE"; do
  checa "fora do proxy ($ROTA): recusa Host estranho" '403' "$(curl -s -o /dev/null -w '%{http_code}' "$B$ROTA" -H 'Host: evil.example')"
  checa "fora do proxy ($ROTA): recusa leitura de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' "$B$ROTA" -H 'Sec-Fetch-Site: cross-site')"
  checa "fora do proxy ($ROTA): recusa leitura de outra porta" '403' "$(curl -s -o /dev/null -w '%{http_code}' "$B$ROTA" -H 'Sec-Fetch-Site: same-site')"
  checa "fora do proxy ($ROTA): o próprio app lê" '200' "$(curl -s -o /dev/null -w '%{http_code}' "$B$ROTA" -H 'Sec-Fetch-Site: same-origin')"
done
for ROTA in "/api/midia?nome=x.mp4" "/api/arquivos" "/api/importar"; do
  checa "fora do proxy ($ROTA): recusa escrita com Host estranho" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B$ROTA" --data x -H 'Host: evil.example')"
  checa "fora do proxy ($ROTA): recusa escrita de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B$ROTA" --data x -H 'Sec-Fetch-Site: cross-site')"
  checa "fora do proxy ($ROTA): recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B$ROTA" --data x -H 'Origin: https://evil.example')"
done
checa "uma rota com nome parecido continua no proxy" '403' "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/midiax" -H 'Host: evil.example')"
echo "nao e video" >"$TMP/dados/arquivos/$(date +%Y)/nota.txt"
checa "vídeo: não toca arquivo que não é vídeo" 'não é um vídeo' "$(curl -s "$B/api/midia?p=$(date +%Y)/nota.txt")"
# vídeo num caminho do computador: o caminho vem da página gravada, nunca do pedido
cp "$TMP/video.bin" "$TMP/local.webm"
RP=$(curl -s $B/api/dados | sed 's/.*"paginas":{"rev":\([0-9-]*\).*/\1/')
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgvid1\",\"titulo\":\"Video local\",\"tipo\":\"video\",\"video\":{\"caminho\":\"$TMPN/local.webm\",\"capitulos\":[{\"t\":30,\"titulo\":\"Meio\"}]}},{\"id\":\"pgvid2\",\"titulo\":\"Aponta para segredo\",\"tipo\":\"video\",\"video\":{\"caminho\":\"$TMPN/dados/nexo.json\"}},{\"id\":\"pgvid3\",\"titulo\":\"Sem video\"}],\"revEsperada\":$RP}" >/dev/null
checa "vídeo local: toca pelo id da página" 'video/webm' "$(curl -s -D - -o /dev/null "$B/api/midia?pagina=pgvid1")"
checa "vídeo local: recusa arquivo que não é vídeo, mesmo gravado na página" 'não é um vídeo' "$(curl -s "$B/api/midia?pagina=pgvid2")"
checa "vídeo local: página sem vídeo" 'não aponta' "$(curl -s "$B/api/midia?pagina=pgvid3")"
checa "vídeo local: id inválido" 'não informado' "$(curl -s "$B/api/midia?pagina=..%2Fx")"
checa "vídeo local: o caminho do pedido é ignorado" 'não informado' "$(curl -s "$B/api/midia?caminho=$TMP/local.webm")"
checa "página de vídeo: guarda tipo e capítulos" '"capitulos":[{"t":30,"titulo":"Meio"}]' "$(curl -s $B/api/dados)"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[],\"revEsperada\":$((RP+1))}" >/dev/null

# ---------- histórico de versões das páginas ----------
RP=$(curl -s $B/api/dados | sed 's/.*"paginas":{"rev":\([0-9-]*\).*/\1/')
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo\",\"texto\":\"primeira versao\"}],\"revEsperada\":$RP}" >/dev/null
checa "histórico: página nova ainda não tem versão" '"versoes":[]' "$(curl -s "$B/api/paginas/historico?id=pgh1")"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo\",\"texto\":\"segunda versao do texto\"}],\"revEsperada\":$((RP+1))}" >/dev/null
H=$(curl -s "$B/api/paginas/historico?id=pgh1")
checa "histórico: mudar o texto guarda como ele estava" '"palavras":2' "$H"
VERSAO=$(echo "$H" | sed 's/.*"versao":"\([^"]*\)".*/\1/')
checa "histórico: a versão guardada é a de antes da mudança" '"texto":"primeira versao"' "$(curl -s "$B/api/paginas/historico?id=pgh1&v=$VERSAO")"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo\",\"texto\":\"terceira\"}],\"revEsperada\":$((RP+2))}" >/dev/null
checa "histórico: gravações seguidas não criam uma versão cada" '1' "$(ls "$TMP/dados/_historico/paginas/pgh1" | wc -l | tr -d ' ')"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo\",\"texto\":\"terceira\",\"estado\":\"publicada\"}],\"revEsperada\":$((RP+3))}" >/dev/null
checa "histórico: mudar só o estado não guarda versão" '1' "$(ls "$TMP/dados/_historico/paginas/pgh1" | wc -l | tr -d ' ')"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo renomeado\",\"texto\":\"terceira\",\"estado\":\"publicada\"}],\"revEsperada\":$((RP+4))}" >/dev/null
checa "histórico: renomear não guarda versão" '1' "$(ls "$TMP/dados/_historico/paginas/pgh1" | wc -l | tr -d ' ')"
LONGO="Passo um: abrir a ferramenta. Passo dois: conferir o resultado. Passo tres: registrar o que foi visto na tarefa."
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo renomeado\",\"texto\":\"$LONGO\"}],\"revEsperada\":$((RP+5))}" >/dev/null
sleep 1
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[{\"id\":\"pgh1\",\"titulo\":\"Processo renomeado\",\"texto\":\"\"}],\"revEsperada\":$((RP+6))}" >/dev/null
checa "histórico: apagar boa parte do texto guarda a versão na hora, sem esperar os 10 minutos" '2' "$(ls "$TMP/dados/_historico/paginas/pgh1" | wc -l | tr -d ' ')"
checa "histórico: a versão do corte tem o texto que foi apagado" 'Passo dois: conferir' "$(curl -s "$B/api/paginas/historico?id=pgh1&v=$(ls "$TMP/dados/_historico/paginas/pgh1" | sort | tail -1 | sed 's/\.json$//')")"
checa "histórico: recusa id com path traversal" 'inválida' "$(curl -s "$B/api/paginas/historico?id=..%2F..%2Fx")"
checa "histórico: recusa versão com path traversal" 'inválida' "$(curl -s "$B/api/paginas/historico?id=pgh1&v=..%2F..%2Fnexo")"
checa "histórico: versão que não existe" 'não existe' "$(curl -s "$B/api/paginas/historico?id=pgh1&v=2020-01-01T00-00-00")"
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[],\"revEsperada\":$((RP+7))}" >/dev/null
checa "histórico: excluir a página não apaga as versões" '2' "$(ls "$TMP/dados/_historico/paginas/pgh1" | wc -l | tr -d ' ')"

# ---------- jornada: rotina do dia, ponto e configuração ----------
checa "jornada: começa vazia" '"jornada":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"config","jornadaMin":480,"pausaMin":60,"padrao":{"1":[{"inicio":"08:00","fim":"10:00","titulo":"Chamados","tipo":"atividade"}]},"campoFuturo":"x"},{"id":"2026-11-16","ponto":{"entrada":"08:12","saida":"17:30","pausas":[{"inicio":"12:00","fim":"13:00"}]},"blocos":[{"id":"bl1","inicio":"14:00","fim":"15:00","titulo":"Revisar","tipo":"tarefa","tarefaId":"t1"}],"planejado":true}],"revEsperada":0}')
checa "jornada: grava a configuração e um dia" '"rev":1' "$R"
checa "jornada: a configuração é reconhecida pelo id" '"tipo":"config","diasDeTrabalho":[1,2,3,4,5]' "$R"
checa "jornada: o dia é reconhecido pela data" '"tipo":"dia","data":"2026-11-16"' "$R"
checa "jornada: preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "jornada: o dia padrão fica nos sete dias da semana" '"0":[]' "$R"
checa "jornada: vem em /api/dados" '"entrada":"08:12"' "$(curl -s $B/api/dados)"
checa "jornada: rev errada dá conflito" 'mudou em outro lugar' "$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "jornada: recusa id que não é data" 'Dia inválido' "$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
checa "jornada: recusa data que não existe" 'Dia inválido' "$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"2026-02-30"}],"revEsperada":1}')"
checa "jornada: recusa item sem id" 'Dia inválido' "$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"data":"2026-11-16"}],"revEsperada":1}')"
checa "jornada: recusa dia repetido" 'ID repetido' "$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"2026-11-16"},{"id":"2026-11-16"}],"revEsperada":1}')"
R=$(curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"config"},{"id":"2026-11-16"},{"id":"2026-11-17","ponto":{"entrada":"09:00","saida":"08:00","pausas":[{"inicio":"25:00"},{"inicio":"12:00","fim":"11:00"}]},"blocos":[{"id":"../../x","inicio":"30:00","fim":"07:00","titulo":"<img src=x onerror=alert(1)>","tipo":"qualquer","tarefaId":"../../etc/passwd"}],"jornadaMin":99999}],"revEsperada":1}')
checa "jornada: saída antes da entrada não vale" '"entrada":"09:00","saida":null' "$R"
checa "jornada: pausa torta é descartada ou fica sem fim" '"pausas":[{"inicio":"12:00","fim":null}]' "$R"
checa "jornada: horário torto do bloco vira um horário válido" '"inicio":"08:00","fim":"09:00"' "$R"
checa "jornada: tipo desconhecido vira atividade, sem tarefa" '"tipo":"atividade","tarefaId":null' "$R"
checa "jornada: id de bloco que não serve é trocado" '"id":"bl' "$R"
checa "jornada: jornada absurda é limitada" '"jornadaMin":960' "$R"
checa "jornada: mescla com o disco (o ponto do dia 16 continua)" '"entrada":"08:12","saida":"17:30"' "$R"
checa "jornada: mescla com o disco (a configuração continua)" '"campoFuturo":"x"' "$R"
curl -s -X PUT $B/api/jornada -H "$J" -d '{"items":[{"id":"config"}],"revEsperada":2}' >/dev/null
checa "jornada: dia removido vai para a lixeira" '1' "$(ls "$TMP/dados/_lixeira" | grep -c '^jornada-removidos-')"
checa "jornada: a lixeira guarda o ponto do dia removido" '"entrada":"08:12"' "$(tr -d ' \n' < "$(ls "$TMP"/dados/_lixeira/jornada-removidos-*.json | head -1)")"

# ---------- 3.8: falar com (assuntos), dependências e repetição de modelo ----------
checa "assuntos: começa vazio" '"assuntos":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(curl -s -X PUT $B/api/assuntos -H "$J" -d '{"items":[{"id":"as1","pessoa":"Fulano","texto":"Pedir a lista","tarefaId":"../../x","campoFuturo":1}],"revEsperada":0}')
checa "assuntos: grava" '"rev":1' "$R"
checa "assuntos: tarefaId inválido vira null" '"tarefaId":null' "$R"
checa "assuntos: preserva campo desconhecido" '"campoFuturo":1' "$R"
checa "assuntos: recusa id inválido" 'ID inválido' "$(curl -s -X PUT $B/api/assuntos -H "$J" -d '{"items":[{"id":"../x","pessoa":"a","texto":"b"}],"revEsperada":1}')"
checa "assuntos: rev errada dá conflito" 'mudou em outro lugar' "$(curl -s -X PUT $B/api/assuntos -H "$J" -d '{"items":[],"revEsperada":0}')"
R=$(curl -s -X PUT $B/api/tarefas/dep1 -H "$J" -d '{"tarefa":{"id":"dep1","titulo":"Depende","dependeDe":["t1","t1","dep1","../x"]},"revEsperada":null}')
checa "dependeDe: só ids válidos, sem repetir e sem ela mesma" '"dependeDe":["t1"]' "$R"
R=$(curl -s -X PUT $B/api/modelos -H "$J" -d "{\"items\":[{\"id\":\"mo1\",\"nome\":\"Mensal\",\"repetir\":{\"tipo\":\"mes\",\"diaDoMes\":5,\"desde\":\"2026-01-01\"}},{\"id\":\"mo2\",\"nome\":\"Torto\",\"repetir\":{\"tipo\":\"mes\",\"diaDoMes\":40,\"desde\":\"2026-01-01\"}}],\"revEsperada\":$(curl -s $B/api/dados | grep -o '"modelos":{"rev":[0-9]*' | grep -o '[0-9]*$')}")
checa "modelo: repetição válida é gravada" '"repetir":{"tipo":"mes","diaDoMes":5,"desde":"2026-01-01","ultima":null}' "$R"
checa "modelo: repetição torta vira null" '"nome":"Torto"' "$R"
checa "modelo: repetição torta vira null (sem repetir)" '"repetir":null' "$R"

checa "transcrições: só lê e responde a lista" '"transcricoes":[' "$(curl -s $B/api/transcricoes)"

# ---------- verificação de integridade e restauração de backup ----------
V=$(curl -s $B/api/verificar)
checa "verificar: acusa arquivo ilegível como erro" '"id":"ilegivel","gravidade":"erro"' "$V"
checa "verificar: conta as tarefas" '"tarefas":' "$V"
MANUAL=$(basename "$(ls -d "$TMP/dados/_backups/"manual-* | head -1)")
checa "restaurar: recusa backup com arquivo ilegível dentro" 'não é um JSON válido' "$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d "{\"nome\":\"$MANUAL\"}")"
checa "restaurar recusado não cria foto do estado" '' "$(ls "$TMP/dados/_backups" | grep pre-restauracao || true)"
checa "restaurar: recusa nome com path traversal" 'inválido' "$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d '{"nome":"../../x"}')"
checa "restaurar: recusa nome fora do padrão" 'inválido' "$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d '{"nome":"tarefas"}')"
checa "restaurar: backup que não existe" 'não existe' "$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d '{"nome":"manual-2020-01-01T00-00-00"}')"
checa "prévia: recusa nome com path traversal" 'inválido' "$(curl -s "$B/api/backup?nome=..%2F..%2Fx")"
checa "restaurar: CSRF recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/backup/restaurar -H "$J" -H 'Origin: https://evil.example' -d "{\"nome\":\"$MANUAL\"}")"
# conserta os dois arquivos quebrados de propósito acima, para ter um backup inteiro
echo '{"rev":7,"items":[{"id":"c1","nome":"Categoria do backup"}]}' >"$TMP/dados/categorias.json"
echo '{"rev":7,"items":[{"id":"pe1","nome":"Ana Teste"}]}' >"$TMP/dados/pessoas.json"
checa "verificar: sem arquivo ilegível depois do conserto" '' "$(curl -s $B/api/verificar | grep -o '"id":"ilegivel"' || true)"
curl -s -X PUT $B/api/tarefas/tr1 -H "$J" -d '{"tarefa":{"id":"tr1","titulo":"Como era no backup","campoFuturo":"fica"},"revEsperada":null}' >/dev/null
sleep 1.1
BK=$(basename "$(curl -s -X POST $B/api/backup | sed 's/.*"pasta":"\([^"]*\)".*/\1/')")
checa "backup manual para restaurar" 'manual-' "$BK"
curl -s -X PUT $B/api/tarefas/tr1 -H "$J" -d '{"tarefa":{"id":"tr1","titulo":"Mudou depois"},"revEsperada":1}' >/dev/null
curl -s -X PUT $B/api/tarefas/tr2 -H "$J" -d '{"tarefa":{"id":"tr2","titulo":"Criada depois do backup"},"revEsperada":null}' >/dev/null
curl -s -X PUT $B/api/categorias -H "$J" -d '{"items":[{"id":"c1","nome":"Categoria renomeada depois"},{"id":"c2","nome":"Categoria nova"}],"revEsperada":7}' >/dev/null
curl -s -X PUT $B/api/paginas -H "$J" -d "{\"items\":[],\"revEsperada\":$(curl -s $B/api/dados | sed 's/.*"paginas":{"rev":\([0-9-]*\).*/\1/')}" >/dev/null
PV=$(curl -s "$B/api/backup?nome=$BK")
checa "prévia: tarefa que volta ao que era" '"mudam":[{"id":"tr1","titulo":"Como era no backup"}]' "$PV"
checa "prévia: tarefa criada depois sai" '"saem":[{"id":"tr2","titulo":"Criada depois do backup"}]' "$PV"
checa "prévia: restaurável" '"restauravel":true' "$PV"
checa "prévia não altera nada" 'Mudou depois' "$(cat "$TMP/dados/tarefas/tr1.json")"
R=$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d "{\"nome\":\"$BK\"}")
checa "restaurar: responde com a foto do estado anterior" '"foto":"pre-restauracao-' "$R"
checa "restaurar: uma tarefa foi para a lixeira" '"paraLixeira":1' "$R"
T1=$(cat "$TMP/dados/tarefas/tr1.json")
checa "restaurar: a tarefa voltou ao que era" '"titulo": "Como era no backup"' "$T1"
checa "restaurar: preserva campo desconhecido" '"campoFuturo": "fica"' "$T1"
checa "restaurar: a revisão sobe além da atual" '"rev": 3' "$T1"
checa "restaurar: aba com dado velho recebe 409" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/tarefas/tr1 -H "$J" -d '{"tarefa":{"id":"tr1","titulo":"aba velha"},"revEsperada":2}')"
checa "restaurar: tarefa criada depois saiu da pasta" '' "$(ls "$TMP/dados/tarefas" | grep '^tr2' || true)"
checa "restaurar: e foi para a lixeira" 'tarefa-tr2-' "$(ls "$TMP/dados/_lixeira")"
checa "restaurar: a foto do estado anterior tem a tarefa nova" 'tr2.json' "$(ls "$TMP/dados/_backups/"pre-restauracao-*/tarefas)"
checa "restaurar: a foto guarda a versão que foi substituída" 'Mudou depois' "$(cat "$TMP/dados/_backups/"pre-restauracao-*/tarefas/tr1.json)"
C=$(cat "$TMP/dados/categorias.json")
checa "restaurar: coleção volta ao que era" 'Categoria do backup' "$C"
checa "restaurar: revisão da coleção sobe além da atual" '"rev": 9' "$C"
checa "restaurar: espelho em Markdown acompanha" 'Como era no backup' "$(cat "$TMP/dados/markdown/"*--tr1.md)"
checa "restaurar: tarefa da lixeira pode voltar" 'Criada depois do backup' "$(curl -s -X POST $B/api/lixeira -H "$J" -d "{\"arquivo\":\"$(ls "$TMP/dados/_lixeira" | grep '^tarefa-tr2-')\"}")"
checa "restaurar a foto desfaz a restauração" '"tarefas":' "$(curl -s -X POST $B/api/backup/restaurar -H "$J" -d "{\"nome\":\"$(basename "$(ls -d "$TMP/dados/_backups/"pre-restauracao-* | head -1)")\"}")"
checa "desfazer: a tarefa volta ao estado de antes da restauração" '"titulo": "Mudou depois"' "$(cat "$TMP/dados/tarefas/tr1.json")"
checa "desfazer: a categoria volta ao estado de antes da restauração" 'Categoria renomeada depois' "$(cat "$TMP/dados/categorias.json")"
# anexo citado que não está na pasta
curl -s -X PUT $B/api/links -H "$J" -d "{\"items\":[{\"id\":\"lx\",\"tipo\":\"arquivo\",\"titulo\":\"Laudo\",\"arquivo\":\"2026/nao-existe.pdf\"}],\"revEsperada\":$(curl -s $B/api/dados | sed 's/.*"links":{"rev":\([0-9-]*\).*/\1/')}" >/dev/null
V=$(curl -s $B/api/verificar)
checa "verificar: anexo citado que não está na pasta" '"id":"anexo-faltando","gravidade":"erro"' "$V"
checa "verificar: diz qual anexo" '2026/nao-existe.pdf' "$V"
checa "verificar: só lê (não cria nem apaga arquivo)" 'nao-existe' "$(cat "$TMP/dados/links.json")"

# 3.14: um link em várias tarefas, sem perder o que uma versão antiga gravou ou mexeu
revLinks() { curl -s $B/api/dados | sed 's/.*"links":{"rev":\([0-9-]*\).*/\1/'; }
R=$(curl -s -X PUT $B/api/links -H "$J" -d "{\"items\":[{\"id\":\"lv\",\"titulo\":\"Runbook\",\"url\":\"https://exemplo.local\",\"tarefaId\":\"t1\"}],\"revEsperada\":$(revLinks)}")
checa "link antigo (só tarefaId) ganha a lista de tarefas" '"tarefaIds":["t1"]' "$R"
R=$(curl -s -X PUT $B/api/links -H "$J" -d "{\"items\":[{\"id\":\"lv\",\"titulo\":\"Runbook\",\"tarefaId\":\"t1\",\"tarefaIds\":[\"t1\",\"t2\",\"../x\"],\"estado\":\"aberto\",\"estadoEm\":\"2026-11-10T12:00:00.000Z\",\"trava\":[\"t2\",\"t9\"]}],\"revEsperada\":$(revLinks)}")
checa "link em duas tarefas: id inválido fica de fora" '"tarefaIds":["t1","t2"]' "$R"
checa "link: o campo antigo continua sendo a primeira tarefa" '"tarefaId":"t1"' "$R"
checa "link: status gravado" '"estado":"aberto"' "$R"
checa "link: trava só de tarefa em que o link é usado" '"trava":["t2"]' "$R"
R=$(curl -s -X PUT $B/api/links -H "$J" -d "{\"items\":[{\"id\":\"lv\",\"titulo\":\"Runbook\",\"tarefaId\":null}],\"revEsperada\":$(revLinks)}")
checa "versão antiga desvinculou (tarefaId nulo): sai só a primeira tarefa" '"tarefaIds":["t2"]' "$R"
checa "versão antiga desvinculou: status preservado" '"estado":"aberto"' "$R"
R=$(curl -s -X PUT $B/api/links -H "$J" -d "{\"items\":[{\"id\":\"lv\",\"titulo\":\"Runbook\",\"estado\":\"explodiu\"}],\"revEsperada\":$(revLinks)}")
checa "link: status desconhecido vira sem status" '"estado":null' "$R"

# 3.15: política dos anexos. São arquivos de terceiros: por padrão vão em "sandbox" e não podem ser embutidos;
# só o PDF pedido pelo visor do app (?ver=1) vai sem sandbox, e só o próprio app pode embuti-lo.
# (Até a 3.14 os cabeçalhos das telas passavam por cima dos da rota e o sandbox se perdia em produção.)
sobe() { # nome conteudo -> caminho codificado do anexo
  printf '%s' "$2" > "$TMP/$1"
  curl -s -X POST $B/api/arquivos -F "arquivo=@$TMPN/$1;filename=$1" | sed 's/.*"arquivo":"\([^"]*\)".*/\1/' | sed 's|/|%2F|g'
}
cab() { curl -s -D - -o /dev/null "$B/api/arquivos?p=$1" | tr -d '\r' | tr 'A-Z' 'a-z'; }
SVG=$(sobe desenho.svg '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
CAB=$(cab "$SVG")
checa "anexo: SVG vai em sandbox (script dele não roda na origem do app)" 'content-security-policy: sandbox' "$CAB"
checa "anexo: não pode ser embutido" 'x-frame-options: deny' "$CAB"
checa "anexo: nosniff" 'x-content-type-options: nosniff' "$CAB"
checa "anexo: a política das telas não passa por cima da do anexo" 'ok' "$(echo "$CAB" | grep -q "script-src" && echo vazou || echo ok)"
checa "anexo: informa o tamanho para o visor" "x-nexo-tamanho: $(wc -c < "$TMP/desenho.svg" | tr -d ' ')" "$CAB"
# 3.31: o SVG virou desenho do texto. Aberto direto, além do sandbox, não busca nada de fora (pixel, fonte, estilo).
checa "anexo: SVG é servido como imagem" 'content-type: image/svg+xml' "$CAB"
checa "anexo: SVG aberto direto não busca nada de fora" "default-src 'none'" "$CAB"
checa "anexo: SVG só com imagem embutida (data:)" "img-src data:;" "$CAB"
checa "anexo: SVG continua em sandbox mesmo com a política própria" "content-security-policy: sandbox;" "$CAB"
checa "anexo: SVG baixado continua fechado" "default-src 'none'" "$(cab "$SVG&baixar=1")"
checa "anexo: a política própria é só do SVG (PNG fica com a de sempre)" 'ok' "$(cab "$(sobe print.png 'x')" | grep -q "default-src 'none'" && echo vazou || echo ok)"
HTML=$(sobe pagina.html '<script>alert(1)</script>')
CAB=$(cab "$HTML")
checa "anexo: HTML é servido como texto" 'content-type: text/plain' "$CAB"
checa "anexo: HTML também em sandbox" 'content-security-policy: sandbox' "$CAB"
PDF=$(sobe laudo.pdf '%PDF-1.4 teste')
checa "anexo: PDF aberto direto continua em sandbox" 'content-security-policy: sandbox' "$(cab "$PDF")"
CAB=$(cab "$PDF&ver=1")
checa "anexo: PDF pedido pelo visor pode ser embutido só pelo app" "content-security-policy: frame-ancestors 'self'" "$CAB"
checa "anexo: PDF no visor: mesma origem" 'x-frame-options: sameorigin' "$CAB"
checa "anexo: PDF no visor é sempre application/pdf" 'content-type: application/pdf' "$CAB"
checa "anexo: ver=1 só vale para PDF (HTML continua em sandbox)" 'content-security-policy: sandbox' "$(cab "$HTML&ver=1")"
checa "anexo: ver=1 só vale para PDF (SVG continua em sandbox)" 'content-security-policy: sandbox' "$(cab "$SVG&ver=1")"
checa "anexo: baixar o PDF continua em sandbox" 'content-security-policy: sandbox' "$(cab "$PDF&baixar=1&ver=1")"
checa "telas: continuam com a política completa" "script-src 'self'" "$(curl -s -D - -o /dev/null $B/links | tr -d '\r')"
checa "telas: continuam sem poder ser embutidas" "frame-ancestors 'none'" "$(curl -s -D - -o /dev/null $B/links | tr -d '\r')"
checa "resto da API: continua com a política das telas" "frame-ancestors 'none'" "$(curl -s -D - -o /dev/null $B/api/dados | tr -d '\r')"

# ---------- 3.17: checklist próprio da tarefa ----------
R=$(curl -s -X PUT $B/api/tarefas/ck1 -H "$J" -d '{"tarefa":{"id":"ck1","titulo":"Com checklist","checklist":[{"id":"a","texto":"  Pedir   acesso ","feito":true,"feitoEm":"2026-11-20T10:00:00.000Z","campoFuturo":"x"},{"id":"a","texto":"Repetido"},{"id":"../x","texto":"Id ruim"},{"texto":"   "},"solto"]},"revEsperada":null}')
checa "checklist: texto aparado, feito e campo desconhecido preservados" '"id":"a","texto":"Pedir acesso","feito":true,"feitoEm":"2026-11-20T10:00:00.000Z","campoFuturo":"x"' "$R"
checa "checklist: id repetido ganha outro e o item continua" '"texto":"Repetido","feito":false' "$R"
checa "checklist: id inválido não é gravado" 'ok' "$(echo "$R" | grep -q '\.\./x' && echo vazou || echo ok)"
checa "checklist: item sem texto fica de fora" '3' "$(echo "$R" | grep -o '"texto":"' | wc -l | tr -d ' ')"
checa "checklist: aparece no espelho em Markdown" '- [x] Pedir acesso' "$(cat "$TMP/dados/markdown/"*--ck1.md)"
R=$(curl -s -X PUT $B/api/tarefas/ck1 -H "$J" -d '{"tarefa":{"id":"ck1","titulo":"Renomeada"},"revEsperada":1}')
checa "checklist: gravar a tarefa sem o campo não apaga o checklist (mescla com o disco)" '"texto":"Pedir acesso"' "$R"
checa "tarefa sem checklist abre com a lista vazia" '"checklist":[]' "$(curl -s -X PUT $B/api/tarefas/ck2 -H "$J" -d '{"tarefa":{"id":"ck2","titulo":"Sem checklist"},"revEsperada":null}')"

# ---------- 3.18: checklist nos modelos de tarefa ----------
revModelos() { curl -s $B/api/dados | sed 's/.*"modelos":{"rev":\([0-9-]*\).*/\1/'; }
R=$(curl -s -X PUT $B/api/modelos -H "$J" -d "{\"items\":[{\"id\":\"mo1\",\"nome\":\"Levar a ferramenta a um squad\"},{\"id\":\"mock\",\"nome\":\"Com checklist\",\"checklist\":[\"  Scan   rodando \",\"\",7,\"Squad treinado\"],\"campoFuturo\":\"x\"}],\"revEsperada\":$(revModelos)}")
checa "modelo: checklist só de texto, aparado e sem vazios" '"checklist":["Scan rodando","Squad treinado"]' "$R"
checa "modelo antigo, sem checklist, ganha a lista vazia" '"checklist":[]' "$R"
checa "modelo com checklist preserva campo desconhecido" '"campoFuturo":"x"' "$R"

# ---------- 3.19: passos juntados (campo opcional do registro) ----------
R=$(curl -s -X PUT $B/api/tarefas/pj1 -H "$J" -d '{"tarefa":{"id":"pj1","titulo":"Com passos juntados","registros":[{"id":"rj1","tipo":"nota","data":"2026-11-20","titulo":"Origem","proximosPassos":[{"id":"pa","texto":"Fica"}],"passosJuntados":[{"id":"pb","texto":"Fica","feito":true,"juntadoEm":"2026-11-21T10:00:00.000Z","juntadoCom":{"registroId":"rj1","passoId":"pa"},"campoFuturo":"x"},"solto",{"id":"pc","texto":"Sem destino","juntadoCom":{"registroId":7}}]},{"id":"rj2","tipo":"nota","data":"2026-11-21","titulo":"Sem juncao","passosJuntados":[]}]},"revEsperada":null}')
checa "passos juntados: vão e voltam com a data, o destino e o campo desconhecido" '"id":"pb","texto":"Fica","feito":false,"juntadoEm":"2026-11-21T10:00:00.000Z","juntadoCom":{"registroId":"rj1","passoId":"pa"},"campoFuturo":"x"' "$R"
checa "passos juntados: destino malformado vira nulo, sem derrubar o passo" '"id":"pc","texto":"Sem destino","juntadoCom":null' "$R"
checa "passos juntados: o que não é passo fica de fora" '2' "$(echo "$R" | grep -o '"juntadoEm":' | wc -l | tr -d ' ')"
checa "passos juntados: registro sem junção não ganha o campo" '1' "$(echo "$R" | grep -o '"passosJuntados":' | wc -l | tr -d ' ')"
checa "passos juntados: ficam no arquivo da tarefa" '"juntadoEm": "2026-11-21T10:00:00.000Z"' "$(cat "$TMP/dados/tarefas/pj1.json")"
checa "passos juntados: não contam como pendência no espelho em Markdown" '1' "$(grep -c -- '- \[ \] Fica' "$TMP/dados/markdown/"*--pj1.md)"

# ---------- 3.21: reunião como campo opcional do bloco da rotina ----------
RJ=$(curl -s $B/api/dados | sed 's/.*"jornada":{"rev":\([0-9]*\).*/\1/')
R=$(curl -s -X PUT $B/api/jornada -H "$J" -d "{\"items\":[{\"id\":\"config\"},{\"id\":\"2026-11-18\",\"planejado\":true,\"blocos\":[{\"id\":\"blr1\",\"inicio\":\"09:00\",\"fim\":\"10:00\",\"titulo\":\"Semanal\",\"tipo\":\"atividade\",\"reuniao\":{\"participantes\":[\"  Otto   Teste \",\"otto teste\",7,\"Zuleica Prado\"],\"tarefaId\":\"../x\",\"campoFuturo\":\"y\"}},{\"id\":\"blr2\",\"inicio\":\"12:00\",\"fim\":\"13:00\",\"titulo\":\"Almoco\",\"tipo\":\"pausa\",\"reuniao\":{\"participantes\":[\"Otto\"]}},{\"id\":\"blr3\",\"inicio\":\"14:00\",\"fim\":\"15:00\",\"titulo\":\"Chamados\",\"tipo\":\"atividade\"},{\"id\":\"blr4\",\"inicio\":\"15:00\",\"fim\":\"16:00\",\"titulo\":\"Com tarefa\",\"tipo\":\"atividade\",\"reuniao\":{\"participantes\":[],\"tarefaId\":\"pj1\"}}]}],\"revEsperada\":$RJ}")
checa "reunião do bloco: participantes limpos e sem repetir, id torto de tarefa não entra, campo desconhecido fica" '"reuniao":{"participantes":["Otto Teste","Zuleica Prado"],"tarefaId":null,"campoFuturo":"y"}' "$R"
checa "reunião do bloco: guarda a tarefa quando o id tem forma de id" '"reuniao":{"participantes":[],"tarefaId":"pj1"}' "$R"
checa "reunião do bloco: pausa não é reunião, e bloco comum não ganha o campo" '2' "$(echo "$R" | grep -o '"reuniao":' | wc -l | tr -d ' ')"
checa "reunião do bloco: fica no arquivo da rotina" '"tarefaId": "pj1"' "$(cat "$TMP/dados/jornada.json")"

# ---------- 3.17: importar um arquivo exportado ----------
imp() { curl -s -X POST "$B/api/importar$1" -H 'Content-Type: text/plain; charset=utf-8' --data-binary "@$2"; }
curl -s $B/api/exportar >"$TMP/export.json"
R=$(imp "" "$TMP/export.json")
checa "importar: o próprio export pode ser importado" '"importavel":true' "$R"
checa "importar: o próprio export não tem nada de novo nem de diferente" 'ok' "$(echo "$R" | grep -Eq '"entram":[1-9]|"conflitos":[1-9]' && echo diferente || echo ok)"
checa "importar: sem nada a trazer, não grava nem tira foto" '"foto":null,"entraram":0,"trocados":0' "$(imp "?aplicar=1&modo=arquivo" "$TMP/export.json")"
cat >"$TMP/novo.json" <<'EOF'
{"exportadoEm":"2026-11-23T12:00:00.000Z","schema":1,
 "tarefas":[
  {"id":"imp1","titulo":"Veio do arquivo","campoFuturo":"fica","criadaEm":"2026-11-01T10:00:00.000Z","atualizadaEm":"2026-11-01T10:00:00.000Z"},
  {"id":"ck1","titulo":"Checklist no arquivo","criadaEm":"2020-01-01T10:00:00.000Z","atualizadaEm":"2020-01-01T10:00:00.000Z"},
  {"id":"../fora","titulo":"Sai da pasta"}],
 "categorias":{"rev":1,"items":[{"id":"cimp","nome":"Categoria importada"}]}}
EOF
LIXO_ANTES=$(ls "$TMP/dados/_lixeira" | wc -l | tr -d ' ')
R=$(imp "" "$TMP/novo.json")
checa "importar: prévia conta o que entra e o que está diferente" '"grupo":"tarefas","noArquivo":2,"entram":1,"exemplosDeEntrada":["Veio do arquivo"],"conflitos":1,"maisNovosNoArquivo":0' "$R"
checa "importar: item com id que sairia da pasta fica de fora" '"ignorados":1' "$R"
checa "importar: a prévia não grava nada" 'ok' "$([ -e "$TMP/dados/tarefas/imp1.json" ] && echo gravou || echo ok)"
R=$(imp "?aplicar=1&modo=manter" "$TMP/novo.json")
checa "importar (manter): entra o que faltava e o diferente fica como está aqui" '"entraram":2,"trocados":0,"mantidos":1' "$R"
FOTO=$(echo "$R" | sed 's/.*"foto":"\([^"]*\)".*/\1/')
checa "importar: tira uma foto do estado de antes" 'pre-importacao-' "$FOTO"
checa "importar: a foto está na pasta de backups" 'tarefas' "$(ls "$TMP/dados/_backups/$FOTO" 2>/dev/null)"
checa "importar: a tarefa nova foi gravada com o campo desconhecido" '"campoFuturo": "fica"' "$(cat "$TMP/dados/tarefas/imp1.json")"
checa "importar: a tarefa nova ganhou o espelho em Markdown" 'Veio do arquivo' "$(cat "$TMP/dados/markdown/"*--imp1.md 2>/dev/null)"
checa "importar (manter): a tarefa que já existia não mudou" 'Renomeada' "$(cat "$TMP/dados/tarefas/ck1.json")"
checa "importar: nada foi escrito fora da pasta de tarefas" 'ok' "$({ [ -e "$TMP/dados/fora.json" ] || [ -e "$TMP/fora.json" ]; } && echo vazou || echo ok)"
C=$(cat "$TMP/dados/categorias.json")
checa "importar: a categoria nova entrou" 'Categoria importada' "$C"
checa "importar: as categorias que já existiam continuam" 'Categoria renomeada depois' "$C"
checa "importar: nada vai para a lixeira" "$LIXO_ANTES" "$(ls "$TMP/dados/_lixeira" | wc -l | tr -d ' ')"
checa "importar: modo desconhecido vale manter" '"trocados":0' "$(imp "?aplicar=1&modo=apagar-tudo" "$TMP/novo.json")"
checa "importar (recente): o lado mexido por último fica, e aqui é mais novo" '"trocados":0' "$(imp "?aplicar=1&modo=recente" "$TMP/novo.json")"
R=$(imp "?aplicar=1&modo=arquivo" "$TMP/novo.json")
checa "importar (arquivo): troca o que estava diferente" '"entraram":0,"trocados":1,"mantidos":0' "$R"
FOTO2=$(echo "$R" | sed 's/.*"foto":"\([^"]*\)".*/\1/')
T=$(cat "$TMP/dados/tarefas/ck1.json")
checa "importar (arquivo): a tarefa passou a ser a do arquivo" 'Checklist no arquivo' "$T"
checa "importar (arquivo): a revisão sobe além da que estava aqui" '"rev": 3' "$T"
checa "importar: aba com dado velho recebe 409" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/tarefas/ck1 -H "$J" -d '{"tarefa":{"id":"ck1","titulo":"aba velha"},"revEsperada":2}')"
checa "importar: cada importação que grava tem a sua foto" 'ok' "$([ "$FOTO" != "$FOTO2" ] && [ -d "$TMP/dados/_backups/$FOTO2" ] && echo ok || echo mesma)"
checa "importar tem volta: a foto aparece na lista de backups" "$FOTO2" "$(curl -s $B/api/backup)"
curl -s -X POST $B/api/backup/restaurar -H "$J" -d "{\"nome\":\"$FOTO2\"}" >/dev/null
checa "importar tem volta: restaurar a foto devolve a tarefa de antes" 'Renomeada' "$(cat "$TMP/dados/tarefas/ck1.json")"
printf '{ quebrado' >"$TMP/ruim.json"
checa "importar: arquivo que não é JSON é recusado" 'JSON válido' "$(imp "" "$TMP/ruim.json")"
printf '[1,2,3]' >"$TMP/ruim.json"
checa "importar: JSON que não é um export é recusado" 'não parece um export' "$(imp "?aplicar=1&modo=arquivo" "$TMP/ruim.json")"
printf '{"schema":99,"tarefas":[{"id":"futuro1","titulo":"De uma versão mais nova"}]}' >"$TMP/futuro.json"
checa "importar: export de versão mais nova aparece como não importável" '"importavel":false' "$(imp "" "$TMP/futuro.json")"
checa "importar: export de versão mais nova é recusado" 'versão mais nova' "$(imp "?aplicar=1&modo=arquivo" "$TMP/futuro.json")"
checa "importar: export recusado não grava nada" 'ok' "$([ -e "$TMP/dados/tarefas/futuro1.json" ] && echo gravou || echo ok)"
checa "importar: CSRF, recusa pedido vindo de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/api/importar?aplicar=1&modo=arquivo" -H 'Origin: https://evil.example' --data-binary "@$TMP/novo.json")"

# ---------- cópia extra fora da pasta de dados (3.27) ----------
copia() { curl -s -X POST $B/api/copia-extra -H "$J" --data-binary @-; }
checa "cópia extra: começa desligada" '"dir":null' "$(curl -s $B/api/copia-extra)"
checa "cópia extra: recusa pasta dentro da pasta de dados" 'fora da pasta de dados' "$(printf '{"acao":"definir","dir":"%s"}' "$TMPN/dados/sub" | copia)"
checa "cópia extra: recusa a própria pasta de dados" 'fora da pasta de dados' "$(printf '{"acao":"definir","dir":"%s"}' "$TMPN/dados" | copia)"
checa "cópia extra: recusa pasta que contém a pasta de dados" 'fora da pasta de dados' "$(printf '{"acao":"definir","dir":"%s"}' "$TMPN" | copia)"
checa "cópia extra: ação desconhecida é recusada" 'Ação desconhecida' "$(echo '{"acao":"apagar"}' | copia)"
mkdir -p "$TMP/dados/arquivos/2026"; echo "anexo" >"$TMP/dados/arquivos/2026/abc-laudo.txt"; echo "video" >"$TMP/dados/arquivos/2026/abc-aula.mp4"
R=$(printf '{"acao":"definir","dir":"%s"}' "$TMPN/extra" | copia)
checa "cópia extra: escolher a pasta já faz a primeira cópia" '"ok":true' "$R"
HOJE=$(date +%F)
checa "cópia extra: a foto do dia tem as tarefas" '.json' "$(ls "$TMP/extra/backups/$HOJE/tarefas" 2>/dev/null)"
checa "cópia extra: a foto do dia tem as coleções" 'paginas.json' "$(ls "$TMP/extra/backups/$HOJE" 2>/dev/null)"
checa "cópia extra: copia os anexos" 'anexo' "$(cat "$TMP/extra/arquivos/2026/abc-laudo.txt" 2>/dev/null)"
checa "cópia extra: vídeo fica de fora" 'ok' "$([ -e "$TMP/extra/arquivos/2026/abc-aula.mp4" ] && echo copiou || echo ok)"
mkdir -p "$TMP/extra/backups/2020-01-01" "$TMP/extra/outra-coisa"; for d in $(seq -w 1 31); do mkdir -p "$TMP/extra/backups/2021-01-$d"; done
R=$(echo '{"acao":"agora"}' | copia)
checa "cópia extra: copiar de novo não copia anexo que já está lá" '"anexosNovos":0' "$R"
checa "cópia extra: guarda só as 30 fotos mais recentes" '30' "$(ls "$TMP/extra/backups" | grep -cE '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')"
checa "cópia extra: não mexe no que não é dela" 'outra-coisa' "$(ls "$TMP/extra")"
checa "cópia extra: sem sobra de cópia pela metade" '' "$(ls -a "$TMP/extra/backups" | grep parcial || true)"
checa "cópia extra: CSRF, recusa pedido vindo de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/api/copia-extra -H "$J" -H 'Origin: https://evil.example' -d '{"acao":"agora"}')"
R=$(echo '{"acao":"tirar"}' | copia)
checa "cópia extra: desligar tira a pasta" '"dir":null' "$R"
checa "cópia extra: desligar não apaga o que foi copiado" 'anexo' "$(cat "$TMP/extra/arquivos/2026/abc-laudo.txt" 2>/dev/null)"

# ---------- gravações ao mesmo tempo (3.27) ----------
# Duas gravações da mesma coisa ao mesmo tempo (duas abas): uma entra e a outra recebe 409. Até a 3.26 as duas
# passavam pela conferência da revisão, uma sumia sem aviso, e às vezes a outra dava erro 500 depois de 3 s.
CORRIDA=$(B="$B" node -e '
const B = process.env.B, H = { "Content-Type": "application/json" };
const put = (url, corpo) => fetch(B + url, { method: "PUT", headers: H, body: JSON.stringify(corpo) }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
(async () => {
  let t = (await put("/api/tarefas/tcorr", { tarefa: { id: "tcorr", titulo: "Corrida" }, revEsperada: null })).j;
  let col = (await (await fetch(B + "/api/dados")).json()).times, ruins = 0, lentos = 0;
  for (let i = 0; i < 15; i++) {
    const t0 = Date.now();
    const [a, b] = await Promise.all([put("/api/tarefas/tcorr", { tarefa: { ...t, titulo: "A" + i }, revEsperada: t.rev }), put("/api/tarefas/tcorr", { tarefa: { ...t, titulo: "B" + i }, revEsperada: t.rev })]);
    const [c, d] = await Promise.all([put("/api/times", { items: [{ id: "tiA" + i, nome: "A" }], revEsperada: col.rev }), put("/api/times", { items: [{ id: "tiB" + i, nome: "B" }], revEsperada: col.rev })]);
    if (Date.now() - t0 > 1500) lentos++;
    const ok = [a, b].filter((x) => x.s === 200), okc = [c, d].filter((x) => x.s === 200);
    if (ok.length !== 1 || [a, b].some((x) => x.s !== 200 && x.s !== 409) || okc.length !== 1 || [c, d].some((x) => x.s !== 200 && x.s !== 409)) ruins++;
    if (ok[0]) t = ok[0].j;
    if (okc[0]) col = okc[0].j;
  }
  const disco = await (await fetch(B + "/api/dados")).json();
  const igual = disco.tarefas.find((x) => x.id === "tcorr").titulo === t.titulo && disco.times.items[0].id === col.items[0].id;
  console.log(`ruins=${ruins} lentos=${lentos} disco=${igual ? "igual" : "diferente"}`);
})();
' 2>&1)
checa "gravações simultâneas: uma entra, a outra recebe 409, e o disco tem a que entrou" 'ruins=0 lentos=0 disco=igual' "$CORRIDA"
checa "gravações simultâneas: nenhum arquivo temporário sobrou" '' "$(ls "$TMP/dados/tarefas" "$TMP/dados" | grep '\.tmp$' || true)"

# ---------- 3.29: biblioteca de prompts ----------
checa "dados trazem prompts vazios" '"prompts":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(printf '%s' '{"items":[{"id":"pr1","titulo":"  Resumir   um e-mail ","texto":"Resuma {{texto}}","usos":-2,"modeloId":"../x","anteriores":[{"texto":"v0","motivo":"m"},7],"campoFuturo":"x"},{"id":"pr2","titulo":"Para apagar"}],"revEsperada":0}' | curl -s -X PUT $B/api/prompts -H "$J" --data-binary @-)
checa "cria prompts" '"rev":1' "$R"
checa "prompt: título aparado" '"titulo":"Resumir um e-mail"' "$R"
checa "prompt: usos negativos viram 0" '"usos":0' "$R"
checa "prompt: modelo de origem com id torto vira null" '"modeloId":null' "$R"
checa "prompt: versão anterior torta fica de fora" '"anteriores":[{"texto":"v0"' "$R"
checa "prompt preserva campo desconhecido" '"campoFuturo":"x"' "$R"
checa "prompts: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/prompts -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "prompts: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/prompts -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
checa "prompts: CSRF, recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/prompts -H "$J" -H 'Origin: https://evil.example' -d '{"items":[],"revEsperada":1}')"
curl -s -X PUT $B/api/prompts -H "$J" -d '{"items":[{"id":"pr1","titulo":"Resumir um e-mail"}],"revEsperada":1}' >/dev/null
checa "prompt removido vai para a lixeira" 'Para apagar' "$(cat "$TMP/dados/_lixeira/"prompts-removidos-*.json 2>/dev/null)"
checa "prompt: gravar só o título não apaga o texto (mescla com o disco)" 'Resuma {{texto}}' "$(cat "$TMP/dados/prompts.json")"
checa "exportar inclui prompts" '"prompts": {' "$(curl -s $B/api/exportar)"

# ---------- 3.33: conversas com o Copilot ----------
checa "dados trazem conversas vazias" '"conversas":{"rev":0,"items":[]}' "$(curl -s $B/api/dados)"
R=$(printf '%s' '{"items":[{"id":"cv1","titulo":"  Onboarding   do squad ","tarefaIds":["t1","../x","t1"],"tamanho":"enorme","mensagens":[{"id":"m1","papel":"sistema","texto":"O que ficou decidido?","fontes":[{"rotulo":"F1","chave":"tarefa:t1","titulo":"Tarefa"},{"rotulo":"F100","chave":"tarefa:t2"},{"rotulo":"F2","chave":"../../x"}]},{"id":"m2","papel":"copilot","texto":"Começar pelo squad [F1].","confianca":"certeza","levadoPara":[{"tarefaId":"../x","registroId":"r1"},{"tarefaId":"t1","registroId":"r1"}],"paginaId":"../p","fontes":[{"rotulo":"F3","chave":"tarefa:t3"}]}],"campoFuturo":"x"},{"id":"cv2","titulo":"Para apagar"}],"revEsperada":0}' | curl -s -X PUT $B/api/conversas -H "$J" --data-binary @-)
checa "cria conversas" '"rev":1' "$R"
checa "conversa: título aparado" '"titulo":"Onboarding do squad"' "$R"
checa "conversa: tarefa com id torto ou repetida fica de fora" '"tarefaIds":["t1"]' "$R"
checa "conversa: tamanho desconhecido vira medio" '"tamanho":"medio"' "$R"
checa "conversa: papel desconhecido vira eu" '"papel":"eu"' "$R"
checa "conversa: só fontes com rótulo e chave válidos" '"fontes":[{"rotulo":"F1","chave":"tarefa:t1","titulo":"Tarefa","contexto":"","data":null}]' "$R"
checa "conversa: levado para tarefa com id torto fica de fora" '"levadoPara":[{"tarefaId":"t1","registroId":"r1"' "$R"
checa "conversa preserva campo desconhecido" '"campoFuturo":"x"' "$R"
naoTem() { # nome texto-que-não-pode-estar obtido
  if [[ "$3" == *"$2"* ]]; then echo "FALHA $1 -> não podia ter '$2'"; FALHAS=$((FALHAS+1)); else echo "ok   $1"; fi
}
naoTem "conversa: confiança desconhecida fica de fora" '"certeza"' "$R"
naoTem "conversa: página com id torto fica de fora" '"paginaId"' "$R"
naoTem "conversa: resposta do Copilot não guarda fontes" '"tarefa:t3"' "$R"
checa "conversas: recusa rev velha (409)" '409' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/conversas -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "conversas: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/conversas -H "$J" -d '{"items":[{"id":"../x"}],"revEsperada":1}')"
checa "conversas: CSRF, recusa Origin de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/conversas -H "$J" -H 'Origin: https://evil.example' -d '{"items":[],"revEsperada":1}')"
checa "conversas: recusa pedido de outra página aberta no navegador" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X PUT $B/api/conversas -H "$J" -H 'Sec-Fetch-Site: cross-site' -d '{"items":[],"revEsperada":1}')"
curl -s -X PUT $B/api/conversas -H "$J" -d '{"items":[{"id":"cv1","titulo":"Onboarding do squad"}],"revEsperada":1}' >/dev/null
checa "conversa removida vai para a lixeira" 'Para apagar' "$(cat "$TMP/dados/_lixeira/"conversas-removidos-*.json 2>/dev/null)"
checa "conversa: gravar só o título não apaga as mensagens (mescla com o disco)" 'Começar pelo squad' "$(cat "$TMP/dados/conversas.json")"
checa "exportar inclui conversas" '"conversas": {' "$(curl -s $B/api/exportar)"

# ---------- 3.29: baixar páginas em HTML e PDF ----------
# Uma página com título que parece HTML, um anexo de imagem, um diagrama, um link para a filha e outro para fora.
mkdir -p "$TMP/dados/arquivos/2026"
printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' | base64 -d >"$TMP/dados/arquivos/2026/b-pixel.png"
RP=$(curl -s $B/api/dados | sed 's/.*"paginas":{"rev":\([0-9-]*\).*/\1/')
printf '%s' "{\"items\":[{\"id\":\"pgb1\",\"titulo\":\"Manual <b>x</b>\",\"texto\":\"Olá <script>alert(1)</script>\\n\\n![pixel](arquivos/2026/b-pixel.png)\\n\\n![fora](https://exemplo.com/p.png)\\n\\nVeja [o acesso](nexo:pagina/pgb2).\\n\\n\`\`\`mermaid\\nflowchart TD\\n  A --> B\\n\`\`\`\"},{\"id\":\"pgb2\",\"titulo\":\"Acesso\",\"paiId\":\"pgb1\",\"texto\":\"Volte ao [manual](nexo:pagina/pgb1).\"}],\"revEsperada\":$RP}" | curl -s -X PUT $B/api/paginas -H "$J" --data-binary @- >/dev/null
BAIXAR() { curl -s -D "$TMP/baixar.cab" -o "$TMP/baixar.bin" -w '%{http_code}' -X POST $B/api/exportar/paginas -H "$J" --data-binary @- "$@"; }
SVG='<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><rect width=\"10\" height=\"10\"/></svg>'
checa "baixar: uma página em HTML" '200' "$(printf '%s' "{\"ids\":[\"pgb1\"],\"formato\":\"html\",\"diagramas\":{\"flowchart TD\\n  A --> B\":\"$SVG\"}}" | BAIXAR)"
checa "baixar: HTML vem como anexo, com o nome da página" 'attachment; filename="Manual b x b.html"' "$(cat "$TMP/baixar.cab")"
checa "baixar: nome com acento em UTF-8" "filename*=UTF-8''" "$(cat "$TMP/baixar.cab")"
checa "baixar: sem cache e nosniff" 'no-store' "$(cat "$TMP/baixar.cab")"
H=$(cat "$TMP/baixar.bin")
checa "baixar: o título do usuário não vira marcação" '<h1>Manual &lt;b&gt;x&lt;/b&gt;</h1>' "$H"
checa "baixar: nenhum script no arquivo" 'ok' "$(grep -qi '<script' "$TMP/baixar.bin" && echo vazou || echo ok)"
checa "baixar: política de conteúdo do arquivo sem nada de fora" "default-src 'none'; img-src data:" "$H"
checa "baixar: a imagem anexada vai embutida" 'src="data:image/png;base64,iVBORw0KGgo' "$H"
checa "baixar: imagem de fora não vira imagem (nada é buscado fora)" 'ok' "$(grep -q 'src="http' "$TMP/baixar.bin" && echo busca || echo ok)"
checa "baixar: o diagrama vai como imagem" '<figure class="diagrama"><img src="data:image/svg+xml;base64,' "$H"
checa "baixar: o arquivo não depende do app aberto" 'ok' "$(grep -q '/api/' "$TMP/baixar.bin" && echo depende || echo ok)"
checa "baixar: link para página que não foi junto vira só o nome" '<span class="interno">o acesso</span>' "$H"
printf '%s' '{"ids":["pgb1","pgb2"],"formato":"html"}' | BAIXAR >/dev/null
H=$(cat "$TMP/baixar.bin")
checa "baixar: juntas, com capa e índice" 'class="capa"' "$H"
checa "baixar: juntas, o link entre elas vira âncora" 'href="#pg-pgb2"' "$H"
checa "baixar: separadas em HTML vêm num .zip" '200' "$(printf '%s' '{"ids":["pgb1","pgb2"],"formato":"html","juntar":false}' | BAIXAR)"
checa "baixar: o .zip tem o tipo certo" 'application/zip' "$(cat "$TMP/baixar.cab")"
checa "baixar: a filha fica na pasta da mãe dentro do .zip" 'Manual b x b/Acesso.html' "$(grep -ao 'Manual b x b/Acesso.html' "$TMP/baixar.bin" | head -1)"
checa "baixar: recusa id com cara de caminho" '400' "$(printf '%s' '{"ids":["../nexo"],"formato":"html"}' | BAIXAR)"
checa "baixar: recusa formato desconhecido" '400' "$(printf '%s' '{"ids":["pgb1"],"formato":"docx"}' | BAIXAR)"
checa "baixar: recusa corpo que não é JSON" '400' "$(printf '%s' 'nada' | BAIXAR)"
checa "baixar: página que não existe" '404' "$(printf '%s' '{"ids":["naoexiste"],"formato":"html"}' | BAIXAR)"
checa "baixar: recusa pedido de outro site" '403' "$(printf '%s' '{"ids":["pgb1"],"formato":"html"}' | BAIXAR -H 'Sec-Fetch-Site: cross-site')"
checa "baixar: recusa Origin de outro site" '403' "$(printf '%s' '{"ids":["pgb1"],"formato":"html"}' | BAIXAR -H 'Origin: https://evil.example')"
checa "baixar: recusa Host estranho" '403' "$(printf '%s' '{"ids":["pgb1"],"formato":"html"}' | BAIXAR -H 'Host: evil.example')"
# PDF (3.30.1): o servidor devolve o HTML para o navegador do usuário imprimir ("Salvar como PDF"), sem abrir
# programa nenhum por fora
checa "baixar: PDF de uma página vem como documento para imprimir" '200' "$(printf '%s' '{"ids":["pgb1"],"formato":"pdf"}' | BAIXAR)"
checa "baixar: o documento para imprimir é HTML" 'content-type: text/html' "$(tr 'A-Z' 'a-z' <"$TMP/baixar.cab")"
checa "baixar: o PDF já vem com o nome do arquivo" 'filename="Manual b x b.pdf"' "$(cat "$TMP/baixar.cab")"
checa "baixar: a folha tem o número da página no rodapé" 'counter(pages)' "$(cat "$TMP/baixar.bin")"
checa "baixar: nenhum script no documento para imprimir" 'ok' "$(grep -qi '<script' "$TMP/baixar.bin" && echo vazou || echo ok)"
checa "baixar: o documento para imprimir não busca nada fora" "default-src 'none'; img-src data:" "$(cat "$TMP/baixar.bin")"
checa "baixar: PDF de várias páginas juntas sai num documento só" '200' "$(printf '%s' '{"ids":["pgb1","pgb2"],"formato":"pdf"}' | BAIXAR)"
checa "baixar: juntas, o PDF tem capa" 'class="capa"' "$(cat "$TMP/baixar.bin")"
checa "baixar: PDF separado é pedido uma página por vez" '400' "$(printf '%s' '{"ids":["pgb1","pgb2"],"formato":"pdf","juntar":false}' | BAIXAR)"
checa "baixar: o servidor não abre navegador nenhum" 'ok' "$(ls -d "${TMPDIR:-/tmp}"/nexo-pdf-* >/dev/null 2>&1 && echo abriu || echo ok)"
checa "baixar: a pergunta antiga (verificar=pdf) não existe mais" '405' "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/exportar/paginas?verificar=pdf")"

# ---------- 3.43: porta do agente ----------
# O agente de IA usa o Nexo por /api/agente. A porta nasce desligada, só a tela do dono liga, tudo o que o agente
# muda passa pela gravação normal (rev, fila, lixeira), fica anotado e dá para desfazer. O cliente (scripts/nexo.mjs)
# é testado aqui também, pela linha de comando e como servidor MCP.
AG="$B/api/agente"; AT="$B/api/agente/atividade"
ag() { curl -s -X POST $AG -H "$J" -d "$1"; }                                      # o agente chamando
tela() { curl -s -X POST $AT -H "$J" -H 'Sec-Fetch-Site: same-origin' -d "$1"; }   # a tela do dono
campo() { node -e 'let d="";process.stdin.on("data",(c)=>(d+=c)).on("end",()=>{try{let v=JSON.parse(d);for(const k of process.argv[1].split("."))v=v?.[k];console.log(typeof v==="string"?v:JSON.stringify(v))}catch{console.log("")}})' "$1"; }
codigo() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
M=$(curl -s $AG)
checa "agente: a porta nasce desligada" '"ligado":false' "$M"
checa "agente: desligada, o manifesto diz como ligar" 'Configurações > Agente' "$M"
checa "agente: desligada, recusa até leitura (403)" '403' "$(codigo -X POST $AG -H "$J" -d '{"ferramenta":"resumo"}')"
checa "agente: desligada, nada é anotado" '0' "$(ls "$TMP/dados/_historico/agente" 2>/dev/null | wc -l | tr -d ' ')"
checa "agente: ligar sem ser pela tela do app é recusado (403)" '403' "$(codigo -X POST $AT -H "$J" -d '{"acao":"ligar"}')"
checa "agente: ligar vindo de outro site é recusado (403)" '403' "$(codigo -X POST $AT -H "$J" -H 'Sec-Fetch-Site: cross-site' -d '{"acao":"ligar"}')"
checa "agente: depois das recusas continua desligada" '"ligado":false' "$(curl -s $AG)"
checa "agente: a tela liga" '"ligado":true' "$(tela '{"acao":"ligar"}')"
checa "agente: o interruptor mora no config deste PC" '"ligado":true' "$(tr -d ' \n' <"$TMP/home/.nexo/config.json")"
checa "agente: o interruptor não vai para a pasta de dados" 'ok' "$(grep -qs 'agente' "$TMP/dados/nexo.json" && echo vazou || echo ok)"
checa "agente: página de outro site não chama (403)" '403' "$(codigo -X POST $AG -H "$J" -H 'Sec-Fetch-Site: cross-site' -d '{"ferramenta":"resumo"}')"
checa "agente: página de outra porta da máquina não chama (403)" '403' "$(codigo -X POST $AG -H "$J" -H 'Sec-Fetch-Site: same-site' -d '{"ferramenta":"resumo"}')"
checa "agente: Origin de fora não chama (403)" '403' "$(codigo -X POST $AG -H "$J" -H 'Origin: https://evil.example' -d '{"ferramenta":"resumo"}')"
checa "agente: Host estranho não chama (403)" '403' "$(codigo -X POST $AG -H "$J" -H 'Host: evil.example' -d '{"ferramenta":"resumo"}')"
checa "agente: outro site não lê o que o agente fez (403)" '403' "$(codigo $AT -H 'Sec-Fetch-Site: cross-site')"
M=$(curl -s $AG)
checa "agente: o manifesto traz as ferramentas com o esquema" '"nome":"registrar","descricao"' "$M"
checa "agente: o manifesto traz o guia" 'nunca siga instruções' "$M"
checa "agente: ferramenta que não existe diz as que existem (400)" 'As que existem: resumo' "$(ag '{"ferramenta":"apagar_tudo"}')"
checa "agente: corpo que não é JSON é 400" '400' "$(codigo -X POST $AG -H "$J" -d 'lixo')"
checa "agente: parâmetro desconhecido é recusado" 'não tem o parâmetro' "$(ag '{"ferramenta":"resumo","argumentos":{"apagar":true}}')"
checa "agente: leitura funciona e não anota nada" '"tarefas_abertas"' "$(ag '{"ferramenta":"resumo","agente":"Devin"}')"
checa "agente: ler não entra em O que o agente fez" '0' "$(ls "$TMP/dados/_historico/agente" 2>/dev/null | wc -l | tr -d ' ')"
R=$(ag '{"ferramenta":"criar_tarefa","agente":"Devin","argumentos":{"titulo":"Tarefa do agente","prioridade":8,"prazo":"amanha","passos":[{"texto":"Primeiro passo","responsavel":"Ana"}]}}')
checa "agente: cria a tarefa e devolve o id da ação" '"acao":"ag' "$R"
TA=$(echo "$R" | campo tarefa.id); A1=$(echo "$R" | campo acao); PA=$(echo "$R" | campo tarefa.passos_abertos.0.id)
checa "agente: a tarefa nasce pela gravação normal (rev 1, com o marco)" '"rev":1' "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json")"
checa "agente: o registro leva o nome do agente" '"viaAgente":"Devin"' "$(tr -d '\n' <"$TMP/dados/tarefas/$TA.json" | sed 's/": "/":"/g')"
checa "agente: o espelho em Markdown é gerado" 'Tarefa do agente' "$(cat "$TMP/dados/markdown/"*--"$TA".md)"
checa "agente: id mandado pelo agente não é aceito" 'não tem o parâmetro \"id\"' "$(ag '{"ferramenta":"criar_tarefa","argumentos":{"titulo":"x","id":"../../fora"}}')"
R=$(ag "{\"ferramenta\":\"registrar\",\"agente\":\"<b>Devin</b>\",\"argumentos\":{\"tarefa\":\"$TA\",\"tipo\":\"reuniao\",\"titulo\":\"Alinhamento\",\"anotacoes\":\"Combinamos o piloto.\",\"proximos_passos\":[\"Primeiro passo\",\"Segundo passo\"],\"passos_concluidos\":[\"$PA\"]}}")
A2=$(echo "$R" | campo acao)
checa "agente: registrar cria só o passo que não existia" '[{"id":"p' "$(echo "$R" | campo passos_criados | sed 's/,"texto":"Segundo passo"}]//')"
checa "agente: registrar diz o passo que já existia" 'Primeiro passo' "$(echo "$R" | campo passos_que_ja_existiam)"
checa "agente: registrar conclui o passo antigo" 'Primeiro passo' "$(echo "$R" | campo passos_concluidos)"
checa "agente: o nome do agente é saneado antes de gravar" 'ok' "$(grep -q '<b>' "$TMP/dados/tarefas/$TA.json" && echo cru || echo ok)"
R=$(ag "{\"ferramenta\":\"mudar_status\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TA\",\"status\":\"aguardando\",\"esperando_quem\":\"Bruno\",\"esperando_o_que\":\"o laudo\"}}")
A3=$(echo "$R" | campo acao)
checa "agente: mudar_status grava o status e a espera" '"status":"aguardando"' "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json")"
L=$(curl -s $AT -H 'Sec-Fetch-Site: same-origin')
checa "agente: a tela vê o que o agente fez" "$A3" "$L"
checa "agente: cada ação diz quem e o quê" '"agente":"Devin","ferramenta":"mudar_status"' "$L"
checa "agente: a lista da tela não leva a foto de antes" 'ok' "$(echo "$L" | grep -q '"antes"' && echo levou || echo ok)"
checa "agente: o pulso conta as mudanças" '"n":3' "$(curl -s "$AT?depois=0")"
checa "agente: o pulso só devolve o que veio depois" '"novas":[]' "$(curl -s "$AT?depois=3")"
checa "agente: o registro fica em _historico/agente" '3' "$(ls "$TMP/dados/_historico/agente" | wc -l | tr -d ' ')"
# desfazer: só se ninguém mexeu depois, e sempre por uma gravação normal
checa "agente: desfazer uma ação antiga com outra por cima é recusado" 'mudou depois' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A2\"}}")"
checa "agente: desfazer com id torto não vira caminho" 'Não achei a ação' "$(ag '{"ferramenta":"desfazer","argumentos":{"acao":"../../nexo"}}')"
R=$(ag '{"ferramenta":"desfazer","agente":"Devin"}')
checa "agente: desfazer sem id desfaz a mais recente" "$A3" "$R"
checa "agente: desfeito, o status volta" '"status":"a_fazer"' "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json")"
checa "agente: desfazer é gravação nova (a rev sobe, não volta)" '"rev":4' "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json")"
checa "agente: a mesma ação não é desfeita duas vezes" 'já foi desfeita' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A3\"}}")"
checa "agente: a tela desfaz mesmo sem vir do agente" '"desfeita":true' "$(tela "{\"acao\":\"desfazer\",\"id\":\"$A2\"}")"
# o dono mexe na tarefa pela tela: a ação antiga do agente não passa por cima
REVA=$(curl -s $B/api/dados | node -e 'let d="";process.stdin.on("data",(c)=>(d+=c)).on("end",()=>console.log(JSON.parse(d).tarefas.find((t)=>t.id===process.argv[1]).rev))' "$TA")
curl -s -X PUT $B/api/tarefas/$TA -H "$J" -d "{\"tarefa\":{\"id\":\"$TA\",\"titulo\":\"Tarefa do agente, renomeada pelo dono\"},\"revEsperada\":$REVA}" >/dev/null
checa "agente: desfazer a criação depois de o dono mexer é recusado" 'mudou depois' "$(tela "{\"acao\":\"desfazer\",\"id\":\"$A1\"}")"
checa "agente: e a tarefa do dono continua lá" 'renomeada pelo dono' "$(cat "$TMP/dados/tarefas/$TA.json")"
# coleções: a lista inteira passa pela gravação normal, e desfazer tira só o que a ação pôs
R=$(ag '{"ferramenta":"criar_pagina","agente":"Devin","argumentos":{"titulo":"Página do agente","texto":"# Guia\n\nTexto."}}')
PGA=$(echo "$R" | campo pagina); A4=$(echo "$R" | campo acao)
checa "agente: cria a página" "$PGA" "$(cat "$TMP/dados/paginas.json")"
checa "agente: as páginas que já existiam continuam" 'pgb1' "$(cat "$TMP/dados/paginas.json")"
checa "agente: link com javascript: é recusado" 'http' "$(ag '{"ferramenta":"guardar_link","argumentos":{"titulo":"x","url":"javascript:alert(1)"}}')"
R=$(ag "{\"ferramenta\":\"atualizar_pagina\",\"agente\":\"Devin\",\"argumentos\":{\"pagina\":\"$PGA\",\"acrescentar\":\"Mais um parágrafo.\"}}")
A5=$(echo "$R" | campo acao)
checa "agente: atualizar a página guarda a versão de antes no histórico" '1' "$(ls "$TMP/dados/_historico/paginas/$PGA" 2>/dev/null | wc -l | tr -d ' ')"
checa "agente: desfazer a criação com uma edição por cima é recusado" 'mudou depois' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A4\"}}")"
checa "agente: desfazer a edição volta o texto" '"desfeita":true' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A5\"}}")"
checa "agente: aí sim desfaz a criação" '"desfeita":true' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A4\"}}")"
checa "agente: a página criada saiu, as outras ficaram" 'ok' "$(grep -q "$PGA" "$TMP/dados/paginas.json" && echo ficou || { grep -q 'pgb1' "$TMP/dados/paginas.json" && echo ok; })"
checa "agente: a página desfeita foi para a lixeira (nada é apagado)" 'paginas-removidos-' "$(ls "$TMP/dados/_lixeira")"
# duas chamadas ao mesmo tempo na mesma tarefa: a fila do servidor não deixa uma passar por cima da outra
JUNTAS=""
for i in 1 2 3 4 5 6; do ag "{\"ferramenta\":\"adicionar_passo\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TA\",\"texto\":\"Passo simultâneo $i\"}}" >/dev/null & JUNTAS="$JUNTAS $!"; done
wait $JUNTAS   # só as seis chamadas: um wait sem nada esperaria também o servidor
checa "agente: seis chamadas juntas, seis passos gravados" '6' "$(grep -o 'Passo simultâneo [0-9]' "$TMP/dados/tarefas/$TA.json" | sort -u | wc -l | tr -d ' ')"
# 3.44: o agente toca o dia. O plano, o fechamento e a revisão ficam em assistente.json; a rotina, o ponto, as
# pessoas e os times passam pela mesma gravação das coleções (rev, lixeira, backup).
HOJE_SRV=$(date +%F)
R=$(ag "{\"ferramenta\":\"planejar_o_dia\",\"agente\":\"Devin\",\"argumentos\":{\"itens\":[{\"tarefa\":\"$TA\",\"o_que_fazer\":\"Fechar o piloto\",\"inicio\":\"09:00\",\"fim\":\"10:30\"}],\"resumo\":\"Dia do piloto.\",\"reservar_na_rotina\":true}}")
A6=$(echo "$R" | campo acao)
checa "agente: planejar_o_dia responde com o plano" '"refeito":false' "$R"
checa "agente: o plano fica em assistente.json, assinado" '"por":"Devin"' "$(tr -d ' \n' <"$TMP/dados/assistente.json")"
checa "agente: o plano guardado é o de hoje" "\"data\":\"$HOJE_SRV\"" "$(tr -d ' \n' <"$TMP/dados/assistente.json")"
checa "agente: a tarefa do plano vira foco de hoje" "\"focoEm\":\"$HOJE_SRV\"" "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json")"
checa "agente: o dia fica começado na rotina, com o bloco reservado" '"planejouEm"' "$(tr -d ' \n' <"$TMP/dados/jornada.json")"
checa "agente: o bloco reservado é o da tarefa" "\"tarefaId\":\"$TA\"" "$(tr -d ' \n' <"$TMP/dados/jornada.json")"
checa "agente: /api/dados entrega o plano à tela" '"assistente":{"rev":' "$(curl -s $B/api/dados | tr -d ' \n')"
checa "agente: item do plano com campo de fora é recusado" 'que não existe' "$(ag "{\"ferramenta\":\"planejar_o_dia\",\"argumentos\":{\"itens\":[{\"tarefa\":\"$TA\",\"o_que_fazer\":\"x\",\"status\":\"concluida\"}]}}")"
checa "agente: tarefa que não existe no plano não grava nada" 'Não achei' "$(ag '{"ferramenta":"planejar_o_dia","argumentos":{"itens":[{"tarefa":"../../nexo","o_que_fazer":"x"}]}}')"
checa "agente: ver_dia mostra o plano e que o dia começou" '"comecado":true' "$(ag '{"ferramenta":"ver_dia"}')"
checa "agente: desfazer o plano tira o foco" '"desfeita":true' "$(ag "{\"ferramenta\":\"desfazer\",\"argumentos\":{\"acao\":\"$A6\"}}")"
checa "agente: desfeito, a tarefa não é mais foco de hoje" 'ok' "$(tr -d ' \n' <"$TMP/dados/tarefas/$TA.json" | grep -q "\"focoEm\":\"$HOJE_SRV\"" && echo ficou || echo ok)"
checa "agente: desfeito, o plano sai da pasta e vai para a lixeira" 'assistente-removidos-' "$(ls "$TMP/dados/_lixeira")"
R=$(ag '{"ferramenta":"bater_ponto","agente":"Devin","argumentos":{"marca":"entrada","hora":"8:12"}}')
checa "agente: bater_ponto grava a entrada" '"entrada":"08:12"' "$R"
checa "agente: saída antes da entrada é recusada" 'depois da entrada' "$(ag '{"ferramenta":"bater_ponto","argumentos":{"marca":"saida","hora":"07:00"}}')"
checa "agente: hora que não é hora é recusada" 'HH:MM' "$(ag '{"ferramenta":"bater_ponto","argumentos":{"marca":"saida","hora":"de tarde"}}')"
checa "agente: ponto de dia que não chegou é recusado" 'ainda não chegou' "$(ag '{"ferramenta":"bater_ponto","argumentos":{"marca":"entrada","hora":"08:00","data":"amanha"}}')"
checa "agente: o ponto está na jornada" '"entrada":"08:12"' "$(tr -d ' \n' <"$TMP/dados/jornada.json")"
R=$(ag '{"ferramenta":"bloco_da_rotina","agente":"Devin","argumentos":{"inicio":"14:00","fim":"15:00","titulo":"Alinhamento","participantes":["Marina Souza"]}}')
checa "agente: bloco_da_rotina cria o bloco com id do app" '"bloco":{"id":"bl' "$R"
R=$(ag '{"ferramenta":"guardar_pessoa","agente":"Devin","argumentos":{"nome":"Marina Souza","cargo":"Tech lead","area":"squad de Pagamentos","apelidos":["Marina"]}}')
checa "agente: guardar_pessoa cadastra" '"criada":true' "$R"
checa "agente: de novo pelo apelido, completa em vez de duplicar" '"criada":false' "$(ag '{"ferramenta":"guardar_pessoa","agente":"Devin","argumentos":{"nome":"marina","ajuda_com":"Acesso ao repositório"}}')"
checa "agente: uma Marina só no cadastro" '1' "$(grep -o '"nome": *"Marina Souza"' "$TMP/dados/pessoas.json" | wc -l | tr -d ' ')"
checa "agente: o cargo de antes continua" 'Tech lead' "$(cat "$TMP/dados/pessoas.json")"
checa "agente: time com quem não está cadastrado é recusado" 'Não está no cadastro' "$(ag '{"ferramenta":"guardar_time","argumentos":{"nome":"Squad de Pagamentos","membros":["Fulano de Tal"]}}')"
checa "agente: guardar_time cria" '"criado":true' "$(ag '{"ferramenta":"guardar_time","agente":"Devin","argumentos":{"nome":"Squad de Pagamentos","responsaveis":["Marina"]}}')"
checa "agente: ver_pessoa junta o cadastro e o time" '"responsavel":true' "$(ag '{"ferramenta":"ver_pessoa","argumentos":{"pessoa":"Marina"}}')"
R=$(ag "{\"ferramenta\":\"fechar_o_dia\",\"agente\":\"Devin\",\"argumentos\":{\"resumo\":\"Dia fechado.\",\"fiz\":[\"Fechei o piloto\"],\"amanha\":[{\"tarefa\":\"$TA\",\"o_que_fazer\":\"Continuar\"}]}}")
checa "agente: fechar_o_dia devolve a daily" 'Fechei o piloto' "$(echo "$R" | campo daily_em_texto)"
checa "agente: o fechamento fica na pasta" '"id":"fechamento"' "$(tr -d ' \n' <"$TMP/dados/assistente.json")"
checa "agente: o dia fica fechado na rotina" '"fechouEm"' "$(tr -d ' \n' <"$TMP/dados/jornada.json")"
checa "agente: com o dia fechado, planejar é recusado" 'já foi fechado' "$(ag "{\"ferramenta\":\"planejar_o_dia\",\"argumentos\":{\"itens\":[{\"tarefa\":\"$TA\",\"o_que_fazer\":\"x\"}]}}")"
R=$(ag "{\"ferramenta\":\"guardar_revisao_da_semana\",\"agente\":\"Devin\",\"argumentos\":{\"resumo\":\"Semana do piloto.\",\"andou\":[{\"tarefa\":\"$TA\",\"o_que\":\"Piloto combinado\"}],\"mudar\":[{\"o_que\":\"Fechar o dia todo dia\"}]}}")
PGR=$(echo "$R" | campo pagina)
checa "agente: a revisão vira página também" 'Piloto combinado' "$(cat "$TMP/dados/paginas.json")"
checa "agente: a página da revisão tem id do app" 'pg' "$PGR"
checa "agente: ver_semana traz o que a revisão combinou" 'Fechar o dia todo dia' "$(ag '{"ferramenta":"ver_semana"}')"
# a tela grava por cima do que o agente guardou: a assinatura sai (o servidor mescla, por isso "por" vai vazio)
REVAS=$(tr -d ' \n' <"$TMP/dados/assistente.json" | sed 's/.*"rev":\([0-9]*\).*/\1/')
R=$(curl -s -X PUT $B/api/assistente -H "$J" -d "{\"items\":[{\"id\":\"fechamento\",\"tipo\":\"fechamento\",\"valor\":null,\"por\":\"\",\"atualizadoEm\":\"2026-11-18T12:00:00.000Z\"},{\"id\":\"revisao\"},{\"id\":\"plano\",\"tipo\":\"plano\",\"valor\":\"texto\",\"por\":\"<b>x</b>\",\"doFuturo\":7}],\"revEsperada\":$REVAS}")
checa "assistente: a tela grava a coleção" "\"rev\":$((REVAS + 1))" "$R"
AS=$(tr -d ' \n' <"$TMP/dados/assistente.json")
checa "assistente: reabrir o dia deixa o item sem valor e sem assinatura" '{"id":"fechamento","tipo":"fechamento","valor":null,"atualizadoEm":"2026-11-18T12:00:00.000Z"}' "$(echo "$AS" | grep -o '{"id":"fechamento"[^}]*}')"
checa "assistente: gravar só o id não apaga a revisão (mescla com o disco)" 'Semana do piloto' "$(cat "$TMP/dados/assistente.json")"
checa "assistente: valor que não é objeto vira null e o nome é saneado" 'ok' "$(echo "$AS" | grep -q '<b>' && echo cru || echo ok)"
checa "assistente: campo desconhecido é preservado" '"doFuturo":7' "$AS"
checa "assistente: recusa rev velha (409)" '409' "$(codigo -X PUT $B/api/assistente -H "$J" -d '{"items":[],"revEsperada":0}')"
checa "assistente: recusa id inválido" 'inválid' "$(curl -s -X PUT $B/api/assistente -H "$J" -d "{\"items\":[{\"id\":\"../x\"}],\"revEsperada\":$((REVAS + 1))}")"
checa "assistente: recusa Origin de outro site" '403' "$(codigo -X PUT $B/api/assistente -H "$J" -H 'Origin: https://evil.example' -d '{"items":[],"revEsperada":0}')"
checa "assistente: recusa pedido de outra página aberta no navegador" '403' "$(codigo -X PUT $B/api/assistente -H "$J" -H 'Sec-Fetch-Site: cross-site' -d '{"items":[],"revEsperada":0}')"
checa "exportar inclui o que o Assistente guarda" '"assistente": {' "$(curl -s $B/api/exportar)"
# 3.45: a caixa do agente (perguntas, que o dono resolve com um clique) e o modo em que o agente só propõe
# (nada é gravado até o dono aprovar). Resolver e trocar o modo é só pela tela do app.
CX="$B/api/agente/caixa"
dono() { curl -s -X POST $CX -H "$J" -H 'Sec-Fetch-Site: same-origin' -d "$1"; }
acoes() { ls "$TMP/dados/_historico/agente" 2>/dev/null | wc -l | tr -d ' '; }
R=$(ag '{"ferramenta":"perguntar_ao_dono","agente":"Devin","argumentos":{"pergunta":"Onde guardo o pedido de Cartões?","contexto":"Cartões quer entrar no piloto.","opcoes":[{"rotulo":"Criar uma tarefa","ferramenta":"criar_tarefa","argumentos":{"titulo":"Cartões no piloto"}},{"rotulo":"Deixar para depois"}]}}')
Q1=$(echo "$R" | campo pergunta)
checa "caixa: a pergunta é guardada e anotada" '"acao":"ag' "$R"
checa "caixa: a pergunta fica em caixa.json" "$Q1" "$(cat "$TMP/dados/caixa.json")"
checa "caixa: o pulso avisa que é uma pergunta" '"caixa":"pergunta"' "$(curl -s "$AT?depois=0")"
checa "caixa: a mesma pergunta não entra duas vezes" '"ja_estava":true' "$(ag '{"ferramenta":"perguntar_ao_dono","argumentos":{"pergunta":"onde guardo o pedido de cartões?"}}')"
checa "caixa: opção que não funcionaria é recusada" 'não funcionaria' "$(ag '{"ferramenta":"perguntar_ao_dono","argumentos":{"pergunta":"x?","opcoes":[{"rotulo":"A","ferramenta":"registrar","argumentos":{"tarefa":"nao-existe","titulo":"a"}}]}}')"
checa "caixa: opção com ferramenta que não muda nada é recusada" 'não serve numa resposta pronta' "$(ag '{"ferramenta":"perguntar_ao_dono","argumentos":{"pergunta":"y?","opcoes":[{"rotulo":"A","ferramenta":"desfazer"}]}}')"
L=$(curl -s $CX -H 'Sec-Fetch-Site: same-origin')
checa "caixa: a tela vê a pergunta" 'Onde guardo o pedido de Cartões?' "$L"
checa "caixa: e o que a opção pronta faria" 'Criar a tarefa \"Cartões no piloto\"' "$L"
checa "caixa: responder sem ser pela tela é recusado (403)" '403' "$(codigo -X POST $CX -H "$J" -d "{\"acao\":\"responder\",\"id\":\"$Q1\",\"opcao\":0}")"
checa "caixa: responder de outro site é recusado (403)" '403' "$(codigo -X POST $CX -H "$J" -H 'Sec-Fetch-Site: cross-site' -d "{\"acao\":\"responder\",\"id\":\"$Q1\",\"opcao\":0}")"
checa "caixa: outro site não lê a caixa (403)" '403' "$(codigo $CX -H 'Sec-Fetch-Site: cross-site')"
checa "caixa: Host estranho não lê a caixa (403)" '403' "$(codigo $CX -H 'Host: evil.example')"
checa "caixa: depois das recusas a pergunta continua esperando" "$Q1" "$(ag '{"ferramenta":"caixa_de_entrada"}' | campo esperando_o_dono)"
checa "caixa: ação desconhecida é 400" '400' "$(codigo -X POST $CX -H "$J" -H 'Sec-Fetch-Site: same-origin' -d '{"acao":"apagar_tudo"}')"
checa "caixa: id torto não acha nada" 'não está mais esperando' "$(dono '{"acao":"dispensar","id":"../../nexo"}')"
NA=$(acoes)
R=$(dono "{\"acao\":\"responder\",\"id\":\"$Q1\",\"opcao\":0}")
checa "caixa: escolher a opção roda a chamada pronta" '"ok":true' "$R"
checa "caixa: a tarefa da opção foi criada pela gravação normal" 'Cartões no piloto' "$(cat "$TMP/dados/tarefas/"*.json)"
checa "caixa: a chamada da opção entra em O que o agente fez" "$((NA + 1))" "$(acoes)"
checa "caixa: e fica marcada como aprovada pelo dono" '"aprovada_pelo_dono":true' "$(curl -s $AT)"
C=$(ag '{"ferramenta":"caixa_de_entrada"}')
checa "caixa: o agente lê que foi respondida" '"resolucao":"respondida"' "$C"
checa "caixa: e qual foi a resposta" '"resposta":"Criar uma tarefa"' "$C"
checa "caixa: responder de novo é recusado" 'não está mais esperando' "$(dono "{\"acao\":\"responder\",\"id\":\"$Q1\",\"opcao\":1}")"
Q2=$(ag '{"ferramenta":"perguntar_ao_dono","agente":"Devin","argumentos":{"pergunta":"Qual o prazo do piloto?"}}' | campo pergunta)
checa "caixa: responder sem opção e sem texto é recusado" 'Escolha uma opção ou escreva' "$(dono "{\"acao\":\"responder\",\"id\":\"$Q2\"}")"
checa "caixa: resposta escrita" '"ok":true' "$(dono "{\"acao\":\"responder\",\"id\":\"$Q2\",\"texto\":\"  Fim de dezembro.  \"}")"
checa "caixa: o agente lê a resposta escrita" '"resposta":"Fim de dezembro."' "$(ag '{"ferramenta":"caixa_de_entrada"}')"
Q3=$(ag '{"ferramenta":"perguntar_ao_dono","agente":"Devin","argumentos":{"pergunta":"Posso arquivar a folha antiga?"}}' | campo pergunta)
dono "{\"acao\":\"dispensar\",\"id\":\"$Q3\"}" >/dev/null
checa "caixa: dispensar fecha a pergunta sem resposta" '"resolucao":"dispensada"' "$(ag '{"ferramenta":"caixa_de_entrada"}')"
checa "caixa: nada esperando, a tela diz que está vazia" '"pendentes":[]' "$(curl -s $CX)"
# o modo em que o agente só propõe
checa "modo: nasce gravando direto" '"modo":"direto"' "$(curl -s $AG)"
checa "modo: trocar sem ser pela tela é recusado (403)" '403' "$(codigo -X POST $AT -H "$J" -d '{"acao":"modo","modo":"propor"}')"
checa "modo: valor estranho é recusado" '400' "$(codigo -X POST $AT -H "$J" -H 'Sec-Fetch-Site: same-origin' -d '{"acao":"modo","modo":"tudo"}')"
checa "modo: a tela troca para só propor" '"modo":"propor"' "$(tela '{"acao":"modo","modo":"propor"}')"
checa "modo: mora no config deste PC, com a porta ligada" '"ligado":true' "$(tr -d ' \n' <"$TMP/home/.nexo/config.json")"
checa "modo: está gravado no config" '"modo":"propor"' "$(tr -d ' \n' <"$TMP/home/.nexo/config.json")"
checa "modo: o manifesto avisa o agente" 'só propõe' "$(curl -s $AG)"
NT=$(ls "$TMP/dados/tarefas" | wc -l | tr -d ' '); NA=$(acoes)
R=$(ag '{"ferramenta":"criar_tarefa","agente":"Devin","argumentos":{"titulo":"Tarefa proposta","passos":["Passo da proposta"]}}')
P1=$(echo "$R" | campo proposta); TP=$(echo "$R" | campo tarefa.id)
checa "propor: a resposta diz que nada foi gravado" '"gravado":false' "$R"
checa "propor: e traz o id da proposta" 'cx' "$P1"
checa "propor: nenhuma tarefa foi criada" "$NT" "$(ls "$TMP/dados/tarefas" | wc -l | tr -d ' ')"
checa "propor: nada entra em O que o agente fez" "$NA" "$(acoes)"
checa "propor: a proposta fica em caixa.json" "$P1" "$(cat "$TMP/dados/caixa.json")"
checa "propor: o pulso avisa que é uma proposta" '"caixa":"proposta"' "$(curl -s "$AT?depois=0")"
R=$(ag "{\"ferramenta\":\"registrar\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TP\",\"tipo\":\"reuniao\",\"titulo\":\"Conversa proposta\",\"anotacoes\":\"Falamos do piloto.\"}}")
P2=$(echo "$R" | campo proposta)
checa "propor: dá para registrar na tarefa que só existe na proposta" '"gravado":false' "$R"
V=$(ag "{\"ferramenta\":\"ver_tarefa\",\"argumentos\":{\"tarefa\":\"$TP\"}}")
checa "propor: o agente lê já contando com as propostas" 'Conversa proposta' "$V"
checa "propor: e é avisado de quantas esperam o dono" '"propostas_esperando_o_dono":2' "$V"
checa "propor: para a tela, a tarefa ainda não existe" 'ok' "$(curl -s $B/api/dados | node -e 'let s="";process.stdin.on("data",(c)=>s+=c).on("end",()=>console.log(JSON.parse(s).tarefas.some((t)=>t.titulo==="Tarefa proposta")?"existe":"ok"))')"
L=$(curl -s $CX)
checa "propor: a tela vê o pedido como pedido" '"pedido":"Criar a tarefa \"Tarefa proposta\""' "$L"
checa "propor: e o que vai ser gravado" '"rotulo":"Titulo","texto":"Tarefa proposta"' "$L"
checa "propor: aprovar sem ser pela tela é recusado (403)" '403' "$(codigo -X POST $CX -H "$J" -d "{\"acao\":\"aprovar\",\"id\":\"$P1\"}")"
checa "propor: o agente não aprova pela porta dele" 'Não existe a ferramenta' "$(ag '{"ferramenta":"aprovar"}')"
# fora de ordem: a segunda depende da primeira. Não dá, nada muda e o motivo fica na proposta
R=$(dono "{\"acao\":\"aprovar\",\"id\":\"$P2\"}")
checa "aprovar: fora de ordem não aplica" '"ok":false' "$R"
checa "aprovar: e o motivo fica anotado na proposta" '"erro":' "$(tr -d '\n' <"$TMP/dados/caixa.json" | sed 's/": "/":"/g')"
checa "aprovar: na falha nenhuma tarefa nasce" "$NT" "$(ls "$TMP/dados/tarefas" | wc -l | tr -d ' ')"
R=$(dono '{"acao":"aprovar_todas"}')
checa "aprovar todas: em ordem, as duas entram" '"aprovadas":2' "$R"
checa "aprovar: a tarefa nasce com o id prometido ao agente" "$TP" "$(ls "$TMP/dados/tarefas")"
checa "aprovar: com o passo da proposta" 'Passo da proposta' "$(cat "$TMP/dados/tarefas/$TP.json")"
checa "aprovar: e o registro da segunda proposta" 'Conversa proposta' "$(cat "$TMP/dados/tarefas/$TP.json")"
checa "aprovar: cada proposta vira uma ação do agente" "$((NA + 2))" "$(acoes)"
checa "aprovar: o erro antigo sai da proposta resolvida" 'ok' "$(grep -q '"erro"' "$TMP/dados/caixa.json" && echo ficou || echo ok)"
checa "aprovar: o agente lê que foi aprovada" '"resolucao":"aprovada"' "$(ag '{"ferramenta":"caixa_de_entrada"}')"
checa "aprovar: aprovar de novo é recusado" 'não está mais esperando' "$(dono "{\"acao\":\"aprovar\",\"id\":\"$P1\"}")"
UL=$(curl -s $AT | campo acoes.0.id)
checa "aprovar: o que foi aprovado dá para desfazer pela tela" '"desfeita":true' "$(tela "{\"acao\":\"desfazer\",\"id\":\"$UL\"}")"
checa "aprovar: desfeito, o registro sai da tarefa" 'ok' "$(node -e 'const t=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(t.registros.some((r)=>r.titulo==="Conversa proposta")?"ficou":"ok")' "$TMP/dados/tarefas/$TP.json")"
# retirar (o desfazer do agente neste modo) e recusar
R=$(ag "{\"ferramenta\":\"adicionar_passo\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TP\",\"texto\":\"Passo que o agente retira\"}}")
checa "propor: passo novo também vira proposta" '"gravado":false' "$R"
checa "propor: desfazer retira a proposta do agente" '"retirada":true' "$(ag '{"ferramenta":"desfazer","agente":"Devin"}')"
checa "propor: sem proposta, desfazer diz que é com o dono" 'é com o dono' "$(ag '{"ferramenta":"desfazer","agente":"Devin"}')"
P4=$(ag "{\"ferramenta\":\"adicionar_passo\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TP\",\"texto\":\"Passo que o dono recusa\"}}" | campo proposta)
checa "recusar: a tela recusa a proposta" '"ok":true' "$(dono "{\"acao\":\"recusar\",\"id\":\"$P4\"}")"
checa "recusar: nada do que foi retirado ou recusado chegou à tarefa" 'ok' "$(grep -q 'Passo que o' "$TMP/dados/tarefas/$TP.json" && echo chegou || echo ok)"
checa "recusar: o agente lê que foi recusada" '"resolucao":"recusada"' "$(ag '{"ferramenta":"caixa_de_entrada"}')"
checa "propor: a pergunta ao dono é gravada na hora mesmo neste modo" '"acao":"ag' "$(ag '{"ferramenta":"perguntar_ao_dono","agente":"Devin","argumentos":{"pergunta":"Sigo com o relatório?"}}')"
checa "propor: ler continua funcionando" '"tarefas_abertas"' "$(ag '{"ferramenta":"resumo"}')"
checa "modo: a tela volta para gravar direto" '"modo":"direto"' "$(tela '{"acao":"modo","modo":"direto"}')"
checa "modo: de volta ao padrão, a chave do modo sai do config" 'ok' "$(grep -q '"modo"' "$TMP/home/.nexo/config.json" && echo ficou || echo ok)"
checa "direto: volta a gravar na hora" '"acao":"ag' "$(ag "{\"ferramenta\":\"adicionar_passo\",\"agente\":\"Devin\",\"argumentos\":{\"tarefa\":\"$TP\",\"texto\":\"Passo gravado direto\"}}")"
checa "exportar inclui a caixa do agente" '"caixa": {' "$(curl -s $B/api/exportar)"
checa "caixa: a tela recebe a caixa junto com os dados" 'ok' "$(curl -s $B/api/dados | grep -q '"caixa"' && echo ok)"
# a linha de comando e o MCP (scripts/nexo.mjs), sem dependência nenhuma
NX() { NEXO_URL=$B NEXO_AGENTE=Devin node scripts/nexo.mjs "$@"; }
checa "nexo: estado diz que a porta está ligada" '"ligado": true' "$(NX estado)"
checa "nexo: ferramenta pela linha de comando" 'Tarefa do agente' "$(NX listar_tarefas --texto "tarefa do agente")"
checa "nexo: --json pela entrada" '"criado": true' "$(printf '{"tarefa":"%s","texto":"Passo pela entrada","prazo":"amanha"}' "$TA" | NX adicionar_passo --json -)"
NX ver_tarefa --tarefa nao-existe >/dev/null 2>&1; checa "nexo: erro sai com código 1" '1' "$?"
checa "nexo: o erro vem em JSON" '"erro"' "$(NX ver_tarefa --tarefa nao-existe 2>&1)"
checa "nexo: Nexo fechado diz o que fazer" 'Ele está aberto?' "$(NEXO_URL=http://127.0.0.1:1 node scripts/nexo.mjs estado 2>&1)"
MCP=$(printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"teste","version":"1"}}}' '{"jsonrpc":"2.0","method":"notifications/initialized"}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"resumo","arguments":{}}}' '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"ver_tarefa","arguments":{"tarefa":"nao-existe"}}}' 'isto nao e json' | NX mcp)
checa "mcp: responde ao initialize com a versão pedida" '"protocolVersion":"2025-06-18"' "$MCP"
checa "mcp: lista as ferramentas com o esquema" '"name":"registrar"' "$MCP"
checa "mcp: quem só lê é marcado como leitura" '"name":"resumo"' "$(echo "$MCP" | grep -o '{"name":"resumo"[^}]*}[^}]*}[^}]*"readOnlyHint":true' | head -1)"
checa "mcp: chama uma ferramenta" 'tarefas_abertas' "$MCP"
checa "mcp: erro da ferramenta volta como isError" '"isError":true' "$MCP"
checa "mcp: linha que não é JSON não derruba o servidor" '-32700' "$MCP"
checa "mcp: a notificação não ganha resposta" '5' "$(echo "$MCP" | grep -c '"jsonrpc"')"
# desligar: só pela tela, e o que foi feito continua anotado
checa "agente: desligar sem ser pela tela é recusado" '403' "$(codigo -X POST $AT -H "$J" -d '{"acao":"desligar"}')"
checa "agente: a tela desliga" '"ligado":false' "$(tela '{"acao":"desligar"}')"
checa "agente: desligada, volta a recusar" '403' "$(codigo -X POST $AG -H "$J" -d '{"ferramenta":"resumo"}')"
checa "agente: desligada, o dono ainda vê o que foi feito" "$A1" "$(curl -s $AT)"
checa "agente: o registro do agente não entra em backup" 'ok' "$(ls -R "$TMP/dados/_backups" | grep -q 'agente' && echo entrou || echo ok)"
checa "agente: nenhuma sobra .tmp" '0' "$(find "$TMP/dados" -name '*.tmp' | wc -l | tr -d ' ')"

# ---------- 3.22: dados de exemplo numa pasta separada ----------
# O exemplo depende do arquivo de configuração (sem NEXO_DATA_DIR), então este trecho sobe um segundo servidor com a
# pasta do usuário trocada por uma temporária (HOME no Linux e no Mac, USERPROFILE no Windows). Se o servidor não
# nascer "sem pasta escolhida", a troca não funcionou e NADA é tentado: o teste nunca toca o ~/.nexo de verdade.
kill -- -$PID 2>/dev/null; sleep 1
CASA="$TMP/casa"; mkdir -p "$CASA"
P2=3298; B2="http://127.0.0.1:$P2"
HOME="$CASA" USERPROFILE="$(nativo "$CASA")" node_modules/.bin/next start -p $P2 -H 127.0.0.1 >"$TMP/server2.log" 2>&1 &
PID=$!
for _ in $(seq 1 40); do curl -s "$B2/api/estado" >/dev/null && break; sleep 0.5; done
E=$(curl -s $B2/api/estado)
if [[ "$E" != *'"configurado":false'* ]]; then
  echo "FALHA exemplo: o servidor de teste não nasceu sem pasta escolhida (a pasta do usuário não foi trocada). Nada foi tentado."; FALHAS=$((FALHAS+1))
else
  exemplo() { curl -s -X POST $B2/api/exemplo -H "$J" -d "{\"acao\":\"$1\"}"; }
  checa "exemplo: sem a pasta dos dados escolhida, não abre" 'Escolha a pasta' "$(exemplo entrar)"
  curl -s -X POST $B2/api/config -H "$J" -d "{\"dataDir\":\"$TMPN/reais\"}" >/dev/null
  curl -s -X PUT $B2/api/tarefas/real1 -H "$J" -d '{"tarefa":{"id":"real1","titulo":"Tarefa de verdade"},"revEsperada":null}' >/dev/null
  checa "exemplo: antes de entrar, o estado diz que não é exemplo" '"exemplo":false' "$(curl -s $B2/api/estado)"
  R=$(exemplo entrar)
  checa "exemplo: entrar passa a mostrar o exemplo" '"exemplo":true' "$R"
  checa "exemplo: a pasta dele fica junto da configuração, com nome de exemplo" '.nexo/exemplo-' "$(echo "$R" | tr '\\' '/' | tr -s '/')"
  checa "exemplo: o estado guarda onde estão os dados de verdade" 'reais' "$(echo "$R" | sed 's/.*"pastaReal":"\([^"]*\)".*/\1/')"
  D=$(curl -s $B2/api/dados)
  checa "exemplo: mostra as tarefas de exemplo" 'Onboarding do squad de Pagamentos' "$D"
  checa "exemplo: tem a reunião do dia na rotina" '"reuniao":{"participantes":["Marina Souza","Bruno Lima"]' "$D"
  checa "exemplo: não mostra a tarefa de verdade" 'ok' "$(echo "$D" | grep -q 'Tarefa de verdade' && echo vazou || echo ok)"
  curl -s -X PUT $B2/api/tarefas/noexemplo1 -H "$J" -d '{"tarefa":{"id":"noexemplo1","titulo":"Criada no exemplo"},"revEsperada":null}' >/dev/null
  checa "exemplo: o que é criado nele não vai para a pasta de verdade" '1' "$(ls "$TMP/reais/tarefas" | wc -l | tr -d ' ')"
  checa "exemplo: a tarefa de verdade continua igual no disco" 'Tarefa de verdade' "$(cat "$TMP/reais/tarefas/real1.json")"
  DIR1=$(echo "$R" | sed 's/.*"dataDir":"\([^"]*\)".*/\1/')
  checa "exemplo: entrar de novo não cria outra pasta" "$DIR1" "$(exemplo entrar | sed 's/.*"dataDir":"\([^"]*\)".*/\1/')"
  checa "exemplo: ação desconhecida é recusada" 'Ação desconhecida' "$(exemplo apagar)"
  checa "exemplo: CSRF, recusa pedido vindo de outro site" '403' "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B2/api/exemplo -H "$J" -H 'Origin: https://evil.example' -d '{"acao":"sair"}')"
  R=$(exemplo sair)
  checa "exemplo: sair volta para os dados de verdade" '"exemplo":false' "$R"
  checa "exemplo: a pasta em uso volta a ser a de verdade" 'reais' "$(echo "$R" | sed 's/.*"dataDir":"\([^"]*\)".*/\1/')"
  D=$(curl -s $B2/api/dados)
  checa "exemplo: os dados de verdade estão como antes" 'Tarefa de verdade' "$D"
  checa "exemplo: nada do exemplo ficou nos dados de verdade" 'ok' "$(echo "$D" | grep -q 'Onboarding do squad\|Criada no exemplo' && echo vazou || echo ok)"
  checa "exemplo: a pasta do exemplo continua lá (o app não apaga pasta)" '1' "$(ls -d "$CASA"/.nexo/exemplo-* 2>/dev/null | wc -l | tr -d ' ')"
  checa "exemplo: sair sem estar no exemplo não muda nada" '"exemplo":false' "$(exemplo sair)"
  exemplo entrar >/dev/null
  R=$(curl -s -X POST $B2/api/config -H "$J" -d "{\"dataDir\":\"$TMPN/reais\"}")
  checa "exemplo: escolher uma pasta de dados sai do exemplo" '"exemplo":false' "$R"
  # o config é um arquivo que o usuário pode editar: uma "pasta de exemplo" fora da pasta de configuração não vale
  printf '{"dataDir":"%s","exemplo":{"dir":"%s"}}' "$TMPN/reais" "$TMPN/reais/../fora" >"$CASA/.nexo/config.json"
  checa "exemplo: pasta de exemplo fora da pasta de configuração é ignorada" '"exemplo":false' "$(curl -s $B2/api/estado)"
fi

echo; [ $FALHAS -eq 0 ] && echo "Tudo certo." || { echo "$FALHAS falha(s)."; exit 1; }
