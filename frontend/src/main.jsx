import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, Archive, ArrowDown, ArrowDownUp, ArrowRight, ArrowUpRight, Bell, BriefcaseBusiness,
  Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Download, FileText,
  Filter, LayoutDashboard, ListFilter, MapPin, MoreHorizontal, Plus, Search, Sparkles,
  Trash2, Upload, Users, X,
} from 'lucide-react';
import { apiRequest } from './api.js';
import './styles.css';
import './stage7.css';

const tokenKey = 'talentflow-admin-token';
const avatarColors = ['peach', 'lilac', 'mint', 'blue', 'gold', 'rose'];
const decisions = ['New', 'Reviewing', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected'];

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'C';
}

function displayDate(value) {
  if (!value) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function displayDateTime(value) {
  if (!value) return 'Not scheduled';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZoneName: 'short' }).format(new Date(value));
}

function getApplicationStatus(job, now = Date.now()) {
  if (job.status !== 'Open') return 'Expired';
  const start = job.applicationStartAt ? new Date(job.applicationStartAt).getTime() : null;
  const end = job.applicationEndAt ? new Date(job.applicationEndAt).getTime() : null;
  if (start === null && end === null) return 'Active';
  if (start === null || end === null) return 'Expired';
  if (now < start) return 'Upcoming';
  if (now >= end) return 'Expired';
  return 'Active';
}

function remainingTime(value, now = Date.now()) {
  if (!value) return 'No deadline';
  const seconds = Math.floor((new Date(value).getTime() - now) / 1000);
  if (seconds <= 0) return 'Deadline passed';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return `${days ? `${days}d ` : ''}${hours}h ${minutes}m ${remainder}s`;
}

function presentCandidate(candidate, index = 0) {
  return {
    ...candidate,
    title: candidate.currentTitle || 'Applicant',
    location: candidate.location || 'Location not provided',
    date: displayDate(candidate.createdAt),
    score: candidate.evaluation?.overallScore ?? null,
    status: candidate.decision || 'New',
    initials: initials(candidate.name),
    color: avatarColors[index % avatarColors.length],
  };
}

function Avatar({ candidate }) {
  return <div className={`avatar ${candidate.color || 'lilac'}`}>{candidate.initials || initials(candidate.name)}</div>;
}

function Status({ status }) {
  return <span className={`status-pill ${String(status || 'New').toLowerCase()}`}><i />{status || 'New'}</span>;
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenKey) || '');
  const [admin, setAdmin] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [summary, setSummary] = useState({ activeJobs: 0, totalApplicants: 0, toReview: 0, rankedCount: 0, decisions: {} });
  const [candidates, setCandidates] = useState([]);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [activeNav, setActiveNav] = useState('Overview');
  const [statusFilter, setStatusFilter] = useState('All applicants');
  const [query, setQuery] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [decisionDraft, setDecisionDraft] = useState('New');
  const [decisionNote, setDecisionNote] = useState('');
  const [showJobModal, setShowJobModal] = useState(false);
  const [showJobMenu, setShowJobMenu] = useState(false);
  const [showArchivedJobs, setShowArchivedJobs] = useState(false);
  const [jobToDelete, setJobToDelete] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState('');
  const [loading, setLoading] = useState(Boolean(token));
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [pageError, setPageError] = useState('');
  const [toast, setToast] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());
  const [serverClockOffset, setServerClockOffset] = useState(0);

  const selectedJob = jobs.find((job) => job.id === selectedJobId) || null;
  const notify = (message) => { setToast(message); window.setTimeout(() => setToast(''), 3200); };
  const refresh = () => setRefreshKey((value) => value + 1);
  const signOut = () => {
    sessionStorage.removeItem(tokenKey);
    setToken('');
    setAdmin(null);
    setJobs([]);
    setCandidates([]);
  };

  useEffect(() => {
    if (!token) { setLoading(false); return undefined; }
    let cancelled = false;
    setLoading(true);
    setPageError('');
    Promise.all([
      apiRequest('/auth/me', { token }),
      apiRequest(showArchivedJobs ? '/jobs?includeDeleted=true' : '/jobs', { token }),
      apiRequest('/dashboard/summary', { token }),
    ]).then(([identity, jobResult, dashboard]) => {
      if (cancelled) return;
      setAdmin(identity.admin);
      setJobs(jobResult.data || []);
      if (jobResult.serverTime) setServerClockOffset(Date.parse(jobResult.serverTime) - Date.now());
      setSummary(dashboard.data || {});
      const visibleJobs = (jobResult.data || []).filter((job) => showArchivedJobs ? job.isDeleted : !job.isDeleted);
      setSelectedJobId((current) => visibleJobs.some((job) => job.id === current) ? current : visibleJobs[0]?.id || '');
    }).catch((error) => {
      if (cancelled) return;
      if (error.status === 401) signOut();
      else setPageError(error.message);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, refreshKey, showArchivedJobs]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!token || !selectedJobId) { setCandidates([]); setTotalCandidates(0); return undefined; }
    let cancelled = false;
    setCandidateLoading(true);
    const params = new URLSearchParams();
    if (activeNav === 'Candidates') {
      if (statusFilter !== 'All applicants') params.set('status', statusFilter);
      if (query.trim()) params.set('q', query.trim());
      params.set('page', String(page));
      params.set('limit', '20');
      params.set('jobId', selectedJobId);
    }
    const endpoint = activeNav === 'Candidates'
      ? `/candidates?${params.toString()}`
      : `/jobs/${selectedJobId}/candidates`;
    apiRequest(endpoint, { token }).then((result) => {
      if (cancelled) return;
      const records = result.data || [];
      setCandidates(records.map(presentCandidate));
      setTotalCandidates(activeNav === 'Candidates' ? result.total : result.totalApplicants ?? result.total ?? 0);
      setTotalPages(result.totalPages || 1);
    }).catch((error) => {
      if (!cancelled) setPageError(error.message);
    }).finally(() => { if (!cancelled) setCandidateLoading(false); });
    return () => { cancelled = true; };
  }, [token, selectedJobId, activeNav, statusFilter, query, page, refreshKey]);

  const filteredRanked = useMemo(() => activeNav === 'Overview' && query.trim()
    ? candidates.filter((candidate) => `${candidate.name} ${candidate.title} ${candidate.location}`.toLowerCase().includes(query.trim().toLowerCase()))
    : candidates, [candidates, activeNav, query]);

  async function handleLogin(event) {
    event.preventDefault();
    setBusyAction('login');
    setPageError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await apiRequest('/auth/login', { method: 'POST', body: { email: form.get('email'), password: form.get('password') } });
      sessionStorage.setItem(tokenKey, result.token);
      setToken(result.token);
    } catch (error) { setPageError(error.message); }
    finally { setBusyAction(''); }
  }

  async function openCandidate(candidate) {
    setBusyAction('profile');
    try {
      const result = await apiRequest(`/candidates/${candidate.id}`, { token });
      const fullCandidate = presentCandidate(result.data, candidates.indexOf(candidate));
      setSelectedCandidate(fullCandidate);
      setDecisionDraft(fullCandidate.decision || 'New');
      setDecisionNote(fullCandidate.decisionNote || '');
    } catch (error) { notify(error.message); }
    finally { setBusyAction(''); }
  }

  async function saveDecision() {
    if (!selectedCandidate) return;
    setBusyAction('decision');
    try {
      const result = await apiRequest(`/candidates/${selectedCandidate.id}/decision`, {
        token,
        method: 'PATCH',
        body: { decision: decisionDraft, note: decisionNote },
      });
      const updated = presentCandidate(result.data);
      setSelectedCandidate(updated);
      notify(`Decision saved: ${decisionDraft}`);
      refresh();
    } catch (error) { notify(error.message); }
    finally { setBusyAction(''); }
  }

  async function evaluateCandidate() {
    if (!selectedCandidate) return;
    setBusyAction('evaluate');
    try {
      const result = await apiRequest(`/candidates/${selectedCandidate.id}/evaluate`, { token, method: 'POST', body: {} });
      const updated = presentCandidate(result.data);
      setSelectedCandidate(updated);
      notify('Evaluation saved for HR review');
      refresh();
    } catch (error) { notify(error.message); }
    finally { setBusyAction(''); }
  }

  async function viewResume() {
    if (!selectedCandidate) return;
    const preview = window.open('about:blank', '_blank');
    setBusyAction('resume');
    try {
      const file = await apiRequest(`/candidates/${selectedCandidate.id}/resume`, { token });
      const url = URL.createObjectURL(file);
      if (preview) {
        preview.opener = null;
        preview.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = selectedCandidate.resume?.originalName || 'resume';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { preview?.close(); notify(error.message); }
    finally { setBusyAction(''); }
  }

  async function createJob(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const startValue = form.get('applicationStartAt');
    const endValue = form.get('applicationEndAt');
    if (!startValue || !endValue || new Date(endValue) <= new Date(startValue)) {
      notify('The closing date and time must be later than the opening date and time.');
      return;
    }
    const numberOrNull = (value) => value === '' ? null : Number(value);
    setBusyAction('job');
    try {
      const result = await apiRequest('/jobs', {
        token,
        method: 'POST',
        body: {
          title: form.get('title'),
          department: form.get('department'),
          employmentType: form.get('employmentType'),
          description: form.get('description'),
          location: form.get('location'),
          requiredSkills: String(form.get('requiredSkills') || '').split(',').map((item) => item.trim()).filter(Boolean),
          preferredSkills: String(form.get('preferredSkills') || '').split(',').map((item) => item.trim()).filter(Boolean),
          minExperience: numberOrNull(form.get('minExperience')),
          maxExperience: numberOrNull(form.get('maxExperience')),
          applicationStartAt: new Date(startValue).toISOString(),
          applicationEndAt: new Date(endValue).toISOString(),
        },
      });
      setShowJobModal(false);
      setSelectedJobId(result.data.id);
      setActiveNav('Overview');
      setQuery('');
      setPage(1);
      notify('Job opening created');
      refresh();
    } catch (error) { notify(error.message); }
    finally { setBusyAction(''); }
  }

  async function copyApplicationLink() {
    if (!selectedJob || selectedJob.isDeleted) return;
    const link = `${window.location.origin}/apply/${selectedJob.id}`;
    try { await navigator.clipboard.writeText(link); notify('Candidate application link copied'); }
    catch { notify(link); }
  }

  async function deleteJob() {
    const job = jobToDelete;
    if (!job || deletingJobId) return;
    setDeletingJobId(job.id);
    try {
      await apiRequest(`/jobs/${job.id}`, { token, method: 'DELETE' });
      setJobs((current) => current.filter((item) => item.id !== job.id));
      if (selectedJobId === job.id) {
        setSelectedJobId('');
        setCandidates([]);
        setTotalCandidates(0);
      }
      setJobToDelete(null);
      notify('Job moved to archived jobs. Candidate records were preserved.');
      refresh();
    } catch (error) {
      notify(error.message || 'The job could not be deleted. Please try again.');
    } finally {
      setDeletingJobId('');
    }
  }

  if (window.location.pathname.startsWith('/apply/')) return <ApplicantPage />;
  if (!token) return <LoginPage onSubmit={handleLogin} busy={busyAction === 'login'} error={pageError} />;
  if (loading) return <div className="app-loading"><span className="loading-spinner" />Loading your workspace...</div>;

  const rankedMode = activeNav === 'Overview';
  const rows = rankedMode ? filteredRanked : candidates;
  const metrics = [
    { title: 'Active jobs', value: summary.activeJobs || 0, icon: BriefcaseBusiness, tone: 'purple' },
    { title: 'Total applicants', value: summary.totalApplicants || 0, icon: Users, tone: 'blue' },
    { title: 'To review', value: summary.toReview || 0, icon: Clock3, tone: 'amber' },
    { title: 'AI ranked', value: summary.rankedCount || 0, icon: Sparkles, tone: 'green' },
  ];
  const greetingName = (admin?.email || 'HR').split('@')[0].replace(/[._-]/g, ' ');
  const localHour = new Date(clockNow).getHours();
  const timeGreeting = localHour >= 5 && localHour < 12
    ? 'Good Morning ☀️'
    : localHour >= 12 && localHour < 17
      ? 'Good Afternoon 🌤️'
      : localHour >= 17 && localHour < 21
        ? 'Good Evening 🌆'
        : 'Good Night 🌙';
  const selectedApplicationStatus = selectedJob ? (selectedJob.isDeleted ? 'Deleted' : getApplicationStatus(selectedJob, clockNow + serverClockOffset)) : '';
  const navigationJobs = jobs.filter((job) => showArchivedJobs ? job.isDeleted : !job.isDeleted && job.status === 'Open');

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#top" aria-label="Talentflow home"><span className="brand-mark"><i /><i /><i /><i /></span><span>talentflow</span></a>
      <div className="workspace-switcher"><div className="workspace-logo">N</div><div className="workspace-copy"><strong>Resume screening</strong><span>HR workspace</span></div><ChevronDown size={15} /></div>
      <div className="side-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={`nav-item ${activeNav === 'Overview' ? 'active' : ''}`} onClick={() => { setActiveNav('Overview'); setPage(1); }}><LayoutDashboard size={18} /><span>Overview</span></button>
        <button className={`nav-item ${activeNav === 'Candidates' ? 'active' : ''}`} onClick={() => { setActiveNav('Candidates'); setPage(1); }}><Users size={18} /><span>Candidates</span><span className="nav-count">{summary.totalApplicants || 0}</span></button>
      </nav>
      <div className="side-section-head"><span className="side-label">{showArchivedJobs ? 'ARCHIVED JOBS' : 'OPEN JOBS'}</span><button className="icon-button side-add" onClick={() => setShowJobModal(true)} aria-label="Add a job"><Plus size={16} /></button></div>
      <div className="job-nav">{navigationJobs.map((job, index) => <div className="job-nav-row" key={job.id}><button onClick={() => { setSelectedJobId(job.id); setActiveNav('Overview'); setPage(1); }} className={`job-nav-item ${selectedJobId === job.id ? 'selected' : ''}`}><i className={`job-dot ${avatarColors[index % avatarColors.length]}`} /><span>{job.title}</span><span className="job-nav-count">{job.applicantCount || 0}</span></button>{!showArchivedJobs && <button className="icon-button job-delete-icon" onClick={() => setJobToDelete(job)} aria-label={`Delete ${job.title}`} disabled={Boolean(deletingJobId)}><Trash2 size={15} /></button>}</div>)}</div>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-icon"><Sparkles size={15} /></div><strong>AI assists. HR decides.</strong><p>Scores support review and never make hiring decisions.</p><button onClick={() => notify('Review every candidate against job-related evidence.')}>Review principles <ArrowRight size={14} /></button></div><button className="nav-item bottom-link" onClick={() => notify('Candidate and resume data stays in your workspace database.')}><CircleHelp size={18} /><span>Help &amp; support</span></button><button className="profile-row" onClick={signOut}><div className="profile-avatar">{initials(admin?.email?.split('@')[0])}</div><span className="profile-copy"><strong>{admin?.email || 'Admin'}</strong><small>Sign out</small></span><MoreHorizontal size={18} /></button></div>
    </aside>

    <main className="main-area" id="top">
      <header className="topbar"><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{activeNav}</strong></div><div className="top-actions"><div className="search-global"><Search size={16} /><input value={query} onChange={(event) => { setQuery(event.target.value); if (page !== 1) setPage(1); }} placeholder="Search candidates..." aria-label="Search candidates" /><kbd>Ctrl K</kbd></div><button className="top-icon" aria-label="Refresh dashboard" onClick={refresh}><Bell size={18} /></button><div className="top-divider" /><button className="top-profile" onClick={signOut}><div className="profile-avatar small">{initials(admin?.email?.split('@')[0])}</div><ChevronDown size={14} /></button></div></header>
      <div className="page-content">
        <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot" /> LIVE WORKSPACE</div><h1>{timeGreeting}, {greetingName}</h1><p>Review candidates using evidence tied to each job’s criteria.</p></div><div className="welcome-actions"><button className="button secondary" onClick={() => { setShowArchivedJobs((value) => !value); setSelectedJobId(''); }}><Archive size={16} /> {showArchivedJobs ? 'Active jobs' : 'Archived jobs'}</button><button className="button secondary" onClick={copyApplicationLink} disabled={!selectedJob || selectedJob.isDeleted}><Upload size={16} /> Copy application link</button><button className="button primary" onClick={() => setShowJobModal(true)}><Plus size={17} /> Create a job</button></div></section>
        {pageError && <div className="inline-error"><span>{pageError}</span><button onClick={() => { setPageError(''); refresh(); }}>Retry</button></div>}
        <section className="metric-grid" aria-label="Hiring overview">{metrics.map(({ title, value, icon: Icon, tone }) => <article className="metric-card" key={title}><div className="metric-heading"><span>{title}</span><span className={`metric-icon ${tone}`}><Icon size={17} /></span></div><div className="metric-value">{value}</div><div className="metric-foot">Live from your workspace database<span>{title === 'AI ranked' ? 'Scored candidates' : 'Current total'}</span></div></article>)}</section>
        <section className="content-grid">
          <div className="panel candidates-panel"><div className="panel-header"><div><div className="panel-title-line"><h2>{rankedMode ? 'Top 10 candidates' : 'All applicants'}</h2>{rankedMode && <span className="subtle-badge"><Sparkles size={12} /> Evidence ranked</span>}</div><p>{rankedMode ? 'Highest scored candidates for the selected job' : 'Review each application and record a human decision'}</p></div><button className="text-link" onClick={() => { setActiveNav(rankedMode ? 'Candidates' : 'Overview'); setPage(1); }}>{rankedMode ? 'View all applicants' : 'Back to overview'} <ArrowRight size={15} /></button></div>
            {selectedJob ? <div className="job-focus"><div className="job-focus-left"><span className="focus-icon"><BriefcaseBusiness size={17} /></span><div><strong>{selectedJob.title}</strong><span>{selectedJob.department || 'Team'} · {selectedJob.employmentType}</span></div></div><div className="job-focus-controls">{selectedJob.isDeleted ? <span className="application-badge expired">Archived</span> : <button className="icon-button job-delete-icon" onClick={() => setJobToDelete(selectedJob)} aria-label={`Delete ${selectedJob.title}`} disabled={Boolean(deletingJobId)}><Trash2 size={17} /></button>}<span className="applicant-count"><Users size={14} />{selectedJob.applicantCount || 0} applicants</span><div className="menu-wrap"><button className="icon-button" aria-label="Job options" onClick={() => setShowJobMenu(!showJobMenu)}><MoreHorizontal size={19} /></button>{showJobMenu && <div className="dropdown-menu"><button onClick={() => { setShowJobMenu(false); setShowJobModal(true); }}>Create another job</button>{!selectedJob.isDeleted && <button onClick={() => { setShowJobMenu(false); copyApplicationLink(); }}>Copy application link</button>}</div>}</div></div></div> : <div className="empty-panel-message"><BriefcaseBusiness size={26} /><strong>{showArchivedJobs ? 'No archived jobs' : 'No open jobs yet'}</strong><span>{showArchivedJobs ? 'Deleted job roles will appear here with their candidate and screening history.' : 'Create a job with clear, job-related requirements to start receiving candidates.'}</span><button className="button primary" onClick={() => setShowJobModal(true)}><Plus size={15} /> Create a job</button></div>}
            {selectedJob && <>
              <div className="application-window-summary"><div className="application-window-heading"><div><span className="application-window-label">Application window</span><span className={`application-badge ${selectedApplicationStatus === 'Deleted' ? 'expired' : selectedApplicationStatus.toLowerCase()}`}>{selectedApplicationStatus}</span></div><span className="application-countdown">{selectedApplicationStatus === 'Deleted' ? 'Archived recruitment history' : selectedApplicationStatus === 'Expired' ? (selectedJob.status === 'Open' ? 'Deadline passed' : 'Unavailable') : `${remainingTime(selectedJob.applicationEndAt, clockNow + serverClockOffset)} until closing`}</span></div><div className="application-window-dates"><span><small>Opens</small><strong>{displayDateTime(selectedJob.applicationStartAt)}</strong></span><span><small>Closes</small><strong>{displayDateTime(selectedJob.applicationEndAt)}</strong></span></div></div>
              <div className="table-toolbar"><div className="candidate-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search applicants" aria-label="Search applicants" /></div>{!rankedMode && <label className="filter-select"><Filter size={14} /><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} aria-label="Filter by decision"><option>All applicants</option>{decisions.map((decision) => <option key={decision}>{decision}</option>)}</select><ChevronDown size={13} /></label>}<button className="icon-button filter-button" aria-label="Refresh candidate list" onClick={refresh}><ListFilter size={16} /></button></div>
              <div className="candidate-table-wrap"><table className="candidate-table"><thead><tr><th><span>Candidate <ArrowDownUp size={12} /></span></th><th>Applied for</th><th><span>{rankedMode ? 'AI score' : 'Score'} <ArrowDown size={12} /></span></th><th>Decision</th><th /></tr></thead><tbody>
                {candidateLoading ? <tr><td colSpan="5" className="empty-state">Loading applicants...</td></tr> : rows.map((candidate) => <tr key={candidate.id} onClick={() => openCandidate(candidate)} tabIndex={0} onKeyDown={(event) => event.key === 'Enter' && openCandidate(candidate)}><td><div className="candidate-name-cell"><Avatar candidate={candidate} /><span><strong>{candidate.name}</strong><small>{candidate.location}</small></span></div></td><td><span className="role-cell">{selectedJob.title}</span><small className="applied-date">{candidate.date}</small></td><td>{candidate.score === null ? <span className="score-pending">Not evaluated</span> : <div className="score-cell"><div className="score-ring" style={{ '--score': `${candidate.score * 10}%` }}><span>{candidate.score.toFixed(1)}</span></div><span className="score-denom">/ 10</span></div>}</td><td><Status status={candidate.status} /></td><td><button className="row-more" aria-label={`Review ${candidate.name}`} onClick={(event) => { event.stopPropagation(); openCandidate(candidate); }}><MoreHorizontal size={17} /></button></td></tr>)}
                {!candidateLoading && rows.length === 0 && <tr><td colSpan="5" className="empty-state">{rankedMode ? 'No evaluated candidates yet. Review applicants and run an evaluation when the Gemini key is configured.' : 'No applicants match this job and filter.'}</td></tr>}
              </tbody></table></div>
              <div className="table-footer"><span>Showing <strong>{totalCandidates ? (rankedMode ? 1 : (page - 1) * 20 + 1) : 0}–{rankedMode ? rows.length : Math.min(page * 20, totalCandidates)}</strong> of <strong>{rankedMode ? summary.rankedCount || rows.length : totalCandidates}</strong> applicants</span>{!rankedMode && <div className="pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button><button className="page-current">{page}</button><button disabled={page >= totalPages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button></div>}</div>
            </>}
          </div>
          <div className="right-column"><div className="panel pipeline-panel"><div className="panel-header compact"><div><h2>Hiring pipeline</h2><p>Applicant decisions recorded by HR</p></div><button className="icon-button" aria-label="Refresh dashboard" onClick={refresh}><MoreHorizontal size={18} /></button></div><div className="pipeline-total"><strong>{summary.totalApplicants || 0}</strong><span>applicants</span></div><div className="pipeline-legend">{[['New', 'violet'], ['Reviewing', 'blue'], ['Shortlisted', 'green'], ['Interview', 'orange'], ['Offer', 'green'], ['Rejected', 'orange']].map(([label, color]) => <span key={label}><i className={`legend-${color}`} />{label}<strong>{summary.decisions?.[label] || 0}</strong></span>)}</div><div className="pipeline-note"><Check size={15} /> AI scores are advisory. Only HR decisions change candidate status.</div></div>
            <div className="panel activity-panel"><div className="panel-header compact"><div><h2>Review checklist</h2><p>Use the same job criteria for each applicant</p></div></div><div className="review-checklist"><div><span>1</span><p>Open a candidate profile to inspect score coverage and evidence.</p></div><div><span>2</span><p>Unknown information stays unknown; check the original resume.</p></div><div><span>3</span><p>Record interview, shortlist, or another HR decision.</p></div></div></div></div>
        </section>
        <footer className="page-footer"><span>AI Resume Screening</span><span><button onClick={() => notify('Contact your administrator for workspace support.')}>Help center</button><i /><button onClick={() => notify('Resume text is evaluated only when HR requests an AI review.')}>Privacy</button></span><span className="footer-status"><i /> Database connected</span></footer>
      </div>
    </main>

    {selectedCandidate && <CandidateDrawer candidate={selectedCandidate} decisionDraft={decisionDraft} setDecisionDraft={setDecisionDraft} decisionNote={decisionNote} setDecisionNote={setDecisionNote} onClose={() => setSelectedCandidate(null)} onSave={saveDecision} onEvaluate={evaluateCandidate} onResume={viewResume} busyAction={busyAction} />}
    {showJobModal && <JobModal onClose={() => setShowJobModal(false)} onSubmit={createJob} busy={busyAction === 'job'} />}
    {jobToDelete && <DeleteJobDialog job={jobToDelete} busy={deletingJobId === jobToDelete.id} onCancel={() => { if (!deletingJobId) setJobToDelete(null); }} onConfirm={deleteJob} />}
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
  </div>;
}

function LoginPage({ onSubmit, busy, error }) {
  return <main className="login-shell"><div className="login-brand"><span className="brand-mark"><i /><i /><i /><i /></span><span>talentflow</span></div><section className="login-card"><div className="login-icon"><BriefcaseBusiness size={20} /></div><p className="login-eyebrow">HR WORKSPACE</p><h1>Welcome back</h1><p className="login-intro">Sign in to review candidates and manage job openings.</p>{error && <div className="form-error">{error}</div>}<form onSubmit={onSubmit}><label>Email address<input name="email" type="email" autoComplete="username" required placeholder="you@company.com" /></label><label>Password<input name="password" type="password" autoComplete="current-password" required placeholder="Enter your password" /></label><button className="button primary login-submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button></form><div className="login-help">Admin credentials are configured in the server environment.</div></section><footer className="login-footer">AI screening supports HR review. It never makes hiring decisions.</footer></main>;
}

function CandidateDrawer({ candidate, decisionDraft, setDecisionDraft, decisionNote, setDecisionNote, onClose, onSave, onEvaluate, onResume, busyAction }) {
  const evaluation = candidate.evaluation || {};
  const coverage = Math.round((evaluation.criteriaCoverage || 0) * 100);
  return <div className="overlay" onClick={onClose}><aside className="candidate-drawer review-drawer" onClick={(event) => event.stopPropagation()}><div className="drawer-top"><span>Candidate review</span><button className="icon-button" aria-label="Close profile" onClick={onClose}><X size={18} /></button></div>
    <div className="drawer-profile"><Avatar candidate={candidate} /><div><h2>{candidate.name}</h2><p>{candidate.title}</p><span><MapPin size={13} />{candidate.location}</span></div></div>
    <div className="drawer-score-card"><div><span>AI match score</span><small>{evaluation.overallScore === null || evaluation.overallScore === undefined ? 'Not evaluated' : `${coverage}% of criteria have verifiable evidence`}</small></div><strong>{evaluation.overallScore === null || evaluation.overallScore === undefined ? '--' : evaluation.overallScore.toFixed(1)}<small>{evaluation.overallScore === null || evaluation.overallScore === undefined ? '' : ' / 10'}</small></strong></div>
    {evaluation.summary && <p className="evaluation-summary">{evaluation.summary}</p>}
    <div className="drawer-section"><h3>Criterion-by-criterion evidence</h3>{evaluation.criteria?.length ? <div className="review-criteria">{evaluation.criteria.map((item) => <article className="review-criterion" key={`${item.category}-${item.criterion}`}><div className="criterion-head"><strong>{item.criterion}</strong><span className={`criterion-status ${item.status}`}>{item.status === 'unknown' ? 'Unknown' : `${item.score?.toFixed(1)} / 10`}</span></div><small>{item.category.replaceAll('_', ' ')} · {Math.round((item.weight || 0) * 100)}% score weight</small>{item.evidence?.map((quote, index) => <blockquote key={index}>“{quote}”</blockquote>)}{item.status === 'unknown' && <p>This information was not verifiable from the resume; it is not treated as a zero.</p>}{item.explanation && item.status !== 'unknown' && <p>{item.explanation}</p>}</article>)}</div> : <p className="drawer-muted">No evaluation has been saved for this candidate.</p>}</div>
    {evaluation.missingInformation?.length > 0 && <div className="drawer-section"><h3>Unknown / missing information</h3><div className="skill-tags">{evaluation.missingInformation.map((item) => <span key={item}>{item}</span>)}</div><p className="drawer-muted">Missing information is not scored as a lack of ability.</p></div>}
    <div className="drawer-evidence"><Sparkles size={16} /><p><strong>AI is decision support.</strong> Review the evidence and original resume. The AI does not select or reject candidates.</p></div>
    <div className="drawer-section resume-card"><FileText size={20} /><div><strong>{candidate.resume?.originalName || 'Original resume'}</strong><span>{candidate.resume?.sizeBytes ? `${(candidate.resume.sizeBytes / 1024 / 1024).toFixed(2)} MB` : 'Not available'}</span></div><button className="icon-button" aria-label="Open original resume" onClick={onResume} disabled={!candidate.resume?.storageKey || busyAction === 'resume'}><ArrowUpRight size={17} /></button></div>
    <div className="review-actions"><label>HR decision<select value={decisionDraft} onChange={(event) => setDecisionDraft(event.target.value)}>{decisions.map((decision) => <option key={decision}>{decision}</option>)}</select></label><label>Review note<textarea value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} maxLength={1000} placeholder="Add a note for your hiring team" /></label><div className="drawer-actions"><button className="button secondary" onClick={onEvaluate} disabled={busyAction === 'evaluate'}><Sparkles size={15} />{busyAction === 'evaluate' ? 'Evaluating...' : 'Evaluate with AI'}</button><button className="button primary" onClick={onSave} disabled={busyAction === 'decision'}><Check size={16} />{busyAction === 'decision' ? 'Saving...' : 'Save decision'}</button></div></div>
  </aside></div>;
}

function JobModal({ onClose, onSubmit, busy }) {
  return <div className="overlay modal-overlay" onClick={onClose}><div className="job-modal" role="dialog" aria-modal="true" aria-labelledby="job-modal-title" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div className="modal-icon"><BriefcaseBusiness size={19} /></div><button className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><h2 id="job-modal-title">Create a new job</h2><p>Define requirements and set the candidate application window.</p><form onSubmit={onSubmit}><label>Job title<input name="title" required maxLength={160} placeholder="e.g. Senior Product Designer" /></label><div className="form-two"><label>Department<input name="department" maxLength={100} placeholder="e.g. Design" /></label><label>Employment type<select name="employmentType"><option>Full-time</option><option>Contract</option><option>Part-time</option><option>Internship</option></select></label></div><div className="form-two"><label>Applications open<input name="applicationStartAt" type="datetime-local" required /></label><label>Applications close<input name="applicationEndAt" type="datetime-local" required /></label></div><p className="date-time-help">Times use your device’s local time and are stored as UTC.</p><label>Job description<textarea name="description" maxLength={5000} placeholder="Describe role responsibilities" /></label><label>Required skills<input name="requiredSkills" placeholder="React, TypeScript, Accessibility" /></label><label>Preferred skills<input name="preferredSkills" placeholder="Testing, Design systems" /></label><div className="form-two"><label>Minimum years<input name="minExperience" type="number" min="0" max="60" /></label><label>Maximum years<input name="maxExperience" type="number" min="0" max="60" /></label></div><label>Work location<input name="location" maxLength={160} placeholder="e.g. Remote, New York" /></label><div className="modal-note"><Sparkles size={15} />AI evaluates only the requirements above. HR makes the final decision.</div><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={busy}><Plus size={16} />{busy ? 'Creating...' : 'Create job'}</button></div></form></div></div>;
}

function DeleteJobDialog({ job, busy, onCancel, onConfirm }) {
  return <div className="overlay modal-overlay" onClick={onCancel}>
    <section className="job-modal delete-job-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-job-title" aria-describedby="delete-job-message" onClick={(event) => event.stopPropagation()}>
      <div className="modal-heading"><div className="modal-icon delete-modal-icon"><Trash2 size={19} /></div><button className="icon-button" aria-label="Close delete confirmation" onClick={onCancel} disabled={busy}><X size={18} /></button></div>
      <h2 id="delete-job-title">Delete job role?</h2>
      <p className="delete-job-name">{job.title}</p>
      <p id="delete-job-message">Are you sure you want to delete this job? Existing candidate applications and screening records will be preserved.</p>
      <div className="modal-actions"><button type="button" className="button secondary" onClick={onCancel} disabled={busy}>Cancel</button><button type="button" className="button danger" onClick={onConfirm} disabled={busy}><Trash2 size={16} />{busy ? 'Deleting...' : 'Confirm Delete'}</button></div>
    </section>
  </div>;
}

function ApplicantPage() {
  const jobId = window.location.pathname.split('/').filter(Boolean).at(-1);
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [clockNow, setClockNow] = useState(Date.now());
  const [serverClockOffset, setServerClockOffset] = useState(0);

  useEffect(() => {
    apiRequest(`/public/jobs/${encodeURIComponent(jobId)}`).then((result) => {
      setJob(result.data);
      if (result.serverTime) setServerClockOffset(Date.parse(result.serverTime) - Date.now());
    }).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false));
  }, [jobId]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const applicationState = job ? getApplicationStatus(job, clockNow + serverClockOffset) : '';

  async function submitApplication(event) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const resume = form.get('resume');
    if (!resume || !resume.size) { setError('Choose a PDF or DOCX resume.'); return; }
    if (resume.size > 10 * 1024 * 1024) { setError('Resume files must be 10 MB or smaller.'); return; }
    setSubmitting(true);
    try {
      await apiRequest(`/public/jobs/${encodeURIComponent(jobId)}/applications`, { method: 'POST', body: form });
      setSubmitted(true);
    } catch (requestError) { setError(requestError.message); }
    finally { setSubmitting(false); }
  }

  const statusMessage = applicationState === 'Upcoming'
    ? 'Applications Not Yet Open'
    : applicationState === 'Expired'
      ? job.status !== 'Open' ? 'This job is currently unavailable.' : 'Application Closed — the deadline for this job has passed.'
      : '';

  return <main className="apply-shell">
    <a className="apply-brand" href="/"><span className="brand-mark"><i /><i /><i /><i /></span><span>talentflow</span></a>
    {loading ? <div className="apply-card">Loading job opening...</div>
      : submitted ? <section className="apply-card apply-success"><div className="success-icon"><Check size={24} /></div><p className="login-eyebrow">APPLICATION RECEIVED</p><h1>Thanks for applying</h1><p>Your resume was received for <strong>{job?.title}</strong>. The hiring team will review applications with job-related criteria.</p></section>
        : job ? <section className="apply-card">
          <p className="login-eyebrow">CANDIDATE APPLICATION</p><h1>{job.title}</h1>
          <p className="apply-job-meta">{[job.department, job.employmentType, job.criteria?.location].filter(Boolean).join(' · ')}</p>
          <div className="public-window">
            <div className="public-window-heading"><span className={`application-badge ${applicationState.toLowerCase()}`}>{applicationState}</span><span className="application-countdown">{applicationState === 'Upcoming' ? `Opens in ${remainingTime(job.applicationStartAt, clockNow + serverClockOffset)}` : applicationState === 'Active' ? `${remainingTime(job.applicationEndAt, clockNow + serverClockOffset)} remaining` : statusMessage}</span></div>
            <div className="application-window-dates"><span><small>Applications open</small><strong>{displayDateTime(job.applicationStartAt)}</strong></span><span><small>Deadline</small><strong>{displayDateTime(job.applicationEndAt)}</strong></span></div>
          </div>
          {statusMessage && <div className={`window-message ${applicationState.toLowerCase()}`}>{statusMessage}</div>}
          {job.description && <p className="apply-description">{job.description}</p>}
          {error && <div className="form-error">{error}</div>}
          {applicationState === 'Active' && <form onSubmit={submitApplication} encType="multipart/form-data">
            <div className="form-two"><label>Full name<input name="name" required maxLength={160} autoComplete="name" /></label><label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label></div>
            <div className="form-two"><label>Current role<input name="currentTitle" maxLength={160} placeholder="Optional" /></label><label>Location<input name="location" maxLength={160} placeholder="Optional" /></label></div>
            <label>Phone<input name="phone" type="tel" maxLength={40} placeholder="Optional" /></label>
            <label>Resume file<div className="file-input-wrap"><Upload size={18} /><input name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required /><small>PDF or DOCX, 10 MB max</small></div></label>
            <div className="apply-privacy">Your resume is stored for the hiring team. HR may request an AI-assisted comparison against this job’s criteria. AI does not make hiring decisions.</div>
            <button className="button primary login-submit" disabled={submitting || applicationState !== 'Active'}>{submitting ? 'Submitting application...' : 'Submit application'}</button>
          </form>}
        </section>
          : <section className="apply-card"><h1>Job unavailable</h1><p>{error || 'This job is no longer accepting applications.'}</p></section>}
    <footer className="login-footer">AI Resume Screening · Human review for every candidate</footer>
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
