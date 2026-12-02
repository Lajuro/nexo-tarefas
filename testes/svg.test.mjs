// Testes do desenho SVG no texto (lib/svg.ts, 3.31): o que conta como SVG colado, o que é recusado e o que é
// ajustado para o desenho aparecer como imagem.
// Uso: node testes/svg.test.mjs   (Node 22.18+ importa .ts direto)
// O código vem de qualquer lugar (um programa de diagramas, um ícone, o Copilot): é entrada não confiável. A defesa
// principal é que o SVG só aparece numa <img> (onde nada roda); estes testes cobrem a conferência antes disso.

import assert from "node:assert/strict";
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
    export async function resolve(especificador, contexto, proximo) {
      try { return await proximo(especificador, contexto); }
      catch (e) {
        if (especificador.startsWith(".") && !/\\.[cm]?[jt]s$/.test(especificador)) return proximo(especificador + ".ts", contexto);
        throw e;
      }
    }
    export async function load(url, contexto, proximo) {
      if (url.startsWith("file:") && url.endsWith(".ts")) return proximo(url, { ...contexto, format: "module-typescript" });
      return proximo(url, contexto);
    }`),
);

const S = await import("../lib/svg.ts");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok   " + nome);
  } catch (e) {
    falhas++;
    console.log("FALHA " + nome + "\n      " + String(e.message).split("\n").join("\n      "));
  }
}

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const SIMPLES = `<svg ${NS} width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20"/></svg>`;

teste("pareceSvg: o código inteiro de um desenho, com ou sem declaração XML, comentário ou DOCTYPE", () => {
  assert.ok(S.pareceSvg(SIMPLES));
  assert.ok(S.pareceSvg(`  \n${SIMPLES}\n  `), "espaços em volta");
  assert.ok(S.pareceSvg(`<?xml version="1.0" encoding="UTF-8"?>\n<!-- Gerado por um programa -->\n${SIMPLES}`));
  assert.ok(S.pareceSvg(`<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n${SIMPLES}`));
  assert.ok(S.pareceSvg('<svg viewBox="0 0 10 10"/>'), "auto-fechado");
  assert.ok(S.pareceSvg("﻿" + SIMPLES), "com BOM");
});

teste("pareceSvg: texto que só fala de SVG, HTML, trecho cortado e conversa em volta ficam como texto", () => {
  for (const nao of [
    "", "svg", "<svg", "o <svg> é um formato de imagem",
    "<div><svg></svg></div>",
    `Aqui está o desenho:\n${SIMPLES}`,
    `${SIMPLES}\nEspero ter ajudado!`,
    `<svg ${NS}><rect/>`,
    "<svgx></svgx>",
    "```svg\n" + SIMPLES + "\n```",
  ]) assert.ok(!S.pareceSvg(nao), JSON.stringify(nao).slice(0, 60));
});

teste("prepararSvg: o desenho certo passa como está, sem ajuste", () => {
  const r = S.prepararSvg(SIMPLES);
  assert.ok(r.ok);
  assert.equal(r.texto, SIMPLES);
  assert.deepEqual(r.ajustes, []);
  assert.equal(r.largura, 40);
  assert.equal(r.altura, 20);
});

teste("prepararSvg: sem xmlns (copiado de uma página), ganha o xmlns, senão o navegador não desenha", () => {
  const r = S.prepararSvg('<svg width="10" height="10"><circle r="4" cx="5" cy="5"/></svg>');
  assert.ok(r.ok);
  assert.ok(r.texto.startsWith(`<svg ${NS} width="10"`), r.texto);
  assert.equal(r.ajustes.length, 1);
  const x = S.prepararSvg('<svg width="10" height="10"><use xlink:href="#a"/></svg>');
  assert.ok(x.ok && /xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/.test(x.texto), "o xlink também");
});

teste("prepararSvg: sem largura e altura (ou com 100%), o tamanho vem do viewBox", () => {
  const r = S.prepararSvg(`<svg ${NS} viewBox="0 0 320.4 120"><rect/></svg>`);
  assert.ok(r.ok);
  assert.match(r.texto, /^<svg width="320" height="120" xmlns=/);
  assert.equal(r.largura, 320);
  const cem = S.prepararSvg(`<svg ${NS} width="100%" height="100%" viewBox="0 0 50 25"><rect/></svg>`);
  assert.ok(cem.ok && /width="50" height="25"/.test(cem.texto) && !/100%/.test(cem.texto), cem.ok && cem.texto);
  const so = S.prepararSvg(`<svg ${NS} width="200" viewBox="0 0 100 50"><rect/></svg>`);
  assert.ok(so.ok && so.altura === 100 && so.ajustes.length === 0, "só a largura: a altura é conta, o código fica igual");
  const traco = S.prepararSvg(`<svg ${NS} viewBox="0 0 8 8" stroke-width="2"><rect/></svg>`);
  assert.ok(traco.ok && /stroke-width="2"/.test(traco.texto) && /width="8" height="8"/.test(traco.texto), "stroke-width não é width");
});

teste("prepararSvg: acha o desenho no meio da resposta do Copilot (bloco de código, conversa em volta)", () => {
  const r = S.prepararSvg("Claro! Aqui está:\n\n```svg\n" + SIMPLES + "\n```\n\nSe quiser, ajusto as cores.");
  assert.ok(r.ok);
  assert.equal(r.texto, SIMPLES);
  assert.ok(r.ajustes.some((a) => /texto em volta/.test(a)));
  const html = S.prepararSvg(`<div class="icone">${SIMPLES}</div>`);
  assert.ok(html.ok && html.texto === SIMPLES);
});

teste("prepararSvg: o título do desenho vira a descrição (sem marcação, com as entidades simples)", () => {
  const r = S.prepararSvg(`<svg ${NS} viewBox="0 0 1 1"><title>Fluxo de &amp; <b>aprovação</b></title></svg>`);
  assert.ok(r.ok);
  assert.equal(r.titulo, "Fluxo de & aprovação");
});

teste("prepararSvg: recusa o que não é um SVG inteiro", () => {
  for (const [entrada, trecho] of [
    ["", /Cole ou escreva/],
    ["   ", /Cole ou escreva/],
    ["<div>nada</div>", /Não achei um desenho/],
    [`<svg ${NS}><rect/>`, /cortado/],
    [`<svg ${NS} viewBox="0 0 1 1"`, /não fecha/],
    ['<svg xmlns="http://www.w3.org/1999/xhtml"><rect/></svg>', /outro formato/],
  ]) {
    const r = S.prepararSvg(entrada);
    assert.ok(!r.ok, JSON.stringify(entrada));
    assert.match(r.erro, trecho);
  }
});

teste("prepararSvg: <!ENTITY> é recusado (entidade que se expande sozinha vira gigabytes na leitura)", () => {
  const bomba = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]><svg ${NS}><text>&b;</text></svg>`;
  const r = S.prepararSvg(bomba);
  assert.ok(!r.ok);
  assert.match(r.erro, /ENTITY/);
  assert.ok(!S.prepararSvg(`<!DOCTYPE svg [ <!ENTITY x SYSTEM "file:///etc/passwd"> ]><svg ${NS}>&x;</svg>`).ok, "entidade externa");
});

teste("prepararSvg: não limpa o desenho (a defesa é a <img>), mas nada do que vem dele vira caminho ou nome", () => {
  const com = `<svg ${NS} viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><image href="https://exemplo.com/p.png"/></svg>`;
  const r = S.prepararSvg(com);
  assert.ok(r.ok, "o que o usuário guardou fica como guardou");
  assert.match(r.texto, /<script>/);
  assert.equal(S.nomeDoDesenho('../../<script>"x"', new Date(2026, 11, 2, 9, 5, 7)), "script-x.svg");
  assert.equal(S.nomeDoDesenho("", new Date(2026, 11, 2, 9, 5, 7)), "desenho-2026-12-02-090507.svg");
  assert.equal(S.nomeDoDesenho("Fluxo de aprovação", new Date()), "fluxo-de-aprovacao.svg");
  assert.ok(S.nomeDoDesenho("x".repeat(500), new Date()).length <= 64);
});

teste("prepararSvg: aspas com > dentro de um atributo não confundem o fim da tag", () => {
  const r = S.prepararSvg('<svg data-x="a>b" viewBox="0 0 4 2"><rect/></svg>');
  assert.ok(r.ok);
  assert.match(r.texto, /^<svg width="4" height="2" xmlns="http:\/\/www\.w3\.org\/2000\/svg" data-x="a>b" viewBox/);
});

teste("prepararSvg: teto de tamanho", () => {
  const grande = `<svg ${NS}>${" ".repeat(S.MAX_SVG)}</svg>`;
  assert.ok(!S.prepararSvg(grande).ok);
  assert.ok(!S.pareceSvg(grande));
});

teste("ehArquivoSvg: pelo tipo ou pela extensão (o Windows às vezes manda sem tipo)", () => {
  assert.ok(S.ehArquivoSvg({ type: "image/svg+xml", name: "x" }));
  assert.ok(S.ehArquivoSvg({ type: "", name: "Fluxo.SVG" }));
  assert.ok(!S.ehArquivoSvg({ type: "image/png", name: "print.png" }));
  assert.ok(!S.ehArquivoSvg({ type: "", name: "desenho.svgz" }));
});

teste("promptDesenhoSvg: pede só o código, sem nada de fora, e leva o pedido", () => {
  const p = S.promptDesenhoSvg("o fluxo de aprovação");
  assert.match(p, /o fluxo de aprovação/);
  assert.match(p, /```svg/);
  assert.match(p, /Nada de <script>, <foreignObject>/);
  assert.match(p, /português do Brasil/);
  assert.ok(!p.includes("—"), "sem travessão");
  assert.match(S.promptDesenhoSvg("  "), /descreva aqui/);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
