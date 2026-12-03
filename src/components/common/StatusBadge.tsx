import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { getToneColors, StatusTone } from '../../utils/jobStatusHelper';

interface StatusBadgeProps {
  label: string;
  tone: StatusTone;
  showDot?: boolean;
  compact?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone,
  showDot = false,
  compact = false,
}) => {
  const { colors } = useTheme();
  const c = getToneColors(tone, colors);

  return (
    <View
      style={[
        styles.badge,
        compact && styles.compact,
        { backgroundColor: c.bg, borderColor: c.border },
      ]}
    >
      {showDot && <View style={[styles.dot, { backgroundColor: c.dot }]} />}
      <Text
        numberOfLines={1}
        style={[styles.text, compact && styles.compactText, { color: c.text }]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  compact: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
  compactText: {
    fontSize: 10,
  },
});
