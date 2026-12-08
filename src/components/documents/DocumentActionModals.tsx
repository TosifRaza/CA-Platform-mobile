import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import {
  ClientDocumentRecord,
  DocumentTypeOption,
  LocalUploadAsset,
} from '../../types';
import {
  buildUploadFormDataFile,
  formatFileSize,
  toDocumentCode,
} from '../../utils/fileHelper';
import {
  captureImageFromCamera,
  pickFilesFromSystem,
  pickImagesFromGallery,
} from '../../utils/mediaPickerHelper';

export const getDocDisplayName = (doc: ClientDocumentRecord) =>
  doc.documentName || doc.categoryId?.name || doc.originalName || 'Document';

export const getClientDisplayName = (client?: ClientDocumentRecord['clientId']) => {
  if (!client) return 'Unassigned';
  return client.businessName || client.name || 'Client';
};

/* ---------- 1. Upload / Replace File Modal ---------- */
interface UploadDocFileModalProps {
  doc: ClientDocumentRecord | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onImportFromWhatsApp?: (doc: ClientDocumentRecord) => void;
}

export const UploadDocFileModal: React.FC<UploadDocFileModalProps> = ({
  doc,
  onClose,
  onSaved,
  onImportFromWhatsApp,
}) => {
  const { colors } = useTheme();
  const [file, setFile] = useState<LocalUploadAsset | null>(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (doc) {
      setFile(null);
      setRemarks(doc.description || '');
    }
  }, [doc]);

  if (!doc) return null;

  const handleSubmit = async () => {
    if (!file) {
      Alert.alert('File Required', 'Please select a file or photo first.');
      return;
    }
    try {
      setSaving(true);
      const formData = new FormData();
      const filePart = await buildUploadFormDataFile(file);
      formData.append('file', filePart);
      formData.append('availabilityStatus', 'Available');
      if (remarks.trim()) formData.append('description', remarks.trim());
      if (doc.isVirtualMissing || doc._id.startsWith('required:')) {
        const cid = doc.clientId?._id;
        if (!cid) {
          throw new Error('Please select a client first.');
        }
        formData.append('clientId', cid);
        formData.append('documentName', getDocDisplayName(doc));
        await api.post('/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        await api.put(`/documents/${doc._id}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      Alert.alert('Uploaded', `"${getDocDisplayName(doc)}" marked Available.`);
      onClose();
      await onSaved();
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || 'Failed to upload file');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={Boolean(doc)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {doc.originalName ? 'Replace File' : 'Upload File'}
            </Text>
            <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
              {getClientDisplayName(doc.clientId)} · {getDocDisplayName(doc)}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.sourceRow}>
            <TouchableOpacity
              onPress={async () => {
                const picked = await pickFilesFromSystem(false);
                if (picked[0]) setFile(picked[0]);
              }}
              style={[styles.sourceBtn, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}
            >
              <Ionicons name="document-outline" size={20} color={colors.brand} />
              <Text style={[styles.sourceBtnText, { color: colors.brandText }]}>Files</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={async () => {
                const picked = await pickImagesFromGallery(false);
                if (picked[0]) setFile(picked[0]);
              }}
              style={[styles.sourceBtn, { backgroundColor: colors.purpleBg, borderColor: colors.purpleBorder }]}
            >
              <Ionicons name="images-outline" size={20} color={colors.purple} />
              <Text style={[styles.sourceBtnText, { color: colors.purple }]}>Gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={async () => {
                const shot = await captureImageFromCamera();
                if (shot) setFile(shot);
              }}
              style={[styles.sourceBtn, { backgroundColor: colors.tealBg, borderColor: colors.tealBorder }]}
            >
              <Ionicons name="camera-outline" size={20} color={colors.teal} />
              <Text style={[styles.sourceBtnText, { color: colors.teal }]}>Camera</Text>
            </TouchableOpacity>
          </View>

          {onImportFromWhatsApp && (
            <TouchableOpacity
              onPress={() => {
                const targetDoc = doc;
                onClose();
                onImportFromWhatsApp(targetDoc);
              }}
              style={[
                styles.wpQuickBtn,
                { backgroundColor: colors.whatsappBg, borderColor: colors.whatsappBorder },
              ]}
            >
              <Ionicons name="logo-whatsapp" size={18} color={colors.whatsapp} />
              <Text style={[styles.wpQuickText, { color: colors.whatsappDark }]}>
                Import this file from WhatsApp (WP)
              </Text>
            </TouchableOpacity>
          )}

          {file && (
            <View style={[styles.selectedFileCard, { backgroundColor: colors.card, borderColor: colors.emeraldBorder }]}>
              <Ionicons name="checkmark-circle" size={20} color={colors.emerald} />
              <View style={styles.flex}>
                <Text numberOfLines={1} style={[styles.fileName, { color: colors.textPrimary }]}>
                  {file.name}
                </Text>
                <Text style={[styles.sub, { color: colors.textMuted }]}>
                  {formatFileSize(file.size)} · {file.mimeType}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setFile(null)}>
                <Ionicons name="close-circle" size={20} color={colors.rose} />
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Remarks (Optional)</Text>
            <TextInput
              value={remarks}
              onChangeText={setRemarks}
              placeholder="e.g. Verified copy received"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
              ]}
            />
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.border }]}>
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={saving || !file}
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.brand, opacity: saving || !file ? 0.5 : 1 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Upload &amp; Mark Available</Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

/* ---------- 2. Edit Document Modal ---------- */
interface EditDocModalProps {
  doc: ClientDocumentRecord | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const EditDocModal: React.FC<EditDocModalProps> = ({ doc, onClose, onSaved }) => {
  const { colors } = useTheme();
  const [mode, setMode] = useState<'upload' | 'not_available'>('upload');
  const [file, setFile] = useState<LocalUploadAsset | null>(null);
  const [remarks, setRemarks] = useState('');
  const [internalCheck, setInternalCheck] = useState<'Pending' | 'Not Available Internally'>(
    'Pending'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!doc) return;
    const isAvail =
      doc.availabilityStatus !== 'Not Available' && Boolean(doc.filename || doc.originalName);
    setMode(isAvail ? 'upload' : 'not_available');
    setFile(null);
    setRemarks(doc.description || '');
    setInternalCheck(
      doc.internalCheckStatus === 'Not Available Internally'
        ? 'Not Available Internally'
        : 'Pending'
    );
  }, [doc]);

  if (!doc) return null;

  const handleSave = async () => {
    try {
      setSaving(true);
      const formData = new FormData();
      formData.append('description', remarks.trim());

      if (mode === 'upload') {
        if (file) {
          const filePart = await buildUploadFormDataFile(file);
          formData.append('file', filePart);
          formData.append('availabilityStatus', 'Available');
        } else if (doc.availabilityStatus === 'Not Available') {
          Alert.alert('File Needed', 'Choose a file to upload, or keep status as Not Available.');
          setSaving(false);
          return;
        }
      } else {
        formData.append('availabilityStatus', 'Not Available');
        formData.append('internalCheckStatus', internalCheck);
      }

      await api.put(`/documents/${doc._id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      Alert.alert('Updated', 'Document record updated.');
      onClose();
      await onSaved();
    } catch (err: any) {
      Alert.alert('Update Failed', err?.response?.data?.message || 'Failed to update document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={Boolean(doc)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Edit Document</Text>
            <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
              {getClientDisplayName(doc.clientId)} · {getDocDisplayName(doc)}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Availability Status</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                onPress={() => setMode('upload')}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: mode === 'upload' ? colors.brandSoft : colors.card,
                    borderColor: mode === 'upload' ? colors.brand : colors.border,
                  },
                ]}
              >
                <Text style={[styles.modeText, { color: mode === 'upload' ? colors.brandText : colors.textSecondary }]}>
                  Available
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setMode('not_available');
                  setFile(null);
                }}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: mode === 'not_available' ? colors.amberBg : colors.card,
                    borderColor: mode === 'not_available' ? colors.amber : colors.border,
                  },
                ]}
              >
                <Text style={[styles.modeText, { color: mode === 'not_available' ? colors.amber : colors.textSecondary }]}>
                  Not Available
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {mode === 'upload' ? (
            <TouchableOpacity
              onPress={async () => {
                const picked = await pickFilesFromSystem(false);
                if (picked[0]) setFile(picked[0]);
              }}
              style={[styles.attachBox, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name="cloud-upload-outline" size={18} color={colors.brand} />
              <Text numberOfLines={1} style={[styles.fileName, { color: colors.textPrimary }]}>
                {file
                  ? `${file.name} (${formatFileSize(file.size)})`
                  : doc.originalName
                  ? `Current: ${doc.originalName} (tap to replace)`
                  : 'Choose file...'}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Internal Check Status</Text>
              <View style={styles.modeRow}>
                <TouchableOpacity
                  onPress={() => setInternalCheck('Pending')}
                  style={[
                    styles.modeBtn,
                    {
                      backgroundColor: internalCheck === 'Pending' ? colors.amberBg : colors.card,
                      borderColor: internalCheck === 'Pending' ? colors.amber : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.modeText, { color: colors.textPrimary }]}>Pending Check</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setInternalCheck('Not Available Internally')}
                  style={[
                    styles.modeBtn,
                    {
                      backgroundColor:
                        internalCheck === 'Not Available Internally' ? colors.indigoBg : colors.card,
                      borderColor:
                        internalCheck === 'Not Available Internally' ? colors.indigo : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.modeText, { color: colors.textPrimary }]}>
                    Ready to Email
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Remarks</Text>
            <TextInput
              value={remarks}
              onChangeText={setRemarks}
              multiline
              numberOfLines={3}
              placeholder="Add optional notes..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.textarea,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
              ]}
            />
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.border }]}>
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            style={[styles.primaryBtn, { backgroundColor: colors.brand, opacity: saving ? 0.55 : 1 }]}
          >
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Save Changes</Text>}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

/* ---------- 3. Send Email Request Modal ---------- */
interface EmailRequestModalProps {
  doc: ClientDocumentRecord | null;
  onClose: () => void;
  onSent: () => Promise<void>;
}

export const EmailRequestModal: React.FC<EmailRequestModalProps> = ({ doc, onClose, onSent }) => {
  const { colors } = useTheme();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!doc) return;
    setMessage(
      `Dear ${getClientDisplayName(doc.clientId)},\n\nWe checked our internal records and could not find your "${getDocDisplayName(doc)}". Kindly share a clear copy of this document at your earliest convenience so we can proceed smoothly with your compliance work.\n\nThank you.`
    );
  }, [doc]);

  if (!doc) return null;

  const handleSend = async () => {
    try {
      setSending(true);
      const res = await api.post(`/documents/${doc._id}/request-email`, { customMessage: message });
      Alert.alert('Email Queued', res.data?.message || 'Email request queued for client.');
      onClose();
      await onSent();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Failed to prepare email request');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={Boolean(doc)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Request Document from Client</Text>
            <Text numberOfLines={1} style={[styles.sub, { color: colors.textMuted }]}>
              {getDocDisplayName(doc)} · {getClientDisplayName(doc.clientId)}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={[styles.emailMetaBox, { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder }]}>
            <Text style={[styles.emailMetaLine, { color: colors.textPrimary }]}>
              To: {doc.clientId?.email || 'No email saved in Client Master'}
            </Text>
            <Text style={[styles.emailMetaLine, { color: colors.textPrimary }]}>
              Subject: Document Required: {getDocDisplayName(doc)} - {getClientDisplayName(doc.clientId)}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Message</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              multiline
              numberOfLines={6}
              style={[
                styles.textarea,
                {
                  minHeight: 150,
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
            />
          </View>
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.border }]}>
            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSend}
            disabled={sending}
            style={[styles.primaryBtn, { backgroundColor: colors.brand }]}
          >
            {sending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Send Email Request</Text>}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

/* ---------- 4. Document Type Create / Rename Modal ---------- */
interface DocTypeModalProps {
  visible: boolean;
  editing: DocumentTypeOption | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const DocTypeModal: React.FC<DocTypeModalProps> = ({
  visible,
  editing,
  onClose,
  onSaved,
}) => {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setName(editing?.name || '');
  }, [visible, editing]);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Required', 'Enter a document type name.');
      return;
    }
    try {
      setSaving(true);
      if (editing) {
        await api.put(`/document-categories/${editing._id}`, {
          name: trimmed,
          code: toDocumentCode(trimmed),
        });
      } else {
        await api.post('/document-categories', {
          name: trimmed,
          code: toDocumentCode(trimmed),
        });
      }
      onClose();
      await onSaved();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.message || 'Could not save document type');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.dialogOverlay}>
        <View style={[styles.dialogCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {editing ? 'Rename Document Type' : 'Add Document Type'}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. PAN Card, GST Certificate, Bank Statement"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.textPrimary },
            ]}
          />
          <View style={styles.dialogBtns}>
            <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.border }]}>
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[styles.primaryBtn, { backgroundColor: colors.brand }]}
            >
              <Text style={styles.primaryText}>{saving ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  body: { padding: 16, gap: 16 },
  sourceRow: { flexDirection: 'row', gap: 10 },
  sourceBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  sourceBtnText: { fontSize: 12.5, fontWeight: '700' },
  wpQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 13,
    paddingVertical: 12,
  },
  wpQuickText: { fontSize: 13, fontWeight: '700' },
  selectedFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 13,
    borderWidth: 1,
    padding: 12,
  },
  fileName: { fontSize: 13, fontWeight: '700' },
  field: { gap: 7 },
  label: { fontSize: 13, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 13.5,
    minHeight: 88,
    textAlignVertical: 'top',
  },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '700' },
  attachBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 13,
  },
  emailMetaBox: { borderWidth: 1, borderRadius: 13, padding: 13, gap: 6 },
  emailMetaLine: { fontSize: 12.5, fontWeight: '600' },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1 },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: { fontSize: 13.5, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  dialogCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  dialogBtns: { flexDirection: 'row', gap: 10 },
});
