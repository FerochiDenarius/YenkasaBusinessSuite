import { ClassicSupabaseConnectionPage } from './ClassicSupabaseConnectionPage';
import type { IndustryProfile, InstallationStatus } from './api';

// Every industry enters through the same verified connection form.
export function IndustryDatabaseConfigurationPage({
  industry,
  onContinue,
  onCloudSaved = () => undefined,
  onBack = () => undefined,
}: {
  industry: IndustryProfile;
  cloudConfigured: boolean;
  organizationConfigured?: boolean;
  installationStatus?: InstallationStatus | null;
  onContinue: () => void;
  onStaffLogin?: () => void;
  onCloudSaved?: () => void;
  onBack?: () => void;
}) {
  return <main className="industry-database-stage direct-supabase-stage">
    <ClassicSupabaseConnectionPage industry={industry} onBack={onBack} onSaved={() => {
      onCloudSaved();
      onContinue();
    }} />
  </main>;
}
