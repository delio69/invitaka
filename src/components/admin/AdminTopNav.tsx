import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Bell,
  Globe,
  CreditCard,
  AlertTriangle,
  UserPlus,
  Check,
  X,
  Menu,
} from 'lucide-react';
import { Input } from '@/components/ui/input';

interface AdminTopNavProps {
  userEmail?: string | null;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  title: string;
  websites?: any[];
  users?: any[];
  purchases?: any[];
  onOpenMobile?: () => void;
}

interface NotificationItem {
  id: string;
  type: 'registry' | 'payment' | 'rsvp' | 'system' | 'user';
  title: string;
  description: string;
  time: string;
  read: boolean;
}

export function AdminTopNav({
  userEmail,
  searchQuery,
  setSearchQuery,
  title,
  websites,
  users,
  purchases,
  onOpenMobile,
}: AdminTopNavProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'payment' | 'registry' | 'user'>('all');

  const initialNotifications = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];

    if (purchases && purchases.length > 0) {
      const pending = purchases.filter((p) => p.status === 'pending');
      pending.forEach((p, idx) => {
        list.push({
          id: `pay-pending-${p.id || idx}`,
          type: 'payment',
          title: 'Pending Order Approval',
          description: `Order from ${p.userName || p.userEmail || 'user'} (₱${(p.amount ?? 0).toLocaleString()}) awaits review.`,
          time: 'Pending',
          read: false,
        });
      });

      const approved = purchases.filter((p) => p.status === 'approved').slice(0, 2);
      approved.forEach((p, idx) => {
        list.push({
          id: `pay-approved-${p.id || idx}`,
          type: 'payment',
          title: 'Payment Confirmed',
          description: `Order approved for ${p.userName || p.userEmail || 'user'}.`,
          time: 'Approved',
          read: true,
        });
      });
    }

    if (websites && websites.length > 0) {
      const livePortals = websites.filter(
        (site) =>
          site.ownerId !== 'system_template' &&
          !site.id?.toLowerCase().includes('template') &&
          site.id !== 'preview-template-1' &&
          site.isTemplate !== true &&
          site.role !== 'template'
      );

      livePortals.slice(0, 3).forEach((site, idx) => {
        list.push({
          id: `site-${site.id || idx}`,
          type: 'registry',
          title: 'Wedding Site Created',
          description: `${site.coupleNames || 'Untitled Couple'} created a registry.`,
          time: 'Recent',
          read: false,
        });
      });
    }

    if (users && users.length > 0) {
      const activeMembers = users.filter((usr) => usr.role !== 'superadmin').slice(0, 2);
      activeMembers.forEach((usr, idx) => {
        list.push({
          id: `user-${usr.uid || idx}`,
          type: 'user',
          title: 'New Account',
          description: `${usr.displayName || usr.email || 'Member'} joined invitado.`,
          time: 'Recent',
          read: false,
        });
      });
    }

    return list;
  }, [websites, users, purchases]);

  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('invitaka_read_notifications');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [deletedNotifIds, setDeletedNotifIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('invitaka_deleted_notifications');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('invitaka_read_notifications', JSON.stringify(readNotifIds));
  }, [readNotifIds]);

  useEffect(() => {
    localStorage.setItem('invitaka_deleted_notifications', JSON.stringify(deletedNotifIds));
  }, [deletedNotifIds]);

  const notifications = useMemo(() => {
    return initialNotifications
      .filter((n) => !deletedNotifIds.includes(n.id))
      .map((n) => ({
        ...n,
        read: n.read || readNotifIds.includes(n.id),
      }));
  }, [initialNotifications, readNotifIds, deletedNotifIds]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.read).length;
  }, [notifications]);

  const filteredNotifs = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((n) => n.type === filter);
  }, [notifications, filter]);

  const handleMarkAllRead = () => {
    const idsToMark = notifications.map((n) => n.id);
    setReadNotifIds((prev) => {
      const next = [...prev];
      idsToMark.forEach((id) => {
        if (!next.includes(id)) next.push(id);
      });
      return next;
    });
  };

  const handleToggleRead = (id: string) => {
    setReadNotifIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDeleteNotif = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletedNotifIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const dropdownRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }

    if (notifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [notifOpen]);

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'payment':
        return (
          <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
        );
      case 'registry':
        return (
          <div className="w-8 h-8 rounded-md bg-[#EFECE5] text-[#C55221] flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
        );
      case 'user':
        return (
          <div className="w-8 h-8 rounded-md bg-[#EFECE5] text-[#1A1715] flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        );
    }
  };

  return (
    <header className="h-16 border-b border-[#D6D0C4] bg-[#F8F6F1]/95 backdrop-blur-md flex items-center justify-between px-4 md:px-8 gap-4 sticky top-0 z-[100]">
      <div className="flex items-center gap-3 md:gap-6 flex-1 min-w-0">
        {onOpenMobile && (
          <button
            onClick={onOpenMobile}
            className="lg:hidden p-2 border border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] rounded-md hover:bg-[#EFECE5] transition-colors cursor-pointer shrink-0"
            aria-label="Open navigation"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        <div className="hidden md:flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
          <span className="text-[#524C44]">Admin</span>
          <span className="text-[#D6D0C4]" aria-hidden="true">/</span>
          <span className="font-semibold text-[#1A1715]">{title}</span>
        </div>

        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#524C44]" />
          <Input
            className="pl-9 pr-8 h-9 bg-[#FFFEFB] border-[#D6D0C4] focus-visible:border-[#1A1715] focus-visible:ring-0 rounded-md text-sm text-[#1A1715] placeholder:text-[#524C44]/60"
            placeholder="Search users or sites..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#524C44] hover:text-[#1A1715] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-4 shrink-0">
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 text-[#524C44] hover:text-[#1A1715] transition-colors rounded-md hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="w-[18px] h-[18px]" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[#C55221] rounded-sm flex items-center justify-center font-mono text-[9px] font-bold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed sm:absolute right-4 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-2rem)] sm:w-96 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg shadow-xl overflow-hidden z-50">
              <div className="px-4 py-3.5 border-b border-[#D6D0C4] flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1715]">Notifications</h3>
                  <p className="text-xs text-[#524C44]">Orders and recent account activity</p>
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-xs font-medium text-[#C55221] hover:text-[#9F3E16] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark all read
                  </button>
                )}
              </div>

              <div className="px-3 py-2 flex items-center gap-1 bg-[#F8F6F1] border-b border-[#D6D0C4]">
                {[
                  { key: 'all', label: 'All' },
                  { key: 'payment', label: 'Orders' },
                  { key: 'registry', label: 'Sites' },
                  { key: 'user', label: 'Users' },
                ].map((chip) => (
                  <button
                    key={chip.key}
                    onClick={() => setFilter(chip.key as any)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      filter === chip.key
                        ? 'bg-[#1A1715] text-[#F8F6F1]'
                        : 'text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#D6D0C4]">
                {filteredNotifs.length === 0 ? (
                  <div className="text-center py-10 text-[#524C44] flex flex-col items-center justify-center gap-2">
                    <Bell className="w-6 h-6 text-[#D6D0C4]" />
                    <span className="text-xs font-medium">No notifications</span>
                  </div>
                ) : (
                  filteredNotifs.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => handleToggleRead(notif.id)}
                      className={`px-4 py-3 hover:bg-[#F8F6F1] transition-colors flex items-start gap-3 cursor-pointer group ${
                        !notif.read ? 'bg-[#EFECE5]/40' : ''
                      }`}
                    >
                      {getNotifIcon(notif.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              !notif.read ? 'font-semibold text-[#1A1715]' : 'font-medium text-[#524C44]'
                            }`}
                          >
                            {notif.title}
                          </span>
                          <span className="text-[11px] text-[#524C44] shrink-0">{notif.time}</span>
                        </div>
                        <p className="text-xs text-[#524C44] leading-snug mt-0.5 break-words">
                          {notif.description}
                        </p>
                      </div>
                      <button
                        onClick={(e) => handleDeleteNotif(notif.id, e)}
                        className="p-1 opacity-0 group-hover:opacity-100 hover:bg-[#EFECE5] text-[#524C44] hover:text-[#1A1715] rounded-md transition-all cursor-pointer shrink-0"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="h-6 w-px bg-[#D6D0C4] hidden sm:block" />

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-[#1A1715] hidden md:block max-w-[180px] truncate">
            {userEmail}
          </span>
          <div className="w-8 h-8 rounded-md bg-[#1A1715] flex items-center justify-center text-[#F8F6F1] font-mono text-xs font-semibold shrink-0">
            {userEmail?.charAt(0).toUpperCase() || 'A'}
          </div>
        </div>
      </div>
    </header>
  );
}
