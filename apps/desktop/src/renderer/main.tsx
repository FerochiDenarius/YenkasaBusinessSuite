import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
if (new URLSearchParams(location.search).get('coreUpdate') === '1') {
  void import('./UpdateScreen').then(({ UpdateScreen }) => root.render(<UpdateScreen />));
} else if (new URLSearchParams(location.search).get('bundledSchool') === '1') {
  void import('../industries/school-management').then(({ SchoolManagementApp }) =>
    root.render(<React.StrictMode><SchoolManagementApp /></React.StrictMode>));
} else if (new URLSearchParams(location.search).get('bundledBuilders') === '1') {
  void import('../industries/builders-stock').then(({ BuildersStockApp }) =>
    root.render(<React.StrictMode><BuildersStockApp /></React.StrictMode>));
} else void import('./CoreLauncherApp').then(({ CoreLauncherApp }) => root.render(<React.StrictMode><CoreLauncherApp /></React.StrictMode>));
