import type {
  AuthSession,
  Branch,
  CompanyRegistration,
  OwnerAccount,
  OwnerActivity,
  OwnerSecurity,
  OwnerSession,
  DocumentTemplateSettings,
  PaymentRecord,
  PurchaseRecord,
  ReceiptRecord,
  MaterialReleaseHistoryRecord,
  MaterialReleaseRecord,
  SaleRecord,
  SalesProduct,
  InventoryOverview,
  InventoryConfiguration,
  StockMovement,
  ProductionFormula,
  ProductionBatch,
  ProductionSummary,
  SchoolProfile,
  AcademicYear,
  SchoolSetupState,
  StaffAccount,
  SyncStatus,
} from '@yenkasa/contracts';
export interface DeviceRecord {
  id: string;
  branchId: string;
  branchName: string;
  deviceName: string;
  activationCode: string;
  deviceType: string;
  validity: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  installationId?: string;
  hostname?: string;
  operatingSystem?: string;
  operatingSystemVersion?: string;
  architecture?: string;
  networkInterface?: string;
  macAddress?: string;
  localIpAddress?: string;
  applicationVersion?: string;
  activatedByUserId?: string;
  registrationStatus?: string;
  registeredAt?: string;
  registrationError?: string;
}

export interface DeviceInformation {
  installation_id: string;
  hostname: string;
  operating_system: string;
  operating_system_version: string;
  architecture: string;
  network_interface: string;
  mac_address: string;
  local_ip_address: string;
  application_version: string;
}

export interface SchoolStaffSession {
  token: string;
  userId: string;
  companyId: number;
  branchId: string;
  username: string;
  fullName: string;
  role: string;
  permissions: string[];
  installationId: string;
  deviceActivationRequired: boolean;
  device?: DeviceRecord | null;
}
export type SchoolActivationSession = SchoolStaffSession | OwnerSession;

export interface SchoolUserAccount {
  id: string;
  branchId: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: string;
  staffId: string;
  staffRecordId: string;
  position: string;
  department: string;
  active: boolean;
  lastLogin: string;
  createdAt: string;
  permissions: string[];
}
export interface SchoolUserActivity {
  id: string;
  actorUserId: string;
  actorName: string;
  targetUserId: string;
  targetName: string;
  action: string;
  createdAt: string;
}
export interface SchoolPasswordRecoveryRequest {
  id: string;
  userId: string;
  fullName: string;
  username: string;
  role: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'INVALIDATED' | 'CONSUMED';
  requestedAt: string;
  expiresAt: string;
}
export interface AccountSecurityEventSummary {
  eventType: string;
  createdAt: string;
}
export type SchoolUserDraft = Omit<
  SchoolUserAccount,
  'id' | 'branchId' | 'lastLogin' | 'createdAt' | 'permissions' | 'staffId'
> & { staffId?: string; password: string };
export interface SchoolDeviceStatus {
  installationId: string;
  activated: boolean;
  registered: boolean;
  activationRequired: boolean;
  dashboardAllowed: boolean;
  revoked: boolean;
  authorizationReason: string;
  deviceInformation: DeviceInformation;
  device?: DeviceRecord | null;
}
export interface FeedbackReport {
  id: string;
  reference: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  submittedAt: string;
  updatedAt?: string;
  resolutionSummary?: string | null;
  fixedVersion?: string | null;
  workaround?: string | null;
  applicationVersion?: string | null;
  messages: Array<{
    id: string;
    author_type: string;
    author_name?: string;
    message: string;
    created_at: string;
  }>;
  attachments: Array<{
    id: string;
    fileName: string;
    contentType: string;
    fileSize: number;
    signedUrl?: string | null;
    createdAt: string;
  }>;
}

export const LOCAL_API_URL =
  window.desktopBridge?.apiBaseUrl ??
  import.meta.env.VITE_LOCAL_API_URL ??
  'http://127.0.0.1:8765';

export const defaultDocumentTemplates: DocumentTemplateSettings = {
  selectedDocument: 'Invoice Template',
  layoutStyle: 'Classic',
  pageSize: 'A4',
  showCompanyLogo: true,
  showCompanyDetails: true,
  showBranchInformation: true,
  showFooterMessage: false,
  footerMessage: '',
  templateId: 'invoice-classic-default',
  templateName: 'Classic Invoice',
  version: 1,
  content: {
    companyName: '',
    branchName: '',
    companyPhone: '',
    companyEmail: '',
    invoiceNumber: '',
    date: '',
    dueDate: '',
    billToName: '',
    billToAddress: '',
    billToPhone: '',
    paymentTerms: '',
    notes: '',
    items: [],
    discountPercent: '0',
    vatPercent: '0',
    amountPaid: '0',
  },
  styles: {
    headingFontFamily: 'Arial',
    headingFontSize: '20',
    headingColor: '#123B70',
    headingBold: true,
    logoWidth: '150',
    logoHeight: '80',
    logoOffsetX: '0',
    logoOffsetY: '0',
  },
};

function ownerHeaders(): HeadersInit {
  const token = sessionStorage.getItem('yenkasa-owner-session');
  return token ? { 'X-Owner-Session': token } : { 'X-Role': 'HQ_ADMIN' };
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${LOCAL_API_URL}${path}`, {
    ...init,
    signal: init?.signal ?? ((init?.method ?? 'GET').toUpperCase() === 'GET' ? AbortSignal.timeout(20000) : undefined),
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => undefined);
    const detail = Array.isArray(body?.detail)
      ? body.detail
          .map((item: { msg?: string }) => item.msg)
          .filter(Boolean)
          .join('; ')
      : body?.detail;
    const fieldErrors = Array.isArray(body?.error?.fields)
      ? body.error.fields
          .map((item: { loc?: unknown[]; msg?: string }) => {
            const field = Array.isArray(item.loc)
              ? item.loc.filter((part) => part !== 'body').join('.')
              : '';
            return [field, item.msg].filter(Boolean).join(': ');
          })
          .filter(Boolean)
          .join('; ')
      : '';
    throw new ApiRequestError(
      fieldErrors ||
        body?.error?.message ||
        (typeof detail === 'string' ? detail : undefined) ||
        `Local API request failed (${response.status})`,
      response.status,
    );
  }
  return response.json() as Promise<T>;
}

export const companyApi = {
  get: () => request<CompanyRegistration | null>('/api/company'),
  save: (company: CompanyRegistration) =>
    request<CompanyRegistration>('/api/company', {
      method: 'PUT',
      headers: ownerHeaders(),
      body: JSON.stringify(company),
    }),
};

export type IndustryProfile =
  'BUILDERS_STOCK_MANAGEMENT' | 'BLOCK_FACTORY_MANUFACTURING' | 'SCHOOL_MANAGEMENT' | 'BEVERAGE_WATER_MANUFACTURING';
export type IndustrySelection = {
  industryProfile: IndustryProfile | '';
  organizationConfigured: boolean;
};
export const industryApi = {
  selection: () => request<IndustrySelection>('/api/industry/selection'),
  select: (industryProfile: IndustryProfile) =>
    request<IndustrySelection>('/api/industry/selection', {
      method: 'PUT',
      headers: ownerHeaders(),
      body: JSON.stringify({ industryProfile }),
    }),
};

export type InstallationStatus = {
  state:
    | 'DATABASE_NOT_CONFIGURED'
    | 'CLOUD_CONNECTED_SCHEMA_PENDING'
    | 'COMPANY_NOT_REGISTERED'
    | 'COMPANY_REGISTERED'
    | 'CLOUD_UNAVAILABLE';
  databaseConfigured: boolean;
  cloudConnected: boolean;
  companyFound: boolean;
  schemaReady?: boolean;
  companyId?: string;
  registeredName?: string;
  tradingName?: string;
};

export const installationApi = {
  status: () => request<InstallationStatus>('/api/installation/status'),
};

function schoolUserHeaders(session: SchoolStaffSession): HeadersInit {
  return { 'X-School-User-Session': session.token };
}
function schoolActivationHeaders(
  session: SchoolActivationSession,
): HeadersInit {
  return 'userId' in session
    ? schoolUserHeaders(session)
    : { 'X-Owner-Session': session.token };
}
function storedSchoolUserHeaders(): HeadersInit | undefined {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem('yenkasa-school-session') || 'null',
    ) as SchoolStaffSession | null;
    return stored?.token ? schoolUserHeaders(stored) : undefined;
  } catch {
    return undefined;
  }
}
function schoolAccountHeaders(): HeadersInit {
  if (sessionStorage.getItem('yenkasa-owner-session')) return ownerHeaders();
  return storedSchoolUserHeaders() ?? ownerHeaders();
}
export const schoolAuthApi = {
  login: (username: string, password: string) =>
    request<SchoolStaffSession>('/api/school/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  restore: (session: SchoolStaffSession) =>
    request<SchoolStaffSession>('/api/school/auth/session', {
      headers: schoolUserHeaders(session),
    }),
  logout: (session: SchoolStaffSession) =>
    request<{ ok: boolean }>('/api/school/auth/logout', {
      method: 'POST',
      headers: schoolUserHeaders(session),
    }),
  requestPasswordRecovery: (identifier: string) =>
    request<{ message: string }>('/api/school/auth/password-recovery/request', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),
  resetPasswordWithRecoveryCode: (code: string, password: string) =>
    request<{ message: string }>('/api/school/auth/password-recovery/reset', {
      method: 'POST',
      body: JSON.stringify({ code, password }),
    }),
  activationStatus: (session: SchoolActivationSession) =>
    request<SchoolDeviceStatus>('/api/school/device-activation/status', {
      headers: schoolActivationHeaders(session),
    }),
  activate: (
    session: SchoolActivationSession,
    deviceRole = 'School Workstation',
    enrollmentToken = '',
  ) =>
    request<{
      device: DeviceRecord;
      localActivationSaved: boolean;
      remoteRegistrationConfirmed: boolean;
      dashboardAllowed: boolean;
      message: string;
    }>('/api/school/device-activation', {
      method: 'POST',
      headers: schoolActivationHeaders(session),
      body: JSON.stringify({ deviceRole, enrollmentToken }),
    }),
  devices: (session: SchoolActivationSession) =>
    request<DeviceRecord[]>('/api/school/devices', {
      headers: schoolActivationHeaders(session),
    }),
  revokeDevice: (session: SchoolActivationSession, id: string) =>
    request<DeviceRecord>(`/api/school/devices/${id}/revoke`, {
      method: 'PATCH',
      headers: schoolActivationHeaders(session),
    }),
};
export const schoolUsersApi = {
  list: () =>
    request<SchoolUserAccount[]>('/api/school/users', {
      headers: schoolAccountHeaders(),
    }),
  get: (id: string) =>
    request<SchoolUserAccount>(`/api/school/users/${encodeURIComponent(id)}`, {
      headers: schoolAccountHeaders(),
    }),
  create: (payload: SchoolUserDraft) =>
    request<SchoolUserAccount>('/api/school/users', {
      method: 'POST',
      headers: schoolAccountHeaders(),
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Partial<Omit<SchoolUserDraft, 'password'>>) =>
    request<SchoolUserAccount>(`/api/school/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: schoolAccountHeaders(),
      body: JSON.stringify(payload),
    }),
  activity: () =>
    request<SchoolUserActivity[]>('/api/school/users/activity', {
      headers: schoolAccountHeaders(),
    }),
  recoveryRequests: () =>
    request<SchoolPasswordRecoveryRequest[]>(
      '/api/school/users/recovery-requests',
      { headers: schoolAccountHeaders() },
    ),
  approveRecoveryRequest: (id: string) =>
    request<{ requestId: string; recoveryCode: string; expiresAt: string }>(
      `/api/school/users/recovery-requests/${encodeURIComponent(id)}/approve`,
      { method: 'POST', headers: schoolAccountHeaders() },
    ),
  rejectRecoveryRequest: (id: string) =>
    request<{ requestId: string; status: string }>(
      `/api/school/users/recovery-requests/${encodeURIComponent(id)}/reject`,
      { method: 'POST', headers: schoolAccountHeaders() },
    ),
  resetPassword: (id: string, password: string) =>
    request<SchoolUserAccount>(
      `/api/school/users/${encodeURIComponent(id)}/reset-password`,
      {
        method: 'POST',
        headers: schoolAccountHeaders(),
        body: JSON.stringify({ password }),
      },
    ),
};
export const schoolRolesApi = {
  list: () =>
    request<RoleDefinition[]>('/api/school/roles', {
      headers: schoolAccountHeaders(),
    }),
  updatePermissions: (roleId: string, permissions: string[]) =>
    request<RoleDefinition>(
      `/api/school/roles/${encodeURIComponent(roleId)}/permissions`,
      {
        method: 'PUT',
        headers: schoolAccountHeaders(),
        body: JSON.stringify({ permissions }),
      },
    ),
};
export const ownerApi = {
  get: () =>
    request<OwnerAccount | null>('/api/owner', { headers: ownerHeaders() }),
  save: (owner: OwnerAccount) =>
    request<OwnerAccount>('/api/owner', {
      method: 'PUT',
      headers: ownerHeaders(),
      body: JSON.stringify(owner),
    }),
  status: () =>
    request<{ ownerExists: boolean; passwordSet: boolean }>(
      '/api/owner/status',
    ),
  login: (username: string, password: string) =>
    request<OwnerSession>('/api/owner/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  restore: (session: OwnerSession) =>
    request<OwnerSession>('/api/owner/auth/session', {
      headers: { 'X-Owner-Session': session.token },
    }),
  logout: (token?: string) =>
    request<{ ok: boolean }>('/api/owner/logout', {
      method: 'POST',
      headers: token ? { 'X-Owner-Session': token } : ownerHeaders(),
    }),
  getSecurity: () =>
    request<OwnerSecurity & { ownerSession?: OwnerSession }>(
      '/api/owner/security',
      {
        headers: ownerHeaders(),
      },
    ),
  saveSecurity: (security: {
    username: string;
    email: string;
    password?: string;
    twoFactorEnabled: boolean;
    emailNotifications: boolean;
    smsNotifications: boolean;
    recoveryPhone: string;
    recoveryEmail: string;
  }) =>
    request<
      OwnerSecurity & {
        ownerSession?: OwnerSession;
        recoveryCodes?: string[];
      }
    >(
      '/api/owner/security',
      {
        method: 'PUT',
        headers: ownerHeaders(),
        body: JSON.stringify(security),
      },
    ),
  recoveryCodeStatus: () =>
    request<{ remainingCount: number; lastGeneratedAt: string }>(
      '/api/owner/security/recovery-codes',
      { headers: ownerHeaders() },
    ),
  generateRecoveryCodes: (revokeExisting = false) =>
    request<{ codes: string[]; remainingCount: number; generatedAt: string }>(
      '/api/owner/security/recovery-codes',
      {
        method: 'POST',
        headers: ownerHeaders(),
        body: JSON.stringify({ revokeExisting }),
      },
    ),
  recoveryEvents: () =>
    request<AccountSecurityEventSummary[]>(
      '/api/owner/security/recovery-events',
      { headers: ownerHeaders() },
    ),
  recoverPassword: (code: string, password: string) =>
    request<{ message: string }>('/api/owner/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ code, password }),
    }),
  activity: () =>
    request<OwnerActivity[]>('/api/owner/activity', {
      headers: ownerHeaders(),
    }),
};

export const branchApi = {
  list: () => request<Branch[]>('/api/branches', { headers: ownerHeaders() }),
  activatedList: () => request<Branch[]>('/api/activated-branches'),
  create: (branch: Record<string, unknown>) =>
    request<Branch>('/api/branches', {
      method: 'POST',
      headers: ownerHeaders(),
      body: JSON.stringify(branch),
    }),
  update: (id: string, branch: Record<string, unknown>) =>
    request<Branch>(`/api/branches/${id}`, {
      method: 'PATCH',
      headers: ownerHeaders(),
      body: JSON.stringify(branch),
    }),
  remove: (id: string) =>
    request<{ ok: boolean; id: string }>(`/api/branches/${id}`, {
      method: 'DELETE',
      headers: ownerHeaders(),
    }),
};

export const deviceApi = {
  information: () =>
    request<DeviceInformation>('/api/device-information', {
      headers: ownerHeaders(),
    }),
  list: () =>
    request<DeviceRecord[]>('/api/devices', {
      headers: ownerHeaders(),
    }),
  create: (payload: {
    branchId: string;
    deviceRole: string;
    validity: string;
  }) =>
    request<DeviceRecord>('/api/devices', {
      method: 'POST',
      headers: ownerHeaders(),
      body: JSON.stringify(payload),
    }),
  update: (id: string, active: boolean) =>
    request<DeviceRecord>(`/api/devices/${id}`, {
      method: 'PATCH',
      headers: ownerHeaders(),
      body: JSON.stringify({ active }),
    }),
};

export const feedbackApi = {
  list: (session: AuthSession) =>
    request<{ reports: FeedbackReport[]; stale?: boolean; message?: string }>(
      '/api/feedback',
      {
        headers: {
          'X-User-Id': session.userId,
          'X-Branch-Id': session.branchId,
        },
      },
    ),
  reply: (
    payload: { branchId: string; reportId: string; message: string },
    session: AuthSession,
  ) =>
    request<{ queued: boolean; sent: boolean; message: string }>(
      '/api/feedback/reply',
      {
        method: 'POST',
        headers: {
          'X-User-Id': session.userId,
          'X-Branch-Id': session.branchId,
        },
        body: JSON.stringify(payload),
      },
    ),
  submit: (
    payload: {
      branchId: string;
      category: string;
      subject: string;
      description: string;
      severity: string;
      module: string;
      attachmentName?: string;
      attachmentType?: string;
      attachmentData?: string;
    },
    session: AuthSession,
  ) =>
    request<{
      queued: boolean;
      sent: boolean;
      eventId: string;
      message: string;
    }>('/api/feedback', {
      method: 'POST',
      headers: { 'X-User-Id': session.userId, 'X-Branch-Id': session.branchId },
      body: JSON.stringify(payload),
    }),
};

export type SchoolFeedbackStatus = {
  configured: boolean;
  enrolled: boolean;
  pendingCount: number;
  state: 'CONNECTED' | 'NOT_ENROLLED' | 'NOT_CONFIGURED';
  reportInformation?: {
    organizationId: string;
    organizationName: string;
    industry: string;
    installationId: string;
    deviceName: string;
    operatingSystem: string;
    applicationVersion: string;
    userId: string;
    userName: string;
    userRole: string;
    branchId?: string | null;
  };
};

export const schoolFeedbackApi = {
  status: () =>
    request<SchoolFeedbackStatus>('/api/school/feedback/status', {
      headers: schoolAccountHeaders(),
    }),
  list: () =>
    request<{
      reports: FeedbackReport[];
      stale?: boolean;
      pendingCount: number;
      message?: string;
    }>('/api/school/feedback', { headers: schoolAccountHeaders() }),
  submit: (payload: {
    category: string;
    subject: string;
    description: string;
    severity: string;
    module: string;
    attachmentName?: string;
    attachmentType?: string;
    attachmentData?: string;
  }) =>
    request<{
      queued: boolean;
      sent: boolean;
      deliveryStatus: string;
      pendingCount: number;
      eventId: string;
      message: string;
    }>('/api/school/feedback', {
      method: 'POST',
      headers: schoolAccountHeaders(),
      body: JSON.stringify(payload),
    }),
  reply: (reportId: string, message: string) =>
    request<{
      queued: boolean;
      sent: boolean;
      deliveryStatus: string;
      pendingCount: number;
      eventId: string;
      message: string;
    }>('/api/school/feedback/reply', {
      method: 'POST',
      headers: schoolAccountHeaders(),
      body: JSON.stringify({ reportId, message }),
    }),
  reportDiagnostic: (payload: {
    title: string;
    message: string;
    severity: string;
    component: string;
  }) =>
    request<{
      queued: boolean;
      sent: boolean;
      deliveryStatus: string;
      eventId: string;
    }>('/api/school/diagnostics/report', {
      method: 'POST',
      headers: schoolAccountHeaders(),
      body: JSON.stringify(payload),
    }),
};

function schoolSetupHeaders(session?: AuthSession): HeadersInit {
  if (session) {
    return { 'X-User-Id': session.userId, 'X-Branch-Id': session.branchId };
  }
  if (sessionStorage.getItem('yenkasa-owner-session')) return ownerHeaders();
  return storedSchoolUserHeaders() ?? ownerHeaders();
}

export const schoolSetupApi = {
  status: () =>
    request<{
      schoolConfigured: boolean;
      setupComplete: boolean;
      ownerRequired: boolean;
    }>('/api/school/setup/status'),
  get: (session?: AuthSession) =>
    request<SchoolSetupState>('/api/school/setup', {
      headers: schoolSetupHeaders(session),
    }),
  saveProfile: (
    payload: Omit<
      SchoolProfile,
      'id' | 'companyId' | 'setupStatus' | 'createdAt' | 'updatedAt'
    >,
    session?: AuthSession,
  ) =>
    request<SchoolSetupState & { profile: SchoolProfile }>(
      '/api/school/profile',
      {
        method: 'PUT',
        headers: schoolSetupHeaders(session),
        body: JSON.stringify(payload),
      },
    ),
  complete: (session?: AuthSession) =>
    request<{
      completed: boolean;
      profile: SchoolProfile;
      progress: SchoolSetupState['progress'];
    }>('/api/school/setup/complete', {
      method: 'POST',
      headers: schoolSetupHeaders(session),
      body: JSON.stringify({}),
    }),
};

export type SchoolReportContext = {
  profile: Pick<SchoolProfile, 'schoolName' | 'logoRef' | 'address' | 'telephone' | 'email'> | null;
  academicYears: AcademicYear[];
};

export const schoolReportApi = {
  context: (academicReport?: 'exams' | 'terminal') => request<SchoolReportContext>(
    '/api/school/report-context' + (academicReport ? '?academic_report=' + academicReport : ''), { headers: schoolSetupHeaders() }),
  academicRecords: async (resource: string, report: 'exams' | 'terminal') =>
    (await request<{ records: SchoolRecord[] }>(
      `/api/school/records/${encodeURIComponent(resource)}?academic_report=${report}`,
      { headers: schoolSetupHeaders() },
    )).records,
  financial: (filters: Record<string, string>) => request<SchoolFinancialReport>(
    `/api/school/fees/report?${new URLSearchParams(filters)}`,
    { headers: schoolAccountHeaders() },
  ),
};

export type SchoolFinancialReport = {
  academicYear: string; term: string;
  assignedPesewas: number; collectedPesewas: number; outstandingPesewas: number; previousArrearsPesewas: number;
  students: Array<{ id: string; studentNumber: string; studentName: string; className: string; stream: string; assignedPesewas: number; collectedPesewas: number; outstandingPesewas: number; previousArrearsPesewas: number }>;
  fees: Array<{ id: string; studentId: string; studentNumber: string; studentName: string; className: string; stream: string; description: string; billedPesewas: number; paidPesewas: number; balancePesewas: number }>;
  payments: SchoolPayment[];
  reversals: Array<{ paymentId: string; reason: string; reversedByName: string; createdAt: string }>;
};

export type SchoolRecord = {
  id: string;
  resource: string;
  recordKey: string;
  data: Record<string, unknown>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};
export type SchoolReceiptTemplate = {
  accentColor: string;
  footerMessage: string;
  showSchoolLogo: boolean;
  showSchoolContact: boolean;
  showStudentInfo: boolean;
  showSignatureLine: boolean;
  logoSize: number;
  headerAlignment: 'left' | 'center';
  title: string;
  fontSize: number;
  paperSize: 'A4' | 'A5' | '80 mm' | '58 mm';
  marginMm: number;
  spacingMm: number;
};
export const defaultSchoolReceiptTemplate: SchoolReceiptTemplate = {
  accentColor: '#7146d9',
  footerMessage: 'Thank you for your payment.',
  showSchoolLogo: true,
  showSchoolContact: true,
  showStudentInfo: true,
  showSignatureLine: false,
  logoSize: 64,
  headerAlignment: 'center',
  title: 'OFFICIAL PAYMENT RECEIPT',
  fontSize: 12,
  paperSize: 'A5',
  marginMm: 8,
  spacingMm: 3,
};
export type SchoolDashboardDay = {
  date: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  recorded: number;
  unrecorded: number;
  hasRecords: boolean;
  attendanceRatePercent: number | null;
  totalStudents?: number;
};
export type SchoolDashboardSummary = {
  school: { name: string; logoRef: string };
  academicPeriod: { academicYear: string; term: string } | null;
  generatedAt: string;
  studentCount?: number;
  enrolmentByLevel?: Array<{ level: string; count: number }>;
  staffCount?: number;
  classCount?: number;
  subjectCount?: number;
  attendance?: {
    today: SchoolDashboardDay;
    weekly: SchoolDashboardDay[];
  };
  financial?: {
    available: boolean;
    academicYear: string;
    term: string;
    assignedPesewas?: number;
    collectedPesewas?: number;
    outstandingPesewas?: number;
  };
  recentActivities: Array<{
    id: string;
    title: string;
    createdAt: string;
  }>;
  upcomingEvents: Array<{
    id: string;
    title: string;
    date: string;
    className: string;
    subject: string;
  }>;
};
export const schoolDashboardApi = {
  get: () =>
    request<SchoolDashboardSummary>('/api/school/dashboard', {
      headers: schoolSetupHeaders(),
    }),
};
export type SchoolRecordDraft = {
  recordKey?: string;
  data: Record<string, unknown>;
  active?: boolean;
};
export const schoolRecordsApi = {
  attendanceRoster: () => request<{classes: SchoolRecord[]; students: SchoolRecord[]}>('/api/school/attendance-roster', {headers: schoolSetupHeaders()}),
  examinationOptions: () => request<{ options: Record<string, string[]>; academicYears: AcademicYear[] }>('/api/school/examination-options', { headers: schoolSetupHeaders() }),
  list: async (
    resource: string,
    session?: AuthSession,
    includeInactive = false,
  ) =>
    (
      await request<{ records: SchoolRecord[] }>(
        `/api/school/records/${encodeURIComponent(resource)}${includeInactive ? '?include_inactive=true' : ''}`,
        { headers: schoolSetupHeaders(session) },
      )
    ).records,
  create: (
    resource: string,
    payload: SchoolRecordDraft,
    session?: AuthSession,
  ) =>
    request<{ record: SchoolRecord }>(
      `/api/school/records/${encodeURIComponent(resource)}`,
      {
        method: 'POST',
        headers: schoolSetupHeaders(session),
        body: JSON.stringify(payload),
      },
    ),
  update: (
    resource: string,
    id: string,
    payload: SchoolRecordDraft,
    session?: AuthSession,
  ) =>
    request<{ record: SchoolRecord }>(
      `/api/school/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: schoolSetupHeaders(session),
        body: JSON.stringify(payload),
      },
    ),
  deactivate: (resource: string, id: string, session?: AuthSession) =>
    request<{ record: SchoolRecord }>(
      `/api/school/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`,
      { method: 'DELETE', headers: schoolSetupHeaders(session) },
    ),
};

export type SchoolPaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer';

export type SchoolFeeItem = {
    id: string;
    description: string;
    billedPesewas: number;
    paidPesewas: number;
    balancePesewas: number;
    dueDate: string;
};

export type SchoolFeeStatement = {
    studentId: string;
    academicYearId: string;
    termId: string;
    totalBilledPesewas: number;
    totalPaidPesewas: number;
    outstandingPesewas: number;
    fees: SchoolFeeItem[];
    arrears?: Array<{ academicYearId: string; academicYear: string; termId: string; term: string; outstandingPesewas: number }>;
};

export type SchoolFeeStudent = {
    id: string;
    studentNumber: string;
    fullName: string;
    className: string;
    stream?: string;
    status: string;
    photoRef: string;
    photoDataUrl: string;
};

export type SchoolPaymentDraft = {
    student_id: string;
    academic_year_id: string;
    term_id: string;
    fee_ids: string[];
    amount_pesewas: number;
    method: SchoolPaymentMethod;
    transaction_reference?: string;
    notes?: string;
    idempotency_key: string;
};

export type SchoolPayment = {
    id: string;
    studentId: string;
    studentName: string;
    studentNumber: string;
    receiptNumber: string;
    receiptReference?: string;
    amountPesewas: number;
    academicYearId: string;
    termId: string;
    method: SchoolPaymentMethod;
    transactionReference: string;
    cashierId: string;
    cashierName: string;
    status: 'completed' | 'reversed';
    createdAt: string;
    snapshot: {
      studentName: string;
      studentNumber: string;
      className: string;
      stream?: string;
      academicYear: string;
      term: string;
      schoolName: string;
      schoolAddress: string;
      schoolTelephone: string;
      schoolEmail: string;
      schoolLogoRef: string;
      fees: Array<SchoolFeeItem & {
        allocatedPesewas: number;
        remainingPesewas: number;
      }>;
      remainingBalancePesewas: number;
    };
};

export type SchoolPaymentResult = {
    payment: SchoolPayment;
    statement: SchoolFeeStatement;
};

export type SchoolFeePeriods = {
    academicYears: Array<{
      id: string;
      name: string;
      isActive: boolean;
      periods: Array<{
        id: string;
        name: string;
        active: boolean;
        isCurrent: boolean;
        startDate: string;
        endDate: string;
      }>;
    }>;
    activeAcademicYearId: string;
    activeTermId: string;
};

export type SchoolFeeAssignmentDraft = {
    student_id?: string;
    class_name?: string;
    academic_year_id: string;
    term_id: string;
    description: string;
    amount_pesewas: number;
    due_date?: string;
    confirm_class_assignment?: boolean;
};

export const schoolFeesApi = {
    applyTemplate: (id: string) => request<{created: number; skipped: number; updated: number; protected: number}>(`/api/school/fees/templates/${encodeURIComponent(id)}/apply?update_existing_unpaid=true`, {method: 'POST', headers: schoolAccountHeaders()}),
    periods: (session?: SchoolActivationSession) =>
      request<SchoolFeePeriods>('/api/school/fees/periods', {
        headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
      }),
    studentClasses: (session?: SchoolActivationSession) =>
      request<{ classes: string[] }>('/api/school/fees/student-classes', { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() }),
    students: (query: string, session?: SchoolActivationSession, className = '') =>
      request<{ students: SchoolFeeStudent[] }>(
        `/api/school/fees/students?q=${encodeURIComponent(query)}&class_name=${encodeURIComponent(className)}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      ),
    statement: (
      studentId: string,
      academicYearId: string,
      termId: string,
      session?: SchoolActivationSession,
    ) => {
      const params = new URLSearchParams({
        academic_year_id: academicYearId,
        term_id: termId,
      });
      return request<SchoolFeeStatement>(
        `/api/school/fees/students/${encodeURIComponent(studentId)}/statement?${params}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      );
    },
    assignmentTargets: (session?: SchoolActivationSession) =>
      request<{
        students: Array<Pick<SchoolFeeStudent, 'id' | 'studentNumber' | 'fullName' | 'className' | 'stream'>>;
        classes: Array<{ name: string; studentCount: number }>;
      }>('/api/school/fees/assignment-targets', {
        headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
      }),
    assignments: (
      academicYearId: string,
      termId: string,
      session?: SchoolActivationSession,
    ) => {
      const params = new URLSearchParams({
        academic_year_id: academicYearId,
        term_id: termId,
      });
      return request<{ assignments: SchoolRecord[] }>(
        `/api/school/fees/assignments?${params}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      );
    },
    createAssignment: (
      draft: SchoolFeeAssignmentDraft,
      session?: SchoolActivationSession,
    ) =>
      request<{ assignments: SchoolRecord[] }>('/api/school/fees/assignments', {
        method: 'POST',
        headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
        body: JSON.stringify(draft),
      }),
    updateAssignment: (
      id: string,
      draft: SchoolFeeAssignmentDraft,
      session?: SchoolActivationSession,
    ) =>
      request<{ assignment: SchoolRecord }>(
        `/api/school/fees/assignments/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
          body: JSON.stringify(draft),
        },
      ),
    recordPayment: (
      payload: SchoolPaymentDraft,
      session?: SchoolActivationSession,
    ) =>
      request<SchoolPaymentResult>('/api/school/fees/payments', {
        method: 'POST',
        headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
        body: JSON.stringify(payload),
      }),
    paymentHistory: (
      filters: {
        studentId?: string;
        search?: string;
        academicYearId?: string;
        termId?: string;
        dateFrom?: string;
        dateTo?: string;
      } = {},
      session?: SchoolActivationSession,
    ) => {
      const params = new URLSearchParams();
      if (filters.studentId) params.set('student_id', filters.studentId);
      if (filters.search) params.set('search', filters.search);
      if (filters.academicYearId) params.set('academic_year_id', filters.academicYearId);
      if (filters.termId) params.set('term_id', filters.termId);
      if (filters.dateFrom) params.set('date_from', filters.dateFrom);
      if (filters.dateTo) params.set('date_to', filters.dateTo);
      return request<{ payments: SchoolPayment[] }>(
        `/api/school/fees/payments?${params}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      );
    },
    payment: (id: string, session?: SchoolActivationSession) =>
      request<{ payment: SchoolPayment }>(
        `/api/school/fees/payments/${encodeURIComponent(id)}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      ),
    paymentStatus: (key: string, session?: SchoolActivationSession) =>
      request<{
        found: boolean;
        payment?: SchoolPayment;
        statement?: SchoolFeeStatement;
      }>(
        `/api/school/fees/payments/idempotency/${encodeURIComponent(key)}`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      ),
    receipt: (id: string, session?: SchoolActivationSession) =>
      request<{ payment: SchoolPayment }>(
        `/api/school/fees/payments/${encodeURIComponent(id)}/receipt`,
        { headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders() },
      ),
    reversePayment: (
      id: string,
      reason: string,
      session?: SchoolActivationSession,
    ) =>
      request<SchoolPaymentResult>(
        `/api/school/fees/payments/${encodeURIComponent(id)}/reverse`,
        {
          method: 'POST',
          headers: session ? schoolActivationHeaders(session) : schoolAccountHeaders(),
          body: JSON.stringify({ reason }),
        },
      ),
};

export const schoolBooksApi = {
  apply: (academicYearId: string, termId: string, className: string, stream = '') => {
    const params = new URLSearchParams({ academicYearId, termId, className, stream });
    return request<{ affectedStudents: number; created: number; skipped: number }>(
      `/api/school/books/apply?${params}`, { method: 'POST', headers: schoolAccountHeaders(), body: JSON.stringify({}) },
    );
  },
};

export const schoolAdmissionsApi = {
  nextStudentNumber: () =>
    request<{ studentNumber: string }>(
      '/api/school/admissions/next-student-number',
      { headers: schoolSetupHeaders() },
    ),
  complete: (payload: { draftId?: string; data: Record<string, unknown> }) =>
    request<{ student: SchoolRecord; admission: SchoolRecord }>(
      '/api/school/admissions/complete',
      {
        method: 'POST',
        headers: schoolSetupHeaders(),
        body: JSON.stringify(payload),
      },
    ),
};

export type SchoolSyncStatus = {
  totalCount?: number;
  pendingCount: number;
  cloudConfigured: boolean;
  syncState: string;
  syncedCount?: number;
  committedCount?: number;
  failedCount?: number;
  uploadTotal?: number;
  uploadCommitted?: number;
  uploadProcessed?: number;
  currentBatch?: number;
  totalBatches?: number;
  currentEntityType?: string;
  downloadCount?: number;
  stage?: string;
  pulledCount?: number;
  recoveredCount?: number;
  conflictCount?: number;
  lastSyncedAt?: string;
  message?: string;
  failureReason?: string;
  pendingRecords?: Array<{ id: string; entityType: string; recordKey: string; operation: string; status: string; conflictStatus: string; reason: string; createdAt: string }>;
};
export const schoolSyncApi = {
  status: () =>
    request<SchoolSyncStatus>('/api/school/sync/status', {
      headers: schoolAccountHeaders(),
    }),
  run: (recoverUnqueued = false) =>
    request<SchoolSyncStatus>(
      '/api/school/sync/run' +
      (recoverUnqueued ? '?recover_unqueued=true' : ''), {
      method: 'POST',
      headers: schoolAccountHeaders(),
      body: JSON.stringify({}),
    }),
};
export type AssessmentActivity = { id: string; name: string; maxMarks: number };
export type AssessmentStructure = { groupId: string; version: number; name: string; yearId: string; termId: string; classId: string; className: string; caPercent: number; examPercent: number; totalRawMarks?: number; activities: AssessmentActivity[]; status: string };
export type AssessmentStudent = { id: string; studentNumber: string; studentName: string; scores: Record<string, number | null>; scoreRecordId: string | null; rawTotal: number; weightedAssessment: number | null; complete: boolean; assessmentStatus?: string };
export type AssessmentContext = { years: AcademicYear[]; classes: SchoolRecord[]; subjects: SchoolRecord[]; assignedPairs: Array<{ classId: string; subjectId: string }>; structures: SchoolRecord[]; submissions: SchoolRecord[] };
export type AssessmentRegister = { structure: SchoolRecord; submission: SchoolRecord | null; status: string; students: AssessmentStudent[] };
export type AssessmentExamPreview = { structure: SchoolRecord; status: string; students: AssessmentStudent[] };
export type AssessmentPair = { classId: string; subjectId: string };
export type AssessmentTeacher = { id: string; fullName: string; username: string; staffId: string; hasEntryPermission: boolean; configured: boolean; pairs: AssessmentPair[] };
export const schoolAssessmentApi = {
  teacherAssignments: () => request<{ teachers: AssessmentTeacher[] }>('/api/school/assessments/teacher-assignments', { headers: schoolAccountHeaders() }),
  setTeacherAssignments: (id: string, pairs: AssessmentPair[]) => request<{ record: SchoolRecord }>(`/api/school/assessments/teacher-assignments/${encodeURIComponent(id)}`, { method: 'PUT', headers: schoolAccountHeaders(), body: JSON.stringify({ pairs }) }),
  context: () => request<AssessmentContext>('/api/school/assessments/context', { headers: schoolAccountHeaders() }),
  apply: (payload: { name: string; yearId: string; termId: string; classIds: string[]; caPercent: number; examPercent: number; totalRawMarks?: number; activities: AssessmentActivity[]; replaceGroupId?: string }) =>
    request<{ groupId: string; version: number; structures: SchoolRecord[] }>('/api/school/assessments/structures', { method: 'POST', headers: schoolAccountHeaders(), body: JSON.stringify(payload) }),
  register: (yearId: string, termId: string, classId: string, subjectId: string, structureId = '') =>
    request<AssessmentRegister>(`/api/school/assessments/register?${new URLSearchParams({ year_id: yearId, term_id: termId, class_id: classId, subject_id: subjectId, ...(structureId ? { structure_id: structureId } : {}) })}`, { headers: schoolAccountHeaders() }),
  score: (studentId: string, payload: { yearId: string; termId: string; classId: string; subjectId: string; structureId: string; activityId: string; score: number | null }) =>
    request<{ record: SchoolRecord; totals: { rawTotal: number; weightedAssessment: number | null; complete: boolean } }>(`/api/school/assessments/scores/${encodeURIComponent(studentId)}`, { method: 'PUT', headers: schoolAccountHeaders(), body: JSON.stringify(payload) }),
  submit: (payload: { yearId: string; termId: string; classId: string; subjectId: string; structureId?: string; action: 'DRAFT' | 'SUBMITTED' }) =>
    request<{ record: SchoolRecord }>('/api/school/assessments/submission', { method: 'POST', headers: schoolAccountHeaders(), body: JSON.stringify(payload) }),
  review: (id: string, action: 'APPROVED' | 'RETURNED', comment: string) =>
    request<{ record: SchoolRecord }>(`/api/school/assessments/submissions/${encodeURIComponent(id)}/review`, { method: 'POST', headers: schoolAccountHeaders(), body: JSON.stringify({ action, comment }) }),
  examPreview: (id: string) => request<AssessmentExamPreview>(`/api/school/assessments/exam-preview/${encodeURIComponent(id)}`, { headers: schoolAccountHeaders() }),
};

export type AcademicYearDraft = Pick<
  AcademicYear,
  'name' | 'startDate' | 'endDate' | 'periodType' | 'isActive'
> & {
  periods: Array<
    Pick<
      AcademicYear['periods'][number],
      'id' | 'name' | 'startDate' | 'endDate' | 'isCurrent'
    >
  >;
};

export type AcademicYearsState = {
  academicYears: AcademicYear[];
  activeAcademicYearId: string;
  activeAcademicPeriodId: string;
  canComplete: boolean;
  progress?: SchoolSetupState['progress'];
};

export const academicYearsApi = {
  list: (session?: AuthSession) =>
    request<AcademicYearsState>('/api/school/academic-years', {
      headers: schoolSetupHeaders(session),
    }),
  create: (payload: AcademicYearDraft, session?: AuthSession) =>
    request<AcademicYearsState & { academicYear: AcademicYear }>(
      '/api/school/academic-years',
      {
        method: 'POST',
        headers: schoolSetupHeaders(session),
        body: JSON.stringify(payload),
      },
    ),
  update: (id: string, payload: AcademicYearDraft, session?: AuthSession) =>
    request<AcademicYearsState & { academicYear: AcademicYear }>(
      '/api/school/academic-years/' + encodeURIComponent(id),
      {
        method: 'PUT',
        headers: schoolSetupHeaders(session),
        body: JSON.stringify(payload),
      },
    ),
};

export const authApi = {
  login: (payload: {
    branchId: string;
    username: string;
    password: string;
    loginRole: string;
    deviceId?: string;
  }) =>
    request<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: (userId: string) =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
};

export const syncApi = {
  status: (branchId: string, userId: string) =>
    request<SyncStatus>(
      `/api/sync/status?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  saveSettings: (
    branchId: string,
    userId: string,
    payload: {
      onlineEnabled: boolean;
      autoSyncEnabled: boolean;
      intervalMinutes: number;
    },
  ) =>
    request<SyncStatus>('/api/sync/settings', {
      method: 'PUT',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  run: (branchId: string, userId: string) =>
    request<SyncStatus & { message: string; synced: boolean }>(
      '/api/sync/run',
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify({ branchId }),
      },
    ),
};

export const staffApi = {
  companyUsers: () =>
    request<StaffAccount[]>('/api/company-users', {
      headers: ownerHeaders(),
    }),
  companyCreate: (payload: {
    branchId: string;
    username: string;
    email: string;
    fullName: string;
    role: string;
    password: string;
    permissions?: string[];
  }) =>
    request<StaffAccount>('/api/company-users', {
      method: 'POST',
      headers: ownerHeaders(),
      body: JSON.stringify(payload),
    }),
  companyUpdate: (
    id: string,
    payload: {
      fullName?: string;
      email?: string;
      role?: string;
      branchId?: string;
      active?: boolean;
      permissions?: string[];
    },
  ) =>
    request<StaffAccount>(`/api/company-users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: ownerHeaders(),
      body: JSON.stringify(payload),
    }),
  companyResetPassword: (id: string, password: string) =>
    request<StaffAccount>(
      `/api/company-users/${encodeURIComponent(id)}/reset-password`,
      {
        method: 'POST',
        headers: ownerHeaders(),
        body: JSON.stringify({ password }),
      },
    ),
  roles: () =>
    request<RoleDefinition[]>('/api/roles', { headers: ownerHeaders() }),
  createRole: (payload: {
    name: string;
    description: string;
    permissions: string[];
  }) =>
    request<RoleDefinition>('/api/roles', {
      method: 'POST',
      headers: ownerHeaders(),
      body: JSON.stringify(payload),
    }),
  updateRole: (
    id: string,
    payload: { name: string; description: string; permissions: string[] },
  ) =>
    request<RoleDefinition>(`/api/roles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: ownerHeaders(),
      body: JSON.stringify(payload),
    }),
  list: (branchId: string, userId: string) =>
    request<StaffAccount[]>(
      `/api/staff?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  create: (
    branchId: string,
    userId: string,
    payload: {
      username: string;
      email: string;
      fullName: string;
      role: string;
      password: string;
      permissions?: string[];
    },
  ) =>
    request<StaffAccount>('/api/staff', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ ...payload, branchId }),
    }),
  update: (
    id: string,
    branchId: string,
    userId: string,
    payload: {
      fullName?: string;
      email?: string;
      role?: string;
      active?: boolean;
      permissions?: string[];
    },
  ) =>
    request<StaffAccount>(`/api/staff/${id}`, {
      method: 'PATCH',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify(payload),
    }),
  resetPassword: (
    id: string,
    branchId: string,
    userId: string,
    password: string,
  ) =>
    request<StaffAccount>(`/api/staff/${id}/reset-password`, {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ password }),
    }),
  audit: (branchId?: string, userId?: string) =>
    request<
      Array<{
        id: string;
        action: string;
        actorUserId: string;
        targetUserId: string;
        createdAt: string;
      }>
    >(
      branchId
        ? `/api/audit-log?branchId=${encodeURIComponent(branchId)}`
        : '/api/company-audit-log',
      {
        headers: branchId
          ? { 'X-User-Id': userId ?? '', 'X-Branch-Id': branchId }
          : ownerHeaders(),
      },
    ),
};

export type RoleDefinition = {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  system: boolean;
  createdAt: string;
  protected?: boolean;
  editable?: boolean;
};

export type CustomerRecord = {
  id: string;
  branchId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  customerType: string;
  creditLimit: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export const customersApi = {
  list: (branchId: string, userId: string, search = '') =>
    request<CustomerRecord[]>(
      `/api/customers?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  create: (
    branchId: string,
    userId: string,
    payload: Omit<
      CustomerRecord,
      'id' | 'createdAt' | 'updatedAt' | 'branchId'
    >,
  ) =>
    request<CustomerRecord>('/api/customers', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  update: (
    id: string,
    branchId: string,
    userId: string,
    payload: Omit<
      CustomerRecord,
      'id' | 'createdAt' | 'updatedAt' | 'branchId'
    >,
  ) =>
    request<CustomerRecord>(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  remove: (id: string, branchId: string, userId: string) =>
    request<CustomerRecord>(
      `/api/customers/${encodeURIComponent(id)}?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'DELETE',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
};

export type CashierReportRow = {
  date: string;
  cashierId: string;
  cashierName: string;
  transactions: number;
  salesAmount: number;
  paymentMethods: string[];
};
export type CashierTransactionRow = {
  id: string;
  transactionNumber: string;
  time: string;
  date: string;
  cashierId: string;
  cashierName: string;
  saleId: string;
  customerName: string;
  items: number;
  totalAmount: number;
  paymentMethod: string;
  verificationStatus: string;
};
export type TransactionDetails = {
  payment: PaymentRecord;
  invoice: SaleRecord;
  cashierName: string;
  transactionNumber: string;
};

export const reportsApi = {
  cashierSummary: (
    branchId: string,
    userId: string,
    filters: {
      startDate: string;
      endDate: string;
      cashierUserId?: string;
      paymentMethod?: string;
    },
  ) => {
    const params = new URLSearchParams({
      branchId,
      startDate: filters.startDate,
      endDate: filters.endDate,
    });
    if (filters.cashierUserId)
      params.set('cashierUserId', filters.cashierUserId);
    if (filters.paymentMethod)
      params.set('paymentMethod', filters.paymentMethod);
    return request<{
      branchId: string;
      startDate: string;
      endDate: string;
      totalTransactions: number;
      totalPaid: number;
      cashTotal: number;
      electronicTotal: number;
      rows: CashierReportRow[];
    }>(`/api/reports/cashier-summary?${params.toString()}`, {
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
    });
  },
  cashierTransactions: (
    branchId: string,
    userId: string,
    filters: {
      date: string;
      cashierUserId?: string;
      startTime?: string;
      endTime?: string;
      paymentMethod?: string;
    },
  ) => {
    const params = new URLSearchParams({ branchId, date: filters.date });
    if (filters.cashierUserId)
      params.set('cashierUserId', filters.cashierUserId);
    if (filters.startTime) params.set('startTime', filters.startTime);
    if (filters.endTime) params.set('endTime', filters.endTime);
    if (filters.paymentMethod)
      params.set('paymentMethod', filters.paymentMethod);
    return request<{
      date: string;
      transactions: CashierTransactionRow[];
      totalTransactions: number;
      totalPaid: number;
    }>(`/api/reports/cashier-transactions?${params.toString()}`, {
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
    });
  },
  transactionDetails: (paymentId: string, branchId: string, userId: string) =>
    request<TransactionDetails>(
      `/api/reports/transactions/${encodeURIComponent(paymentId)}?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
};

export const salesApi = {
  products: (branchId: string, userId: string) =>
    request<SalesProduct[]>(
      `/api/products?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  list: (branchId: string, userId: string) =>
    request<SaleRecord[]>(
      `/api/sales?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  create: (
    payload: {
      branchId: string;
      documentType: 'SALE' | 'QUOTATION' | 'INVOICE';
      customerName: string;
      vatPercent: number;
      notes: string;
      items: Array<{
        sku: string;
        name: string;
        quantity: number;
        unit: string;
        unitPrice: number;
        discountPercent: number;
      }>;
    },
    userId: string,
  ) =>
    request<SaleRecord>('/api/sales', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': payload.branchId },
      body: JSON.stringify(payload),
    }),
};

export const inventoryApi = {
  list: (branchId: string, userId: string, inventoryClass = 'ALL') =>
    request<SalesProduct[]>(
      `/api/products?branchId=${encodeURIComponent(branchId)}&inventoryClass=${encodeURIComponent(inventoryClass)}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  overview: (branchId: string, userId: string) =>
    request<InventoryOverview>(
      `/api/inventory/overview?branchId=${encodeURIComponent(branchId)}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  movements: (
    branchId: string,
    userId: string,
    filters: { sku?: string; movementType?: string } = {},
  ) => {
    const params = new URLSearchParams({ branchId });
    if (filters.sku) params.set('sku', filters.sku);
    if (filters.movementType) params.set('movementType', filters.movementType);
    return request<StockMovement[]>(
      `/api/inventory/movements?${params.toString()}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    );
  },
  configurations: (branchId: string, userId: string) =>
    request<InventoryConfiguration[]>(
      `/api/inventory/configurations?branchId=${encodeURIComponent(branchId)}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  addConfiguration: (
    branchId: string,
    userId: string,
    payload: {
      configType: string;
      name: string;
      baseUnit?: string;
      conversionFactor?: number;
    },
  ) =>
    request<InventoryConfiguration>('/api/inventory/configurations', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  create: (
    branchId: string,
    userId: string,
    payload: {
      sku: string;
      barcode: string;
      name: string;
      category: string;
      brand: string;
      productType: string;
      variant: string;
      unit: string;
      stock: number;
      price: number;
      inventoryClass?: string;
      purchaseCost?: number;
      reorderLevel?: number;
      reservedStock?: number;
      supplier?: string;
      dimensions?: string;
      blockType?: string;
      unitConversion?: Record<string, number>;
      productionBatchRef?: string;
      productionDate?: string;
      processingStage?: string;
      expectedCompletionDate?: string;
      damagedQuantity?: number;
      inventoryStatus?: string;
    },
  ) =>
    request<SalesProduct>('/api/products', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  update: (
    sku: string,
    branchId: string,
    userId: string,
    payload: Record<string, unknown>,
  ) =>
    request<SalesProduct>(`/api/products/${encodeURIComponent(sku)}`, {
      method: 'PATCH',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  deactivate: (sku: string, branchId: string, userId: string) =>
    request<SalesProduct>(
      `/api/products/${encodeURIComponent(sku)}?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'DELETE',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  adjustStock: (
    branchId: string,
    userId: string,
    sku: string,
    quantity: number,
    reason: string,
  ) =>
    request<SalesProduct>(`/api/products/${encodeURIComponent(sku)}/stock`, {
      method: 'PATCH',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, quantity, reason }),
    }),
};

export const productionApi = {
  formulas: (
    branchId: string,
    userId: string,
    search = '',
    activeOnly = false,
  ) =>
    request<ProductionFormula[]>(
      `/api/production/formulas?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}&activeOnly=${activeOnly}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  createFormula: (
    branchId: string,
    userId: string,
    payload: {
      formulaRef: string;
      name: string;
      outputSku: string;
      version: number;
      expectedOutput: number;
      outputUnit: string;
      items: Array<{ materialSku: string; quantity: number; unit: string }>;
      active: boolean;
    },
  ) =>
    request<ProductionFormula>('/api/production/formulas', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  updateFormula: (
    formulaId: string,
    branchId: string,
    userId: string,
    payload: {
      formulaRef: string;
      name: string;
      outputSku: string;
      version: number;
      expectedOutput: number;
      outputUnit: string;
      items: Array<{ materialSku: string; quantity: number; unit: string }>;
      active: boolean;
    },
  ) =>
    request<ProductionFormula>(
      `/api/production/formulas/${encodeURIComponent(formulaId)}`,
      {
        method: 'PATCH',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify({ branchId, ...payload }),
      },
    ),
  duplicateFormula: (
    formulaId: string,
    branchId: string,
    userId: string,
    payload: {
      formulaRef: string;
      name: string;
      outputSku: string;
      version: number;
      expectedOutput: number;
      outputUnit: string;
      items: Array<{ materialSku: string; quantity: number; unit: string }>;
      active: boolean;
    },
  ) =>
    request<ProductionFormula>(
      `/api/production/formulas/${encodeURIComponent(formulaId)}/duplicate`,
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify({ branchId, ...payload }),
      },
    ),
  createVersion: (
    formulaId: string,
    branchId: string,
    userId: string,
    payload: {
      formulaRef: string;
      name: string;
      outputSku: string;
      version: number;
      expectedOutput: number;
      outputUnit: string;
      items: Array<{ materialSku: string; quantity: number; unit: string }>;
      active: boolean;
    },
  ) =>
    request<ProductionFormula>(
      `/api/production/formulas/${encodeURIComponent(formulaId)}/version`,
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify({ branchId, ...payload }),
      },
    ),
  summary: (branchId: string, userId: string) =>
    request<ProductionSummary>(
      `/api/production/summary?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  batches: (
    branchId: string,
    userId: string,
    filters: {
      search?: string;
      status?: string;
      outputSku?: string;
      productionDate?: string;
    } = {},
  ) => {
    const params = new URLSearchParams({ branchId, ...filters });
    return request<ProductionBatch[]>(
      `/api/production/batches?${params.toString()}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    );
  },
  createBatch: (
    branchId: string,
    userId: string,
    payload: {
      productionDate: string;
      outputSku: string;
      formulaId: string;
      expectedOutput: number;
      actualOutput: number;
      rejectedOutput: number;
      actualItems: Array<{
        materialSku: string;
        quantity: number;
        unit: string;
      }>;
    },
  ) =>
    request<ProductionBatch>('/api/production/batches', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
  updateBatch: (
    batchId: string,
    branchId: string,
    userId: string,
    payload: Record<string, unknown>,
  ) =>
    request<ProductionBatch>(
      `/api/production/batches/${encodeURIComponent(batchId)}?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'PATCH',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify(payload),
      },
    ),
  startBatch: (batchId: string, branchId: string, userId: string) =>
    request<ProductionBatch>(
      `/api/production/batches/${encodeURIComponent(batchId)}/start?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  confirmBatch: (batchId: string, branchId: string, userId: string) =>
    request<ProductionBatch>(
      `/api/production/batches/${encodeURIComponent(batchId)}/confirm?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  reverseBatch: (
    batchId: string,
    branchId: string,
    userId: string,
    reason: string,
  ) =>
    request<ProductionBatch>(
      `/api/production/batches/${encodeURIComponent(batchId)}/reverse?branchId=${encodeURIComponent(branchId)}`,
      {
        method: 'POST',
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
        body: JSON.stringify({ reason }),
      },
    ),
};

export const purchasingApi = {
  list: (branchId: string, userId: string) =>
    request<PurchaseRecord[]>(
      `/api/purchases?branchId=${encodeURIComponent(branchId)}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    ),
  create: (
    branchId: string,
    userId: string,
    payload: {
      supplier: string;
      purchaseDate: string;
      reference: string;
      paymentType: string;
      discount: number;
      notes: string;
      items: Array<{
        sku: string;
        name: string;
        quantity: number;
        unit: string;
        unitCost: number;
      }>;
    },
  ) =>
    request<PurchaseRecord>('/api/purchases', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, ...payload }),
    }),
};

export const paymentsApi = {
  invoices: (branchId: string, userId: string, search = '') =>
    request<SaleRecord[]>(
      `/api/cashier/invoices?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  history: (branchId: string, userId: string) =>
    request<PaymentRecord[]>(
      `/api/payments/history?branchId=${encodeURIComponent(branchId)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  record: (
    payload: {
      branchId: string;
      saleId: string;
      amount: number;
      method: PaymentRecord['method'];
      reference: string;
      evidenceNote: string;
      idempotencyKey: string;
    },
    userId: string,
  ) =>
    request<{
      payment: PaymentRecord;
      invoice: SaleRecord;
      receipt: ReceiptRecord | null;
    }>('/api/payments', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': payload.branchId },
      body: JSON.stringify(payload),
    }),
  verify: (
    paymentId: string,
    branchId: string,
    userId: string,
    evidenceNote: string,
  ) =>
    request<{
      payment: PaymentRecord;
      invoice: SaleRecord;
      receipt: ReceiptRecord;
    }>(`/api/payments/${paymentId}/verify`, {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ evidenceNote }),
    }),
};

export const materialReleaseApi = {
  invoices: (branchId: string, userId: string, search = '') =>
    request<
      Array<
        SaleRecord & {
          receiptNumber: string;
          releaseableItems: Array<{
            sku: string;
            name: string;
            quantity: number;
            unit: string;
            remainingQuantity: number;
            stock: number;
          }>;
        }
      >
    >(
      `/api/material-release/invoices?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`,
      { headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId } },
    ),
  create: (
    branchId: string,
    userId: string,
    saleId: string,
    items: Array<{ sku: string; quantity: number }>,
  ) =>
    request<{
      release: MaterialReleaseRecord;
      invoice: SaleRecord;
      remainingItems: Array<{
        sku: string;
        name: string;
        quantity: number;
        unit: string;
        remainingQuantity: number;
        stock: number;
      }>;
    }>('/api/material-releases', {
      method: 'POST',
      headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      body: JSON.stringify({ branchId, saleId, items }),
    }),
  history: (branchId: string, userId: string, startDate = '', endDate = '') => {
    const params = new URLSearchParams({ branchId });
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    return request<MaterialReleaseHistoryRecord[]>(
      `/api/material-releases?${params.toString()}`,
      {
        headers: { 'X-User-Id': userId, 'X-Branch-Id': branchId },
      },
    );
  },
};
export type BillingMethod = 'bank_transfer' | 'mobile_money';
export type BillingStatus = 'awaiting_payment' | 'pending_verification' | 'approved' | 'rejected';
export type BillingPayment = {
  reference: string;
  status: BillingStatus;
  amountPesewas: number;
  rejectionReason?: string;
  receiptNumber?: string;
};
export type BillingQuote = BillingPayment & {
  recipient: { institution?: string; name: string; number: string };
};

export const schoolBillingApi = {
  quote: (plan: string, months: number, method: BillingMethod) =>
    request<BillingQuote>('/api/school/subscription/quote', {
      method: 'POST',
      headers: ownerHeaders(),
      body: JSON.stringify({ plan, months, method }),
    }),
  history: () => request<BillingPayment[]>('/api/school/subscription/history', { headers: ownerHeaders() }),
  submit: (data: {
    reference: string;
    transactionReference: string;
    senderPhone?: string;
    evidence: { type: string; content: string };
  }) => request<BillingPayment>('/api/school/subscription/evidence', {
    method: 'POST',
    headers: ownerHeaders(),
    body: JSON.stringify(data),
  }),
};

export type Donation = BillingPayment & { donationId: string; date: string };
export type DonationQuote = Donation & Pick<BillingQuote, 'recipient'>;
export type DonationReceipt = {
  receiptNumber: string;
  reference: string;
  donorName: string;
  amountPesewas: number;
  currency: 'GHS';
  issuedAt: string;
  issuer: string;
};
export type DonationApi = {
  receipt: (reference: string) => Promise<DonationReceipt>;
  settings: () => Promise<{ minPesewas: number; maxPesewas: number }>;
  history: () => Promise<Donation[]>;
  quote: (data: { donorName: string; amountPesewas: number; method: BillingMethod; message?: string }) => Promise<DonationQuote>;
  submit: (data: Parameters<typeof schoolBillingApi.submit>[0]) => Promise<Donation>;
};

export function createDonationApi(basePath: string, headers: () => HeadersInit): DonationApi {
  const post = <T,>(path: string, data: unknown) =>
    request<T>(basePath + path, { method: 'POST', headers: headers(), body: JSON.stringify(data) });
  return {
    receipt: (reference) => request(basePath + '/receipts/' + encodeURIComponent(reference), { headers: headers() }),
    settings: () => request(basePath + '/settings', { headers: headers() }),
    history: () => request(basePath + '/history', { headers: headers() }),
    quote: (data) => post('/quote', data),
    submit: (data) => post('/evidence', data),
  };
}

export const schoolDonationApi = createDonationApi('/api/school/subscription/donations', ownerHeaders);
