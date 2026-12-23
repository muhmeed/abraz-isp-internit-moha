import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 lg:bottom-5 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>وضع عدم الاتصال — بعض العمليات تتطلب اتصالاً بالإنترنت</span>
    </div>
  );
}
