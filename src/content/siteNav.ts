export type SiteLink = {
  label: string;
  to: string;
  logoSrc?: string;
  logoAlt?: string;
  /** Evidenza nel menu (es. Attività). */
  accent?: boolean;
  children?: { label: string; to: string }[];
};

export const siteLinks: SiteLink[] = [
  { label: "Chi siamo", to: "/chi-siamo" },
  { label: "Le attività", to: "/academy", accent: true },
  { label: "Squadra di robotica", to: "/squadra-robotica" },
  { label: "Carta docente", to: "/carta-docente" },
  {
    label: "Progetti",
    to: "/progetti/scuole",
    children: [
      { label: "Scuole", to: "/progetti/scuole" },
      { label: "Comuni", to: "/progetti/comuni" },
      { label: "Viaggi di istruzione", to: "/progetti/gite" },
      { label: "Attività estive", to: "/progetti/attivita-estive" },
    ],
  },
  { label: "Contatti", to: "/contatti" },
  { label: "Newsletter", to: "/contatti#newsletter" },
];
