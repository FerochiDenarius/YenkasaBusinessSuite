export interface DocumentTemplateItem {
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}

export interface DocumentTemplateContent {
  companyName: string;
  branchName: string;
  companyPhone: string;
  companyEmail: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  billToName: string;
  billToAddress: string;
  billToPhone: string;
  paymentTerms: string;
  notes: string;
  items: DocumentTemplateItem[];
  discountPercent: string;
  vatPercent: string;
  amountPaid: string;
}

export interface DocumentTemplateStyles {
  headingFontFamily: string;
  headingFontSize: string;
  headingColor: string;
  headingBold: boolean;
  logoWidth: string;
  logoHeight: string;
  logoOffsetX: string;
  logoOffsetY: string;
}

export interface DocumentTemplateSettings {
  selectedDocument: string;
  layoutStyle: string;
  pageSize: string;
  showCompanyLogo: boolean;
  showCompanyDetails: boolean;
  showBranchInformation: boolean;
  showFooterMessage: boolean;
  footerMessage: string;
  templateId: string;
  templateName: string;
  version: number;
  content: DocumentTemplateContent;
  styles: DocumentTemplateStyles;
  templates?: Record<string, DocumentTemplateStoredState>;
}
export type DocumentTemplateStoredState = Omit<
  DocumentTemplateSettings,
  'templates'
>;
export type WorkspaceColourKey = 'button' | 'menu' | 'sidebar' | 'header' | 'background' | 'surface' | 'text' | 'mutedText' | 'heading' | 'card1' | 'card2' | 'card3' | 'card4' | 'card5';
export type WorkspaceColours = Partial<Record<WorkspaceColourKey | `${'light' | 'dark'}_${WorkspaceColourKey}`, string>>;

export interface CompanyRegistration {
  workspaceColours?: WorkspaceColours;
  registeredName: string;
  tradingName: string;
  category: string;
  email: string;
  phone: string;
  country: string;
  address: string;
  currency: string;
  timezone: string;
  brandColor: string;
  tagline: string;
  logoRef: string;
  secondaryColor: string;
  accentColor: string;
  showLogoReceipts: boolean;
  showLogoInvoices: boolean;
  useBrandColours: boolean;
  uiTheme?: 'light' | 'dark' | 'system';
  uiFontScale?: number;
  uiIconScale?: number;
  uiControlScale?: number;
  industryProfile?: IndustryProfile;
  documentTemplates: DocumentTemplateSettings;
}
export type IndustryProfile =
  | 'BUILDERS_STOCK_MANAGEMENT'
  | 'BLOCK_FACTORY_MANUFACTURING'
  | 'AGRICULTURE_FARMING_STOCK'
  | 'WELDING_METAL_FABRICATION'
  | 'BEVERAGE_WATER_MANUFACTURING'
  | 'SCHOOL_MANAGEMENT';

export type SchoolSetupStepKey =
  | 'SCHOOL_PROFILE'
  | 'ACADEMIC_YEAR_TERMS'
  | 'CLASSES_STREAMS'
  | 'SUBJECTS'
  | 'GRADING_ASSESSMENTS'
  | 'FINISH';

export interface SchoolProfile {
  id: string;
  companyId: number;
  schoolName: string;
  schoolAbbreviation: string;
  schoolType: string;
  schoolLevels: string[];
  registrationNumber: string;
  motto: string;
  country: string;
  region: string;
  district: string;
  address: string;
  telephone: string;
  email: string;
  logoRef: string;
  setupStatus: 'IN_PROGRESS' | 'COMPLETED';
  createdAt: string;
  updatedAt: string;
}

export interface SchoolSetupProgressItem {
  key: SchoolSetupStepKey;
  label: string;
  status: 'NOT_STARTED' | 'COMPLETED';
  completedAt: string;
}

export interface SchoolSetupState {
  profile: SchoolProfile | null;
  progress: SchoolSetupProgressItem[];
  canCompleteProfile: boolean;
}

export interface AcademicPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  sortOrder?: number;
  active?: boolean;
  isCurrent: boolean;
}

export interface AcademicYear {
  id: string;
  companyId: number;
  name: string;
  startDate: string;
  endDate: string;
  periodType: 'TERMS' | 'SEMESTERS';
  isActive: boolean;
  periods: AcademicPeriod[];
  createdAt: string;
  updatedAt: string;
}
export interface OwnerAccount {
  fullName: string;
  role: string;
  phone: string;
  email: string;
  identificationType: string;
  idNumber: string;
  dateOfBirth: string;
  gender: string;
  photoRef: string;
}
export interface OwnerSecurity {
  username: string;
  email: string;
  passwordSet: boolean;
  twoFactorEnabled: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  recoveryPhone: string;
  recoveryEmail: string;
}
export interface OwnerSession {
  token: string;
  ownerId: number;
  companyId: number;
  fullName: string;
  username: string;
  role: 'OWNER';
}
export interface OwnerActivity {
  id: string;
  activityType: string;
  action: string;
  details: string;
  createdAt: string;
  device: string;
}
export interface SyncStatus {
  branchId: string;
  deviceId: string;
  onlineEnabled: boolean;
  autoSyncEnabled: boolean;
  intervalMinutes: number;
  syncState: string;
  lastSyncAt: string;
  lastAttemptAt: string;
  lastError: string;
  pendingCount: number;
  updatedAt: string;
}
export interface Branch {
  id: string;
  name: string;
  code: string;
  location: string;
  phone: string;
  manager: string;
  status: string;
  usersCount: number;
  branchType?: string;
  email?: string;
  managerContact?: string;
  managerUsername?: string;
  deviceId?: string;
  deviceActivationRequired?: boolean;
}
export type BranchRole =
  | 'BRANCH_MANAGER'
  | 'STOCK_MANAGER'
  | 'SALES_OFFICER'
  | 'CASHIER'
  | 'SALES_CASHIER'
  | 'PRODUCTION_MANAGER'
  | 'QUALITY_CONTROL_OFFICER'
  | 'DISPATCH_OFFICER'
  | 'SCHOOL_OWNER'
  | 'HEADMASTER'
  | 'SCHOOL_ADMINISTRATOR'
  | 'TEACHER'
  | 'ACCOUNTANT'
  | 'ADMISSIONS_OFFICER'
  | 'EXAMINATION_OFFICER';
export interface AuthSession {
  userId: string;
  companyId: number;
  branchId: string;
  branchName: string;
  username: string;
  fullName: string;
  role: BranchRole;
  permissions: string[];
  deviceActivationBypassed?: boolean;
  deviceActivationWarning?: string;
}
export interface StaffAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: BranchRole | 'OWNER' | 'HQ_ADMIN' | string;
  branchId: string;
  branchName?: string;
  active: boolean;
  createdAt: string;
  lastLogin: string;
  permissions: string[];
}

export interface SalesProduct {
  id?: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  brand: string;
  productType: string;
  variant: string;
  stock: number;
  unit: string;
  price: number;
  inventoryClass?: 'RAW_MATERIAL' | 'WORK_IN_PROGRESS' | 'FINISHED_GOOD' | string;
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
}
export interface StockMovement {
  id: string;
  companyId: number;
  branchId: string;
  sku: string;
  movementType: string;
  quantity: number;
  unit: string;
  previousBalance: number;
  newBalance: number;
  sourceReference: string;
  actorUserId: string;
  timestamp: string;
  syncStatus: string;
}
export interface InventoryOverview {
  rawMaterialStockValue: number;
  finishedGoodsStockValue: number;
  workInProgress: Array<{ sku: string; name: string; quantity: number; unit: string }>;
  lowStockMaterials: SalesProduct[];
  availableFinishedGoods: number;
  reservedFinishedGoods: number;
  recentMovements: StockMovement[];
}
export interface InventoryConfiguration {
  id: string;
  branchId: string;
  configType: 'CATEGORY' | 'UNIT' | string;
  name: string;
  baseUnit: string;
  conversionFactor: number;
  active: boolean;
  createdAt: string;
}
export interface ProductionFormulaItem {
  materialSku: string;
  materialName: string;
  quantity: number;
  unit: string;
  conversionFactor: number;
  unitCostSnapshot: number;
}
export interface ProductionFormula {
  id: string;
  branchId: string;
  formulaRef: string;
  name: string;
  outputSku: string;
  version: number;
  expectedOutput: number;
  outputUnit: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  items: ProductionFormulaItem[];
}
export interface ProductionMaterialUsage {
  materialSku: string;
  quantity: number;
  unit: string;
  appliedConversion: number;
  stockQuantity: number;
  unitCost: number;
  totalCost: number;
}
export interface ProductionBatch {
  id: string;
  branchId: string;
  batchNumber: string;
  productionDate: string;
  outputSku: string;
  formulaId: string;
  formulaVersion: number;
  expectedOutput: number;
  actualOutput: number;
  rejectedOutput: number;
  wipOutput: number;
  responsibleUserId: string;
  responsibleUserName: string;
  status: string;
  plannedItems: Array<Record<string, unknown>>;
  actualItems: Array<Record<string, unknown>>;
  materialUsage: ProductionMaterialUsage[];
  outputs: Array<{ outputSku: string; quantity: number; unit: string; outputStatus: string }>;
  wastage: Array<{ outputSku: string; quantity: number; unit: string; reason: string; responsibleUserId: string; createdAt: string }>;
  createdAt: string;
  confirmedAt: string;
  reversedAt: string;
}
export interface ProductionSummary {
  todayProduction: number;
  activeBatches: number;
  draftBatches: number;
  completedBatches: number;
  totalRejected: number;
  outputByProduct: Array<{ sku: string; quantity: number }>;
  recentActivity: ProductionBatch[];
}
export interface PurchaseItem {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
  amount: number;
}
export interface PurchaseRecord {
  id: string;
  purchaseNumber: string;
  branchId: string;
  supplier: string;
  purchaseDate: string;
  reference: string;
  paymentType: string;
  subtotal: number;
  discount: number;
  total: number;
  notes: string;
  items: PurchaseItem[];
  createdAt: string;
}

export interface SaleLineItem {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  amount: number;
}

export interface SaleRecord {
  id: string;
  saleNumber: string;
  documentType: 'SALE' | 'QUOTATION' | 'INVOICE';
  branchId: string;
  actorUserId?: string;
  actorUserName?: string;
  customerName: string;
  status: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  vatPercent?: number;
  notes?: string;
  amountPaid: number;
  paymentStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED';
  fulfilmentStatus:
    'AWAITING_PAYMENT' | 'AWAITING_RELEASE' | 'PARTIALLY_RELEASED' | 'RELEASED';
  createdAt: string;
  templateId?: string;
  templateName?: string;
  templateVersion?: number;
  templateSnapshot?: DocumentTemplateSettings;
  items: SaleLineItem[];
}

export interface PaymentRecord {
  id: string;
  saleId: string;
  branchId: string;
  amount: number;
  method: 'CASH' | 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'CARD';
  reference: string;
  verificationStatus: string;
  evidenceNote: string;
  receiptNumber: string;
  createdAt: string;
  invoiceNumber?: string;
  customerName?: string;
  cashierName?: string;
  paymentStatus?: string;
  invoiceCreatedAt?: string;
}

export interface ReceiptRecord {
  id: string;
  saleId: string;
  paymentId: string;
  receiptNumber: string;
  amount: number;
  createdAt: string;
  branchId: string;
}

export interface MaterialReleaseItem {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  remainingQuantity?: number;
  stock?: number;
}

export interface MaterialReleaseRecord {
  id: string;
  saleId: string;
  branchId: string;
  releaseNumber: string;
  status: 'PARTIALLY_RELEASED' | 'RELEASED';
  items: MaterialReleaseItem[];
  createdAt: string;
}

export interface MaterialReleaseHistoryRecord extends MaterialReleaseRecord {
  invoiceNumber: string;
  receiptNumber: string;
  customerName: string;
  releasedBy: string;
}
