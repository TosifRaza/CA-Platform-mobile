import React from 'react';
import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const HEADER_BG = require('../../../assets/ca-header-bg.jpg');

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  rightContent?: React.ReactNode;
  fullWidthContent?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  subtitle,
  icon = 'briefcase',
  rightContent,
  fullWidthContent,
}) => {
  const { user, organization } = useAuth();
  const { isDark, colors } = useTheme();

  return (
    <View style={[styles.safe, { backgroundColor: colors.cardSolid, borderBottomColor: colors.border }]}>
      <ImageBackground
        source={HEADER_BG}
        resizeMode="cover"
        imageStyle={{ opacity: isDark ? 0.08 : 0.92 }}
      >
        <SafeAreaView edges={['top']}>
          <View style={styles.row}>
            {fullWidthContent ? (
              fullWidthContent
            ) : (
              <>
                <View style={styles.brandWrap}>
                  <View style={[styles.logoBox, { backgroundColor: colors.brand }]}>
                    <Ionicons name={icon} size={18} color="#FFFFFF" />
                  </View>
                  <View style={styles.titleWrap}>
                    <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
                      {title}
                    </Text>
                    <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textMuted }]}>
                      {subtitle || organization?.name || user?.name || 'CA ProFlow'}
                    </Text>
                  </View>
                </View>
                {Boolean(rightContent) && <View style={styles.rightWrap}>{rightContent}</View>}
              </>
            )}
          </View>
        </SafeAreaView>
      </ImageBackground>
    </View>
  );
};

const styles = StyleSheet.create({
  safe: {
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 10,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
});
