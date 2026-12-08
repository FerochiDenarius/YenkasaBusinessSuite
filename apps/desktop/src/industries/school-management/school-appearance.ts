import type { CompanyRegistration } from '@yenkasa/contracts';

export function applySchoolAppearance(company: CompanyRegistration) {
  const root = document.documentElement;
  root.dataset.theme = readPersonalTheme();
  applyWorkspaceColours(company);
  root.toggleAttribute('data-school-brand', Boolean(company.useBrandColours));
  const validColour = (value: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  const primary = validColour(company.brandColor, '#2168e9');
  const secondary = validColour(company.secondaryColor, '#f0eafa');
  const accent = validColour(company.accentColor, '#247a58');
  const rgb = [1, 3, 5].map(index => parseInt(primary.slice(index, index + 2), 16) / 255);
  const luminance = rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const lightness = luminance[0] * 0.2126 + luminance[1] * 0.7152 + luminance[2] * 0.0722;
  root.style.setProperty('--school-brand-primary', primary);
  root.style.setProperty('--school-brand-secondary', secondary);
  root.style.setProperty('--school-brand-accent', accent);
  root.style.setProperty('--school-brand-on-primary', lightness > 0.179 ? '#000000' : '#ffffff');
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

function applyWorkspaceColours(company: CompanyRegistration) {
  const root = document.documentElement;
  const palette = company.workspaceColours ?? {};
  const keys = ['button','menu','background','surface','heading','text','mutedText','card1','card2','card3','card4','card5'] as const;
  const valid = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  for (const key of keys) {
    const value = palette[key];
    const enabled = Boolean(company.useBrandColours && valid(value));
    root.toggleAttribute('data-workspace-' + key.toLowerCase(), enabled);
    const property = '--workspace-' + key.toLowerCase();
    if (enabled && valid(value)) {
      root.style.setProperty(property, value);
      if (key === 'button' || key === 'menu' || key.startsWith('card')) {
        const rgb = [1,3,5].map(i => parseInt(value.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
        root.style.setProperty(property+'-ink', .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2] > .179 ? '#000000' : '#ffffff');
      }
    } else {
      root.style.removeProperty(property);
      root.style.removeProperty(property+'-ink');
    }
  }
}
