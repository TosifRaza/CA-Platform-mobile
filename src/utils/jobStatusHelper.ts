import { AppColors } from '../theme/theme';

export type StatusTone =
  | 'emerald'
  | 'blue'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'purple'
  | 'teal'
  | 'orange'
  | 'slate';

export interface EmployeeLiveStatus {
  label: string;
  shortLabel: string;
  tone: StatusTone;
  tooltip: string;
}

export interface JobLiveStatus {
  label: string;
  subLabel?: string;
  tone: StatusTone;
}

export const getToneColors = (tone: StatusTone, colors: AppColors) => {
  switch (tone) {
    case 'emerald':
      return { bg: colors.emeraldBg, border: colors.emeraldBorder, text: colors.emerald, dot: '#10B981' };
    case 'blue':
      return { bg: colors.brandSoft, border: colors.brandBorder, text: colors.brandText, dot: '#2563EB' };
    case 'amber':
      return { bg: colors.amberBg, border: colors.amberBorder, text: colors.amber, dot: '#F59E0B' };
    case 'rose':
      return { bg: colors.roseBg, border: colors.roseBorder, text: colors.rose, dot: '#F43F5E' };
    case 'indigo':
      return { bg: colors.indigoBg, border: colors.indigoBorder, text: colors.indigo, dot: '#6366F1' };
    case 'purple':
      return { bg: colors.purpleBg, border: colors.purpleBorder, text: colors.purple, dot: '#8B5CF6' };
    case 'teal':
      return { bg: colors.tealBg, border: colors.tealBorder, text: colors.teal, dot: '#14B8A6' };
    case 'orange':
      return { bg: colors.orangeBg, border: colors.orangeBorder, text: colors.orange, dot: '#F97316' };
    default:
      return { bg: colors.slateBg, border: colors.slateBorder, text: colors.slateText, dot: '#94A3B8' };
  }
};

export const getJobStatusTone = (status?: string): StatusTone => {
  const s = String(status || '').toLowerCase();
  if (s.includes('complete') || s.includes('filed') || s.includes('accept')) return 'emerald';
  if (s.includes('progress') || s.includes('review') || s.includes('submit')) return 'blue';
  if (s.includes('pause') || s.includes('hold') || s.includes('unassigned') || s.includes('pending')) return 'amber';
  if (s.includes('overdue') || s.includes('reject')) return 'rose';
  return 'indigo';
};

export const getEmployeeLiveStatus = (
  assignment?: any,
  isAssigned: boolean = true
): EmployeeLiveStatus => {
  if (!isAssigned || assignment?.isActive === false) {
    return {
      label: 'Not Assigned',
      shortLabel: 'Not Sent',
      tone: 'slate',
      tooltip: assignment?.removedReason || 'Selected in pool, not yet assigned',
    };
  }

  if (assignment?.assignmentType === 'Doc Only') {
    return {
      label: 'Documents Only',
      shortLabel: 'Doc Only',
      tone: 'teal',
      tooltip: 'Assigned to add or modify documents only',
    };
  }

  const acc = assignment?.acceptanceStatus || 'Pending';
  const todayStatus = assignment?.todayLog?.workStatus;
  const workStatus = assignment?.workStatus;
  const isTransferred = assignment?.assignmentType === 'Transferred';

  if (acc === 'Rejected') {
    return {
      label: 'Rejected',
      shortLabel: 'Rejected',
      tone: 'rose',
      tooltip: assignment?.rejectionReason ? `Reason: ${assignment.rejectionReason}` : 'Rejected by employee',
    };
  }

  if (acc === 'Pending') {
    if (isTransferred) {
      return {
        label: 'Transferred · Pending',
        shortLabel: 'Transferred',
        tone: 'purple',
        tooltip: 'Transferred to this employee - awaiting their acceptance',
      };
    }
    return {
      label: 'Pending Acceptance',
      shortLabel: 'Pending',
      tone: 'amber',
      tooltip: 'Sent to employee - waiting for Accept or Reject',
    };
  }

  if (workStatus === 'Completed') {
    return {
      label: 'Completed',
      shortLabel: 'Done',
      tone: 'emerald',
      tooltip: 'Approved and completed',
    };
  }

  if (workStatus === 'Submitted') {
    const isPart = assignment?.submissionScope === 'My Part';
    return {
      label: isPart ? 'Part Done' : 'Submitted',
      shortLabel: isPart ? 'Part Done' : 'Submitted',
      tone: 'indigo',
      tooltip: assignment?.submissionRemarks || (isPart ? 'Completed their part' : 'Submitted for CA final approval'),
    };
  }

  if (todayStatus === 'Blocked') {
    return {
      label: 'Blocked',
      shortLabel: 'Blocked',
      tone: 'rose',
      tooltip: assignment?.todayLog?.summary || 'Blocked today',
    };
  }

  if (todayStatus === 'Did Not Start') {
    return {
      label: "Didn't Start",
      shortLabel: "Didn't Start",
      tone: 'orange',
      tooltip: assignment?.todayLog?.summary || "Accepted, but marked Didn't Start today",
    };
  }

  if (workStatus === 'Paused') {
    return {
      label: 'Paused · On Hold',
      shortLabel: 'Paused',
      tone: 'amber',
      tooltip: assignment?.todayLog?.summary || 'Work temporarily paused / on hold',
    };
  }

  if (todayStatus === 'Worked' || todayStatus === 'Completed' || workStatus === 'In Progress') {
    return {
      label: 'Working',
      shortLabel: 'Working',
      tone: 'blue',
      tooltip: assignment?.todayLog?.summary || 'Actively working on this job',
    };
  }

  return {
    label: 'Accepted · Not Started',
    shortLabel: 'Not Started',
    tone: 'emerald',
    tooltip: 'Accepted - awaiting work start or daily progress update',
  };
};

export const getJobLiveStatus = (job: any): JobLiveStatus => {
  if (!job || job.status === 'Unassigned') {
    return { label: 'Unassigned', tone: 'slate' };
  }

  const allActiveAssigns: any[] = Array.isArray(job.employeeAssignments)
    ? job.employeeAssignments.filter((a: any) => a.isActive !== false)
    : [];

  const activeAssigns = allActiveAssigns.filter((a: any) => a.assignmentType !== 'Doc Only');

  const hasIncompleteAssignee = activeAssigns.some(
    (a) =>
      a.acceptanceStatus !== 'Accepted' ||
      (a.workStatus !== 'Completed' && a.workStatus !== 'Submitted')
  );

  if (job.status === 'Completed' && !hasIncompleteAssignee) {
    return { label: 'Completed', tone: 'emerald' };
  }

  if (job.status === 'Submitted for Review' && !hasIncompleteAssignee) {
    return {
      label: 'Awaiting CA Approval',
      subLabel: 'Ready for final review',
      tone: 'indigo',
    };
  }

  if (activeAssigns.length === 0) {
    if (allActiveAssigns.length > 0) {
      return {
        label: 'Docs Only Assigned',
        subLabel: `${allActiveAssigns.length} doc contributor${allActiveAssigns.length > 1 ? 's' : ''}`,
        tone: 'teal',
      };
    }
    return { label: 'Pending Acceptance', tone: 'amber' };
  }

  const total = activeAssigns.length;
  const accepted = activeAssigns.filter((a) => a.acceptanceStatus === 'Accepted');
  const rejected = activeAssigns.filter((a) => a.acceptanceStatus === 'Rejected');
  const pending = activeAssigns.filter((a) => !a.acceptanceStatus || a.acceptanceStatus === 'Pending');

  if (rejected.length === total) {
    return {
      label: 'Rejected',
      subLabel: total > 1 ? `All ${total} rejected` : 'Needs reassignment',
      tone: 'rose',
    };
  }

  if (pending.length === total) {
    const anyTransferred = pending.some((a) => a.assignmentType === 'Transferred');
    if (anyTransferred) {
      return {
        label: 'Transferred · Pending',
        subLabel: total > 1 ? `0/${total} accepted` : 'Awaiting new assignee',
        tone: 'purple',
      };
    }
    return {
      label: 'Pending Acceptance',
      subLabel: total > 1 ? `0/${total} accepted` : 'Not yet accepted',
      tone: 'amber',
    };
  }

  if (rejected.length > 0) {
    return {
      label: 'Action Needed',
      subLabel: `${rejected.length} rejected · ${accepted.length} accepted`,
      tone: 'rose',
    };
  }

  if (pending.length > 0 && accepted.length > 0) {
    return {
      label: 'Partially Accepted',
      subLabel: `${accepted.length}/${total} accepted`,
      tone: 'amber',
    };
  }

  const submittedCount = activeAssigns.filter((a) => a.workStatus === 'Submitted').length;
  if (submittedCount > 0 && submittedCount < total) {
    return {
      label: `${submittedCount}/${total} Part Done`,
      subLabel: `Waiting on ${total - submittedCount} teammate${total - submittedCount > 1 ? 's' : ''}`,
      tone: 'indigo',
    };
  }

  const anyBlocked = accepted.some((a) => a.todayLog?.workStatus === 'Blocked');
  if (anyBlocked) {
    return { label: 'Blocked', subLabel: 'Waiting on blocker', tone: 'rose' };
  }

  if (job.status === 'Paused' || job.isWorkPushed) {
    return {
      label: 'Paused / On Hold',
      subLabel: job.workPushReason || 'Work paused by assignee',
      tone: 'amber',
    };
  }

  const anyWorked = accepted.some(
    (a) =>
      a.todayLog?.workStatus === 'Worked' ||
      a.todayLog?.workStatus === 'Completed' ||
      a.workStatus === 'In Progress'
  );
  if (anyWorked || job.status === 'In Progress') {
    return {
      label: 'In Progress',
      subLabel: total > 1 ? `${accepted.length}/${total} active` : 'Working',
      tone: 'blue',
    };
  }

  const anyPaused = accepted.some((a) => a.workStatus === 'Paused');
  if (anyPaused) {
    return {
      label: 'Paused / On Hold',
      subLabel: job.workPushReason || 'Work paused by assignee',
      tone: 'amber',
    };
  }

  const anyDidNotStart = accepted.some((a) => a.todayLog?.workStatus === 'Did Not Start');
  if (anyDidNotStart) {
    return {
      label: "Accepted · Didn't Start",
      subLabel: 'No work started today',
      tone: 'orange',
    };
  }

  return {
    label: 'Accepted · Not Started',
    subLabel: 'Awaiting work log',
    tone: 'emerald',
  };
};
