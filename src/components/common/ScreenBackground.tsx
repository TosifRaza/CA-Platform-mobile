import React from 'react';
import { ImageBackground, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const BG_IMAGE = require('../../../assets/ca-light-bg.jpg');

interface ScreenBackgroundProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

export const ScreenBackground: React.FC<ScreenBackgroundProps> = ({ children, style }) => {
  const { isDark, colors } = useTheme();

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: isDark ? colors.bg : '#D6E2F2' },
        style,
      ]}
    >
      <ImageBackground
        source={BG_IMAGE}
        resizeMode="cover"
        style={styles.bg}
        imageStyle={{ opacity: isDark ? 0.08 : 0.84 }}
      >
        {!isDark && <View pointerEvents="none" style={styles.lightDepthWash} />}
        {children}
      </ImageBackground>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  bg: { flex: 1 },
  lightDepthWash: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(140, 172, 214, 0.16)',
  },
});
