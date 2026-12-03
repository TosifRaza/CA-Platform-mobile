import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApiBaseUrl, TOKEN_STORAGE_KEY } from '../services/api';

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv',
  zip: 'application/zip',
};

export const SUPPORTED_DOC_EXTENSIONS = Object.keys(EXT_TO_MIME);

export const inferMimeType = (fileName?: string | null, rawMime?: string | null): string => {
  const cleaned = (rawMime || '').trim().toLowerCase();
  if (cleaned === 'image/jpg') return 'image/jpeg';
  if (
    cleaned &&
    cleaned !== 'application/octet-stream' &&
    Object.values(EXT_TO_MIME).includes(cleaned)
  ) {
    return cleaned;
  }

  const name = (fileName || '').toLowerCase();
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = name.slice(dotIdx + 1);
    if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }

  if (cleaned.startsWith('image/')) return 'image/jpeg';
  return cleaned || 'application/octet-stream';
};

export const isSupportedUploadFile = (fileName?: string | null, mimeType?: string | null): boolean => {
  const resolved = inferMimeType(fileName, mimeType);
  if (Object.values(EXT_TO_MIME).includes(resolved)) return true;
  const name = (fileName || '').toLowerCase();
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx !== -1 && EXT_TO_MIME[name.slice(dotIdx + 1)]) return true;
  return false;
};

export const ensureExtension = (fileName: string, mimeType?: string | null): string => {
  const trimmed = (fileName || 'document').trim();
  if (/\.[a-zA-Z0-9]{2,5}$/.test(trimmed)) return trimmed;
  const resolved = inferMimeType(trimmed, mimeType);
  const matched = Object.entries(EXT_TO_MIME).find(([, m]) => m === resolved);
  return matched ? `${trimmed}.${matched[0]}` : `${trimmed}.pdf`;
};

export const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const formatDate = (val?: string | null): string => {
  if (!val) return '-';
  const match = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatDateTime = (val?: string | null): string => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const toDocumentCode = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase() || 'DOCUMENT';

/**
 * Ensures any content:// or SAF URI is copied into app cache as a file:// URI
 * so FormData multipart upload works reliably on Android & iOS.
 */
export const normalizeFileUriForUpload = async (
  uri: string,
  fileName: string
): Promise<string> => {
  if (Platform.OS === 'web' || uri.startsWith('file://')) {
    return uri;
  }
  try {
    const safeName = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const sourceFile = new File(uri);
    const cacheTarget = new File(Paths.cache, safeName);
    await sourceFile.copy(cacheTarget);
    return cacheTarget.uri;
  } catch {
    return uri;
  }
};

export const buildUploadFormDataFile = async (asset: {
  uri: string;
  name: string;
  mimeType?: string | null;
}) => {
  const cleanName = ensureExtension(asset.name, asset.mimeType);
  const mimeType = inferMimeType(cleanName, asset.mimeType);
  const uploadUri = await normalizeFileUriForUpload(asset.uri, cleanName);
  return {
    uri: uploadUri,
    name: cleanName,
    type: mimeType,
  } as any;
};

export const downloadAndOpenDocument = async (
  docId: string,
  fileName: string,
  mimeType: string | null | undefined,
  mode: 'preview' | 'share'
) => {
  const baseUrl = await getApiBaseUrl();
  const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
  const safeName = ensureExtension(fileName.replace(/[^a-zA-Z0-9._-]/g, '_'), mimeType);
  const target = new File(Paths.cache, `${docId}_${safeName}`);

  const downloaded = await File.downloadFileAsync(
    `${baseUrl}/documents/${docId}/download`,
    target,
    {
      idempotent: true,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }
  );

  const resolvedMime = inferMimeType(safeName, mimeType);

  if (mode === 'preview' && Platform.OS !== 'web') {
    try {
      const canPrev = await downloaded.canPreview({ mimeType: resolvedMime });
      if (canPrev) {
        await downloaded.preview({ mimeType: resolvedMime, title: fileName });
        return;
      }
    } catch {
      // Fall through to system share sheet
    }
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(downloaded.uri, {
      mimeType: resolvedMime,
      dialogTitle: fileName,
    });
  } else {
    throw new Error('Sharing/preview is unavailable on this device');
  }
};

export const exportCsvFile = async (csvContent: string, fileName: string) => {
  if (Platform.OS === 'web') {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }

  const target = new File(Paths.cache, fileName);
  target.writeSync(csvContent);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Job View CSV',
    });
  } else {
    throw new Error('Sharing is unavailable on this device');
  }
};
