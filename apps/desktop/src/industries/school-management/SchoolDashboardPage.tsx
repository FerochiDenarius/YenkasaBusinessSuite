import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardCheck,
  GraduationCap,
  RefreshCw,
  School,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  schoolDashboardApi,
  type SchoolDashboardDay,
  type SchoolDashboardSummary,
} from '../../renderer/api';
import { ProductLogo } from '../../renderer/ProductLogo';
import { hasSchoolPermission, useSchoolAuth } from './school-auth';
import './school-dashboard.css';

type DashboardDestination = 'Admissions' | 'Attendance' | 'Scores';

export function SchoolDashboardPage({
  onNavigate,
}: {
  onNavigate: (destination: DashboardDestination) => void;
}) {
  const { identity } = useSchoolAuth();
  const [dashboard, setDashboard] = useState<SchoolDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const can = (permission: string) => hasSchoolPermission(identity, permission);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDashboard(await schoolDashboardApi.get());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to load school dashboard information.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    const updateNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('school:sync-complete', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', updateNetwork);
    window.addEventListener('offline', updateNetwork);
    return () => {
      window.removeEventListener('school:sync-complete', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', updateNetwork);
      window.removeEventListener('offline', updateNetwork);
    };
  }, [load]);

  const quickActions: Array<{
    label: string;
    detail: string;
    icon: LucideIcon;
    destination: DashboardDestination;
  }> = [];
  if (
    can('admissions_view') &&
    can('admissions_create') &&
    can('students_create')
  ) {
    quickActions.push({
      label: 'Add Student',
      detail: 'Start a new admission',
      icon: Users,
      destination: 'Admissions',
    });
  }
  if (
    can('attendance_view') &&
    (can('attendance_create') || can('attendance_edit'))
  ) {
    quickActions.push({
      label: 'Record Attendance',
      detail: "Open today's register",
      icon: ClipboardCheck,
      destination: 'Attendance',
    });
  }
  if (
    can('examinations_view') &&
    (can('examinations_create') || can('examinations_edit'))
  ) {
    quickActions.push({
      label: 'Enter Scores',
      detail: 'Open examination results',
      icon: BookOpen,
      destination: 'Scores',
    });
  }

  const greetingName = identity?.session.fullName || '';
  const greetingRole =
    identity?.kind === 'owner'
      ? 'Owner'
      : (identity?.session.role || '').replace(/_/g, ' ');
  const attendance = dashboard?.attendance;
  const financial = dashboard?.financial;
  const cards: Array<{
    label: string;
    value: string;
    detail: string;
    icon: LucideIcon;
    tone: string;
  }> = [];

  if (dashboard?.studentCount !== undefined) {
    cards.push({
      label: 'Total Students',
      value: dashboard.studentCount.toLocaleString(),
      detail: 'Active student records',
      icon: Users,
      tone: 'violet',
    });
  }
  if (dashboard?.staffCount !== undefined) {
    cards.push({
      label: 'Teachers & Staff',
      value: dashboard.staffCount.toLocaleString(),
      detail: 'Active staff records',
      icon: GraduationCap,
      tone: 'blue',
    });
  }
  if (dashboard?.classCount !== undefined) {
    cards.push({
      label: 'Total Classes',
      value: dashboard.classCount.toLocaleString(),
      detail: 'Configured classes',
      icon: School,
      tone: 'amber',
    });
  }
  if (dashboard?.subjectCount !== undefined) {
    cards.push({
      label: 'Total Subjects',
      value: dashboard.subjectCount.toLocaleString(),
      detail: 'Configured subjects',
      icon: BookOpen,
      tone: 'rose',
    });
  }
  if (attendance) {
    const today = attendance.today;
    cards.push({
      label: "Today's Attendance",
      value: today.attendanceRatePercent === null
        ? 'No records'
        : `${today.attendanceRatePercent}%`,
      detail: today.hasRecords
        ? `${today.present} present · ${today.late} late · ${today.absent} absent · ${today.excused} excused · ${today.unrecorded} unrecorded · rate of recorded`
        : `${today.unrecorded} unrecorded · no attendance recorded`,
      icon: ClipboardCheck,
      tone: 'green',
    });
  }
  if (financial?.available) {
    cards.push({
      label: 'School Fees Collected',
      value: formatMoney(financial.collectedPesewas ?? 0),
      detail: `Outstanding ${formatMoney(financial.outstandingPesewas ?? 0)}`,
      icon: Wallet,
      tone: 'purple',
    });
  }

  if (loading && !dashboard) {
    return (
      <section className="school-dashboard-page" aria-busy="true">
        <div className="school-dashboard-status">
          <span className="school-dashboard-spinner" />
          <div>
            <strong>Loading school dashboard</strong>
            <p>Reading current records from this device…</p>
          </div>
        </div>
      </section>
    );
  }

  if (error && !dashboard) {
    return (
      <section className="school-dashboard-page">
        <div className="school-dashboard-status error" role="alert">
          <div>
            <strong>Dashboard information is unavailable</strong>
            <p>{error}</p>
            <button type="button" onClick={() => void load()}>
              <RefreshCw size={16} /> Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!dashboard) return null;

  return (
    <section className="school-dashboard-page" aria-busy={loading}>
      <header className="school-dashboard-header">
        <div className="school-dashboard-school">
          <div className="school-dashboard-logo">
            {dashboard.school.logoRef ? (
              <img src={dashboard.school.logoRef} alt="" />
            ) : (
              <ProductLogo className="school-dashboard-product-logo" />
            )}
          </div>
          <div className="school-dashboard-school-name">
            <h1>{dashboard.school.name || 'School Management'}</h1>
            <p>
              {dashboard.academicPeriod?.academicYear || 'Academic year not set'}
              {dashboard.academicPeriod?.term
                ? ` · ${dashboard.academicPeriod.term}`
                : ''}
            </p>
          </div>
        </div>
        <div className="school-dashboard-header-right">
          <div className="school-dashboard-user">
            <span className="school-dashboard-user-avatar">
              {greetingName.trim().charAt(0).toUpperCase() || <Users size={17} />}
            </span>
            <span>
              <strong>{greetingName}</strong>
              <small>{greetingRole}</small>
            </span>
          </div>
          <span className={`school-dashboard-connectivity ${online ? 'online' : 'offline'}`} title={online ? 'Network available; dashboard uses local records' : 'Working offline using local records'}>
            <i aria-hidden="true" />
            {online ? 'Online · local data' : 'Offline · local data'}
          </span>
          <button
            className="school-dashboard-refresh"
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
          >
            <RefreshCw size={17} className={loading ? 'spinning' : ''} />
          </button>
        </div>
      </header>

      {error && (
        <div className="school-dashboard-inline-error" role="alert">
          {error}
          <button type="button" onClick={() => void load()}>Retry</button>
        </div>
      )}

      <div className="school-dashboard-welcome">
        <div>
          <h2>School overview</h2>
          <p>Live operational information saved for this school.</p>
        </div>
        {dashboard.generatedAt && (
          <small role="status">{loading ? 'Refreshing dashboard…' : `Updated ${formatDateTime(dashboard.generatedAt)}`}</small>
        )}
      </div>

      {quickActions.length > 0 && (
        <section className="school-dashboard-actions" aria-label="Quick actions">
          {quickActions.map(({ label, detail, icon: Icon, destination }) => (
            <button
              type="button"
              className="school-dashboard-action"
              key={destination}
              onClick={() => onNavigate(destination)}
            >
              <span className="school-dashboard-action-icon"><Icon size={20} /></span>
              <span>
                <strong>{label}</strong>
                <small>{detail}</small>
              </span>
              <ArrowUpRight size={17} />
            </button>
          ))}
        </section>
      )}

      <section className="school-dashboard-metrics" aria-label="School statistics">
        {cards.map(({ label, value, detail, icon: Icon, tone }) => (
          <article className={`school-dashboard-metric ${tone}`} key={label}>
            <span className="school-dashboard-metric-icon"><Icon size={19} /></span>
            <div className="school-dashboard-metric-label">{label}</div>
            <strong>{value}</strong>
            <small>{detail}</small>
          </article>
        ))}
        {cards.length === 0 && (
          <div className="school-dashboard-empty compact">
            No school statistics are available for your assigned permissions.
          </div>
        )}
      </section>

      <section className="school-dashboard-charts">
        {dashboard.enrolmentByLevel && (
          <article className="school-dashboard-panel">
            <PanelHeading
              title="Student enrolment"
              detail="Active students by configured educational level"
            />
            {dashboard.studentCount ? (
              <DonutChart
                data={dashboard.enrolmentByLevel}
                total={dashboard.studentCount}
                centerLabel="Students"
              />
            ) : (
              <EmptyState text="No active student records are available." />
            )}
          </article>
        )}
        {attendance && (
          <article className="school-dashboard-panel attendance-panel">
            <PanelHeading
              title="Weekly attendance"
              detail="Daily student attendance for the school week"
            />
            {attendance.weekly.some((day) => day.hasRecords) ? (
              <AttendanceChart days={attendance.weekly} />
            ) : (
              <EmptyState text="No attendance has been recorded this week." />
            )}
          </article>
        )}
        {financial && (
          <article className="school-dashboard-panel">
            <PanelHeading
              title="Fees collected vs outstanding"
              detail={
                financial.available
                  ? `${financial.academicYear} · ${financial.term}`
                  : 'Active academic year and term required'
              }
            />
            {financial.available &&
            (financial.assignedPesewas ?? 0) > 0 ? (
              <DonutChart
                data={[
                  { level: 'Collected', count: financial.collectedPesewas ?? 0 },
                  { level: 'Outstanding', count: financial.outstandingPesewas ?? 0 },
                ]}
                total={financial.assignedPesewas ?? 0}
                centerLabel={formatMoney(financial.assignedPesewas ?? 0)}
                valuesArePesewas
              />
            ) : (
              <EmptyState
                text={
                  financial.available
                    ? 'No fee assignments for the active period.'
                    : 'Set an active academic year and current term to view fee totals.'
                }
              />
            )}
          </article>
        )}
      </section>

      <section className="school-dashboard-bottom">
        <article className="school-dashboard-panel">
          <PanelHeading title="Recent activities" detail="Latest school record updates" />
          {dashboard.recentActivities.length ? (
            <ol className="school-dashboard-activity-list">
              {dashboard.recentActivities.map((activity) => (
                <li key={activity.id}>
                  <span className="school-dashboard-activity-icon"><Check size={14} /></span>
                  <span>
                    <strong>{activity.title}</strong>
                    <small>{formatDateTime(activity.createdAt)}</small>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState text="No recent school activities to show." />
          )}
        </article>
        <article className="school-dashboard-panel">
          <PanelHeading title="Upcoming events" detail="Scheduled examinations" />
          {dashboard.upcomingEvents.length ? (
            <ol className="school-dashboard-event-list">
              {dashboard.upcomingEvents.map((event) => (
                <li key={event.id}>
                  <span className="school-dashboard-event-date">
                    <CalendarDays size={17} />
                    <time dateTime={event.date}>{formatEventDate(event.date)}</time>
                  </span>
                  <span>
                    <strong>{event.title}</strong>
                    <small>{[event.className, event.subject].filter(Boolean).join(' · ')}</small>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState text="No upcoming examinations are scheduled." />
          )}
        </article>
      </section>
    </section>
  );
}

function PanelHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <header className="school-dashboard-panel-heading">
      <h3>{title}</h3>
      <p>{detail}</p>
    </header>
  );
}

function DonutChart({
  data,
  total,
  centerLabel,
  valuesArePesewas = false,
}: {
  data: Array<{ level: string; count: number }>;
  total: number;
  centerLabel: string;
  valuesArePesewas?: boolean;
}) {
  const circumference = 2 * Math.PI * 47;
  const colors = valuesArePesewas
    ? ['var(--workspace-card5, #7146d9)', '#d79542']
    : ['var(--workspace-card1, #7146d9)', 'var(--workspace-card2, #a990f2)', 'var(--workspace-card3, #d2c4fa)', 'var(--workspace-card4, #f1b6e4)', 'var(--workspace-card5, #91a5f8)'];
  let offset = 0;
  const segments = data
    .map((item, index) => {
      const ratio = total ? Math.max(0, item.count) / total : 0;
      const length = circumference * ratio;
      const segment = { ...item, color: colors[index % colors.length], length, offset };
      offset += length;
      return segment;
    })
    .filter((segment) => segment.count > 0);

  return (
    <div className="school-dashboard-donut-wrap">
      <div className="school-dashboard-donut">
        <svg viewBox="0 0 120 120" role="img" aria-label={`${centerLabel} breakdown`}>
          <circle className="school-dashboard-donut-track" cx="60" cy="60" r="47" />
          {segments.map((segment) => (
            <circle
              key={segment.level}
              cx="60"
              cy="60"
              r="47"
              fill="none"
              style={{ stroke: segment.color }}
              strokeWidth="15"
              strokeDasharray={`${segment.length} ${circumference}`}
              strokeDashoffset={-segment.offset}
              transform="rotate(-90 60 60)"
            />
          ))}
        </svg>
        <div className="school-dashboard-donut-center">
          <strong>{valuesArePesewas ? formatMoney(total) : total.toLocaleString()}</strong>
          <small>{valuesArePesewas ? 'Assigned' : centerLabel}</small>
        </div>
      </div>
      <ul className="school-dashboard-legend">
        {data.map((item, index) => (
          <li key={item.level}>
            <i style={{ backgroundColor: colors[index % colors.length] }} />
            <span>{item.level.replace(/_/g, ' ')}</span>
            <strong>
              {valuesArePesewas
                ? formatMoney(item.count)
                : `${item.count.toLocaleString()}${total ? ` · ${((item.count / total) * 100).toFixed(1)}%` : ''}`}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AttendanceChart({ days }: { days: SchoolDashboardDay[] }) {
  const maximum = Math.max(
    1,
    ...days.map((day) => (day.hasRecords ? day.recorded + day.unrecorded : 0)),
  );
  const series: Array<{ key: keyof SchoolDashboardDay; label: string; color: string }> = [
    { key: 'present', label: 'Present', color: 'var(--workspace-card4, #7146d9)' },
    { key: 'late', label: 'Late', color: '#b18af1' },
    { key: 'absent', label: 'Absent', color: '#ee8d9d' },
    { key: 'excused', label: 'Excused', color: '#f0be62' },
    { key: 'unrecorded', label: 'Unrecorded', color: '#e8e3f2' },
  ];
  return (
    <>
      <div className="school-dashboard-bar-chart" role="img" aria-label="Weekly attendance by status">
        {days.map((day) => {
          const date = new Date(`${day.date}T12:00:00`);
          const label = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date);
          const total = day.recorded + day.unrecorded;
          return (
            <div className="school-dashboard-bar-column" key={day.date}>
              <div className="school-dashboard-bar-area">
                {day.hasRecords ? (
                  <div className="school-dashboard-stack" title={`${day.recorded} attendance records`}>
                    {series.map((item) => {
                      const count = Number(day[item.key] || 0);
                      const height = total ? (count / maximum) * 118 : 0;
                      return count ? (
                        <span
                          key={item.key}
                          style={{ height, backgroundColor: item.color }}
                        />
                      ) : null;
                    })}
                  </div>
                ) : (
                  <small className="school-dashboard-no-report">No report</small>
                )}
              </div>
              <span className="school-dashboard-bar-label">{label}</span>
              <small className="school-dashboard-bar-count">
                {day.hasRecords ? day.recorded : '—'}
              </small>
            </div>
          );
        })}
      </div>
      <ul className="school-dashboard-chart-legend">
        {series.map((item) => (
          <li key={item.key}>
            <i style={{ backgroundColor: item.color }} />{item.label}
          </li>
        ))}
      </ul>
    </>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="school-dashboard-empty">{text}</div>;
}

function formatMoney(pesewas: number) {
  return new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency: 'GHS',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(pesewas / 100);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
}

function formatEventDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(date);
}
