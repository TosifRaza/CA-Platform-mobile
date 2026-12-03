import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocalUploadAsset } from '../types';
import {
  ensureExtension,
  inferMimeType,
  isSupportedUploadFile,
} from './fileHelper';

const WHATSAPP_DIR_URI_KEY = 'ca_proflow_mobile_wp_dir_uri';

export const ACCEPTED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/csv',
  'application/zip',
];

export const pickFilesFromSystem = async (multiple = false): Promise<LocalUploadAsset[]> => {
  const result = await DocumentPicker.getDocumentAsync({
    type: ACCEPTED_DOCUMENT_MIME_TYPES,
    multiple,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.length) return [];

  return result.assets.map((asset) => {
    const cleanName = ensureExtension(asset.name || 'document', asset.mimeType);
    return {
      uri: asset.uri,
      name: cleanName,
      mimeType: inferMimeType(cleanName, asset.mimeType),
      size: asset.size,
      source: 'file',
    };
  });
};

export const pickImagesFromGallery = async (
  multiple = false,
  source: 'gallery' | 'whatsapp' = 'gallery'
): Promise<LocalUploadAsset[]> => {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(
      'Permission Required',
      'Please allow photo library access to import images.'
    );
    return [];
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: multiple,
    quality: 0.92,
    defaultTab: 'albums',
  });

  if (result.canceled || !result.assets?.length) return [];

  return result.assets.map((asset, idx) => {
    const rawName = asset.fileName || `photo_${Date.now()}_${idx + 1}.jpg`;
    const cleanName = ensureExtension(rawName, asset.mimeType || 'image/jpeg');
    return {
      uri: asset.uri,
      name: cleanName,
      mimeType: inferMimeType(cleanName, asset.mimeType || 'image/jpeg'),
      size: asset.fileSize,
      source,
    };
  });
};

export const captureImageFromCamera = async (): Promise<LocalUploadAsset | null> => {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission Required', 'Please allow camera access to scan a document.');
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.9,
  });

  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const rawName = asset.fileName || `scan_${Date.now()}.jpg`;
  const cleanName = ensureExtension(rawName, asset.mimeType || 'image/jpeg');

  return {
    uri: asset.uri,
    name: cleanName,
    mimeType: inferMimeType(cleanName, asset.mimeType || 'image/jpeg'),
    size: asset.fileSize,
    source: 'camera',
  };
};

export const pickFromWhatsAppFolderSAF = async (
  forceSelectFolder = false
): Promise<{ folderName: string; files: LocalUploadAsset[] } | null> => {
  let dirUri = forceSelectFolder ? null : await AsyncStorage.getItem(WHATSAPP_DIR_URI_KEY);
  let directory: Directory | null = null;

  if (dirUri) {
    try {
      const candidate = new Directory(dirUri);
      if (candidate.exists) {
        directory = candidate;
      }
    } catch {
      directory = null;
    }
  }

  if (!directory) {
    directory = await Directory.pickDirectoryAsync();
    if (!directory) return null;
    try {
      await AsyncStorage.setItem(WHATSAPP_DIR_URI_KEY, directory.uri);
    } catch {
      // ignore storage error
    }
  }

  const entries = directory.list();
  const matchedFiles: LocalUploadAsset[] = [];

  for (const entry of entries) {
    if (entry instanceof File) {
      const name = entry.name || 'whatsapp_file';
      const mime = inferMimeType(name, entry.type);
      if (!isSupportedUploadFile(name, mime)) continue;
      matchedFiles.push({
        uri: entry.uri,
        name: ensureExtension(name, mime),
        mimeType: mime,
        size: entry.size || undefined,
        source: 'whatsapp',
      });
    }
  }

  // Sort most readable / newest-looking names first
  matchedFiles.sort((a, b) => b.name.localeCompare(a.name));

  return {
    folderName: directory.name || 'WhatsApp Folder',
    files: matchedFiles,
  };
};

export const clearSavedWhatsAppFolder = async () => {
  await AsyncStorage.removeItem(WHATSAPP_DIR_URI_KEY);
};
