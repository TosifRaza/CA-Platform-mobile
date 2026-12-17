import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { BottomTabBar, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useShareIntentContext } from 'expo-share-intent';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { isAdminRole, isDocOnlyRole, LocalUploadAsset } from '../types';
import { ensureExtension, inferMimeType } from '../utils/fileHelper';
import { LoginScreen } from '../screens/LoginScreen';
import { JobViewScreen } from '../screens/JobViewScreen';
import { JobDetailsScreen, JobDetailsRouteParams } from '../screens/JobDetailsScreen';
import { EmployeePortalScreen } from '../screens/EmployeePortalScreen';
import { DocumentsScreen } from '../screens/DocumentsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ClientWorkMappingScreen } from '../screens/ClientWorkMappingScreen';

type JobViewStackParamList = {
  JobViewList: undefined;
  JobDetails: JobDetailsRouteParams;
};

type EmployeeStackParamList = {
  EmployeeJobsList: undefined;
  JobDetails: JobDetailsRouteParams;
};

type RootTabParamList = {
  JobView: undefined;
  ClientWorkMapping: undefined;
  MyJobs: undefined;
  DailyLog: undefined;
  Documents: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();
const JobStack = createNativeStackNavigator<JobViewStackParamList>();
const EmployeeStack = createNativeStackNavigator<EmployeeStackParamList>();
const navigationRef = createNavigationContainerRef<RootTabParamList>();

const WhatsAppJumpContext = createContext<
  ((clientId: string, presetDocName?: string) => void) | undefined
>(undefined);

const JobDetailsRouteScreen: React.FC = () => {
  const openWhatsApp = useContext(WhatsAppJumpContext);
  return <JobDetailsScreen onOpenWhatsAppImportForClient={openWhatsApp} />;
};

const JobViewStackNavigator: React.FC = () => (
  <JobStack.Navigator screenOptions={{ headerShown: false }}>
    <JobStack.Screen name="JobViewList" component={JobViewScreen} />
    <JobStack.Screen name="JobDetails" component={JobDetailsRouteScreen} />
  </JobStack.Navigator>
);

const EmployeeJobsListScreen: React.FC = () => <EmployeePortalScreen mode="jobs" />;
const EmployeeDailyLogScreen: React.FC = () => <EmployeePortalScreen mode="daily-log" />;

const EmployeeStackNavigator: React.FC = () => (
  <EmployeeStack.Navigator screenOptions={{ headerShown: false }}>
    <EmployeeStack.Screen name="EmployeeJobsList" component={EmployeeJobsListScreen} />
    <EmployeeStack.Screen name="JobDetails" component={JobDetailsRouteScreen} />
  </EmployeeStack.Navigator>
);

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

  const handleClearSharedAssets = useCallback(() => {
    lastShareSignature.current = '';
    resetShareIntent();
    setWpLaunchSignal(null);
  }, [resetShareIntent]);

  const handleOpenWhatsAppForClient = useCallback((clientId: string, presetDocName?: string) => {
    setWpLaunchSignal({
      nonce: Date.now(),
      clientId,
      presetDocName,
    });
    if (navigationRef.isReady()) {
      navigationRef.navigate('Documents');
    }
  }, []);

  if (isLoading) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.brand} />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </View>
    );
  }

  if (!isAuthenticated || user?.role === 'Revoked') {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoginScreen pendingWhatsAppFilesCount={incomingAssets.length} />
      </>
    );
  }

  const isAdmin = isAdminRole(user?.role);
  const docOnly = isDocOnlyRole(user?.role);
  const initialRoute: keyof RootTabParamList = docOnly
    ? 'Documents'
    : isAdmin
    ? 'JobView'
    : 'MyJobs';

  return (
    <WhatsAppJumpContext.Provider value={handleOpenWhatsAppForClient}>
      <NavigationContainer ref={navigationRef} key={user?.role || 'auth'}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Tab.Navigator
          initialRouteName={initialRoute}
          tabBar={(props) => (
            <View style={{ backgroundColor: colors.cardSolid }}>
              <BottomTabBar {...props} />
              <View
                style={[
                  styles.brandFooterBar,
                  {
                    backgroundColor: isDark ? '#0B1730' : '#0E244D',
                    paddingBottom: Math.max(insets.bottom, 6),
                  },
                ]}
              >
                <Text style={styles.brandFooterText}>Build Trust. Ensure Compliance.</Text>
              </View>
            </View>
          )}
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: isDark ? '#60A5FA' : '#0F2952',
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: {
              backgroundColor: colors.cardSolid,
              borderTopColor: colors.border,
              height: 58,
              paddingBottom: 6,
              paddingTop: 6,
            },
            tabBarLabelStyle: {
              fontSize: 11.5,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused, color, size }) => {
              if (route.name === 'JobView' || route.name === 'MyJobs') {
                return (
                  <Ionicons
                    name={focused ? 'briefcase' : 'briefcase-outline'}
                    size={size}
                    color={color}
                  />
                );
              }
              if (route.name === 'ClientWorkMapping') {
                return (
                  <Ionicons
                    name={focused ? 'layers' : 'layers-outline'}
                    size={size}
                    color={color}
                  />
                );
              }
              if (route.name === 'DailyLog') {
                return (
                  <Ionicons
                    name={focused ? 'clipboard' : 'clipboard-outline'}
                    size={size}
                    color={color}
                  />
                );
              }
              if (route.name === 'Settings') {
                return (
                  <Ionicons
                    name={focused ? 'settings' : 'settings-outline'}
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
          {isAdmin && (
            <Tab.Screen
              name="JobView"
              options={{ title: 'Job View' }}
              component={JobViewStackNavigator}
            />
          )}

          {isAdmin && (
            <Tab.Screen
              name="ClientWorkMapping"
              options={{ title: 'Mapping' }}
              component={ClientWorkMappingScreen}
            />
          )}

          {!isAdmin && !docOnly && (
            <Tab.Screen
              name="MyJobs"
              options={{ title: 'My Jobs' }}
              component={EmployeeStackNavigator}
            />
          )}

          {!isAdmin && !docOnly && (
            <Tab.Screen
              name="DailyLog"
              options={{ title: 'Daily Log' }}
              component={EmployeeDailyLogScreen}
            />
          )}

          <Tab.Screen name="Documents" options={{ title: 'Documents' }}>
            {() => (
              <DocumentsScreen
                wpLaunchSignal={wpLaunchSignal}
                onClearSharedAssets={handleClearSharedAssets}
              />
            )}
          </Tab.Screen>

          <Tab.Screen
            name="Settings"
            options={{ title: 'Settings' }}
            component={SettingsScreen}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </WhatsAppJumpContext.Provider>
  );
};

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandFooterBar: {
    borderTopWidth: 1.5,
    borderTopColor: '#D4AF37',
    paddingTop: 5,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandFooterText: {
    color: 'rgba(226, 232, 240, 0.88)',
    fontSize: 11,
    fontStyle: 'italic',
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
