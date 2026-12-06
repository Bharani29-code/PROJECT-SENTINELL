import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Bell,
  Bot,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileBarChart2,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Server,
  Settings as SettingsIcon,
  ShieldAlert,
  Sun,
  User as UserIcon,
  Wrench,
  X
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { SentinelLogo } from '../components/SentinelLogo';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { IncidentSummary, NotificationItem, ServiceItem } from '../types/sentinel';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/infrastructure', label: 'Infrastructure Monitoring', icon: Cpu },
  { to: '/services', label: 'Services', icon: Server },
  { to: '/anomalies', label: 'Anomaly Detection', icon: Activity },
  { to: '/incidents', label: 'Incidents', icon: AlertOctagon },
  { to: '/rca', label: 'Root Cause Analysis', icon: GitBranch },
  { to: '/ai-ops', label: 'AI Operations', icon: Bot },
  { to: '/recovery', label: 'Recovery Center', icon: Wrench },
  { to: '/history', label: 'Incident History', icon: History },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon }
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [systemStatus, setSystemStatus] = useState<'Healthy' | 'Warning' | 'Critical'>('Healthy');

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const fetchShellData = useCallback(async () => {
    try {
      const [notifRes, svcRes, incRes] = await Promise.all([
        apiRequest<{ notifications: NotificationItem[] }>('/notifications'),
        apiRequest<{ services: ServiceItem[] }>('/services'),
        apiRequest<{ incidents: IncidentSummary[] }>('/incidents')
      ]);
      setNotifications(notifRes.notifications);
      setServices(svcRes.services);
      setIncidents(incRes.incidents);

      if (svcRes.services.some((s) => s.status === 'Critical')) setSystemStatus('Critical');
      else if (svcRes.services.some((s) => s.status === 'Warning')) setSystemStatus('Warning');
      else setSystemStatus('Healthy');
    } catch {
      // silent background refresh error
    }
  }, []);

  useEffect(() => {
    fetchShellData();
    const timer = setInterval(fetchShellData, 15_000);
    return () => clearInterval(timer);
  }, [fetchShellData]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedPages = NAV_ITEMS.filter((p) => !q || p.label.toLowerCase().includes(q)).slice(0, 5);
    const matchedServices = services
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedIncidents = incidents
      .filter(
        (i) =>
          !q ||
          i.incidentCode.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          i.serviceName.toLowerCase().includes(q)
      )
      .slice(0, 4);
    return { matchedPages, matchedServices, matchedIncidents };
  }, [searchQuery, services, incidents]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#080808] text-neutral-950 dark:text-neutral-50 flex">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col border-r border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#141414] transition-all duration-200 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-64'
        } ${mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 px-4">
          <NavLink to="/" className="overflow-hidden">
            <SentinelLogo compact={collapsed} />
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#080808] text-white dark:bg-white dark:text-[#080808]'
                      : 'text-neutral-600 dark:text-[#A3A3A3] hover:bg-neutral-200/60 dark:hover:bg-neutral-800/70 hover:text-neutral-950 dark:hover:text-white'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="border-t border-[#E5E5E5] dark:border-neutral-800 p-3">
            <div className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#080808] px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-medium text-neutral-900 dark:text-neutral-100">
                <ShieldAlert className="h-3.5 w-3.5 text-neutral-500" />
                <span>Self-Healing Guard</span>
              </div>
              <p className="mt-1 text-[11px] text-neutral-500 dark:text-[#A3A3A3]">
                Human approval enforced for sensitive actions.
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation */}
        <header className="sticky top-0 z-30 h-16 border-b border-[#E5E5E5] dark:border-neutral-800 bg-white/90 dark:bg-[#080808]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-2 text-neutral-700 dark:text-neutral-200"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#141414] px-3 py-1.5 text-xs sm:text-sm text-neutral-500 dark:text-[#A3A3A3] hover:border-neutral-400 dark:hover:border-neutral-600 w-44 sm:w-64 lg:w-80 text-left"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate flex-1">Search services, incidents...</span>
              <kbd className="hidden sm:inline-block rounded border border-neutral-300 dark:border-neutral-700 px-1.5 py-0.5 text-[10px] font-mono">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live System Status */}
            <div
              className="hidden md:flex items-center gap-2 rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#141414] px-2.5 py-1.5"
              title="Live fleet status (Simulated Telemetry Mode)"
            >
              <span className="text-[11px] font-medium text-neutral-500 dark:text-[#A3A3A3]">
                System:
              </span>
              <StatusBadge status={systemStatus} />
            </div>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-2 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              aria-label="Toggle theme"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-2 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 sentinel-card shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      Operational Alerts ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-[#A3A3A3] hover:text-neutral-950 dark:hover:text-white"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-500">No notifications</div>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markRead(n.id);
                            if (n.relatedIncidentId) {
                              navigate(`/recovery?incident=${n.relatedIncidentId}`);
                              setNotifOpen(false);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-900/60 transition-colors ${
                            n.isRead ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{n.title}</span>
                            <StatusBadge status={n.severity} />
                          </div>
                          <p className="mt-1 text-xs text-neutral-600 dark:text-[#A3A3A3] line-clamp-2">
                            {n.message}
                          </p>
                          <div className="mt-1 text-[10px] font-mono text-neutral-400">
                            {new Date(n.createdAt).toLocaleString()}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile & Logout */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2 rounded-md border border-[#E5E5E5] dark:border-neutral-800 px-2.5 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#080808] text-white dark:bg-white dark:text-[#080808] text-xs font-semibold">
                  {user?.name?.charAt(0).toUpperCase() || 'S'}
                </div>
                <span className="hidden sm:inline max-w-[120px] truncate text-xs font-medium">
                  {user?.name}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 sentinel-card shadow-xl z-50 p-1.5">
                  <div className="px-3 py-2 border-b border-[#E5E5E5] dark:border-neutral-800">
                    <div className="text-xs font-semibold truncate">{user?.name}</div>
                    <div className="text-[11px] text-neutral-500 dark:text-[#A3A3A3] truncate">
                      {user?.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/profile');
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded px-3 py-2 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
                  >
                    <UserIcon className="h-3.5 w-3.5" />
                    User Profile
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-20 p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="sentinel-card w-full max-w-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[#E5E5E5] dark:border-neutral-800 px-4 py-3">
              <Search className="h-4 w-4 text-neutral-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to page, service, or incident code..."
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-xs font-mono text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-2 space-y-3">
              {searchResults.matchedPages.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                    Modules
                  </div>
                  {searchResults.matchedPages.map((p) => (
                    <button
                      key={p.to}
                      type="button"
                      onClick={() => {
                        navigate(p.to);
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <p.icon className="h-4 w-4 text-neutral-500" />
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {searchResults.matchedServices.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                    Monitored Services
                  </div>
                  {searchResults.matchedServices.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        navigate(`/services?selected=${s.slug}`);
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <span>{s.name}</span>
                      <StatusBadge status={s.status} />
                    </button>
                  ))}
                </div>
              )}

              {searchResults.matchedIncidents.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                    Incidents
                  </div>
                  {searchResults.matchedIncidents.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => {
                        navigate(`/recovery?incident=${i.id}`);
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <span className="truncate">
                        <span className="font-mono text-xs mr-2 text-neutral-500">{i.incidentCode}</span>
                        {i.title}
                      </span>
                      <StatusBadge status={i.status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
