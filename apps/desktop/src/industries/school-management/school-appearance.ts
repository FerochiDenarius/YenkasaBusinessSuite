import type { CompanyRegistration } from '@yenkasa/contracts';

export function applySchoolAppearance(company: CompanyRegistration) {
  const root = document.documentElement;
  root.dataset.theme =
    company.uiTheme === 'dark' ||
    (company.uiTheme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
      ? 'dark'
      : 'light';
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
