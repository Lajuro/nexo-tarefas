import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// `elevado` e `elevado-alto` (app/globals.css) são sombras: entram no grupo de sombra, para um `shadow-none`
// ou `shadow-lg` que venha depois tirar a sombra do cartão, como tiraria um `shadow-xs`.
const mesclar = extendTailwindMerge({ extend: { classGroups: { shadow: ["elevado", "elevado-alto"] } } });

// Junta classes do Tailwind resolvendo conflitos (padrão do Shadcn).
export function cn(...inputs: ClassValue[]) {
  return mesclar(clsx(inputs));
}
