import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  FileText,
  Palette,
  Plus,
  Printer,
  ReceiptText,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CompanyRegistration, WorkspaceColours, WorkspaceColourKey } from '@yenkasa/contracts';
import { CloudDatabaseSetupPage } from '../../renderer/CloudDatabaseSetupPage';
import {
  academicYearsApi,
  companyApi,
  schoolRecordsApi,
  schoolSetupApi,
  defaultSchoolReceiptTemplate,
  type SchoolReceiptTemplate,
  type SchoolRecord,
} from '../../renderer/api';
import { applySchoolAppearance, resolveWorkspacePalette, workspacePaletteReadable, readPersonalTheme } from './school-appearance';
import { hasSchoolPermission, useSchoolAuth } from './school-auth';
import { SchoolFeeStructureSettings } from './SchoolFeeStructureSettings';
import './school-settings.css';

type SettingsSection =
  | 'Fee Structure & Payment Types'
  | 'Receipt Template'
  | 'Prospectus Management'
  | 'Class Book Allocation'
  | 'Appearance & Themes'
  | 'Cloud & Sync';

type ProspectusItem = {
  label: string;
  quantity: number;
  description: string;
  sortOrder: number;
};

type ProspectusDraft = {
  title: string;
  educationalLevel: string;
  academicYear: string;
  description: string;
  admissionRequirements: string;
  applicationDeadline: string;
  items: ProspectusItem[];
};

type AllocationDraft = {
  className: string;
  subject: string;
  bookTitle: string;
  isbn: string;
  copies: string;
  notes: string;
};

type ThemeDraft = {
  workspaceColours: WorkspaceColours;
  brandColor: string;
  secondaryColor: string;
  accentColor: string;
  uiTheme: 'light' | 'dark' | 'system';
  uiFontScale: number;
  useBrandColours: boolean;
};

const sections: Array<{
  label: SettingsSection;
  icon: typeof Settings;
  description: string;
}> = [
  {
    label: 'Fee Structure & Payment Types',
    icon: ReceiptText,
    description: 'Configure class fees and assign student payment obligations',
  },
  {
    label: 'Receipt Template',
    icon: ReceiptText,
    description: 'School fee receipt design and print details',
  },
  {
    label: 'Prospectus Management',
    icon: FileText,
    description: 'Admissions information and school offerings',
  },
  {
    label: 'Class Book Allocation',
    icon: BookOpen,
    description: 'Track books assigned to classes and subjects',
  },
  {
    label: 'Appearance & Themes',
    icon: Palette,
    description: 'Workspace colours, theme and text scale',
  },
  {
    label: 'Cloud & Sync',
    icon: ShieldCheck,
    description: 'Secure central database configuration',
  },
];

const emptyProspectus: ProspectusDraft = {
  title: '',
  educationalLevel: '',
  academicYear: '',
  description: '',
  admissionRequirements: '',
  applicationDeadline: '',
  items: [],
};

const emptyAllocation: AllocationDraft = {
  className: '',
  subject: '',
  bookTitle: '',
  isbn: '',
  copies: '1',
  notes: '',
};

const defaultTheme: ThemeDraft = {
  workspaceColours: {},
  brandColor: '#7146d9',
  secondaryColor: '#f0eafa',
  accentColor: '#247a58',
  uiTheme: 'light',
  uiFontScale: 1,
  useBrandColours: true,
};

const educationalLevels = [
  'CRECHE',
  'NURSERY',
  'KINDERGARTEN',
  'PRIMARY',
  'JUNIOR_HIGH',
  'SENIOR_HIGH',
];

function recordName(record: SchoolRecord, key: string) {
  return String(record.data[key] ?? '');
}

function recordProspectusItems(record: SchoolRecord): ProspectusItem[] {
  const items = record.data.items;
  if (!Array.isArray(items)) return [];
  return items.filter(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' && item !== null,
  ).map((item, index) => ({
    label: typeof item.label === 'string' ? item.label : '',
    quantity: Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0
      ? Number(item.quantity)
      : 1,
    description: typeof item.description === 'string'
      ? item.description
      : typeof item.details === 'string'
        ? item.details
        : '',
    sortOrder: Number.isInteger(Number(item.sortOrder))
      ? Number(item.sortOrder)
      : index,
  })).sort((left, right) => left.sortOrder - right.sortOrder);
}

function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}

export function SchoolSettingsPage({
  onCloudSaved,
}: {
  onCloudSaved?: () => void;
}) {
  const { identity } = useSchoolAuth();
  const isOwner = identity?.kind === 'owner';
  const canViewProspectus = hasSchoolPermission(identity, 'admissions_view');
  const canCreateProspectus = hasSchoolPermission(identity, 'admissions_create');
  const canEditProspectus = hasSchoolPermission(identity, 'admissions_edit');
  const canArchiveProspectus = hasSchoolPermission(identity, 'admissions_delete');
  const visibleSections = isOwner
    ? sections
    : sections.filter((item) => item.label === 'Prospectus Management' && canViewProspectus);
  const [section, setSection] = useState<SettingsSection>(
    () => visibleSections[0]?.label ?? 'Receipt Template',
  );
  const [prospectusView, setProspectusView] = useState<'active' | 'archived'>('active');
  const [receipt, setReceipt] = useState(defaultSchoolReceiptTemplate);
  const [receiptRecord, setReceiptRecord] = useState<SchoolRecord | null>(null);
  const [prospectus, setProspectus] = useState<SchoolRecord[]>([]);
  const [allocations, setAllocations] = useState<SchoolRecord[]>([]);
  const [classes, setClasses] = useState<SchoolRecord[]>([]);
  const [subjects, setSubjects] = useState<SchoolRecord[]>([]);
  const [levels, setLevels] = useState<string[]>(educationalLevels);
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const [theme, setTheme] = useState(defaultTheme);
  const [company, setCompany] = useState<CompanyRegistration | null>(null);
  const [prospectusDraft, setProspectusDraft] = useState(emptyProspectus);
  const [allocationDraft, setAllocationDraft] = useState(emptyAllocation);
  const [editingProspectus, setEditingProspectus] =
    useState<SchoolRecord | null>(null);
  const [printingProspectusId, setPrintingProspectusId] = useState<
    string | null
  >(null);
  const [editingAllocation, setEditingAllocation] =
    useState<SchoolRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const prospectusRecords = await schoolRecordsApi.list(
        'prospectus',
        undefined,
        true,
      );
      setProspectus(prospectusRecords);
      if (!isOwner) return;
      const [
        settings,
        allocationRecords,
        classRecords,
        subjectRecords,
        setup,
        years,
        companyDetails,
      ] = await Promise.all([
        schoolRecordsApi.list('school-settings'),
        schoolRecordsApi.list('class-book-allocations'),
        schoolRecordsApi.list('classes'),
        schoolRecordsApi.list('subjects'),
        schoolSetupApi.get(),
        academicYearsApi.list(),
        companyApi.get(),
      ]);
      const savedReceipt =
        settings.find((record) => record.recordKey === 'RECEIPT_TEMPLATE') ??
        null;
      const savedTemplate = savedReceipt?.data.receiptTemplate;
      setReceipt({
        ...defaultSchoolReceiptTemplate,
        ...(savedTemplate && typeof savedTemplate === 'object'
          ? savedTemplate
          : {}),
      });
      setReceiptRecord(savedReceipt);
      setAllocations(allocationRecords);
      setClasses(classRecords);
      setSubjects(subjectRecords);
      setLevels(
        setup.profile?.schoolLevels.length
          ? setup.profile.schoolLevels
          : educationalLevels,
      );
      setAcademicYears(years.academicYears.map((year) => year.name));
      setCompany(companyDetails);
      if (companyDetails) {
        applySchoolAppearance(companyDetails);
        setTheme({
          workspaceColours: companyDetails.workspaceColours ?? {},
          brandColor: companyDetails.brandColor || defaultTheme.brandColor,
          secondaryColor:
            companyDetails.secondaryColor || defaultTheme.secondaryColor,
          accentColor: companyDetails.accentColor || defaultTheme.accentColor,
          uiTheme: companyDetails.uiTheme ?? defaultTheme.uiTheme,
          uiFontScale: companyDetails.uiFontScale ?? defaultTheme.uiFontScale,
          useBrandColours:
            companyDetails.useBrandColours ?? defaultTheme.useBrandColours,
        });
      }
    } catch (reason) {
      setError(errorText(reason, 'Unable to load school settings.'));
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleSectionKey = visibleSections.map((item) => item.label).join('|');
  const firstVisibleSection = visibleSections[0]?.label ?? 'Receipt Template';
  useEffect(() => {
    if (!visibleSectionKey.split('|').includes(section)) {
      setSection(firstVisibleSection);
    }
  }, [firstVisibleSection, section, visibleSectionKey]);

  useEffect(() => {
    if (!printingProspectusId) return;
    const clearPrintSelection = () => setPrintingProspectusId(null);
    window.addEventListener('afterprint', clearPrintSelection, { once: true });
    const timeout = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('afterprint', clearPrintSelection);
    };
  }, [printingProspectusId]);

  const saveReceipt = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        settingsType: 'RECEIPT_TEMPLATE',
        receiptTemplate: receipt,
      };
      const result = receiptRecord
        ? await schoolRecordsApi.update('school-settings', receiptRecord.id, {
            recordKey: receiptRecord.recordKey,
            data: payload,
          })
        : await schoolRecordsApi.create('school-settings', {
            recordKey: 'RECEIPT_TEMPLATE',
            data: payload,
          });
      setReceiptRecord(result.record);
      setMessage('Receipt template saved on this school workspace.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to save the receipt template.'));
    } finally {
      setSaving(false);
    }
  };

  const saveProspectus = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    const data = {
      ...prospectusDraft,
      title: prospectusDraft.title.trim(),
      description: prospectusDraft.description.trim(),
      admissionRequirements: prospectusDraft.admissionRequirements.trim(),
      items: prospectusDraft.items
        .map((item) => ({
          label: item.label.trim(),
          quantity: Math.max(1, Math.floor(item.quantity)),
          description: item.description.trim(),
          details: item.description.trim(),
          sortOrder: item.sortOrder,
        }))
        .map((item, sortOrder) => ({ ...item, sortOrder }))
        .filter((item) => item.label || item.description),
    };
    try {
      const result = editingProspectus
        ? await schoolRecordsApi.update('prospectus', editingProspectus.id, {
            recordKey: editingProspectus.recordKey,
            data,
            active: true,
          })
        : await schoolRecordsApi.create('prospectus', {
            recordKey: data.title,
            data,
          });
      setProspectus((current) =>
        editingProspectus
          ? current.map((record) =>
              record.id === result.record.id ? result.record : record,
            )
          : [result.record, ...current],
      );
      setProspectusDraft(emptyProspectus);
      setEditingProspectus(null);
      setMessage('Prospectus entry saved.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to save the prospectus entry.'));
    } finally {
      setSaving(false);
    }
  };

  const saveAllocation = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    const data = {
      ...allocationDraft,
      className: allocationDraft.className.trim(),
      subject: allocationDraft.subject.trim(),
      bookTitle: allocationDraft.bookTitle.trim(),
      isbn: allocationDraft.isbn.trim(),
      copies: Number(allocationDraft.copies),
      notes: allocationDraft.notes.trim(),
    };
    try {
      const result = editingAllocation
        ? await schoolRecordsApi.update(
            'class-book-allocations',
            editingAllocation.id,
            { recordKey: editingAllocation.recordKey, data },
          )
        : await schoolRecordsApi.create('class-book-allocations', {
            recordKey: `${data.className}:${data.subject}:${data.bookTitle}`,
            data,
          });
      setAllocations((current) =>
        editingAllocation
          ? current.map((record) =>
              record.id === result.record.id ? result.record : record,
            )
          : [result.record, ...current],
      );
      setAllocationDraft(emptyAllocation);
      setEditingAllocation(null);
      setMessage('Class book allocation saved.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to save the class book allocation.'));
    } finally {
      setSaving(false);
    }
  };

  const archiveRecord = async (
    resource: 'prospectus' | 'class-book-allocations',
    record: SchoolRecord,
  ) => {
    if (resource === 'prospectus' && !window.confirm(
      `Archive "${recordName(record, 'title')}"? It will remain available in Archived Prospectuses and can be restored.`,
    )) return;
    setError('');
    setMessage('');
    try {
      const result = await schoolRecordsApi.deactivate(resource, record.id);
      if (resource === 'prospectus') {
        setProspectus((current) =>
          current.map((entry) =>
            entry.id === result.record.id ? result.record : entry,
          ),
        );
      } else {
        setAllocations((current) =>
          current.filter((entry) => entry.id !== result.record.id),
        );
      }
      setMessage('Record archived; historical references are retained.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to archive this record.'));
    }
  };

  const restoreProspectus = async (record: SchoolRecord) => {
    setError('');
    setMessage('');
    try {
      const result = await schoolRecordsApi.update('prospectus', record.id, {
        recordKey: record.recordKey,
        data: record.data,
        active: true,
      });
      setProspectus((current) =>
        current.map((item) => item.id === result.record.id ? result.record : item),
      );
      setMessage('Prospectus restored without creating a duplicate.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to restore this prospectus.'));
    }
  };

  const moveProspectusItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= prospectusDraft.items.length) return;
    const items = [...prospectusDraft.items];
    [items[index], items[target]] = [items[target], items[index]];
    setProspectusDraft({
      ...prospectusDraft,
      items: items.map((item, sortOrder) => ({ ...item, sortOrder })),
    });
  };

  const saveTheme = async (event: FormEvent) => {
    event.preventDefault();
    if (!company) {
      setError('Company settings are not available to save. Reload and retry.');
      return;
    }
    if (!workspacePaletteReadable(theme.workspaceColours, 'light') || !workspacePaletteReadable(theme.workspaceColours, 'dark')) {
      setError('Choose readable text and background colours in both palettes (minimum contrast 4.5:1).');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await companyApi.save({
        ...company,
        ...theme,
        uiIconScale: company.uiIconScale ?? 1,
        uiControlScale: company.uiControlScale ?? 1,
      });
      setCompany(saved);
      applySchoolAppearance(saved);
      window.dispatchEvent(new Event('yenkasa-branding-changed'));
      setMessage('Appearance settings saved and applied to the workspace.');
    } catch (reason) {
      setError(errorText(reason, 'Unable to save appearance settings.'));
    } finally {
      setSaving(false);
    }
  };

  const activeSection =
    visibleSections.find((item) => item.label === section) ?? sections[0];
  const Icon = activeSection.icon;
  const classOptions = classes.map((record) => recordName(record, 'name'));
  const visibleProspectus = prospectus.filter((record) =>
    prospectusView === 'active' ? record.active !== false : record.active === false,
  );
  const subjectOptions = subjects.map((record) => ({
    name: recordName(record, 'name'),
    code: recordName(record, 'code'),
  }));

  return (
    <div className="school-settings-page">
      <header className="school-settings-heading">
        <div className="school-settings-heading-icon">
          <Settings size={25} />
        </div>
        <div>
          <h1>School Settings</h1>
          <p>
            Configure school documents, resources and workspace preferences.
          </p>
        </div>
      </header>
      <nav
        className="school-settings-nav"
        aria-label="School settings sections"
      >
        {visibleSections.map(({ label, icon: SectionIcon }) => (
          <button
            type="button"
            key={label}
            className={section === label ? 'active' : ''}
            aria-current={section === label ? 'page' : undefined}
            onClick={() => {
              setSection(label);
              setError('');
              setMessage('');
            }}
          >
            <SectionIcon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <section className="school-settings-section-heading">
        <span>
          <Icon size={20} />
        </span>
        <div>
          <h2>{activeSection.label}</h2>
          <p>{activeSection.description}</p>
        </div>
        {section !== 'Cloud & Sync' && (
          <button
            type="button"
            className="school-settings-refresh"
            onClick={() => void load()}
            disabled={loading}
          >
            Refresh
          </button>
        )}
      </section>
      {error && (
        <div className="school-settings-alert error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="school-settings-alert success" role="status">
          <Check size={16} />
          {message}
        </div>
      )}
      {section === 'Cloud & Sync' ? (
        <CloudDatabaseSetupPage onSaved={onCloudSaved} />
      ) : loading ? (
        <div className="school-settings-loading" role="status">
          Loading saved settings…
        </div>
      ) : section === 'Fee Structure & Payment Types' && isOwner ? (
        <SchoolFeeStructureSettings />
      ) : section === 'Receipt Template' ? (
        <div className="school-settings-grid">
          <form
            className="school-settings-card"
            onSubmit={(event) => void saveReceipt(event)}
          >
            <h3>Receipt layout</h3>
            <p>These preferences are used on school fee payment receipts.</p>
            <label className="school-settings-field">
              Accent colour
              <input
                type="color"
                value={receipt.accentColor}
                onChange={(event) =>
                  setReceipt({ ...receipt, accentColor: event.target.value })
                }
              />
            </label>
            <label className="school-settings-field">
              Footer message
              <input
                maxLength={300}
                value={receipt.footerMessage}
                onChange={(event) =>
                  setReceipt({ ...receipt, footerMessage: event.target.value })
                }
              />
            </label>
            <Toggle
              checked={receipt.showSchoolLogo}
              onChange={(checked) =>
                setReceipt({ ...receipt, showSchoolLogo: checked })
              }
              label="Show school logo"
            />
            <Toggle
              checked={receipt.showSchoolContact}
              onChange={(checked) =>
                setReceipt({ ...receipt, showSchoolContact: checked })
              }
              label="Show school contact details"
            />
            <Toggle
              checked={receipt.showSignatureLine}
              onChange={(checked) =>
                setReceipt({ ...receipt, showSignatureLine: checked })
              }
              label="Include cashier signature line"
            />
            <button
              type="submit"
              className="school-settings-primary"
              disabled={saving}
            >
              <Save size={16} />
              {saving ? 'Saving…' : 'Save receipt template'}
            </button>
          </form>
          <ReceiptPreview template={receipt} />
        </div>
      ) : section === 'Prospectus Management' ? (
        <div className="school-settings-grid">
          {(canCreateProspectus || (editingProspectus && canEditProspectus)) && <form
            className="school-settings-card"
            onSubmit={(event) => void saveProspectus(event)}
          >
            <h3>
              {editingProspectus
                ? 'Edit prospectus entry'
                : 'Add prospectus entry'}
            </h3>
            <p>
              Maintain the published admissions information for each programme
              or level.
            </p>
            <label className="school-settings-field">
              Programme or entry title
              <input
                required
                value={prospectusDraft.title}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    title: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              Educational level
              <select
                required
                value={prospectusDraft.educationalLevel}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    educationalLevel: event.target.value,
                  })
                }
              >
                <option value="">Select a level</option>
                {levels.map((level) => (
                  <option value={level} key={level}>
                    {level.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="school-settings-field">
              Academic year
              <select
                required
                value={prospectusDraft.academicYear}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    academicYear: event.target.value,
                  })
                }
              >
                <option value="">Select an academic year</option>
                {academicYears.map((year) => (
                  <option key={year}>{year}</option>
                ))}
              </select>
            </label>
            <label className="school-settings-field">
              Application deadline
              <input
                type="date"
                value={prospectusDraft.applicationDeadline}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    applicationDeadline: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              Programme description
              <textarea
                required
                rows={3}
                value={prospectusDraft.description}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    description: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              Admission requirements
              <textarea
                rows={3}
                value={prospectusDraft.admissionRequirements}
                onChange={(event) =>
                  setProspectusDraft({
                    ...prospectusDraft,
                    admissionRequirements: event.target.value,
                  })
                }
              />
            </label>
            <section className="school-prospectus-items">
              <div className="school-prospectus-items-heading">
                <div>
                  <h4>Additional prospectus items</h4>
                  <p>Add subjects, facilities, fees, or other details for families.</p>
                </div>
                <button
                  type="button"
                  className="school-settings-secondary"
                  disabled={
                    !(editingProspectus ? canEditProspectus : canCreateProspectus) ||
                    saving
                  }
                  onClick={() =>
                    setProspectusDraft({
                      ...prospectusDraft,
                      items: [
                        ...prospectusDraft.items,
                        {
                          label: '',
                          quantity: 1,
                          description: '',
                          sortOrder: prospectusDraft.items.length,
                        },
                      ],
                    })
                  }
                >
                  <Plus size={14} />
                  Add item
                </button>
              </div>
              {prospectusDraft.items.map((item, index) => (
                <div className="school-prospectus-item" key={index}>
                  <label className="school-settings-field">
                    Item name
                    <input
                      value={item.label}
                      placeholder="e.g. School facilities"
                      onChange={(event) =>
                        setProspectusDraft({
                          ...prospectusDraft,
                          items: prospectusDraft.items.map((current, itemIndex) =>
                            itemIndex === index
                              ? { ...current, label: event.target.value }
                              : current,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className="school-settings-field">
                    Quantity
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={item.quantity}
                      onChange={(event) =>
                        setProspectusDraft({
                          ...prospectusDraft,
                          items: prospectusDraft.items.map((current, itemIndex) =>
                            itemIndex === index
                              ? { ...current, quantity: Number(event.target.value) }
                              : current,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className="school-settings-field">
                    Description
                    <textarea
                      rows={2}
                      value={item.description}
                      placeholder="Describe this item for students and parents"
                      onChange={(event) =>
                        setProspectusDraft({
                          ...prospectusDraft,
                          items: prospectusDraft.items.map((current, itemIndex) =>
                            itemIndex === index
                              ? { ...current, description: event.target.value }
                              : current,
                          ),
                        })
                      }
                    />
                  </label>
                  <div className="school-prospectus-item-actions">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveProspectusItem(index, -1)}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      disabled={index === prospectusDraft.items.length - 1}
                      onClick={() => moveProspectusItem(index, 1)}
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      className="school-prospectus-remove-item"
                      aria-label={`Remove prospectus item ${index + 1}`}
                      onClick={() =>
                        setProspectusDraft({
                          ...prospectusDraft,
                          items: prospectusDraft.items
                            .filter((_, itemIndex) => itemIndex !== index)
                            .map((current, sortOrder) => ({
                              ...current,
                              sortOrder,
                            })),
                        })
                      }
                    >
                      <Trash2 size={15} />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </section>
            <FormActions
              saving={saving}
              editing={Boolean(editingProspectus)}
              disabled={
                editingProspectus ? !canEditProspectus : !canCreateProspectus
              }
              onCancel={() => {
                setProspectusDraft(emptyProspectus);
                setEditingProspectus(null);
              }}
            />
          </form>}
          <section className="school-settings-card">
            <h3>{prospectusView === 'active' ? 'Published prospectus entries' : 'Archived prospectuses'}</h3>
            <p>
              {visibleProspectus.length} {prospectusView === 'active' ? 'published' : 'archived'} programme
              {visibleProspectus.length === 1 ? '' : 's'}
            </p>
            <div className="school-prospectus-view-tabs" role="tablist" aria-label="Prospectus records">
              <button
                type="button"
                role="tab"
                aria-selected={prospectusView === 'active'}
                className={prospectusView === 'active' ? 'active' : ''}
                onClick={() => setProspectusView('active')}
              >
                Active
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={prospectusView === 'archived'}
                className={prospectusView === 'archived' ? 'active' : ''}
                onClick={() => setProspectusView('archived')}
              >
                Archived
              </button>
            </div>
            <div className="school-settings-record-list">
              {visibleProspectus.map((record) => (
                <article
                  key={record.id}
                  className={
                    printingProspectusId === record.id
                      ? 'school-prospectus-print-target'
                      : undefined
                  }
                >
                  <div>
                    <h2 className="school-prospectus-print-school">
                      {company?.tradingName ||
                        company?.registeredName ||
                        'School Prospectus'}
                    </h2>
                    <strong>{recordName(record, 'title')}</strong>
                    <small>
                      {recordName(record, 'educationalLevel').replaceAll(
                        '_',
                        ' ',
                      )}{' '}
                      · {recordName(record, 'academicYear')}
                    </small>
                    {recordName(record, 'applicationDeadline') && (
                      <small>
                        Application deadline:{' '}
                        {recordName(record, 'applicationDeadline')}
                      </small>
                    )}
                    <p>{recordName(record, 'description')}</p>
                    {recordName(record, 'admissionRequirements') && (
                      <div className="school-prospectus-print-requirements">
                        <strong>Admission requirements</strong>
                        <p>{recordName(record, 'admissionRequirements')}</p>
                      </div>
                    )}
                    {recordProspectusItems(record).map((item, index) => (
                      <div className="school-prospectus-print-item" key={index}>
                        <strong>{item.quantity} × {item.label}</strong>
                        <p>{item.description}</p>
                      </div>
                    ))}
                  </div>
                  <div className="school-settings-row-actions">
                    <button
                      type="button"
                      onClick={() => setPrintingProspectusId(record.id)}
                    >
                      <Printer size={14} />
                      Print
                    </button>
                    {prospectusView === 'active' && canEditProspectus && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProspectus(record);
                          setProspectusDraft({
                            title: recordName(record, 'title'),
                            educationalLevel: recordName(
                              record,
                              'educationalLevel',
                            ),
                            academicYear: recordName(record, 'academicYear'),
                            description: recordName(record, 'description'),
                            admissionRequirements: recordName(
                              record,
                              'admissionRequirements',
                            ),
                            applicationDeadline: recordName(
                              record,
                              'applicationDeadline',
                            ),
                            items: recordProspectusItems(record),
                          });
                        }}
                      >
                        Edit
                      </button>
                    )}
                    {prospectusView === 'active' && canArchiveProspectus && (
                      <button
                        type="button"
                        aria-label={`Archive ${recordName(record, 'title')}`}
                        onClick={() => void archiveRecord('prospectus', record)}
                      >
                        <Archive size={15} />
                      </button>
                    )}
                    {prospectusView === 'archived' && canEditProspectus && (
                      <button
                        type="button"
                        onClick={() => void restoreProspectus(record)}
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!visibleProspectus.length && (
                <div className="school-settings-empty">
                  {prospectusView === 'active'
                    ? 'No prospectus entries yet. Add the first programme using the form.'
                    : 'There are no archived prospectuses.'}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : section === 'Class Book Allocation' ? (
        <div className="school-settings-grid">
          <form
            className="school-settings-card"
            onSubmit={(event) => void saveAllocation(event)}
          >
            <h3>
              {editingAllocation ? 'Edit book allocation' : 'Allocate a book'}
            </h3>
            <p>
              Record the learning materials assigned to each class and subject.
            </p>
            <label className="school-settings-field">
              Class
              <select
                required
                value={allocationDraft.className}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    className: event.target.value,
                  })
                }
              >
                <option value="">Select a class</option>
                {classOptions.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="school-settings-field">
              Subject
              <select
                required
                value={allocationDraft.subject}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    subject: event.target.value,
                  })
                }
              >
                <option value="">Select a subject</option>
                {subjectOptions.map(({ name, code }) => (
                  <option key={code || name} value={name}>
                    {name || code}
                  </option>
                ))}
              </select>
            </label>
            <h3>
              {editingAllocation ? 'Edit book allocation' : 'Allocate a book'}
            </h3>
            <p>
              Record the learning materials assigned to each class and subject.
            </p>
            <label className="school-settings-field">
              Class
              <select
                required
                value={allocationDraft.className}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    className: event.target.value,
                  })
                }
              >
                <option value="">Select a class</option>
                {classOptions.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="school-settings-field">
              Subject
              <select
                required
                value={allocationDraft.subject}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    subject: event.target.value,
                  })
                }
              >
                <option value="">Select a subject</option>
                {subjectOptions.map(({ name, code }) => (
                  <option key={code || name} value={name}>
                    {name || code}
                  </option>
                ))}
              </select>
            </label>
            <label className="school-settings-field">
              Book title
              <input
                required
                value={allocationDraft.bookTitle}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    bookTitle: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              ISBN (optional)
              <input
                value={allocationDraft.isbn}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    isbn: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              Copies allocated
              <input
                required
                type="number"
                min="1"
                max="100000"
                step="1"
                value={allocationDraft.copies}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    copies: event.target.value,
                  })
                }
              />
            </label>
            <label className="school-settings-field">
              Notes
              <textarea
                rows={2}
                value={allocationDraft.notes}
                onChange={(event) =>
                  setAllocationDraft({
                    ...allocationDraft,
                    notes: event.target.value,
                  })
                }
              />
            </label>
            {(!classOptions.length || !subjectOptions.length) && (
              <div className="school-settings-hint">
                Add classes and subjects in School Setup before creating
                allocations.
              </div>
            )}
            <FormActions
              saving={saving}
              editing={Boolean(editingAllocation)}
              disabled={!classOptions.length || !subjectOptions.length}
              onCancel={() => {
                setAllocationDraft(emptyAllocation);
                setEditingAllocation(null);
              }}
            />
          </form>
          <section className="school-settings-card">
            <h3>Current allocations</h3>
            <p>
              {allocations.length} saved allocation
              {allocations.length === 1 ? '' : 's'}
            </p>
            <div className="school-settings-record-list">
              {allocations.map((record) => (
                <article key={record.id}>
                  <div>
                    <strong>{recordName(record, 'bookTitle')}</strong>
                    <small>
                      {recordName(record, 'className')} ·{' '}
                      {recordName(record, 'subject')} ·{' '}
                      {String(record.data.copies ?? 1)} copies
                    </small>
                    {recordName(record, 'isbn') && (
                      <small>ISBN {recordName(record, 'isbn')}</small>
                    )}
                  </div>
                  <div className="school-settings-row-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAllocation(record);
                        setAllocationDraft({
                          className: recordName(record, 'className'),
                          subject: recordName(record, 'subject'),
                          bookTitle: recordName(record, 'bookTitle'),
                          isbn: recordName(record, 'isbn'),
                          copies: String(record.data.copies ?? 1),
                          notes: recordName(record, 'notes'),
                        });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Archive ${recordName(record, 'bookTitle')} allocation`}
                      onClick={() =>
                        void archiveRecord('class-book-allocations', record)
                      }
                    >
                      <Archive size={15} />
                    </button>
                  </div>
                </article>
              ))}
              {!allocations.length && (
                <div className="school-settings-empty">
                  No allocations yet. Add books for your configured classes.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <form
          className="school-settings-card school-settings-theme-form"
          onSubmit={(event) => void saveTheme(event)}
        >
          <h3>Workspace appearance</h3>
          <p>
            Changes apply to the school workspace and are saved with the
            organization profile.
          </p>
          <label className="school-settings-field">
            Colour theme
            <select
              value={theme.uiTheme}
              onChange={(event) =>
                setTheme({
                  ...theme,
                  uiTheme: event.target.value as ThemeDraft['uiTheme'],
                })
              }
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">Follow device</option>
            </select>
          </label>
          <div className="school-settings-colour-grid">
            <label className="school-settings-field">
              Primary colour
              <input
                type="color"
                value={theme.brandColor}
                onChange={(event) =>
                  setTheme({ ...theme, brandColor: event.target.value })
                }
              />
            </label>
            <label className="school-settings-field">
              Secondary colour
              <input
                type="color"
                value={theme.secondaryColor}
                onChange={(event) =>
                  setTheme({ ...theme, secondaryColor: event.target.value })
                }
              />
            </label>
            <label className="school-settings-field">
              Accent colour
              <input
                type="color"
                value={theme.accentColor}
                onChange={(event) =>
                  setTheme({ ...theme, accentColor: event.target.value })
                }
              />
            </label>
          </div>
          <WorkspacePalette theme={theme} onChange={(workspaceColours) => setTheme((previous) => ({ ...previous, workspaceColours }))} />
          <label className="school-settings-field">
            Text size <span>{Math.round(theme.uiFontScale * 100)}%</span>
            <input
              type="range"
              min="0.85"
              max="1.2"
              step="0.05"
              value={theme.uiFontScale}
              onChange={(event) =>
                setTheme({ ...theme, uiFontScale: Number(event.target.value) })
              }
            />
          </label>
          <Toggle
            checked={theme.useBrandColours}
            onChange={(checked) =>
              setTheme({ ...theme, useBrandColours: checked })
            }
            label="Use organization brand colours"
          />
          <div
            className="school-settings-theme-preview"
            style={{ borderColor: theme.brandColor }}
          >
            <span style={{ backgroundColor: theme.brandColor }}>
              <Palette size={17} />
            </span>
            <div>
              <strong>School workspace preview</strong>
              <small>Primary navigation and highlighted controls</small>
            </div>
            <button type="button" style={{ backgroundColor: theme.brandColor }}>
              Preview
            </button>
          </div>
          <button
            type="submit"
            className="school-settings-primary"
            disabled={saving || !company}
          >
            <Save size={16} />
            {saving ? 'Saving…' : 'Save appearance'}
          </button>
        </form>
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className="school-settings-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function FormActions({
  saving,
  editing,
  disabled = false,
  onCancel,
}: {
  saving: boolean;
  editing: boolean;
  disabled?: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="school-settings-form-actions">
      <button
        type="submit"
        className="school-settings-primary"
        disabled={saving || disabled}
      >
        <Save size={16} />
        {saving ? 'Saving…' : editing ? 'Save changes' : 'Add record'}
      </button>
      {editing && (
        <button
          type="button"
          className="school-settings-secondary"
          onClick={onCancel}
        >
          Cancel edit
        </button>
      )}
    </div>
  );
}

function ReceiptPreview({ template }: { template: SchoolReceiptTemplate }) {
  return (
    <section className="school-settings-card school-receipt-preview">
      <h3>Live preview</h3>
      <p>
        Example only; actual payment details are populated when printing a
        receipt.
      </p>
      <article style={{ borderTopColor: template.accentColor }}>
        {template.showSchoolLogo && (
          <div className="school-receipt-preview-logo">S</div>
        )}
        <strong>Sample School</strong>
        {template.showSchoolContact && <small>Accra · 020 000 0000</small>}
        <hr />
        <b style={{ color: template.accentColor }}>OFFICIAL PAYMENT RECEIPT</b>
        <div className="school-receipt-preview-row">
          <span>Student</span>
          <strong>Sample Student</strong>
        </div>
        <div className="school-receipt-preview-row">
          <span>Amount received</span>
          <strong>GH₵ 250.00</strong>
        </div>
        {template.showSignatureLine && (
          <div className="school-receipt-signature">Cashier signature</div>
        )}
        <footer>{template.footerMessage || ' '}</footer>
      </article>
    </section>
  );
}

const paletteGroups: { title: string; fields: [WorkspaceColourKey, string, string, string][] }[] = [
  { title: 'Navigation & controls', fields: [
    ['button','Application buttons','#2563eb','#2563eb'],
    ['menu','Active menu','#2563eb','#2563eb'],
    ['sidebar','Sidebar background','#111c2e','#111c2e'],
    ['header','Top navigation background','#ffffff','#172235'],
  ] },
  { title: 'Surfaces & typography', fields: [
    ['background','Workspace background','#f1f5f9','#0f172a'],
    ['surface','Card and panel background','#ffffff','#1e293b'],
    ['heading','Headings','#0f172a','#f8fafc'],
    ['text','Normal text','#1e293b','#e2e8f0'],
    ['mutedText','Secondary text','#475569','#94a3b8'],
  ] },
  { title: 'Dashboard accents', fields: [
    ['card1','Students','#8b5cf6','#8b5cf6'],
    ['card2','Teachers and staff','#3b82f6','#3b82f6'],
    ['card3','Classes and subjects','#d97706','#f59e0b'],
    ['card4','Attendance','#059669','#10b981'],
    ['card5','School fees','#db2777','#ec4899'],
  ] },
];

function WorkspacePalette({theme,onChange}: {theme: ThemeDraft; onChange: (value: WorkspaceColours) => void}) {
  const [mode,setMode] = useState<'light' | 'dark'>(readPersonalTheme);
  const dark = mode === 'dark';
  const resolved = resolveWorkspacePalette(theme.workspaceColours,mode);
  const colours = Object.fromEntries(paletteGroups.flatMap(group => group.fields.map(([key,,light,night]) => [key, resolved[key] ?? (key === 'button' || key === 'menu' ? theme.brandColor : dark ? night : light)]))) as Record<WorkspaceColourKey,string>;
  const foreground = (hex: string) => {
    const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2] > .179 ? '#000000' : '#ffffff';
  };
  return <section className="workspace-palette">
    <h3>Advanced workspace colours</h3>
    <p>Choose individual colours or leave them at their theme defaults. Preview changes before saving.</p>
    <label>Palette to edit <select value={mode} onChange={event=>setMode(event.target.value as 'light' | 'dark')}><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label>Theme preset <select value="" onChange={event=>{
      const preset=workspacePresets[event.target.value];
      if (!preset) return;
      const next={...theme.workspaceColours};
      for(const group of paletteGroups) for(const [key,,light,night] of group.fields) next[`${mode}_${key}`]=preset[key] ?? (dark?night:light);
      onChange(next);
    }}><option value="">Choose a preset</option>{Object.keys(workspacePresets).map(name=><option key={name}>{name}</option>)}</select></label>
    {!workspacePaletteReadable(theme.workspaceColours,mode) && <p role="alert">Text contrast is too low. Adjust the background or text colours before saving.</p>}
    {paletteGroups.map(group => <fieldset key={group.title}><legend>{group.title}</legend><div className="workspace-palette-grid">
      {group.fields.map(([key,label]) => <label key={key} className="school-settings-field">{label}<span className="workspace-palette-picker"><input type="color" value={colours[key]} onChange={event => onChange({...theme.workspaceColours,[`${mode}_${key}`]:event.target.value})}/><code>{colours[key].toUpperCase()}</code></span></label>)}
    </div></fieldset>)}
    <div className="workspace-palette-preview" style={{background:colours.background,color:colours.text}}>
      <aside style={{background:colours.sidebar,color:foreground(colours.sidebar)}}><strong style={{color:foreground(colours.sidebar)}}>YKB</strong><span style={{background:colours.menu,color:foreground(colours.menu)}}>Dashboard</span><span>Students</span><span>School fees</span></aside>
      <div><h4 style={{color:colours.heading}}>School overview</h4><small style={{color:colours.mutedText}}>Workspace preview · Sample data</small><span className="workspace-palette-demo-button" style={{background:colours.button,color:foreground(colours.button)}}>Add student</span><div className="workspace-palette-cards">{(['card1','card2','card3','card4','card5'] as const).map((key,i)=><article key={key} style={{background:colours.surface,borderLeftColor:colours[key],color:colours.text}}><small>{['Students','Staff','Classes','Attendance','Fees'][i]}</small><strong style={{color:colours.heading}}>{['120','12','8','96%','GH₵ 2,500'][i]}</strong></article>)}</div></div>
    </div>
    <button type="button" className="school-settings-secondary" onClick={()=>onChange({})}>Reset advanced colours</button>
  </section>;
}

const workspacePresets: Record<string, WorkspaceColours> = {
  'Yenkasa Classic': {button:'#2168e9',menu:'#2168e9',card1:'#7146d9',card2:'#2563eb',card3:'#d97706',card4:'#059669',card5:'#db2777'},
  'Royal Purple': {button:'#7146d9',menu:'#6025d9',sidebar:'#24163f',card1:'#8b5cf6',card2:'#6366f1',card3:'#d97706',card4:'#0d9488',card5:'#db2777'},
  'Emerald Academy': {button:'#047857',menu:'#047857',sidebar:'#064e3b',card1:'#059669',card2:'#0284c7',card3:'#d97706',card4:'#0d9488',card5:'#be185d'},
  'Midnight Professional': {button:'#2563eb',menu:'#334155',sidebar:'#0f172a',card1:'#6366f1',card2:'#0284c7',card3:'#d97706',card4:'#059669',card5:'#db2777'},
  'African Heritage': {button:'#166534',menu:'#166534',sidebar:'#292524',card1:'#15803d',card2:'#2563eb',card3:'#d97706',card4:'#0d9488',card5:'#b91c1c'},
};
