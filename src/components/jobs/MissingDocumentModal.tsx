import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { getFriendlyErrorMessage } from '../../utils/secureStorage';
import { getJobDocuments, getJobWorks } from '../../utils/jobHelpers';

interface MissingDocumentModalProps {
  visible: boolean;
  onClose: () => void;
  job: any | null;
  onCreated: () => void | Promise<void>;
}

export const MissingDocumentModal: React.FC<MissingDocumentModalProps> = ({
  visible,
  onClose,
  job,
  onCreated,
}) => {
  const { colors } = useTheme();
  const [documentName, setDocumentName] = useState('');
  const [reason, setReason] = useState('');
  const [canProceedWithoutDoc, setCanProceedWithoutDoc] = useState<boolean | null>(null);
  const [wantsClientEmail, setWantsClientEmail] = useState(true);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const clientName =
    job?.companyName || job?.clientId?.businessName || job?.clientId?.name || 'Client';
  const suggestedDocs = useMemo(
    () => (job ? getJobDocuments(job).map((d) => d.name) : []),
    [job]
  );
  const workNames = useMemo(
    () => (job ? getJobWorks(job).map((w: any) => w?.workName).filter(Boolean) : []),
    [job]
  );

  useEffect(() => {
    if (!visible || !job) return;
    setDocumentName('');
    setReason('');
    setCanProceedWithoutDoc(null);
    setWantsClientEmail(true);
    setRecipientEmail(job.clientId?.email || '');
    setEmailSubject('');
    setEmailBody('');
  }, [visible, job]);

  useEffect(() => {
    if (!job || !visible) return;
    const cleanDoc = documentName.trim() || '[Document Name]';
    const workContext = workNames.length > 0 ? workNames.join(', ') : `Job ${job.jobCode}`;
    setEmailSubject(`Document Required: ${cleanDoc} - ${clientName} (${job.jobCode})`);
    const lines = [
      `Dear ${clientName},`,
      '',
      `We are working on ${workContext} (Ref: ${job.jobCode}). We require the following document:`,
      `• Required Document: ${cleanDoc}`,
      ...(reason.trim() ? [`• Details: ${reason.trim()}`] : []),
      '',
      'Kindly share this document at your earliest convenience.',
    ];
    setEmailBody(lines.join('\n'));
  }, [documentName, reason, job, clientName, workNames, visible]);

  if (!job) return null;

  const handleSubmit = async () => {
    if (documentName.trim().length < 2) {
      Alert.alert('Required', 'Please enter or select the missing document name.');
      return;
    }
    if (canProceedWithoutDoc === null) {
      Alert.alert('Required', 'Please indicate whether you can continue working without this document.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.post('/document-requests', {
        jobId: job._id,
        documentName: documentName.trim(),
        reason: reason.trim() || undefined,
        canProceedWithoutDoc,
        wantsClientEmail,
        recipientEmail: wantsClientEmail ? recipientEmail.trim() || undefined : undefined,
        emailSubject: wantsClientEmail ? emailSubject.trim() || undefined : undefined,
        emailBody: wantsClientEmail ? emailBody.trim() || undefined : undefined,
      });
      Alert.alert('Request Submitted', res.data?.message || 'Missing document reported.');
      await onCreated();
      onClose();
    } catch (err: any) {
      Alert.alert('Failed', getFriendlyErrorMessage(err, 'Could not submit document request'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Report Missing Document</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {job.jobCode} · {clientName}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Document Name *</Text>
            <TextInput
              value={documentName}
              onChangeText={setDocumentName}
              placeholder="e.g. Bank Statement, Form 26AS"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
            {suggestedDocs.length > 0 && (
              <View style={styles.chipsWrap}>
                {suggestedDocs.map((doc) => {
                  const active = documentName.trim().toLowerCase() === doc.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={doc}
                      onPress={() => setDocumentName(doc)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.brandSoft : colors.card,
                          borderColor: active ? colors.brand : colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.chipText, { color: active ? colors.brandText : colors.textSecondary }]}>
                        {doc}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Details / Period Needed</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Optional period or clarification..."
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              Can you proceed without this document? *
            </Text>
            <View style={styles.choiceRow}>
              <TouchableOpacity
                onPress={() => setCanProceedWithoutDoc(true)}
                style={[
                  styles.choiceBtn,
                  {
                    backgroundColor: canProceedWithoutDoc === true ? colors.emeraldBg : colors.card,
                    borderColor: canProceedWithoutDoc === true ? colors.emerald : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.choiceText,
                    { color: canProceedWithoutDoc === true ? colors.emerald : colors.textPrimary },
                  ]}
                >
                  Yes, Can Proceed
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setCanProceedWithoutDoc(false)}
                style={[
                  styles.choiceBtn,
                  {
                    backgroundColor: canProceedWithoutDoc === false ? colors.roseBg : colors.card,
                    borderColor: canProceedWithoutDoc === false ? colors.rose : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.choiceText,
                    { color: canProceedWithoutDoc === false ? colors.rose : colors.textPrimary },
                  ]}
                >
                  No, Work Blocked
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.switchRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Request Client Email via CA Admin
              </Text>
              <Text style={[styles.hintText, { color: colors.textMuted }]}>
                Sends draft to Admin for review &amp; email dispatch
              </Text>
            </View>
            <Switch value={wantsClientEmail} onValueChange={setWantsClientEmail} />
          </View>

          {wantsClientEmail && (
            <>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Client Email</Text>
                <TextInput
                  value={recipientEmail}
                  onChangeText={setRecipientEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="client@company.com"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Email Subject</Text>
                <TextInput
                  value={emailSubject}
                  onChangeText={setEmailSubject}
                  style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Email Body</Text>
                <TextInput
                  value={emailBody}
                  onChangeText={setEmailBody}
                  multiline
                  numberOfLines={5}
                  textAlignVertical="top"
                  style={[styles.textarea, { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary }]}
                />
              </View>
            </>
          )}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}
          >
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={submitting || canProceedWithoutDoc === null}
            onPress={handleSubmit}
            style={[
              styles.submitBtn,
              {
                backgroundColor: colors.brand,
                opacity: submitting || canProceedWithoutDoc === null ? 0.55 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.submitText}>Submit Request</Text>
            )}
          </TouchableOpacity>
        </View>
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
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  body: { padding: 16, gap: 13, paddingBottom: 30 },
  field: { gap: 6 },
  label: { fontSize: 12.5, fontWeight: '700' },
  hintText: { fontSize: 11, marginTop: 1 },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 100,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipText: { fontSize: 11.5, fontWeight: '600' },
  choiceRow: { flexDirection: 'row', gap: 9 },
  choiceBtn: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  choiceText: { fontSize: 12.5, fontWeight: '700' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '700' },
  submitBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
  },
  submitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
