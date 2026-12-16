import React from 'react';
import { 
  Layers, 
  LayoutTemplate, 
  Users, 
  Tag, 
  BarChart3, 
  Printer, 
  Settings, 
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Database,
  Cloud,
  CloudOff
} from 'lucide-react';
import { UserProfile } from '../../core/storage/supabaseClient';

export type ActiveTab = 'orders' | 'editor' | 'templates' | 'customers' | 'pricing' | 'analytics' | 'calibration';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  orderCount?: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenCalibration: () => void;
  onOpenAuth: () => void;
  isSupabaseConnected: boolean;
  shopInfo?: { name: string; tagline: string; logoUrl?: string };
  onOpenEditLogo?: () => void;
  currentUser?: UserProfile | null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  orderCount = 0,
  collapsed,
  onToggleCollapse,
  onOpenCalibration,
  onOpenAuth,
  isSupabaseConnected,
  shopInfo,
  onOpenEditLogo,
  currentUser
}) => {
  const menuItems = [
    { id: 'orders' as ActiveTab, label: 'Đơn hàng', icon: Layers, badge: orderCount > 0 ? orderCount : undefined },
    { id: 'templates' as ActiveTab, label: 'Template', icon: LayoutTemplate },
    { id: 'customers' as ActiveTab, label: 'Khách hàng', icon: Users },
    { id: 'pricing' as ActiveTab, label: 'Bảng giá', icon: Tag },
    { id: 'analytics' as ActiveTab, label: 'Doanh số', icon: BarChart3 },
  ];

  return (
    <aside 
      className={`hidden md:flex relative h-screen bg-studio-sidebar border-r border-studio-border flex-col justify-between transition-all duration-300 z-30 select-none ${
        collapsed ? 'w-16' : 'w-56'
      }`}
    >
      {/* Top Menu Header + Collapse Toggle (aligned with TopBar h-14) */}
      <div>
        <div className={`h-14 flex items-center border-b border-studio-border/60 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          {!collapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Quản lý tiệm
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg bg-white border border-stone-200/90 shadow-2xs text-stone-600 hover:text-stone-900 hover:border-stone-300 hover:bg-stone-50 active:scale-95 transition flex items-center justify-center"
            title={collapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
            aria-label={collapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Items */}
        <nav className="p-2 space-y-1 mt-2">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`group relative w-full flex items-center py-2.5 rounded-lg text-sm font-medium transition-all ${
                  collapsed ? 'justify-center px-0' : 'gap-3 px-3'
                } ${
                  isActive
                    ? 'bg-white text-stone-900 shadow-sm border border-stone-200/80 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand-600' : 'text-stone-500'}`} />
                {collapsed && item.badge !== undefined && (
                  <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-stone-900 text-white text-[9px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
                {collapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 absolute left-full ml-2.5 px-2.5 py-1 rounded-md bg-stone-900 text-white text-xs font-semibold whitespace-nowrap shadow-lg transition-opacity z-50">
                    {item.label}
                  </span>
                )}
                {!collapsed && (
                  <div className="flex items-center justify-between w-full">
                    <span>{item.label}</span>
                    <div className="flex items-center gap-1.5">
                      {item.badge !== undefined && (
                        <span className="text-xs bg-stone-200 text-stone-700 px-1.5 py-0.2 rounded-full font-semibold">
                          {item.badge}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Section (Printer Calibration only) */}
      <div className="p-2 border-t border-studio-border/60">
        <button
          onClick={onOpenCalibration}
          className={`w-full p-2 text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 rounded-lg transition flex items-center text-xs ${
            collapsed ? 'justify-center' : 'gap-2.5 px-3'
          }`}
          title="Căn lề máy in"
        >
          <Printer className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="text-xs font-medium">Căn lề máy in</span>}
        </button>
      </div>
    </aside>
  );
};
