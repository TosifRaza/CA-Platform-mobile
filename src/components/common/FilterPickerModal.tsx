import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

export interface PickerOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface FilterPickerModalProps {
  visible: boolean;
  title: string;
  options: PickerOption[];
  selectedValue?: string;
  onSelect?: (value: string) => void;
  multiSelect?: boolean;
  selectedValues?: string[];
  onChangeValues?: (values: string[]) => void;
  onClose: () => void;
  searchPlaceholder?: string;
}

export const FilterPickerModal: React.FC<FilterPickerModalProps> = ({
  visible,
  title,
  options,
  selectedValue = '',
  onSelect,
  multiSelect = false,
  selectedValues = [],
  onChangeValues,
  onClose,
  searchPlaceholder = 'Search...',
}) => {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle || '').toLowerCase().includes(q)
    );
  }, [options, query]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  const handleSelect = (val: string) => {
    if (multiSelect) {
      if (val === 'All') {
        onChangeValues?.([]);
        return;
      }
      const next = selectedValues.includes(val)
        ? selectedValues.filter((v) => v !== val)
        : [...selectedValues, val];
      onChangeValues?.(next);
      return;
    }
    setQuery('');
    onSelect?.(val);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.cardSolid, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <SafeAreaView style={styles.safeInner}>
            <View style={[styles.header, { borderBottomColor: colors.border }]}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
              <TouchableOpacity onPress={handleClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={[styles.searchWrap, { backgroundColor: colors.bg, borderColor: colors.border }]}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.textPrimary }]}
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={() => setQuery('')}>
                  <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filtered}
              keyExtractor={(item) => item.value || item.label}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No matching options
                </Text>
              }
              renderItem={({ item }) => {
                const active = multiSelect
                  ? item.value === 'All'
                    ? selectedValues.length === 0
                    : selectedValues.includes(item.value)
                  : item.value === selectedValue;
                return (
                  <TouchableOpacity
                    onPress={() => handleSelect(item.value)}
                    style={[
                      styles.row,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: active ? colors.brandSoft : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.rowTextWrap}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.rowLabel,
                          { color: active ? colors.brandText : colors.textPrimary },
                        ]}
                      >
                        {item.label}
                      </Text>
                      {!!item.subtitle && (
                        <Text numberOfLines={1} style={[styles.rowSub, { color: colors.textMuted }]}>
                          {item.subtitle}
                        </Text>
                      )}
                    </View>
                    {multiSelect ? (
                      <Ionicons
                        name={active ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={active ? colors.brand : colors.textMuted}
                      />
                    ) : (
                      active && <Ionicons name="checkmark-circle" size={20} color={colors.brand} />
                    )}
                  </TouchableOpacity>
                );
              }}
            />

            {multiSelect && (
              <View style={[styles.multiFooter, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
                <TouchableOpacity
                  onPress={() => onChangeValues?.([])}
                  style={[styles.footerClearBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
                >
                  <Text style={[styles.footerClearText, { color: colors.textSecondary }]}>
                    Reset
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleClose}
                  style={[styles.footerDoneBtn, { backgroundColor: colors.brand }]}
                >
                  <Text style={styles.footerDoneText}>
                    Apply{selectedValues.length > 0 ? ` (${selectedValues.length})` : ''}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '78%',
    minHeight: '42%',
  },
  safeInner: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    padding: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTextWrap: {
    flex: 1,
    marginRight: 10,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: 30,
    fontSize: 13,
  },
  multiFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  footerClearBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  footerClearText: { fontSize: 13, fontWeight: '700' },
  footerDoneBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
  },
  footerDoneText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
