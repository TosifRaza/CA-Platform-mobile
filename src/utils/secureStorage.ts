import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const TOKEN_STORAGE_KEY = 'ca_proflow_mobile_token';

export const setSecureToken = async (token: string): Promise<void> => {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
  // Ensure no legacy plaintext token remains in AsyncStorage
  await AsyncStorage.removeItem(TOKEN_STORAGE_KEY).catch(() => {});
};

export const getSecureToken = async (): Promise<string | null> => {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(TOKEN_STORAGE_KEY);
  }
  const secureVal = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
  if (secureVal) return secureVal;
  // One-time migration from legacy AsyncStorage if present
  const legacy = await AsyncStorage.getItem(TOKEN_STORAGE_KEY).catch(() => null);
  if (legacy) {
    await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, legacy).catch(() => {});
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY).catch(() => {});
    return legacy;
  }
  return null;
};

export const deleteSecureToken = async (): Promise<void> => {
  if (Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
  }
  await AsyncStorage.removeItem(TOKEN_STORAGE_KEY).catch(() => {});
};

export const getFriendlyErrorMessage = (err: any, fallback = 'Something went wrong'): string => {
  const status = err?.response?.status;
  const serverMsg = err?.response?.data?.message;
  if (status === 401) {
    return serverMsg || 'Your session has expired. Please sign in again.';
  }
  if (status === 403) {
    return serverMsg || 'You do not have permission to perform this action.';
  }
  if (err?.code === 'ECONNABORTED' || String(err?.message || '').toLowerCase().includes('timeout')) {
    return 'Request timed out. The server is responding slowly — please try again.';
  }
  if (!err?.response && (err?.message === 'Network Error' || err?.code === 'ERR_NETWORK')) {
    return 'Network unavailable. Please check your Wi-Fi connection and backend server.';
  }
  return serverMsg || err?.message || fallback;
};
