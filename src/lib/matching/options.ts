import { SUGGESTED_SKILLS, domainsByArea } from "@/lib/matching/taxonomy";

/**
 * The slice of the taxonomy that forms need in the browser. Server components
 * build this and pass it down, so the full keyword lists never ship to clients.
 */
export interface DomainOption {
  slug: string;
  label: string;
  hint: string;
}

export interface DomainOptions {
  groups: { label: string; domains: DomainOption[] }[];
  suggestedSkills: Record<string, string[]>;
}

export function domainOptions(): DomainOptions {
  return {
    groups: domainsByArea().map(({ area, domains }) => ({
      label: area.label,
      domains: domains.map((d) => ({ slug: d.slug, label: d.label, hint: d.hint })),
    })),
    suggestedSkills: SUGGESTED_SKILLS,
  };
}
