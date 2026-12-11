import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  deleteSecureToken,
  getSecureToken,
  TOKEN_STORAGE_KEY,
} from '../utils/secureStorage';

export { TOKEN_STORAGE_KEY };
export const USER_STORAGE_KEY = 'ca_proflow_mobile_user';
export const ORG_STORAGE_KEY = 'ca_proflow_mobile_org';
export const API_URL_STORAGE_KEY = 'ca_proflow_mobile_api_url';

export const getDefaultApiUrl = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost ||
    '';

  if (hostUri && Platform.OS !== 'web') {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:5001/api/v1`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5001/api/v1';
  }
  return 'http://localhost:5001/api/v1';
};

let currentBaseUrl = getDefaultApiUrl();

export const normalizeApiUrl = (raw: string): string => {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return getDefaultApiUrl();
  if (trimmed.endsWith('/api/v1')) return trimmed;
  if (trimmed.endsWith('/api')) return `${trimmed}/v1`;
  return `${trimmed}/api/v1`;
};

export const getApiBaseUrl = async (): Promise<string> => {
  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    if (saved) {
      currentBaseUrl = normalizeApiUrl(saved);
    } else {
      currentBaseUrl = getDefaultApiUrl();
    }
  } catch {
    currentBaseUrl = getDefaultApiUrl();
  }
  api.defaults.baseURL = currentBaseUrl;
  return currentBaseUrl;
};

export const setApiBaseUrl = async (url: string): Promise<string> => {
  const normalized = normalizeApiUrl(url);
  currentBaseUrl = normalized;
  api.defaults.baseURL = normalized;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, normalized);
  return normalized;
};

export const resetApiBaseUrl = async (): Promise<string> => {
  await AsyncStorage.removeItem(API_URL_STORAGE_KEY);
  const def = getDefaultApiUrl();
  currentBaseUrl = def;
  api.defaults.baseURL = def;
  return def;
};

export const testServerHealth = async (candidateUrl?: string): Promise<{ ok: boolean; message: string }> => {
  const base = candidateUrl ? normalizeApiUrl(candidateUrl) : currentBaseUrl;
  const root = base.replace(/\/api\/v1$/, '');
  try {
    const res = await axios.get(`${root}/api/health`, { timeout: 6000 });
    if (res.data?.status === 'ok') {
      return { ok: true, message: `Connected (${res.data.service || 'CA ProFlow API'})` };
    }
    return { ok: false, message: 'Unexpected health response' };
  } catch (err: any) {
    return {
      ok: false,
      message: err?.message || 'Cannot reach backend server',
    };
  }
};

export const api = axios.create({
  baseURL: currentBaseUrl,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler: ((reason?: string) => void) | null = null;
export const registerUnauthorizedHandler = (fn: ((reason?: string) => void) | null) => {
  unauthorizedHandler = fn;
};

api.interceptors.request.use(async (config) => {
  config.baseURL = currentBaseUrl;
  const token = await getSecureToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const url: string = error?.config?.url || '';
    const isLoginOrRegister =
      url.includes('/auth/login') || url.includes('/auth/register');
    if (error?.response?.status === 401 && !isLoginOrRegister) {
      await deleteSecureToken();
      await AsyncStorage.multiRemove([USER_STORAGE_KEY, ORG_STORAGE_KEY]);
      const msg =
        error?.response?.data?.message ||
        'Your session has expired. Please sign in again.';
      unauthorizedHandler?.(msg);
    }
    return Promise.reject(error);
  }
);

export default api;
