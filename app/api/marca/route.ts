import { marcaDaPasta } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
export const dynamic = "force-dynamic";
// Só lê nome, tamanho e data dos arquivos de dados (nada do conteúdo): é o que a interface confere ao voltar o foco.
export const GET = () => tratar(async () => ({ marca: await marcaDaPasta() }));
