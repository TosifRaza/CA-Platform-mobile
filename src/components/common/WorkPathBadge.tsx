import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

interface WorkPathBadgeProps {
  workName: string;
  variant?: 'blue' | 'emerald' | 'purple' | 'plain';
  completed?: boolean;
}

export const WorkPathBadge: React.FC<WorkPathBadgeProps> = ({
  workName,
  variant = 'blue',
  completed = false,
}) => {
  const { colors } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);

  const segments = String(workName || 'Work')
    .split(' › ')
    .map((s) => s.trim())
    .filter(Boolean);

  const isDrilled = segments.length > 1;
  const rootName = segments[0] || workName;
  const leafName = segments[segments.length - 1] || workName;
  const middleCount = Math.max(0, segments.length - 2);
  const canInspect = isDrilled || String(workName || '').length >= 28;

  const palette =
    variant === 'emerald'
      ? { bg: colors.emeraldBg, border: colors.emeraldBorder, text: colors.emerald }
      : variant === 'purple'
        ? { bg: colors.purpleBg, border: colors.purpleBorder, text: colors.purple }
        : variant === 'plain'
          ? { bg: colors.cardSecondary, border: colors.border, text: colors.textPrimary }
          : { bg: colors.brandSoft, border: colors.brandBorder, text: colors.brandText };

  const content = (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      {completed && (
        <Ionicons name="checkmark-circle" size={12} color={palette.text} />
      )}
      {isDrilled ? (
        <View style={styles.drilledRow}>
          <Text numberOfLines={1} style={[styles.rootText, { color: palette.text }]}>
            {rootName}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={11}
            color={palette.text}
            style={styles.chev}
          />
          {middleCount > 0 && (
            <>
              <View style={[styles.midBadge, { backgroundColor: colors.card, borderColor: palette.border }]}>
                <Text style={[styles.midBadgeText, { color: palette.text }]}>
                  +{middleCount}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={11}
                color={palette.text}
                style={styles.chev}
              />
            </>
          )}
          <Text numberOfLines={1} style={[styles.leafText, { color: palette.text }]}>
            {leafName}
          </Text>
        </View>
      ) : (
        <Text numberOfLines={1} style={[styles.singleText, { color: palette.text }]}>
          {workName || 'Work'}
        </Text>
      )}
    </View>
  );

  if (!canInspect) {
    return content;
  }

  return (
    <>
      <TouchableOpacity activeOpacity={0.75} onPress={() => setModalOpen(true)}>
        {content}
      </TouchableOpacity>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setModalOpen(false)}
          style={styles.backdrop}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[styles.modalCard, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <Ionicons name="git-branch-outline" size={15} color={colors.brand} />
                <Text style={[styles.modalHeading, { color: colors.textMuted }]}>
                  WORK HIERARCHY ({segments.length} {segments.length === 1 ? 'LEVEL' : 'LEVELS'})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.treeScroll} contentContainerStyle={styles.treeList}>
              {segments.map((seg, idx) => {
                const isLast = idx === segments.length - 1;
                return (
                  <View
                    key={`${seg}-${idx}`}
                    style={[styles.treeRow, { paddingLeft: Math.min(idx, 5) * 14 }]}
                  >
                    {idx > 0 && (
                      <Text style={[styles.connector, { color: colors.brand }]}>└</Text>
                    )}
                    <View
                      style={[
                        styles.levelPill,
                        {
                          backgroundColor: isLast ? colors.brand : colors.cardSecondary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.levelPillText,
                          { color: isLast ? '#FFFFFF' : colors.textMuted },
                        ]}
                      >
                        {idx === 0 ? 'Root' : `L${idx}`}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.segText,
                        {
                          color: isLast ? colors.textPrimary : colors.textSecondary,
                          fontWeight: isLast ? '700' : '500',
                        },
                      ]}
                    >
                      {seg}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  drilledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  rootText: {
    fontSize: 11,
    fontWeight: '500',
    opacity: 0.78,
    maxWidth: 96,
    flexShrink: 1,
  },
  chev: {
    opacity: 0.55,
  },
  midBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
  },
  midBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  leafText: {
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  singleText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 10,
    maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  treeScroll: {
    maxHeight: 260,
  },
  treeList: {
    gap: 7,
  },
  treeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connector: {
    fontSize: 11,
    fontWeight: '700',
  },
  levelPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  levelPillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  segText: {
    flex: 1,
    fontSize: 12.5,
  },
});
