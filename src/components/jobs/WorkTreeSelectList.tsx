import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { SubWorkNode } from '../../types';
import { collectAllSubWorkIds, makeSubWorkId } from '../../utils/workTreeHelpers';

interface WorkTreeSelectListProps {
  works: any[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  lockedMap?: Map<string, string>;
  lockedBadgePrefix?: string;
  emptyMessage?: string;
}

export const WorkTreeSelectList: React.FC<WorkTreeSelectListProps> = ({
  works,
  selectedIds,
  onChange,
  lockedMap,
  lockedBadgePrefix = 'In Job',
  emptyMessage = 'No works available.',
}) => {
  const { colors } = useTheme();
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  const toggleExpand = (key: string) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleRootWork = (work: any) => {
    const rootId = String(work._id || work.id);
    if (lockedMap?.has(rootId)) return;

    const allSubIds = collectAllSubWorkIds(rootId, work.subWorks);
    const isEntireSelected = selectedIds.includes(rootId);

    if (isEntireSelected) {
      const removeSet = new Set([rootId, ...allSubIds]);
      onChange(selectedIds.filter((id) => !removeSet.has(id)));
    } else {
      const subSet = new Set(allSubIds);
      const cleaned = selectedIds.filter((id) => !subSet.has(id));
      onChange([...cleaned, rootId]);
    }
  };

  const toggleSubWork = (work: any, subNode: SubWorkNode) => {
    const rootId = String(work._id || work.id);
    const compositeId = makeSubWorkId(rootId, subNode.id);
    if (lockedMap?.has(compositeId) || lockedMap?.has(rootId)) return;

    const allSubIds = collectAllSubWorkIds(rootId, work.subWorks);
    const isRootEntireSelected = selectedIds.includes(rootId);

    if (isRootEntireSelected) {
      const remainingSubs = allSubIds.filter(
        (id) => id !== compositeId && !lockedMap?.has(id)
      );
      const withoutRoot = selectedIds.filter((id) => id !== rootId);
      onChange(Array.from(new Set([...withoutRoot, ...remainingSubs])));
      return;
    }

    if (selectedIds.includes(compositeId)) {
      onChange(selectedIds.filter((id) => id !== compositeId));
    } else {
      onChange([...selectedIds, compositeId]);
    }
  };

  const renderSubNodes = (
    work: any,
    nodes: SubWorkNode[],
    depth: number
  ): React.ReactNode => {
    const rootId = String(work._id || work.id);
    const isRootLocked = Boolean(lockedMap?.has(rootId));
    const isRootEntireSelected = selectedIds.includes(rootId);

    return nodes.map((sub) => {
      const compositeId = makeSubWorkId(rootId, sub.id);
      const existingLock =
        lockedMap?.get(compositeId) || (isRootLocked ? lockedMap?.get(rootId) : undefined);
      const isLocked = Boolean(existingLock);
      const isChecked = isRootEntireSelected || selectedIds.includes(compositeId);
      const hasKids = Array.isArray(sub.children) && sub.children.length > 0;
      const expandKey = compositeId;
      const isExpanded = expandedMap[expandKey] ?? true;

      return (
        <View key={compositeId}>
          <View
            style={[
              styles.nodeRow,
              {
                paddingLeft: 12 + depth * 16,
                backgroundColor: isChecked ? colors.brandSoft : 'transparent',
                opacity: isLocked ? 0.55 : 1,
              },
            ]}
          >
            {hasKids ? (
              <TouchableOpacity onPress={() => toggleExpand(expandKey)} hitSlop={8}>
                <Ionicons
                  name={isExpanded ? 'chevron-down' : 'chevron-forward'}
                  size={14}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            ) : (
              <View style={styles.indentSpacer} />
            )}

            <TouchableOpacity
              disabled={isLocked}
              onPress={() => toggleSubWork(work, sub)}
              style={styles.nodeTap}
            >
              <Ionicons
                name={isChecked ? 'checkbox' : 'square-outline'}
                size={18}
                color={isChecked ? colors.brand : colors.textMuted}
              />
              <Text numberOfLines={1} style={[styles.subText, { color: colors.textPrimary }]}>
                {sub.workName}
              </Text>
              {isLocked && !!existingLock && (
                <View style={[styles.lockChip, { backgroundColor: colors.amberBg, borderColor: colors.amberBorder }]}>
                  <Text style={[styles.lockChipText, { color: colors.amber }]}>
                    {lockedBadgePrefix} {existingLock}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
          {hasKids && isExpanded && renderSubNodes(work, sub.children!, depth + 1)}
        </View>
      );
    });
  };

  if (!works.length) {
    return (
      <View style={[styles.emptyWrap, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>{emptyMessage}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.listWrap, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {works.map((work, idx) => {
        const rootId = String(work._id || work.id);
        const subNodes: SubWorkNode[] = Array.isArray(work.subWorks) ? work.subWorks : [];
        const hasSubs = subNodes.length > 0;
        const isExpanded = expandedMap[rootId] ?? false;
        const existingLock = lockedMap?.get(rootId);
        const isLocked = Boolean(existingLock);
        const allSubIds = collectAllSubWorkIds(rootId, subNodes);
        const isEntireSelected = selectedIds.includes(rootId);
        const selectedSubCount = allSubIds.filter((sid) => selectedIds.includes(sid)).length;
        const isPartial = !isEntireSelected && selectedSubCount > 0;

        return (
          <View
            key={rootId}
            style={idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : undefined}
          >
            <View
              style={[
                styles.nodeRow,
                {
                  backgroundColor: isEntireSelected || isPartial ? colors.brandSoft : 'transparent',
                  opacity: isLocked ? 0.55 : 1,
                },
              ]}
            >
              {hasSubs ? (
                <TouchableOpacity onPress={() => toggleExpand(rootId)} hitSlop={8}>
                  <Ionicons
                    name={isExpanded ? 'chevron-down' : 'chevron-forward'}
                    size={15}
                    color={colors.textSecondary}
                  />
                </TouchableOpacity>
              ) : (
                <View style={styles.indentSpacer} />
              )}

              <TouchableOpacity
                disabled={isLocked}
                onPress={() => toggleRootWork(work)}
                style={styles.nodeTap}
              >
                <Ionicons
                  name={
                    isEntireSelected
                      ? 'checkbox'
                      : isPartial
                      ? 'remove-circle'
                      : 'square-outline'
                  }
                  size={19}
                  color={isEntireSelected || isPartial ? colors.brand : colors.textMuted}
                />
                <View style={styles.rootLabelWrap}>
                  <Text numberOfLines={1} style={[styles.rootText, { color: colors.textPrimary }]}>
                    {work.workName}
                  </Text>
                  {!!work.category && (
                    <Text numberOfLines={1} style={[styles.catText, { color: colors.textMuted }]}>
                      {work.category}
                      {hasSubs ? ` · ${allSubIds.length} sub-works` : ''}
                    </Text>
                  )}
                </View>
                {isLocked && !!existingLock && (
                  <View style={[styles.lockChip, { backgroundColor: colors.amberBg, borderColor: colors.amberBorder }]}>
                    <Text style={[styles.lockChipText, { color: colors.amber }]}>
                      {lockedBadgePrefix} {existingLock}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {hasSubs && isExpanded && renderSubNodes(work, subNodes, 1)}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  listWrap: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyWrap: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12,
  },
  nodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 6,
  },
  indentSpacer: {
    width: 15,
  },
  nodeTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  rootLabelWrap: {
    flex: 1,
    minWidth: 0,
  },
  rootText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  catText: {
    fontSize: 10.5,
    marginTop: 1,
  },
  subText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  lockChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  lockChipText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
});
