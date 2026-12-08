import type { CompanyRegistration } from '@yenkasa/contracts';

export function applySchoolAppearance(company: CompanyRegistration) {
  const root = document.documentElement;
  root.dataset.theme = readPersonalTheme();
  root.style.setProperty('--ui-font-scale', String(company.uiFontScale ?? 1));
  root.style.setProperty('--ui-icon-scale', String(company.uiIconScale ?? 1));
  root.style.setProperty(
    '--ui-control-scale',
    String(company.uiControlScale ?? 1),
  );
  root.style.setProperty(
    '--brand-primary',
    company.useBrandColours ? company.brandColor : '#0b9438',
  );
  root.style.setProperty(
    '--brand-primary-dark',
    company.useBrandColours ? company.brandColor : '#147536',
  );
  root.style.setProperty(
    '--brand-secondary',
    company.useBrandColours ? company.secondaryColor : '#f7b500',
  );
  root.style.setProperty(
    '--brand-accent',
    company.useBrandColours ? company.accentColor : '#d7263d',
  );
}

export function readPersonalTheme(): 'light' | 'dark' {
  try { return localStorage.getItem('yenkasa.school.personal-theme') === 'dark' ? 'dark' : 'light'; } catch { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
}
export function setPersonalTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('yenkasa.school.personal-theme', theme); } catch { /* Theme still applies for this session. */ }
}
