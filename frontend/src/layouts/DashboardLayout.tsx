import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/navigation/Sidebar';
import Topbar from '../components/navigation/Topbar';
import MobileBottomNav from '../components/navigation/MobileBottomNav';
import type { NavItem } from '../routes/navConfig';
import OfflineBanner from '../components/common/OfflineBanner';

export default function DashboardLayout({ items, roleLabel }: { items: NavItem[]; roleLabel: string }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    // `h-dvh` tracks the visible viewport on phones (100vh includes the area
    // behind the browser toolbar, which hid the bottom of every page and the
    // nav bar); `h-screen` stays as the fallback for older browsers.
    <div className="flex h-screen h-dvh overflow-hidden bg-ink-50">
      <Sidebar items={items} roleLabel={roleLabel} isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex flex-1 flex-col min-w-0">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />
        <OfflineBanner />
        <main className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 md:px-8 md:py-7 pb-24 md:pb-7">
          <div className="mx-auto w-full max-w-7xl">
            <Outlet />
          </div>
        </main>
        <MobileBottomNav items={items} />
      </div>
    </div>
  );
}
