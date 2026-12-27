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
  Menu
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
  onOpenMobile
}: AdminTopNavProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'payment' | 'registry' | 'user'>('all');

  const initialNotifications = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];

    if (purchases && purchases.length > 0) {
      const pending = purchases.filter(p => p.status === 'pending');
      pending.forEach((p, idx) => {
        list.push({
          id: `pay-pending-${p.id || idx}`,
          type: 'payment',
          title: 'Pending Order Approval',
          description: `Order from ${p.userName || p.userEmail || 'user'} (₱${p.amount?.toLocaleString() || '0'}) awaits validation.`,
          time: 'Pending',
          read: false
        });
      });

      const approved = purchases.filter(p => p.status === 'approved').slice(0, 2);
      approved.forEach((p, idx) => {
        list.push({
          id: `pay-approved-${p.id || idx}`,
          type: 'payment',
          title: 'Payment Confirmed',
          description: `Subscription package purchased for ${p.userName || p.userEmail || 'user'}.`,
          time: 'Approved',
          read: true
        });
      });
    }

    if (websites && websites.length > 0) {
      const livePortals = websites.filter(site =>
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
          title: 'Wedding Portal Created',
          description: `Wedding portal created for ${site.coupleNames || 'Couple'}.`,
          time: 'Recent',
          read: false
        });
      });
    }

    if (users && users.length > 0) {
      const activeMembers = users.filter(usr => usr.role !== 'superadmin').slice(0, 2);
      activeMembers.forEach((usr, idx) => {
        list.push({
          id: `user-${usr.uid || idx}`,
          type: 'user',
          title: 'New Account Registered',
          description: `${usr.displayName || usr.email || 'Subscriber'} joined invitado.`,
          time: 'Recent',
          read: false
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
      .filter(n => !deletedNotifIds.includes(n.id))
      .map(n => ({
        ...n,
        read: n.read || readNotifIds.includes(n.id)
      }));
  }, [initialNotifications, readNotifIds, deletedNotifIds]);

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.read).length;
  }, [notifications]);

  const filteredNotifs = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter(n => n.type === filter);
  }, [notifications, filter]);

  const handleMarkAllRead = () => {
    const idsToMark = notifications.map(n => n.id);
    setReadNotifIds(prev => {
      const next = [...prev];
      idsToMark.forEach(id => {
        if (!next.includes(id)) next.push(id);
      });
      return next;
    });
  };

  const handleToggleRead = (id: string) => {
    setReadNotifIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleDeleteNotif = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletedNotifIds(prev => prev.includes(id) ? prev : [...prev, id]);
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
          <div className="w-8 h-8 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
        );
      case 'registry':
        return (
          <div className="w-8 h-8 rounded-sm bg-[#EFECE5] text-[#C55221] border border-[#D6D0C4] flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
        );
      case 'user':
        return (
          <div className="w-8 h-8 rounded-sm bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-sm bg-[#CC8800]/15 text-[#8A5800] border border-[#CC8800]/30 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        );
    }
  };

  return (
    <header className="h-18 border-b border-[#D6D0C4] bg-[#F8F6F1]/95 backdrop-blur-md flex items-center justify-between px-4 md:px-8 gap-4 sticky top-0 z-[100]">
      <div className="flex items-center gap-3 md:gap-5 flex-1 min-w-0">
        {onOpenMobile && (
          <button
            onClick={onOpenMobile}
            className="lg:hidden p-2 border border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] rounded-sm hover:bg-[#EFECE5] transition-colors cursor-pointer shrink-0"
            aria-label="Open navigation"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        {title && (
          <h2 className="font-display-impeccable text-lg font-bold tracking-tight text-[#1A1715] whitespace-nowrap hidden sm:block">
            {title}
          </h2>
        )}

        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#524C44]" />
          <Input
            className="pl-10 bg-[#FFFEFB] border-[#D6D0C4] focus:border-[#C55221] rounded-sm text-sm text-[#1A1715] placeholder:text-[#524C44]/60"
            placeholder="Search records, users, or projects..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center gap-5">
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 text-[#524C44] hover:text-[#C55221] transition-colors rounded-sm hover:bg-[#EFECE5] cursor-pointer"
            title="Registry Alerts"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[#C55221] rounded-sm flex items-center justify-center font-mono text-[9px] font-bold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-3 w-96 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-xl py-4 z-50">
              <div className="px-5 pb-3 border-b border-[#D6D0C4] flex items-center justify-between">
                <div>
                  <h3 className="font-display-impeccable text-sm font-bold text-[#1A1715]">Notifications</h3>
                  <p className="text-[11px] text-[#524C44]">Platform alerts and order updates</p>
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="font-mono text-[10px] font-semibold text-[#C55221] hover:text-[#9F3E16] tracking-wider uppercase flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark all read
                  </button>
                )}
              </div>

              <div className="px-5 py-2.5 flex gap-1.5 bg-[#EFECE5] border-b border-[#D6D0C4] flex-wrap">
                {[
                  { key: 'all', label: 'All' },
                  { key: 'payment', label: 'Payments' },
                  { key: 'registry', label: 'Registries' },
                  { key: 'user', label: 'Users' }
                ].map(chip => (
                  <button
                    key={chip.key}
                    onClick={() => setFilter(chip.key as any)}
                    className={`px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider rounded-sm transition-colors cursor-pointer ${
                      filter === chip.key
                        ? 'bg-[#C55221] text-white'
                        : 'text-[#524C44] hover:text-[#1A1715] bg-[#FFFEFB] border border-[#D6D0C4]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#D6D0C4]">
                {filteredNotifs.length === 0 ? (
                  <div className="text-center py-8 text-[#524C44] flex flex-col items-center justify-center gap-2">
                    <Bell className="w-7 h-7 text-[#D6D0C4]" />
                    <span className="text-xs font-semibold">No notifications</span>
                  </div>
                ) : (
                  filteredNotifs.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => handleToggleRead(notif.id)}
                      className={`p-4 hover:bg-[#F8F6F1] transition-colors flex items-start gap-3 cursor-pointer group ${
                        !notif.read ? 'bg-[#EFECE5]/45' : ''
                      }`}
                    >
                      {getNotifIcon(notif.type)}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs truncate ${!notif.read ? 'font-bold text-[#1A1715]' : 'font-medium text-[#524C44]'}`}>
                            {notif.title}
                          </span>
                          <span className="font-mono text-[10px] text-[#524C44] shrink-0">{notif.time}</span>
                        </div>
                        <p className="text-[11px] text-[#524C44] leading-tight mt-0.5 break-words">
                          {notif.description}
                        </p>
                      </div>

                      <div className="flex items-center shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => handleDeleteNotif(notif.id, e)}
                          className="p-1 hover:bg-[#EFECE5] text-[#524C44] hover:text-[#C55221] rounded-sm transition-colors cursor-pointer"
                          title="Dismiss Alert"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="h-7 w-px bg-[#D6D0C4]" />

        <div className="flex items-center gap-3">
          <div className="flex flex-col text-right">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#524C44]">Admin</span>
            <span className="text-xs font-semibold text-[#1A1715] leading-none mt-0.5">{userEmail}</span>
          </div>
          <div className="w-9 h-9 rounded-sm border border-[#D6D0C4] bg-[#C55221] flex items-center justify-center text-white font-mono text-xs font-bold">
            {userEmail?.charAt(0).toUpperCase() || 'A'}
          </div>
        </div>
      </div>
    </header>
  );
}
