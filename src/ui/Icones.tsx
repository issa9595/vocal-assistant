/** Icônes dans le style de la silhouette Lumia : aplats nuit, violet, lavande, poudre (pas d'emoji). */
const S = ({ children }: { children: React.ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">{children}</svg>;
export const ICONES = {
  diner: <S><circle cx="12" cy="12" r="8" fill="#babaf4" /><circle cx="12" cy="12" r="4.6" fill="#fff" /><rect x="2" y="4" width="1.8" height="16" rx=".9" fill="#65499b" /><rect x="20.2" y="4" width="1.8" height="16" rx=".9" fill="#230e54" /></S>,
  gateau: <S><rect x="4" y="12" width="16" height="8" rx="2" fill="#babaf4" /><rect x="4" y="10" width="16" height="4" rx="2" fill="#f9dede" /><rect x="11.1" y="4.5" width="1.8" height="5.5" rx=".9" fill="#65499b" /><ellipse cx="12" cy="3.3" rx="1.3" ry="1.8" fill="#eab9b9" /></S>,
  avion: <S><path d="M3 13.2 21 6.5c.8-.3 1.4.6.8 1.2l-6.9 7.1-2.1 5.3c-.3.7-1.3.7-1.5 0l-1.2-3.9L4 15.2c-1-.3-1.1-1.6-1-2z" fill="#babaf4" /><path d="M10.1 16.2 21.6 7.4 13 17.5z" fill="#65499b" /></S>,
  carton: <S><path d="M3 8.5 12 4l9 4.5v9L12 22l-9-4.5z" fill="#babaf4" /><path d="M12 13v9l9-4.5v-9z" fill="#65499b" /><path d="m7.5 6.3 9 4.5" stroke="#f9dede" strokeWidth="2" /></S>,
  drapeau: <S><rect x="5" y="3" width="2" height="18" rx="1" fill="#230e54" /><path d="M7 4h11l-2.5 4L18 12H7z" fill="#eab9b9" /></S>,
  panier: <S><path d="M3.5 9h17l-2 10.2a2 2 0 0 1-2 1.8h-9a2 2 0 0 1-2-1.8z" fill="#babaf4" /><path d="M8 9 11 3.5M16 9l-3-5.5" stroke="#230e54" strokeWidth="1.8" strokeLinecap="round" /><rect x="7" y="12" width="1.8" height="5.5" rx=".9" fill="#65499b" /><rect x="11.1" y="12" width="1.8" height="5.5" rx=".9" fill="#65499b" /><rect x="15.2" y="12" width="1.8" height="5.5" rx=".9" fill="#65499b" /></S>,
  rdv: <S><rect x="3" y="5" width="18" height="16" rx="3" fill="#babaf4" /><rect x="3" y="5" width="18" height="5" rx="2.5" fill="#65499b" /><rect x="7" y="3" width="2" height="4" rx="1" fill="#230e54" /><rect x="15" y="3" width="2" height="4" rx="1" fill="#230e54" /><circle cx="15.5" cy="15.5" r="2.2" fill="#f9dede" /></S>,
};
export type NomIcone = keyof typeof ICONES;

const T = ({ children }: { children: React.ReactNode }) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
export const ONGLETS = {
  accueil: <T><path d="M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z" /></T>,
  journee: <T><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></T>,
  memoire: <T><path d="M6 4h10a2 2 0 0 1 2 2v14l-3.5-2.5L11 20l-3.5-2.5L4 20V6a2 2 0 0 1 2-2z" /><path d="M8 9h6M8 12.5h4" /></T>,
  compte: <T><circle cx="12" cy="9" r="4" /><path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" /></T>,
  budget: <T><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18M16 14.5h2" /></T>,
  mails: <T><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></T>,
  courses: <T><path d="M3 4h2.2l2.3 11h10.2l2-8H6.3" /><circle cx="9" cy="19.2" r="1.3" /><circle cx="16.5" cy="19.2" r="1.3" /></T>,
};
