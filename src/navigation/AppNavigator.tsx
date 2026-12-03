import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useShareIntentContext } from 'expo-share-intent';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { isDocOnlyRole, LocalUploadAsset } from '../types';
import { ensureExtension, inferMimeType } from '../utils/fileHelper';
import { LoginScreen } from '../screens/LoginScreen';
import { JobViewScreen } from '../screens/JobViewScreen';
import { DocumentsScreen } from '../screens/DocumentsScreen';

type RootTabParamList = {
  JobView: undefined;
  Documents: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();
const navigationRef = createNavigationContainerRef<RootTabParamList>();

export const AppNavigator: React.FC = () => {
  const { isAuthenticated, isLoading, user } = useAuth();
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  const [wpLaunchSignal, setWpLaunchSignal] = useState<{
    nonce: number;
    clientId?: string;
    presetDocName?: string;
    sharedAssets?: LocalUploadAsset[];
  } | null>(null);

  const lastShareSignature = useRef<string>('');

  const incomingAssets: LocalUploadAsset[] = useMemo(() => {
    if (!hasShareIntent || !shareIntent?.files?.length) return [];
    return shareIntent.files.map((f, idx) => {
      const rawName = f.fileName || `whatsapp_file_${idx + 1}`;
      const cleanName = ensureExtension(rawName, f.mimeType);
      return {
        uri: f.path,
        name: cleanName,
        mimeType: inferMimeType(cleanName, f.mimeType),
        size: f.size ?? undefined,
        source: 'whatsapp',
      };
    });
  }, [hasShareIntent, shareIntent]);

  useEffect(() => {
    if (!isAuthenticated || incomingAssets.length === 0) return;
    const signature = incomingAssets.map((a) => `${a.uri}:${a.name}`).join('|');
    if (signature === lastShareSignature.current) return;
    lastShareSignature.current = signature;

    setWpLaunchSignal({
      nonce: Date.now(),
      sharedAssets: incomingAssets,
    });

    if (navigationRef.isReady()) {
      navigationRef.navigate('Documents');
    }
  }, [isAuthenticated, incomingAssets]);

  const handleClearSharedAssets = () => {
    lastShareSignature.current = '';
    resetShareIntent();
    setWpLaunchSignal(null);
  };

  const handleOpenWhatsAppForClient = (clientId: string, presetDocName?: string) => {
    setWpLaunchSignal({
      nonce: Date.now(),
      clientId,
      presetDocName,
    });
    if (navigationRef.isReady()) {
      navigationRef.navigate('Documents');
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.brand} />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoginScreen pendingWhatsAppFilesCount={incomingAssets.length} />
      </>
    );
  }

  const docOnly = isDocOnlyRole(user?.role);

  return (
    <NavigationContainer ref={navigationRef}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        initialRouteName={docOnly ? 'Documents' : 'JobView'}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.brand,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            // Edge-to-edge Android places the system navigation controls in
            // this area. Keep the tabs above them on gesture and 3-button nav.
            height: 62 + insets.bottom,
            paddingBottom: Math.max(insets.bottom, 8),
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: '700',
          },
          tabBarIcon: ({ focused, color, size }) => {
            if (route.name === 'JobView') {
              return (
                <Ionicons
                  name={focused ? 'briefcase' : 'briefcase-outline'}
                  size={size}
                  color={color}
                />
              );
            }
            return (
              <Ionicons
                name={focused ? 'folder-open' : 'folder-open-outline'}
                size={size}
                color={color}
              />
            );
          },
        })}
      >
        {!docOnly && (
          <Tab.Screen name="JobView" options={{ title: 'Job View' }}>
            {() => (
              <JobViewScreen onOpenWhatsAppImportForClient={handleOpenWhatsAppForClient} />
            )}
          </Tab.Screen>
        )}

        <Tab.Screen name="Documents" options={{ title: 'Documents' }}>
          {() => (
            <DocumentsScreen
              wpLaunchSignal={wpLaunchSignal}
              onClearSharedAssets={handleClearSharedAssets}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
