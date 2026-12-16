/* eslint-disable @next/next/no-img-element */
export const Iso = ({ classe = "iso", alt = "Lumia" }: { classe?: string; alt?: string }) => (
  <img src="/isotype.webp" alt={alt} className={classe} width={410} height={477} />
);
export const Logo = ({ classe = "logo" }: { classe?: string }) => (
  <img src="/logo-petit.webp" alt="Lumia, votre assistant de vie" className={classe} width={280} height={68} />
);
export const IconeMicro = ({ couleur = "#fff", taille = 22 }: { couleur?: string; taille?: number }) => (
  <svg width={taille * 0.78} height={taille} viewBox="0 0 14 18" fill="none" stroke={couleur} strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <rect x="4" y="1" width="6" height="10" rx="3" /><path d="M1 8a6 6 0 0 0 12 0M7 14v3" />
  </svg>
);
export const IconeClavier = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#65499b" strokeWidth="1.5" aria-hidden="true"><rect x="1" y="4" width="14" height="9" rx="2" /><path d="M4 7h1M7 7h1M10 7h2M4 10h8" /></svg>
);
/** La silhouette de Lumia dans une de ses poses (planche de marque) : l'équivalent de l'ours d'Alan. */
export const Pose = ({ n, classe = "pose" }: { n: 1 | 2 | 3 | 4 | 5; classe?: string }) => (
  <img src={`/poses/pose-${n}.webp`} alt="" className={classe} width={n === 4 ? 300 : 260} height={380} />
);
