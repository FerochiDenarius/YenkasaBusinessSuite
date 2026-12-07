import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  Printer,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import {
  ApiRequestError,
  schoolFeesApi,
  schoolRecordsApi,
  defaultSchoolReceiptTemplate,
  type SchoolFeeAssignmentDraft,
  type SchoolFeeItem,
  type SchoolPayment,
  type SchoolFeePeriods,
  type SchoolFeeStatement,
  type SchoolFeeStudent,
  type SchoolPaymentDraft,
  type SchoolPaymentMethod,
  type SchoolPaymentResult,
  type SchoolReceiptTemplate,
  type SchoolRecord,
} from '../../renderer/api';
import { useSchoolAuth } from './school-auth';
import './school-fees.css';

type PageTab = 'collect' | 'history' | 'manage';
type PendingPayment = { fingerprint: string; key: string };
type AssignmentTargets = Awaited<
  ReturnType<typeof schoolFeesApi.assignmentTargets>
>;

const money = (pesewas: number) =>
  new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency: 'GHS',
    minimumFractionDigits: 2,
  }).format(pesewas / 100);

function parsePesewas(input: string): number | null {
  const normalized = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

function displayName(record: SchoolFeeStudent) {
  return record.fullName || record.studentNumber;
}

function dataValue(record: SchoolRecord, key: string) {
  return String(record.data[key] ?? '');
}

function studentFromPayment(payment: SchoolPayment): SchoolFeeStudent {
  return {
    id: payment.studentId,
    studentNumber: payment.studentNumber,
    fullName: payment.studentName,
    className: payment.snapshot.className,
    stream: payment.snapshot.stream,
    status: 'ACTIVE',
    photoRef: payment.snapshot.schoolLogoRef,
    photoDataUrl: '',
  };
}

function readPendingPayment(): PendingPayment | null {
  try {
    const saved = JSON.parse(
      localStorage.getItem('school-fees-pending-payment') || 'null',
    ) as PendingPayment | null;
    return saved?.fingerprint && saved.key ? saved : null;
  } catch {
    return null;
  }
}

function receiptDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-GH');
}

export function SchoolFeesPage() {
  const { identity } = useSchoolAuth();
  const session = identity?.session;
  const staffPermissions =
    identity?.kind === 'staff' ? identity.session.permissions : [];
  const isOwner = identity?.kind === 'owner';
  const canCreatePayment =
    Boolean(isOwner) || staffPermissions.includes('school_payments_create');
  const canViewHistory =
    Boolean(isOwner) || staffPermissions.includes('school_payments_view');
  const canManageFees =
    Boolean(isOwner) ||
    staffPermissions.includes('school_fee_assignments_manage');
  const canReversePayments =
    Boolean(isOwner) || staffPermissions.includes('school_payments_reverse');
  const canPrintReceipts =
    Boolean(isOwner) || staffPermissions.includes('school_receipts_print');
  const cashierName =
    identity?.kind === 'owner'
      ? identity.session.fullName
      : identity?.kind === 'staff'
        ? identity.session.fullName
        : 'Cashier';

  const [tab, setTab] = useState<PageTab>('collect');
  const [periods, setPeriods] = useState<SchoolFeePeriods | null>(null);
  const [academicYearId, setAcademicYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [selectedStudent, setSelectedStudent] =
    useState<SchoolFeeStudent | null>(null);
  const [studentQuery, setStudentQuery] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [studentClasses, setStudentClasses] = useState<string[]>([]);
  const [classError, setClassError] = useState('');
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [studentMatches, setStudentMatches] = useState<SchoolFeeStudent[]>([]);
  const [statement, setStatement] = useState<SchoolFeeStatement | null>(null);
  const [selectedFees, setSelectedFees] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] =
    useState<SchoolPaymentMethod>('cash');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [pageError, setPageError] = useState('');
  const [paymentResult, setPaymentResult] =
    useState<SchoolPaymentResult | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [receiptTemplate, setReceiptTemplate] =
    useState<SchoolReceiptTemplate>(defaultSchoolReceiptTemplate);
  const [pendingPayment, setPendingPayment] =
    useState<PendingPayment | null>(readPendingPayment);
  const [resolvingPending, setResolvingPending] = useState(false);
  const submissionLock = useRef(false);
  const pendingPaymentRef = useRef<PendingPayment | null>(pendingPayment);

  useEffect(() => {
    let active = true;
    schoolRecordsApi
      .list('school-settings')
      .then((records) => {
        if (!active) return;
        const saved = records.find(
          (record) => record.recordKey === 'RECEIPT_TEMPLATE',
        )?.data.receiptTemplate;
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
          setReceiptTemplate({
            ...defaultSchoolReceiptTemplate,
            ...(saved as Partial<SchoolReceiptTemplate>),
          });
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setPageError(
            reason instanceof Error
              ? `Unable to load the school receipt template: ${reason.message}`
              : 'Unable to load the school receipt template.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [session]);

  const [history, setHistory] = useState<SchoolPayment[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<SchoolPayment | null>(
    null,
  );
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const [assignmentTargets, setAssignmentTargets] =
    useState<AssignmentTargets | null>(null);
  const [assignments, setAssignments] = useState<SchoolRecord[]>([]);
  const [editingAssignment, setEditingAssignment] =
    useState<SchoolRecord | null>(null);
  const [assignmentTarget, setAssignmentTarget] = useState<'student' | 'class'>(
    'student',
  );
  const [assignmentStudentId, setAssignmentStudentId] = useState('');
  const [assignmentClass, setAssignmentClass] = useState('');
  const [assignmentDescription, setAssignmentDescription] = useState('');
  const [assignmentAmount, setAssignmentAmount] = useState('');
  const [assignmentDueDate, setAssignmentDueDate] = useState('');
  const [confirmClassAssignment, setConfirmClassAssignment] = useState(false);
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const [assignmentError, setAssignmentError] = useState('');

  const academicYear = periods?.academicYears.find(
    (year) => year.id === academicYearId,
  );
  const term = academicYear?.periods.find((period) => period.id === termId);
  const fees = statement?.fees ?? [];
  const selectedFeeItems = fees.filter((fee) => selectedFees.includes(fee.id));
  const paymentTypes = Array.from(new Set(fees.filter(fee => fee.balancePesewas > 0).map(fee => fee.description))).sort();
  const selectedDescriptions = Array.from(new Set(selectedFeeItems.map(fee => fee.description)));
  const selectedPaymentType = selectedDescriptions.length === 1 ? selectedDescriptions[0] : selectedDescriptions.length > 1 ? '__multiple__' : '';
  const selectedTotal = selectedFeeItems.reduce(
    (sum, fee) => sum + fee.balancePesewas,
    0,
  );
  const amountPesewas = parsePesewas(amount);
  const validAmount =
    amountPesewas !== null &&
    amountPesewas > 0 &&
    amountPesewas <= selectedTotal;
  const paymentDraft = useMemo<SchoolPaymentDraft | null>(() => {
    if (
      !selectedStudent ||
      !academicYearId ||
      !termId ||
      !amountPesewas ||
      amountPesewas <= 0 ||
      !selectedFees.length
    ) {
      return null;
    }
    return {
      student_id: selectedStudent.id,
      academic_year_id: academicYearId,
      term_id: termId,
      fee_ids: [...selectedFees].sort(),
      amount_pesewas: amountPesewas,
      method: paymentMethod,
      transaction_reference:
        paymentMethod === 'cash' ? undefined : reference.trim(),
      notes: notes.trim() || undefined,
      idempotency_key: '',
    };
  }, [
    academicYearId,
    amountPesewas,
    notes,
    paymentMethod,
    reference,
    selectedFees,
    selectedStudent,
    termId,
  ]);
  const paymentFingerprint = paymentDraft
    ? JSON.stringify({
        ...paymentDraft,
        idempotency_key: undefined,
      })
    : '';
  const pendingMatchesCurrent =
    Boolean(pendingPayment) &&
    pendingPayment?.fingerprint === paymentFingerprint;
  const estimatedRemaining = Math.max(
    0,
    (statement?.outstandingPesewas ?? 0) -
      Math.min(selectedTotal, Math.max(0, amountPesewas ?? 0)),
  );
  const allocationPreview = useMemo(() => {
    if (!amountPesewas || amountPesewas <= 0) return [];
    let remaining = amountPesewas;
    return [...selectedFeeItems]
      .sort((left, right) =>
        (left.dueDate || '9999-12-31').localeCompare(
          right.dueDate || '9999-12-31',
        ) || left.id.localeCompare(right.id),
      )
      .flatMap((fee) => {
        if (remaining <= 0) return [];
        const allocated = Math.min(remaining, fee.balancePesewas);
        remaining -= allocated;
        return allocated
          ? [{ fee, amount: allocated }]
          : [];
      });
  }, [amountPesewas, selectedFeeItems]);

  useEffect(() => {
    let active = true;
    setLoadingPeriods(true);
    schoolFeesApi
      .periods(session)
      .then((result) => {
        if (!active) return;
        setPeriods(result);
        const year = result.activeAcademicYearId || result.academicYears[0]?.id || '';
        const periodsForYear =
          result.academicYears.find((entry) => entry.id === year)?.periods ?? [];
        setAcademicYearId(year);
        setTermId(
          result.activeTermId ||
            periodsForYear.find((entry) => entry.isCurrent)?.id ||
            periodsForYear.find((entry) => entry.active)?.id ||
            periodsForYear[0]?.id ||
            '',
        );
        setPageError(!year ? 'No academic years configured. Ask the school administrator to configure an academic year and term.' : !periodsForYear.length ? 'No terms configured for this academic year.' : '');
      })
      .catch((reason: unknown) => {
        if (active)
          setPageError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load academic years and terms.',
          );
      })
      .finally(() => {
        if (active) setLoadingPeriods(false);
      });
    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    let active = true;
    setLoadingClasses(true);
    schoolFeesApi.studentClasses(session).then(result => { if (active) { setStudentClasses(result.classes); setClassError(''); } }).catch(reason => { if (active) setClassError(reason instanceof Error ? reason.message : 'Unable to load classes'); }).finally(() => { if (active) setLoadingClasses(false); });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    const query = studentQuery.trim();
    if (!query && !studentClass) {
      setLoadingStudents(false);
      setStudentMatches([]);
      return undefined;
    }
    let active = true;
    setStudentMatches([]);
    setLoadingStudents(true);
    const timer = window.setTimeout(() => {
      schoolFeesApi
        .students(query, session, studentClass)
        .then((result) => {
          if (active) setStudentMatches(result.students);
        })
        .catch((reason: unknown) => {
          if (active)
            setPageError(
              reason instanceof Error
                ? reason.message
                : 'Unable to search school students.',
            );
        })
        .finally(() => {
          if (active) setLoadingStudents(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session, studentQuery, studentClass]);

  useEffect(() => {
    if (!selectedStudent || !academicYearId || !termId) {
      setStatement(null);
      setLoadingStatement(false);
      return undefined;
    }
    let active = true;
    setLoadingStatement(true);
    setPageError('');
    schoolFeesApi
      .statement(selectedStudent.id, academicYearId, termId, session)
      .then((result) => {
        if (active) {
          setStatement(result);
          setSelectedFees([]);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setStatement(null);
          setPageError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load the student fee statement.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingStatement(false);
      });
    return () => {
      active = false;
    };
  }, [academicYearId, selectedStudent, session, termId]);

  useEffect(() => {
    if (tab !== 'history' || !canViewHistory) return undefined;
    let active = true;
    setHistoryLoading(true);
    schoolFeesApi
      .paymentHistory(
        {
          search: historySearch,
          academicYearId,
          termId,
          dateFrom,
          dateTo,
        },
        session,
      )
      .then((result) => {
        if (active) setHistory(result.payments);
      })
      .catch((reason: unknown) => {
        if (active)
          setPageError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load payment history.',
          );
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    academicYearId,
    canViewHistory,
    dateFrom,
    dateTo,
    historySearch,
    session,
    tab,
    termId,
  ]);

  useEffect(() => {
    if (tab !== 'manage' || !canManageFees) return undefined;
    let active = true;
    Promise.all([
      schoolFeesApi.assignmentTargets(session),
      academicYearId && termId
        ? schoolFeesApi.assignments(academicYearId, termId, session)
        : Promise.resolve({ assignments: [] }),
    ])
      .then(([targets, listed]) => {
        if (!active) return;
        setAssignmentTargets(targets);
        setAssignments(listed.assignments);
        setAssignmentError('');
      })
      .catch((reason: unknown) => {
        if (active)
          setAssignmentError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load fee assignments.',
          );
      });
    return () => {
      active = false;
    };
  }, [academicYearId, canManageFees, session, tab, termId]);

  function storePending(next: PendingPayment | null) {
    pendingPaymentRef.current = next;
    setPendingPayment(next);
    if (next)
      localStorage.setItem(
        'school-fees-pending-payment',
        JSON.stringify(next),
      );
    else localStorage.removeItem('school-fees-pending-payment');
  }

  function setAcademicYear(value: string) {
    setAcademicYearId(value);
    setTermId(
      periods?.academicYears
        .find((year) => year.id === value)
        ?.periods.find((period) => period.isCurrent)?.id ??
        periods?.academicYears
          .find((year) => year.id === value)
          ?.periods.find((period) => period.active)?.id ??
        '',
    );
    setSelectedFees([]);
    setStatement(null);
    setPaymentError('');
  }

  function selectStudent(student: SchoolFeeStudent) {
    setSelectedStudent(student);
    setStudentClass('');
    setStudentQuery('');
    setStudentMatches([]);
    setSelectedFees([]);
    setStatement(null);
    setAmount('');
    setReference('');
    setNotes('');
    setPaymentError('');
    setPaymentResult(null);
  }

  function toggleFee(id: string) {
    if (submitting || pendingPaymentRef.current) return;
    setSelectedFees((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
    setPaymentError('');
  }

  function toggleSelectAll() {
    if (submitting || pendingPaymentRef.current) return;
    const outstandingIds = fees
      .filter((fee) => fee.balancePesewas > 0)
      .map((fee) => fee.id);
    setSelectedFees((current) =>
      current.length === outstandingIds.length ? [] : outstandingIds,
    );
    setPaymentError('');
  }

  async function resolvePendingPayment() {
    const pending = pendingPaymentRef.current;
    if (!pending || resolvingPending) return;
    setResolvingPending(true);
    setPaymentError('');
    try {
      const status = await schoolFeesApi.paymentStatus(pending.key, session);
      if (status.found && status.payment && status.statement) {
        const student = studentFromPayment(status.payment);
        setSelectedStudent(student);
        setStatement(status.statement);
        setPaymentResult({
          payment: status.payment,
          statement: status.statement,
        });
        setShowReceipt(true);
        storePending(null);
        setAmount('');
        setReference('');
        setNotes('');
        setSelectedFees([]);
      } else {
        storePending(null);
        setPaymentError(
          'The server confirmed that no payment was saved. Review the statement and submit again.',
        );
      }
    } catch (reason) {
      setPaymentError(
        reason instanceof Error
          ? `Payment status could not be verified: ${reason.message}`
          : 'Payment status could not be verified. Keep the pending request and retry.',
      );
    } finally {
      setResolvingPending(false);
    }
  }

  async function recordPayment() {
    if (submissionLock.current || loadingStatement || !canCreatePayment) return;
    const parsedAmount = parsePesewas(amount);
    if (
      !selectedStudent ||
      !academicYearId ||
      !termId ||
      !selectedFees.length ||
      parsedAmount === null ||
      parsedAmount <= 0 ||
      parsedAmount > selectedTotal
    ) {
      setPaymentError('Select outstanding fees and enter a valid payment amount.');
      return;
    }
    if (paymentMethod !== 'cash' && !reference.trim()) {
      setPaymentError('A transaction reference is required for this payment method.');
      return;
    }
    if (!paymentDraft || !paymentFingerprint) {
      setPaymentError('Select a student, academic period and fee items before paying.');
      return;
    }
    const pending = pendingPaymentRef.current;
    if (pending && pending.fingerprint !== paymentFingerprint) {
      setPaymentError(
        'Resolve the previous payment attempt before changing its details.',
      );
      return;
    }
    const request = pending ?? {
      fingerprint: paymentFingerprint,
      key: crypto.randomUUID(),
    };
    if (!pending) storePending(request);
    submissionLock.current = true;
    setSubmitting(true);
    setPaymentError('');
    try {
      const result = await schoolFeesApi.recordPayment(
        { ...paymentDraft, idempotency_key: request.key },
        session,
      );
      setStatement(result.statement);
      setPaymentResult(result);
      setShowReceipt(true);
      storePending(null);
      setAmount('');
      setReference('');
      setNotes('');
      setSelectedFees([]);
    } catch (reason) {
      if (
        reason instanceof ApiRequestError &&
        [401, 403, 422].includes(reason.status)
      ) {
        storePending(null);
        setPaymentError(reason.message);
      } else {
        setPaymentError(
          reason instanceof Error
            ? reason.message
            : 'Payment could not be confirmed. Resolve its status before retrying.',
        );
      }
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  async function openReceipt(payment: SchoolPayment) {
    setPageError('');
    try {
      const saved = await schoolFeesApi.receipt(payment.id, session);
      setPaymentResult({
        payment: saved.payment,
        statement: statement ?? {
          studentId: saved.payment.studentId,
          academicYearId: saved.payment.academicYearId,
          termId: saved.payment.termId,
          totalBilledPesewas: 0,
          totalPaidPesewas: 0,
          outstandingPesewas:
            saved.payment.snapshot.remainingBalancePesewas,
          fees: [],
        },
      });
      setShowReceipt(true);
    } catch (reason) {
      setPageError(
        reason instanceof Error
          ? reason.message
          : 'Unable to load the saved receipt.',
      );
    }
  }

  async function printReceipt() {
    if (!paymentResult || !canPrintReceipts) return;
    setPageError('');
    try {
      if (window.desktopBridge?.print) {
        const printed = await window.desktopBridge.print();
        if (!printed) setPageError('The receipt could not be sent to the printer.');
      } else {
        window.print();
      }
    } catch (reason) {
      setPageError(
        reason instanceof Error
          ? `Receipt printing failed: ${reason.message}`
          : 'Receipt printing failed.',
      );
    }
  }

  async function submitReversal() {
    if (!reverseTarget || !reverseReason.trim() || reversing) return;
    setReversing(true);
    setPageError('');
    try {
      const result = await schoolFeesApi.reversePayment(
        reverseTarget.id,
        reverseReason.trim(),
        session,
      );
      setHistory((current) =>
        current.map((payment) =>
          payment.id === result.payment.id ? result.payment : payment,
        ),
      );
      if (selectedStudent?.id === result.statement.studentId) {
        setStatement(result.statement);
      }
      setReverseTarget(null);
      setReverseReason('');
    } catch (reason) {
      setPageError(
        reason instanceof Error
          ? reason.message
          : 'The payment reversal could not be recorded.',
      );
    } finally {
      setReversing(false);
    }
  }

  function resetAssignmentForm() {
    setEditingAssignment(null);
    setAssignmentTarget('student');
    setAssignmentStudentId('');
    setAssignmentClass('');
    setAssignmentDescription('');
    setAssignmentAmount('');
    setAssignmentDueDate('');
    setConfirmClassAssignment(false);
    setAssignmentMessage('');
    setAssignmentError('');
  }

  function editAssignment(record: SchoolRecord) {
    const data = record.data;
    setEditingAssignment(record);
    setAssignmentTarget('student');
    setAssignmentStudentId('');
    setAssignmentClass('');
    setAssignmentDescription(
      String(data.feeName ?? data.description ?? record.recordKey),
    );
    const currentPesewas =
      typeof data.amountPesewas === 'number'
        ? data.amountPesewas
        : parsePesewas(String(data.amount ?? '')) ?? 0;
    setAssignmentAmount((currentPesewas / 100).toFixed(2));
    setAssignmentDueDate(String(data.dueDate ?? ''));
    setAssignmentError('');
    setAssignmentMessage('');
  }

  async function saveAssignment() {
    if (assignmentBusy || !canManageFees) return;
    const amountValue = parsePesewas(assignmentAmount);
    if (!academicYearId || !termId || !assignmentDescription.trim()) {
      setAssignmentError('Choose an academic period and enter a fee description.');
      return;
    }
    if (!amountValue || amountValue <= 0) {
      setAssignmentError('Enter a valid fee amount.');
      return;
    }
    if (!editingAssignment && assignmentTarget === 'student' && !assignmentStudentId) {
      setAssignmentError('Choose a student for this fee assignment.');
      return;
    }
    if (
      !editingAssignment &&
      assignmentTarget === 'class' &&
      (!assignmentClass || !confirmClassAssignment)
    ) {
      setAssignmentError(
        'Choose a class and explicitly confirm the number of student assignments.',
      );
      return;
    }
    const draft: SchoolFeeAssignmentDraft = {
      academic_year_id: academicYearId,
      term_id: termId,
      description: assignmentDescription.trim(),
      amount_pesewas: amountValue,
      due_date: assignmentDueDate || undefined,
      ...(editingAssignment
        ? {}
        : assignmentTarget === 'student'
          ? { student_id: assignmentStudentId }
          : {
              class_name: assignmentClass,
              confirm_class_assignment: confirmClassAssignment,
            }),
    };
    setAssignmentBusy(true);
    setAssignmentError('');
    setAssignmentMessage('');
    try {
      if (editingAssignment) {
        await schoolFeesApi.updateAssignment(
          editingAssignment.id,
          draft,
          session,
        );
        setAssignmentMessage('Unpaid fee assignment updated.');
      } else {
        const saved = await schoolFeesApi.createAssignment(draft, session);
        setAssignmentMessage(
          `${saved.assignments.length} individual fee assignment${saved.assignments.length === 1 ? '' : 's'} created.`,
        );
      }
      const result = await schoolFeesApi.assignments(
        academicYearId,
        termId,
        session,
      );
      setAssignments(result.assignments);
      resetAssignmentForm();
    } catch (reason) {
      setAssignmentError(
        reason instanceof Error
          ? reason.message
          : 'Unable to save this fee assignment.',
      );
    } finally {
      setAssignmentBusy(false);
    }
  }

  const selectedClassCount =
    assignmentTargets?.classes.find((entry) => entry.name === assignmentClass)
      ?.studentCount ?? 0;

  return (
    <div className="school-cashier">
      <header className="sc-header">
        <div>
          <h1>School Fees &amp; Payments</h1>
          <p>Collect student fees and manage payment records.</p>
        </div>
        <div className="sc-header-actions">
          <span className="sc-cashier-label">
            <CreditCard size={18} />
            {cashierName}
          </span>
          {canViewHistory && (
            <button
              className="sc-outline-button"
              type="button"
              onClick={() => setTab(tab === 'history' ? 'collect' : 'history')}
            >
              {tab === 'history' ? 'Back to Collection' : 'Payment History'}
            </button>
          )}
          {canManageFees && (
            <button
              className="sc-outline-button"
              type="button"
              onClick={() => setTab(tab === 'manage' ? 'collect' : 'manage')}
            >
              {tab === 'manage' ? 'Back to Collection' : 'Fee Management'}
            </button>
          )}
        </div>
      </header>

      {(pageError || paymentError || assignmentError) && (
        <div className="sc-error" role="alert">
          <AlertCircle size={18} />
          <span>{pageError || paymentError || assignmentError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => {
              setPageError('');
              setPaymentError('');
              setAssignmentError('');
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {assignmentMessage && (
        <div className="sc-success" role="status">
          <Check size={18} /> {assignmentMessage}
        </div>
      )}

      {tab !== 'manage' && (
        <div className="sc-filters">
          <label>
            <span>Academic Year</span>
            <select
              value={academicYearId}
              disabled={loadingPeriods || submitting || Boolean(pendingPayment)}
              onChange={(event) => setAcademicYear(event.target.value)}
            >
              <option value="">Select academic year</option>
              {periods?.academicYears.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                  {year.isActive ? ' (Active)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Term / Period</span>
            <select
              value={termId}
              disabled={!academicYear || loadingPeriods || submitting || Boolean(pendingPayment)}
              onChange={(event) => {
                setTermId(event.target.value);
                setSelectedFees([]);
                setStatement(null);
              }}
            >
              <option value="">Select term</option>
              {academicYear?.periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name}
                  {period.isCurrent ? ' (Current)' : ''}
                </option>
              ))}
            </select>
          </label>
          {loadingPeriods && <small>Loading academic periods…</small>}
        </div>
      )}

      {tab === 'collect' && (
        <>
          <section className="sc-card">
            <h2>Find Student</h2>
            <div className="sc-student-filters">
              <label>Class<select value={studentClass} disabled={loadingClasses || submitting || Boolean(pendingPayment)} onChange={event => setStudentClass(event.target.value)}><option value="">{loadingClasses ? 'Loading classes…' : 'All classes'}</option>{studentClasses.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
            <div className="sc-search">
              <Search size={20} />
              <input
                value={studentQuery}
                onChange={(event) => setStudentQuery(event.target.value)}
                placeholder="Search by student ID, first name or last name"
                aria-label="Search students by name or student ID"
              />
            </div>
            </div>
            {classError && <p role="alert">{classError}</p>}
            {(studentQuery || studentClass) && (
              <div className="sc-search-results" role="listbox">
                {studentMatches.map((student) => (
                  <button
                    key={student.id}
                    type="button"
                    role="option"
                    disabled={loadingStatement || submitting || Boolean(pendingPayment)}
                    onClick={() => selectStudent(student)}
                  >
                    <strong>{displayName(student)}</strong>
                    <span>{student.studentNumber} · {student.className || 'Unassigned'}</span>
                  </button>
                ))}
                {!studentMatches.length && !loadingStudents && (
                  <p>No matching active students found.</p>
                )}
                {loadingStudents && <p>Searching students…</p>}
              </div>
            )}
            {selectedStudent && (
              <div className="sc-student">
                <div className="sc-avatar">
                  {selectedStudent.photoDataUrl || selectedStudent.photoRef ? (
                    <img
                      src={
                        selectedStudent.photoDataUrl || selectedStudent.photoRef
                      }
                      alt=""
                    />
                  ) : (
                    <UserRound size={28} />
                  )}
                </div>
                <div>
                  <strong>{displayName(selectedStudent)}</strong>
                  <span>{selectedStudent.studentNumber}</span>
                </div>
                <div>
                  <small>Class</small>
                  <strong>{[selectedStudent.className, selectedStudent.stream].filter(Boolean).join(' / ') || 'Not assigned'}</strong>
                </div>
                <div>
                  <small>Academic Year</small>
                  <strong>{academicYear?.name || 'Not selected'}</strong>
                </div>
                <div>
                  <small>Selected Term</small>
                  <strong>{term?.name || 'Not selected'}</strong>
                </div>
                <div>
                  <small>Status</small>
                  <strong className="sc-active">
                    {loadingStatement ? 'Loading fees' : !statement ? 'Statement unavailable' :
                      !statement.fees.length ? 'No fees assigned' : !statement.outstandingPesewas ? 'Fully paid' :
                      statement.totalPaidPesewas ? 'Partially paid' : 'Unpaid'}
                  </strong>
                </div>
              </div>
            )}
          </section>

          {loadingStatement && (
            <p role="status"><progress aria-hidden="true" /> Loading student fees and previous term balances…</p>
          )}
          <div className="sc-summary" aria-busy={loadingStatement}>
            <div className="sc-card">
              <small>Total Billed</small>
              <h2>{money(statement?.totalBilledPesewas ?? 0)}</h2>
            </div>
            <div className="sc-card">
              <small>Total Paid</small>
              <h2 className="sc-active">
                {money(statement?.totalPaidPesewas ?? 0)}
              </h2>
            </div>
            <div className="sc-card">
              <small>Outstanding Balance</small>
              <h2 className="sc-outstanding">
                {money(statement?.outstandingPesewas ?? 0)}
              </h2>
            </div>
          </div>

          {!!statement?.arrears?.length && (
            <section className="sc-card">
              <h2>Previous Term Arrears</h2>
              <ul>
                {statement.arrears.map((period) => (
                  <li key={period.termId}>
                    {period.academicYear} · {period.term} · {money(period.outstandingPesewas)}{' '}
                    <button type="button" className="sc-clear"
                      disabled={loadingStatement || submitting || Boolean(pendingPayment)}
                      onClick={() => {
                        setAcademicYear(period.academicYearId);
                        setTermId(period.termId);
                        setAmount('');
                        setReference('');
                        setNotes('');
                      }}>
                      Open term
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="sc-payment-grid">
            <section className="sc-card">
              <div className="sc-section-heading">
                <div>
                  <h2>Outstanding Fees</h2>
                  <p className="sc-muted">
                    Select one or more outstanding items for payment.
                  </p>
                </div>
                <label className="sc-select-all">
                  <input
                    type="checkbox"
                    checked={
                      fees.some((fee) => fee.balancePesewas > 0) &&
                      fees
                        .filter((fee) => fee.balancePesewas > 0)
                        .every((fee) => selectedFees.includes(fee.id))
                    }
                    disabled={!fees.some((fee) => fee.balancePesewas > 0)}
                    onChange={toggleSelectAll}
                  />
                  Select All
                </label>
              </div>
              <div className="sc-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th aria-label="Select fee"></th>
                      <th>Fee Description</th>
                      <th>Amount Billed</th>
                      <th>Amount Paid</th>
                      <th>Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((fee: SchoolFeeItem) => (
                      <tr key={fee.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedFees.includes(fee.id)}
                            disabled={fee.balancePesewas === 0 || !canCreatePayment || submitting || Boolean(pendingPayment)}
                            onChange={() => toggleFee(fee.id)}
                            aria-label={`Select ${fee.description}`}
                          />
                        </td>
                        <td>
                          <strong>{fee.description}</strong>
                          {fee.dueDate && (
                            <small className="sc-table-subtext">
                              Due {fee.dueDate}
                            </small>
                          )}
                        </td>
                        <td>{money(fee.billedPesewas)}</td>
                        <td>{money(fee.paidPesewas)}</td>
                        <td>{money(fee.balancePesewas)}</td>
                      </tr>
                    ))}
                    {!fees.length && (
                      <tr>
                        <td colSpan={5} className="sc-empty">
                          {loadingStatement
                            ? 'Loading the authoritative student statement…'
                            : selectedStudent
                              ? 'No fee assignments for this academic period.'
                              : 'Select a student to view fee assignments.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="sc-selected-total">
                <span>Selected outstanding fees</span>
                <strong>{money(selectedTotal)}</strong>
              </div>
            </section>

            <section className="sc-card">
              <h2>Record Payment</h2>
              {!canCreatePayment && (
                <p className="sc-warning" role="note">
                  Your account can view fee statements but cannot collect payments.
                  Ask an administrator to grant school payment creation access.
                </p>
              )}
              {pendingPayment && (
                <div className="sc-pending-payment" role="status">
                  <strong>Payment status needs confirmation.</strong>
                  <p>
                    Resolve the previous request before changing its details or
                    submitting another payment.
                  </p>
                  <button
                    type="button"
                    className="sc-outline-button"
                    disabled={resolvingPending}
                    onClick={() => void resolvePendingPayment()}
                  >
                    {resolvingPending ? 'Checking…' : 'Check Previous Payment'}
                  </button>
                </div>
              )}
              <div className="sc-field">
                <label htmlFor="sc-payment-type">Payment Type</label>
                <select id="sc-payment-type" value={selectedPaymentType} disabled={!canCreatePayment || !selectedStudent || loadingStatement || submitting || Boolean(pendingPayment)} onChange={event => {
                  const type = event.target.value;
                  setSelectedFees(fees.filter(fee => fee.description === type && fee.balancePesewas > 0).map(fee => fee.id));
                  setAmount('');
                  setPaymentError('');
                }}>
                  <option value="">Select outstanding payment type</option>
                  {selectedPaymentType === '__multiple__' && <option value="__multiple__" disabled>Multiple fee items selected</option>}
                  {paymentTypes.map(type => <option key={type} value={type}>{type} — {money(fees.filter(fee => fee.description === type).reduce((total, fee) => total + fee.balancePesewas, 0))}</option>)}
                </select>
                <small>Selected fee balance: {money(selectedTotal)}</small>
              </div>
              <div className="sc-field">
                <label>Payment Method</label>
                <div className="sc-methods">
                  {(
                    [
                      ['cash', 'Cash'],
                      ['mobile_money', 'Mobile Money'],
                      ['bank_transfer', 'Bank Transfer'],
                    ] as const
                  ).map(([method, label]) => (
                    <button
                      key={method}
                      type="button"
                      className={paymentMethod === method ? 'selected' : ''}
                      aria-pressed={paymentMethod === method}
                      onClick={() => setPaymentMethod(method)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sc-field">
                <label htmlFor="sc-amount">Amount Received (GH₵)</label>
                <input
                  id="sc-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                />
                <button
                  className="sc-full-payment"
                  type="button"
                  disabled={!selectedTotal || Boolean(pendingPayment)}
                  onClick={() => setAmount((selectedTotal / 100).toFixed(2))}
                >
                  Pay Full Selected Amount
                </button>
              </div>
              {paymentMethod !== 'cash' && (
                <div className="sc-field">
                  <label htmlFor="sc-reference">Transaction Reference</label>
                  <input
                    id="sc-reference"
                    value={reference}
                    maxLength={200}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="Enter transaction reference"
                  />
                </div>
              )}
              <div className="sc-field">
                <label htmlFor="sc-notes">Notes (Optional)</label>
                <textarea
                  id="sc-notes"
                  value={notes}
                  maxLength={1000}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Add payment notes"
                  rows={3}
                />
              </div>
              <div className="sc-remaining">
                <span>Estimated Remaining Balance</span>
                <strong>{money(estimatedRemaining)}</strong>
              </div>
              {allocationPreview.length > 0 && (
                <div className="sc-allocation-preview">
                  <strong>Allocation preview</strong>
                  {allocationPreview.map(({ fee, amount: allocation }) => (
                    <div key={fee.id}>
                      <span>{fee.description}</span>
                      <span>{money(allocation)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="sc-actions">
                <button
                  type="button"
                  className="sc-clear"
                  disabled={submitting || Boolean(pendingPayment)}
                  onClick={() => {
                    setAmount('');
                    setReference('');
                    setNotes('');
                    setSelectedFees([]);
                    setPaymentError('');
                  }}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="sc-submit"
                  disabled={
                    submitting ||
                    loadingStatement ||
                    !canCreatePayment ||
                    !selectedStudent ||
                    !selectedFees.length ||
                    !validAmount ||
                    (paymentMethod !== 'cash' && !reference.trim()) ||
                    Boolean(pendingPayment && !pendingMatchesCurrent)
                  }
                  onClick={() => void recordPayment()}
                >
                  <Printer size={18} />
                  {submitting ? 'Recording Payment…' : 'Record & Print Receipt'}
                </button>
              </div>
              {!canCreatePayment && (
                <small className="sc-muted">
                  Payment creation is permission-controlled by the school administrator.
                </small>
              )}
            </section>
          </div>
        </>
      )}

      {tab === 'history' && canViewHistory && (
        <section className="sc-card sc-history-card">
          <div className="sc-section-heading">
            <div>
              <h2>Payment History</h2>
              <p className="sc-muted">
                Saved receipts and payment records for this school.
              </p>
            </div>
          </div>
          <div className="sc-history-filters">
            <label>
              <span>Search receipt or student ID</span>
              <input
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
                placeholder="Receipt number, student ID or name"
              />
            </label>
            <label>
              <span>From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
              />
            </label>
            <label>
              <span>To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
              />
            </label>
          </div>
          <div className="sc-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Student ID</th>
                  <th>Student</th>
                  <th>Amount</th>
                  <th>Method / Reference</th>
                  <th>Cashier</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {history.map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.receiptNumber}</td>
                    <td>{payment.studentNumber}</td>
                    <td>{payment.studentName}</td>
                    <td>{money(payment.amountPesewas)}</td>
                    <td>
                      {payment.method.replaceAll('_', ' ')}
                      {payment.transactionReference && (
                        <small className="sc-table-subtext">
                          {payment.transactionReference}
                        </small>
                      )}
                    </td>
                    <td>{payment.cashierName}</td>
                    <td>{receiptDate(payment.createdAt)}</td>
                    <td>
                      <span
                        className={`sc-payment-status ${payment.status}`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td>
                      <div className="sc-row-actions">
                        {canPrintReceipts && (
                          <button
                            type="button"
                            className="sc-outline-button"
                            onClick={() => void openReceipt(payment)}
                          >
                            View / Print
                          </button>
                        )}
                        {canReversePayments &&
                          payment.status === 'completed' && (
                            <button
                              type="button"
                              className="sc-danger-button"
                              onClick={() => setReverseTarget(payment)}
                            >
                              Reverse
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!history.length && (
                  <tr>
                    <td colSpan={9} className="sc-empty">
                      {historyLoading
                        ? 'Loading payment history…'
                        : 'No payment transactions match these filters.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'manage' && canManageFees && (
        <div className="sc-management-grid">
          <section className="sc-card">
            <h2>{editingAssignment ? 'Correct Unpaid Fee' : 'Assign Fee'}</h2>
            <p className="sc-muted">
              Class fees create individual student assignments after explicit
              confirmation. Paid assignments are locked from editing.
            </p>
            {!editingAssignment && (
              <div className="sc-methods sc-assignment-target">
                <button
                  type="button"
                  className={assignmentTarget === 'student' ? 'selected' : ''}
                  onClick={() => {
                    setAssignmentTarget('student');
                    setConfirmClassAssignment(false);
                  }}
                >
                  Individual Student
                </button>
                <button
                  type="button"
                  className={assignmentTarget === 'class' ? 'selected' : ''}
                  onClick={() => {
                    setAssignmentTarget('class');
                    setAssignmentStudentId('');
                  }}
                >
                  Assign to Class
                </button>
              </div>
            )}
            {!editingAssignment && assignmentTarget === 'student' && (
              <label className="sc-field">
                <span>Student</span>
                <select
                  value={assignmentStudentId}
                  onChange={(event) => setAssignmentStudentId(event.target.value)}
                >
                  <option value="">Choose student</option>
                  {assignmentTargets?.students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.studentNumber} — {student.fullName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!editingAssignment && assignmentTarget === 'class' && (
              <label className="sc-field">
                <span>Class</span>
                <select
                  value={assignmentClass}
                  onChange={(event) => {
                    setAssignmentClass(event.target.value);
                    setConfirmClassAssignment(false);
                  }}
                >
                  <option value="">Choose class</option>
                  {assignmentTargets?.classes.map((schoolClass) => (
                    <option key={schoolClass.name} value={schoolClass.name}>
                      {schoolClass.name} ({schoolClass.studentCount} students)
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!editingAssignment &&
              assignmentTarget === 'class' &&
              assignmentClass && (
                <label className="sc-confirm-class">
                  <input
                    type="checkbox"
                    checked={confirmClassAssignment}
                    onChange={(event) =>
                      setConfirmClassAssignment(event.target.checked)
                    }
                  />
                  <span>
                    I confirm this will create {selectedClassCount} individual
                    fee assignments. No students will be charged without this
                    confirmation.
                  </span>
                </label>
              )}
            <label className="sc-field">
              <span>Fee Description</span>
              <input
                value={assignmentDescription}
                maxLength={160}
                onChange={(event) =>
                  setAssignmentDescription(event.target.value)
                }
                placeholder="e.g. Tuition Fee"
              />
            </label>
            <label className="sc-field">
              <span>Fee Amount (GH₵)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={assignmentAmount}
                onChange={(event) => setAssignmentAmount(event.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="sc-field">
              <span>Due Date</span>
              <input
                type="date"
                value={assignmentDueDate}
                onChange={(event) => setAssignmentDueDate(event.target.value)}
              />
            </label>
            <div className="sc-actions">
              {editingAssignment && (
                <button
                  type="button"
                  className="sc-clear"
                  onClick={resetAssignmentForm}
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="button"
                className="sc-submit"
                disabled={
                  assignmentBusy ||
                  (assignmentTarget === 'class' &&
                    !editingAssignment &&
                    !confirmClassAssignment)
                }
                onClick={() => void saveAssignment()}
              >
                {assignmentBusy
                  ? 'Saving…'
                  : editingAssignment
                    ? 'Save Correction'
                    : 'Assign Fee'}
              </button>
            </div>
          </section>
          <section className="sc-card">
            <h2>Assigned Fees</h2>
            <div className="sc-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student ID</th>
                    <th>Student</th>
                    <th>Fee</th>
                    <th>Amount</th>
                    <th>Due Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((record) => (
                    <tr key={record.id}>
                      <td>{dataValue(record, 'studentNumber')}</td>
                      <td>
                        {assignmentTargets?.students.find(
                          (student) =>
                            student.id ===
                            dataValue(record, 'studentRecordId'),
                        )?.fullName ?? '—'}
                      </td>
                      <td>{dataValue(record, 'feeName')}</td>
                      <td>
                        {money(
                          Number(record.data.amountPesewas) ||
                            parsePesewas(String(record.data.amount ?? '')) ||
                            0,
                        )}
                      </td>
                      <td>{dataValue(record, 'dueDate') || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="sc-outline-button"
                          onClick={() => editAssignment(record)}
                        >
                          Correct
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!assignments.length && (
                    <tr>
                      <td colSpan={6} className="sc-empty">
                        No fee assignments for the selected academic period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {showReceipt && paymentResult && (
        <div className="sc-modal-backdrop" role="presentation">
          <section
            className="sc-receipt-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sc-receipt-title"
          >
            <div className="sc-receipt-actions">
              <h2 id="sc-receipt-title">Payment Receipt</h2>
              <div>
                <button
                  type="button"
                  className="sc-submit"
                  disabled={!canPrintReceipts}
                  onClick={() => void printReceipt()}
                >
                  <Printer size={17} /> Print
                </button>
                <button
                  type="button"
                  className="sc-clear"
                  onClick={() => setShowReceipt(false)}
                >
                  Close
                </button>
              </div>
            </div>
            {!canPrintReceipts && (
              <p className="sc-warning">
                Receipt printing is not enabled for this account.
              </p>
            )}
            <article
              className="sc-receipt-print"
              style={{ borderTop: `6px solid ${receiptTemplate.accentColor}` }}
            >
              <header className="sc-receipt-school">
                {receiptTemplate.showSchoolLogo &&
                  paymentResult.payment.snapshot.schoolLogoRef && (
                  <img
                    src={paymentResult.payment.snapshot.schoolLogoRef}
                    alt=""
                  />
                )}
                <div>
                  <h3>{paymentResult.payment.snapshot.schoolName || 'School'}</h3>
                  {receiptTemplate.showSchoolContact && (
                    <>
                      <p>{paymentResult.payment.snapshot.schoolAddress}</p>
                      <p>
                        {paymentResult.payment.snapshot.schoolTelephone}
                        {paymentResult.payment.snapshot.schoolEmail &&
                          ` · ${paymentResult.payment.snapshot.schoolEmail}`}
                      </p>
                    </>
                  )}
                </div>
              </header>
              <div
                className="sc-receipt-title"
                style={{ borderColor: receiptTemplate.accentColor }}
              >
                <strong>OFFICIAL PAYMENT RECEIPT</strong>
                <span>{paymentResult.payment.receiptNumber}</span>
              </div>
              {paymentResult.payment.status === 'reversed' && (
                <p className="sc-receipt-reversed">REVERSED</p>
              )}
              <div className="sc-receipt-student">
                <div>
                  <small>Student</small>
                  <strong>{paymentResult.payment.snapshot.studentName}</strong>
                </div>
                <div>
                  <small>Student ID</small>
                  <strong>{paymentResult.payment.snapshot.studentNumber}</strong>
                </div>
                <div>
                  <small>Class</small>
                  <strong>{paymentResult.payment.snapshot.className || '—'}</strong>
                </div>
                <div>
                  <small>Academic Period</small>
                  <strong>
                    {paymentResult.payment.snapshot.academicYear} ·{' '}
                    {paymentResult.payment.snapshot.term}
                  </strong>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Fee Description</th>
                    <th>Amount Allocated</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentResult.payment.snapshot.fees.map((fee) => (
                    <tr key={fee.id}>
                      <td>{fee.description}</td>
                      <td>{money(fee.allocatedPesewas)}</td>
                      <td>{money(fee.remainingPesewas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="sc-receipt-total">
                <span>Amount Received</span>
                <strong style={{ color: receiptTemplate.accentColor }}>{money(paymentResult.payment.amountPesewas)}</strong>
              </div>
              <div className="sc-receipt-meta">
                <span>
                  Method: {paymentResult.payment.method.replaceAll('_', ' ')}
                </span>
                {paymentResult.payment.transactionReference && (
                  <span>
                    Reference: {paymentResult.payment.transactionReference}
                  </span>
                )}
                <span>Cashier: {paymentResult.payment.cashierName}</span>
                <span>Date: {receiptDate(paymentResult.payment.createdAt)}</span>
                <span>
                  Remaining term balance:{' '}
                  {money(
                    paymentResult.payment.snapshot.remainingBalancePesewas,
                  )}
                </span>
              </div>
              {receiptTemplate.showSignatureLine && (
                <p className="sc-receipt-signature">Cashier signature</p>
              )}
              <p className="sc-receipt-thanks">
                {receiptTemplate.footerMessage || ' '}
              </p>
            </article>
          </section>
        </div>
      )}

      {reverseTarget && (
        <div className="sc-modal-backdrop" role="presentation">
          <section
            className="sc-reversal-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sc-reversal-title"
          >
            <h2 id="sc-reversal-title">Reverse Payment</h2>
            <p>
              Reversing {reverseTarget.receiptNumber} records an accounting
              correction and does not issue a cash or Mobile Money refund.
            </p>
            <label className="sc-field">
              <span>Reason for reversal</span>
              <textarea
                value={reverseReason}
                maxLength={1000}
                rows={4}
                onChange={(event) => setReverseReason(event.target.value)}
              />
            </label>
            <div className="sc-actions">
              <button
                type="button"
                className="sc-clear"
                onClick={() => {
                  setReverseTarget(null);
                  setReverseReason('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sc-danger-button"
                disabled={reversing || !reverseReason.trim()}
                onClick={() => void submitReversal()}
              >
                {reversing ? 'Reversing…' : 'Confirm Reversal'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
