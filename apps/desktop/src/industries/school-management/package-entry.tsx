import { createRoot } from 'react-dom/client';
import { SchoolManagementApp } from './SchoolManagementApp';
import '../../renderer/styles.css';
import './admission-page.css';

function SchoolPackageRoot() {
  return <SchoolManagementApp />;
}

createRoot(document.getElementById('root')!).render(<SchoolPackageRoot />);
