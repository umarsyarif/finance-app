import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAppNavigate } from '@/hooks/use-app-navigate';
import { useUnreadCount } from '@/hooks/use-unread-count';

export function NotificationBell({ refreshKey }: { refreshKey: number }) {
  const { linkTo } = useAppNavigate();
  const unread = useUnreadCount(refreshKey);
  return (
    <Link
      {...linkTo('/notifications')}
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      className="relative flex size-11 items-center justify-center rounded-full bg-card shadow-resting hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Bell className="size-[1.2rem]" />
      {unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-lime" />}
    </Link>
  );
}
