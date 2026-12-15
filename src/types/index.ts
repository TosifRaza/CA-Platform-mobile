export type UserRole =
  | 'Super Admin'
  | 'CA Admin'
  | 'Manager'
  | 'Employee'
  | 'Doc Only'
  | 'Revoked'
  | 'Viewer';

export const isAdminRole = (role?: string): boolean =>
  role === 'Super Admin' || role === 'CA Admin' || role === 'Manager';

export const isTopAdminRole = (role?: string): boolean =>
  role === 'Super Admin' || role === 'CA Admin';

export const isDocOnlyRole = (role?: string): boolean => role === 'Doc Only';

export interface User {
  id: string;
  _id?: string;
  name: string;
  email: string;
  role: UserRole;
  employeeId?: string | null;
  avatar?: string;
  status: 'active' | 'inactive';
}

export interface Organization {
  id: string;
  _id?: string;
  name: string;
  logo?: string;
  settings?: {
    defaultFinancialYear?: string;
    defaultTheme?: 'light' | 'dark' | 'system';
    timeZone?: string;
    dateFormat?: string;
    reminderDaysBefore?: number;
  };
}

export interface ClientItem {
  _id: string;
  clientCode: string;
  name: string;
  businessName?: string;
  pan?: string;
  gstin?: string;
  email?: string;
  mobile?: string;
  alternateMobile?: string;
  secondaryEmail?: string;
  designation?: string;
  status?: string;
}

export interface EmployeeItem {
  _id: string;
  id?: string;
  employeeCode?: string;
  name: string;
  email?: string;
  mobile?: string;
  designation?: string;
  department?: string;
  status?: string;
}

export interface DocumentTypeOption {
  _id: string;
  name: string;
  code?: string;
  createdAt?: string;
}

export interface ClientDocumentRecord {
  _id: string;
  clientId?: {
    _id: string;
    name: string;
    businessName?: string;
    clientCode?: string;
    pan?: string;
    email?: string;
    mobile?: string;
  } | null;
  categoryId?: {
    _id: string;
    name: string;
    code?: string;
  } | null;
  documentName?: string;
  availabilityStatus?: 'Available' | 'Not Available';
  internalCheckStatus?: 'Pending' | 'Not Available Internally' | null;
  emailRequestedAt?: string | null;
  filename?: string | null;
  originalName?: string | null;
  mimeType?: string | null;
  fileSize?: number;
  description?: string | null;
  uploadedBy?: { _id: string; name: string } | null;
  createdAt?: string;
  updatedAt?: string;
  isVirtualMissing?: boolean;
}

export interface LocalUploadAsset {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  source?: 'file' | 'gallery' | 'camera' | 'whatsapp';
}

export interface SubWorkNode {
  id: string;
  workName: string;
  taxId?: string | null;
  children?: SubWorkNode[];
}

export type JobTypeOption = 'Client Work' | 'In House' | 'Outhouse' | 'Others' | 'Internal';

export interface EmployeeAccountSecurityItem {
  employeeId: string | null;
  userId: string | null;
  employeeCode: string;
  name: string;
  email: string;
  mobile: string;
  designation: string;
  department: string;
  role: string;
  hasPortalAccount: boolean;
  loginEnabled: boolean;
  status: 'active' | 'blocked';
  portalPassword: string | null;
}

export const normalizeJobType = (jobType?: string | null): string =>
  jobType === 'Internal' ? 'In House' : jobType || 'Client Work';
