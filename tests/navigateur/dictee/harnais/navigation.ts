/** Remplace next/navigation dans le harnais : l'adresse demandée est notée dans window.__pousse. */
export const useRouter = () => ({
  push: (u: string) => { (window as unknown as { __pousse?: string }).__pousse = u; },
  refresh: () => {},
});
