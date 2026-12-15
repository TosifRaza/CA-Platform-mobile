import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { workMatchesSearch } from '../../utils/workTreeHelpers';
import { FilterPickerModal, PickerOption } from '../common/FilterPickerModal';
import { WorkTreeSelectList } from './WorkTreeSelectList';

interface QuickAddMappingModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (mapping: any) => void | Promise<void>;
  editingMapping?: any | null;
  existingMappings?: any[];
}

export const QuickAddMappingModal: React.FC<QuickAddMappingModalProps> = ({
  visible,
  onClose,
  onCreated,
  editingMapping = null,
  existingMappings = [],
}) => {
  const { colors } = useTheme();
  const [clients, setClients] = useState<any[]>([]);
  const [works, setWorks] = useState<any[]>([]);
  const [loadingDeps, setLoadingDeps] = useState(false);

  const [clientId, setClientId] = useState('');
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [workGivenDate, setWorkGivenDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workSearch, setWorkSearch] = useState('');
  const [selectedWorkIds, setSelectedWorkIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const isEditing = Boolean(editingMapping?._id);

  useEffect(() => {
    if (!visible) return;
    if (editingMapping?._id) {
      const cId =
        typeof editingMapping.clientId === 'object'
          ? editingMapping.clientId?._id || editingMapping.clientId?.id || ''
          : editingMapping.clientId || '';
      const rawDate = editingMapping.workGivenDate || editingMapping.createdAt;
      setClientId(String(cId));
      setWorkGivenDate(
        rawDate ? String(rawDate).slice(0, 10) : new Date().toISOString().slice(0, 10)
      );
      setSelectedWorkIds(
        Array.isArray(editingMapping.workMasterIds)
          ? editingMapping.workMasterIds.map(String)
          : []
      );
    } else {
      setClientId('');
      setSelectedWorkIds([]);
      setWorkGivenDate(new Date().toISOString().slice(0, 10));
    }
    setWorkSearch('');
    setLoadingDeps(true);
    Promise.all([
      api.get('/clients?limit=200').catch(() => ({ data: { data: { clients: [] } } })),
      api.get('/work-masters?limit=200').catch(() => ({ data: { data: { works: [] } } })),
    ])
      .then(([cRes, wRes]) => {
        setClients(cRes.data?.data?.clients || []);
        setWorks((wRes.data?.data?.works || []).filter((w: any) => w.status === 'Active'));
      })
      .finally(() => setLoadingDeps(false));
  }, [visible, editingMapping]);

  const lockedWorkMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!clientId || existingMappings.length === 0) return map;
    for (const m of existingMappings) {
      if (editingMapping?._id && String(m._id) === String(editingMapping._id)) continue;
      const mClientId = typeof m.clientId === 'object' ? m.clientId?._id : m.clientId;
      if (String(mClientId || '') !== String(clientId)) continue;
      const activeIds = Array.isArray(m.activeWorkMasterIds)
        ? m.activeWorkMasterIds.map(String)
        : Array.isArray(m.workMasterIds)
        ? m.workMasterIds.map(String)
        : [];
      for (const wid of activeIds) {
        if (!map.has(wid)) map.set(wid, m.mappingCode || 'Mapped');
      }
    }
    return map;
  }, [existingMappings, clientId, editingMapping]);

  useEffect(() => {
    if (lockedWorkMap.size === 0) return;
    setSelectedWorkIds((prev) => prev.filter((id) => !lockedWorkMap.has(String(id))));
  }, [lockedWorkMap]);

  const filteredWorks = useMemo(
    () => works.filter((w) => workMatchesSearch(w, workSearch)),
    [works, workSearch]
  );

  const selectedClient = clients.find((c) => String(c._id) === String(clientId));

  const clientOptions: PickerOption[] = clients.map((c) => ({
    value: c._id,
    label: c.businessName ? `${c.businessName} (${c.name})` : c.name,
    subtitle: [c.clientCode, c.mobile].filter(Boolean).join(' · '),
  }));

  const handleSubmit = async () => {
    if (!clientId) {
      Alert.alert('Required', 'Please select a Client.');
      return;
    }
    if (selectedWorkIds.length === 0) {
      Alert.alert('Required', 'Please select at least 1 Work.');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        clientId,
        workMasterIds: selectedWorkIds,
        workGivenDate: workGivenDate.trim() || undefined,
      };
      const res = isEditing
        ? await api.put(`/client-work-mappings/${editingMapping._id}`, payload)
        : await api.post('/client-work-mappings', payload);
      const saved = res.data?.data;
      Alert.alert(
        isEditing ? 'Mapping Updated' : 'Mapping Created',
        isEditing
          ? `Mapping ${saved?.mappingCode || editingMapping?.mappingCode || ''} updated.`
          : `Mapping ${saved?.mappingCode || ''} saved.`
      );
      await onCreated(saved);
      onClose();
    } catch (err: any) {
      Alert.alert(
        'Failed',
        err?.response?.data?.message ||
          (isEditing ? 'Failed to update client work mapping' : 'Failed to create client work mapping')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.brandSoft }]}>
              <Ionicons name="layers" size={18} color={colors.brand} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                {isEditing ? 'Edit Client Work Mapping' : 'New Client Work Mapping'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {isEditing
                  ? `${editingMapping?.mappingCode || ''} · Update mapped works & date`
                  : 'Select client, legal works & work given date'}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.bg }]}>
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Client *</Text>
            <TouchableOpacity
              onPress={() => setClientPickerOpen(true)}
              style={[styles.pickerBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Text
                numberOfLines={1}
                style={[styles.pickerText, { color: selectedClient ? colors.textPrimary : colors.textMuted }]}
              >
                {selectedClient
                  ? selectedClient.businessName
                    ? `${selectedClient.businessName} (${selectedClient.name})`
                    : selectedClient.name
                  : '-- Select Client --'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Work Given Date (YYYY-MM-DD)</Text>
            <TextInput
              value={workGivenDate}
              onChangeText={setWorkGivenDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Select Works ({selectedWorkIds.length} selected) *
              </Text>
              {selectedWorkIds.length > 0 && (
                <TouchableOpacity onPress={() => setSelectedWorkIds([])}>
                  <Text style={[styles.clearText, { color: colors.rose }]}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="search" size={15} color={colors.textMuted} />
              <TextInput
                value={workSearch}
                onChangeText={setWorkSearch}
                placeholder="Search works or sub-works..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.textPrimary }]}
              />
              {workSearch.length > 0 && (
                <TouchableOpacity onPress={() => setWorkSearch('')}>
                  <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {loadingDeps ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator color={colors.brand} />
              </View>
            ) : (
              <WorkTreeSelectList
                works={filteredWorks}
                selectedIds={selectedWorkIds}
                onChange={setSelectedWorkIds}
                lockedMap={lockedWorkMap.size > 0 ? lockedWorkMap : undefined}
                lockedBadgePrefix="Mapped"
                emptyMessage="No active works found."
              />
            )}
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={saving}
            onPress={handleSubmit}
            style={[styles.submitBtn, { backgroundColor: colors.brand, opacity: saving ? 0.6 : 1 }]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                <Text style={styles.submitText}>{isEditing ? 'Update Mapping' : 'Save Mapping'}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <FilterPickerModal
          visible={clientPickerOpen}
          title="Select Client"
          options={clientOptions}
          selectedValue={clientId}
          onSelect={(val) => setClientId(val)}
          onClose={() => setClientPickerOpen(false)}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 14, paddingBottom: 30 },
  field: { gap: 7 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12.5, fontWeight: '700' },
  clearText: { fontSize: 11.5, fontWeight: '700' },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  pickerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, padding: 0 },
  loaderBox: { paddingVertical: 24, alignItems: 'center' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '700' },
  submitBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  submitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
