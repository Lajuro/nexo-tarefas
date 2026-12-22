import { checklistEmMarkdown } from "./checklist";
import { esperasDe, linhaDaEspera } from "./espera";
import { duracao } from "./jornada";
import { type Tarefa, formatarData, nomeStatus, ordenarRegistros, tipoInfo } from "./tipos";

/** No texto, a imagem anexada é "arquivos/AAAA/nome". O espelho mora em markdown/, então o caminho ganha "../". */
const paraOEspelho = (md: string) => md.replace(/(!\[[^\]]*\]\()(arquivos\/)/g, "$1../$2");

// Espelho legível de cada tarefa. Se um dia o app parar de funcionar,
// tudo continua legível na pasta markdown/ (e pesquisável pelo Windows).
export function tarefaParaMarkdown(t: Tarefa, categoria?: string) {
  const L: string[] = [];
  L.push(`# ${t.titulo}`, "");
  L.push(`- **Categoria:** ${categoria || "Sem categoria"}`);
  L.push(`- **Status:** ${nomeStatus(t.status)}`);
  L.push(`- **Prioridade:** ${t.prioridade}`);
  if (t.prazo) L.push(`- **Prazo:** ${formatarData(t.prazo)}`);
  if (t.lembrarEm) L.push(`- **Lembrar de voltar em:** ${formatarData(t.lembrarEm)}`);
  // uma espera numa linha (como antes da 3.32); mais de uma, uma por linha embaixo
  const esperas = esperasDe(t);
  if (esperas.length === 1) L.push(`- **Esperando:** ${linhaDaEspera(esperas[0], true)}`);
  else if (esperas.length) L.push(`- **Esperando:**`, ...esperas.map((e) => `  - ${linhaDaEspera(e, true)}`));
  if (t.tags.length) L.push(`- **Tags:** ${t.tags.join(", ")}`);
  L.push(`- **Criada em:** ${formatarData(t.criadaEm)}`);
  if (t.descricao) L.push("", t.descricao);
  if (t.checklist?.length) L.push("", "## Checklist", "", ...checklistEmMarkdown(t));
  if (t.panoramaIA?.texto) L.push("", `## Panorama (IA, ${formatarData(t.panoramaIA.geradoEm)})`, "", t.panoramaIA.texto);
  L.push("", "## Linha do tempo");
  for (const r of ordenarRegistros(t.registros)) {
    const tipo = tipoInfo(r.tipo);
    L.push("", `### ${formatarData(r.data)}${r.hora ? " " + r.hora : ""} · ${tipo.nome}${r.titulo ? ": " + r.titulo : ""}`);
    if (r.duracaoMin) L.push(`**Duração:** ${r.duracaoMin} min`);
    if (r.participantes.length) L.push(`**Participantes:** ${r.participantes.join(", ")}`);
    if (r.resumoIA) L.push("", "**Resumo:**", r.resumoIA);
    if (r.anotacoes) L.push("", "**Anotações:**", paraOEspelho(r.anotacoes));
    if (r.decisoes) L.push("", "**Decisões:**", r.decisoes);
    if (r.proximosPassos.length) {
      L.push("", "**Próximos passos:**");
      for (const p of r.proximosPassos) L.push(`- [${p.feito ? "x" : " "}] ${p.texto}${p.responsavel ? ` (${p.responsavel})` : ""}${p.prazo ? ` até ${formatarData(p.prazo)}` : ""}${p.tamanhoMin ? ` · ${duracao(p.tamanhoMin)}` : ""}`);
    }
    // 3.34: o que o usuário decidiu não fazer continua legível no espelho, sem caixa de marcar (não é pendência)
    const descartados = Array.isArray(r.passosDescartados) ? r.passosDescartados.filter((p) => p?.texto) : [];
    // 3.35: o passo que mudou de tarefa (ao quebrar uma tarefa grande) não foi descartado: continua na outra
    const foram = descartados.filter((p) => p.movidoPara);
    const naoVao = descartados.filter((p) => !p.movidoPara);
    if (naoVao.length) {
      L.push("", "**Passos descartados (não vão ser feitos):**");
      for (const p of naoVao) L.push(`- ${p.texto}${p.responsavel ? ` (${p.responsavel})` : ""}`);
    }
    if (foram.length) {
      L.push("", "**Passos que foram para outra tarefa:**");
      for (const p of foram) L.push(`- ${p.texto}${p.responsavel ? ` (${p.responsavel})` : ""}`);
    }
    if (r.impedimentos) L.push("", "**Impedimentos:**", r.impedimentos);
    const a = r.alteracoes;
    if (a?.status) L.push(`_Status: ${nomeStatus(a.status.de as never)} → ${nomeStatus(a.status.para as never)}_`);
  }
  return L.join("\n") + "\n";
}
