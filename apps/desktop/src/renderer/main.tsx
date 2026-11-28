import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV) {
  void import('./Dashboard').then(({ Dashboard }) => root.render(<React.StrictMode><Dashboard /></React.StrictMode>));
} else {
  void import('./CoreLauncherApp').then(({ CoreLauncherApp }) => root.render(<React.StrictMode><CoreLauncherApp /></React.StrictMode>));
}
