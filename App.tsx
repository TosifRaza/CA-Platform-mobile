import React from 'react';
import Constants from 'expo-constants';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ShareIntentProvider } from 'expo-share-intent';
import { ThemeProvider } from './src/context/ThemeContext';
import { AuthProvider } from './src/context/AuthContext';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  // expo-share-intent needs a native module that is not included in Expo Go.
  // Keep the rest of the app usable there; custom development/production
  // builds still initialize share intent normally.
  const disableShareIntent = Constants.appOwnership === 'expo';

  return (
    <SafeAreaProvider>
      <ShareIntentProvider options={{ resetOnBackground: false, disabled: disableShareIntent }}>
        <ThemeProvider>
          <AuthProvider>
            <AppNavigator />
          </AuthProvider>
        </ThemeProvider>
      </ShareIntentProvider>
    </SafeAreaProvider>
  );
}
