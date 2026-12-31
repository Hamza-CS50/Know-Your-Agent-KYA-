import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Code2,
  ExternalLink,
  FileSearch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../features/auth/AuthContext';
import { formatRoleLabel } from '../../lib/format';
import { BrandMark } from '../ui/BrandMark';
import { Button } from '../ui/Button';

interface NavGroup {
  label: string;
  items: Array<{ id: string; label: string; path: string; icon: React.ReactNode }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operations',
    items: [
      { id: 'dashboard', label: 'Overview', path: '/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'agents', label: 'Agent Registry', path: '/agents', icon: <Bot className="w-4 h-4" /> },
      { id: 'reviews', label: 'Verification Center', path: '/reviews', icon: <ShieldCheck className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Trust & Evidence',
    items: [
      { id: 'credentials', label: 'Credentials', path: '/credentials', icon: <KeyRound className="w-4 h-4" /> },
      { id: 'monitoring', label: 'Monitoring', path: '/monitoring', icon: <Activity className="w-4 h-4" /> },
      { id: 'audit', label: 'Audit Center', path: '/audit', icon: <FileSearch className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Platform',
    items: [
      { id: 'developers', label: 'Developer Portal', path: '/developers', icon: <Code2 className="w-4 h-4" /> },
      { id: 'settings', label: 'Settings', path: '/settings', icon: <Settings className="w-4 h-4" /> },
    ],
  },
];

const NAV_LABELS: Record<string, string> = {
  dashboard: 'Overview',
  agents: 'Agent Registry',
  reviews: 'Verification Center',
  credentials: 'Credentials',
  monitoring: 'Monitoring',
  audit: 'Audit Center',
  developers: 'Developer Portal',
  settings: 'Settings',
};

export function AppShell({
  activeNav,
  onNavigate,
  children,
}: {
  activeNav: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}) {
  const { user, organization, canWrite, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const initials = (user?.displayName || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0C0E12] border-r border-white/[0.07] select-none">
      {/* Workspace header */}
      <div className="h-12 px-3.5 flex items-center justify-between border-b border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('/dashboard')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <BrandMark size={20} />
          <div className="min-w-0 text-left">
            <div className="font-display text-[13px] font-bold tracking-[-0.02em] text-[#ECEEF2] leading-tight truncate">
              KYA
            </div>
            <div className="text-[10.5px] text-[#6C7486] leading-tight truncate max-w-[140px]">
              {organization?.name ?? 'Trust Console'}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-[#6C7486] hover:text-[#ECEEF2] cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#5C6475]">
              {group.label}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = activeNav === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNav(item.path)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white/[0.08] text-[#ECEEF2] font-medium'
                          : 'text-[#9BA3B4] hover:text-[#ECEEF2] hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className={active ? 'text-[#ECEEF2]' : 'text-[#6C7486]'}>{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => handleNav('/verify')}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[12.5px] text-[#9BA3B4] hover:text-[#ECEEF2] hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ExternalLink className="w-3.5 h-3.5 text-[#6C7486] shrink-0" />
              <span className="truncate">Public Verifier</span>
            </span>
          </button>
        </div>
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-white/[0.07] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#181C24] border border-white/[0.09] flex items-center justify-center font-mono text-[11px] font-semibold text-[#ECEEF2] shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[#ECEEF2] truncate">
              {user?.displayName ?? 'Operator'}
            </div>
            <div className="text-[11px] text-[#6C7486] truncate">
              {user?.role ? formatRoleLabel(user.role) : 'Viewer'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void logout().then(() => handleNav('/'));
            }}
            className="p-1.5 rounded text-[#6C7486] hover:text-[#ECEEF2] hover:bg-white/[0.05] cursor-pointer shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#ECEEF2] flex">
      {/* Desktop fixed rail */}
      <aside className="hidden lg:block w-[236px] shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            className="fixed inset-0 bg-black/70 cursor-default"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation overlay"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full">{SidebarContent}</aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-12 sticky top-0 z-30 bg-[#0A0B0E]/92 backdrop-blur-md border-b border-white/[0.07] px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded text-[#9BA3B4] hover:text-[#ECEEF2] hover:bg-white/[0.05] cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-[#6C7486] truncate hidden sm:inline max-w-[180px]">
                {organization?.name ?? 'Workspace'}
              </span>
              <span className="text-[#3C4250] hidden sm:inline">/</span>
              <span className="text-[#ECEEF2] font-medium truncate">
                {NAV_LABELS[activeNav] ?? 'Console'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="xs"
              className="hidden sm:inline-flex"
              onClick={() => onNavigate('/verify')}
            >
              Verify ID
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                size="xs"
                onClick={() => onNavigate('/agents/new')}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                Register Agent
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
