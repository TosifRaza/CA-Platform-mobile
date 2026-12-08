export const getJobEmployees = (job: any): any[] => {
  if (Array.isArray(job?.employees) && job.employees.length > 0) return job.employees;
  if (job?.employeeId && typeof job.employeeId === 'object') return [job.employeeId];
  return [];
};

export const getJobWorks = (job: any): any[] => {
  if (Array.isArray(job?.works) && job.works.length > 0) return job.works;
  if (job?.workMasterId && typeof job.workMasterId === 'object') return [job.workMasterId];
  return [];
};

export const getJobDocuments = (
  job: any
): { name: string; source: string; fileName?: string }[] => {
  const seen = new Map<string, { name: string; source: string; fileName?: string }>();
  for (const w of getJobWorks(job)) {
    const defaults: string[] = Array.isArray(w?.defaultDocuments) ? w.defaultDocuments : [];
    const files: any[] = Array.isArray(w?.defaultDocumentFiles) ? w.defaultDocumentFiles : [];
    for (const docName of defaults) {
      if (!docName) continue;
      const matchedFile = files.find((f) => f.documentName === docName);
      if (!seen.has(docName)) {
        seen.set(docName, {
          name: docName,
          source: w.workName || 'Work Master',
          fileName: matchedFile?.fileName,
        });
      }
    }
  }
  const requested: any[] = Array.isArray(job?.clientWorkMappingId?.requestedDocuments)
    ? job.clientWorkMappingId.requestedDocuments
    : [];
  for (const item of requested) {
    const name = typeof item === 'string' ? item : item?.name || item?.documentName || '';
    if (name && !seen.has(name)) {
      seen.set(name, { name, source: 'Requested from Client' });
    }
  }
  return Array.from(seen.values());
};

export const getPrimaryDueDate = (job: any): string | null => {
  if (job?.dueDate) return job.dueDate;
  for (const w of getJobWorks(job)) {
    const tax = w?.taxId;
    if (tax && typeof tax === 'object') {
      if (tax.extendedDueDate) return tax.extendedDueDate;
      if (tax.originalDueDate) return tax.originalDueDate;
      if (Array.isArray(tax.filingSchedule) && tax.filingSchedule[0]?.filingDate) {
        return tax.filingSchedule[0].filingDate;
      }
    }
  }
  return null;
};
