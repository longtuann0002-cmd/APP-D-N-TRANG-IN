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
      className={`hidden md:flex relative h-screen bg-studio-sidebar border-r border-studio-border flex-col justify-between transition-all duration-300 z-40 select-none ${
        collapsed ? 'w-16' : 'w-56'
      }`}
    >
      {/* Floating Edge Collapse/Expand Toggle Button */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="absolute -right-3 top-14 -translate-y-1/2 z-50 w-6 h-6 rounded-full bg-white border border-stone-200 shadow-sm text-stone-500 hover:text-stone-900 hover:border-stone-400 hover:scale-110 active:scale-95 flex items-center justify-center transition"
        title={collapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
        aria-label={collapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
      >
        {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>

      {/* Top Logo */}
      <div>
        <div className={`h-14 flex items-center border-b border-studio-border/60 ${collapsed ? 'justify-center px-2' : 'px-4'}`}>
          <div 
            className="flex items-center gap-2.5 cursor-pointer group" 
            onClick={onOpenEditLogo || (() => onSelectTab('orders'))}
            title="Nhấn để đổi logo & tên tiệm"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-stone-900 via-stone-800 to-orange-500 flex items-center justify-center text-white font-extrabold shadow-sm shadow-stone-900/30 overflow-hidden shrink-0">
              {shopInfo?.logoUrl ? (
                <img src={shopInfo.logoUrl} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                <span className="text-base tracking-tighter">{shopInfo?.name?.charAt(0).toUpperCase() || 'C'}</span>
              )}
            </div>
            {!collapsed && (
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-lg text-stone-900 tracking-tight">{shopInfo?.name || 'Caos'}</span>
                <span className="text-[10px] bg-stone-900 text-orange-400 px-1.5 py-0.5 rounded font-black uppercase tracking-wider">
                  {shopInfo?.tagline || 'Print'}
                </span>
                <span className="text-stone-300 group-hover:text-stone-700 text-xs">✏️</span>
              </div>
            )}
          </div>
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

      {/* Bottom Section */}
      <div className="p-2 border-t border-studio-border/60 space-y-2">
        {/* Studio Info / User card */}
        {collapsed ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onOpenAuth}
              className="relative w-9 h-9 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs flex items-center justify-center shadow-xs transition active:scale-95"
              title={currentUser ? `${currentUser.fullName} (${currentUser.isCloud ? 'Cloud' : 'Offline'})` : 'Nhấn để đăng nhập tiệm'}
            >
              <span>{currentUser?.fullName ? currentUser.fullName.charAt(0).toUpperCase() : 'C'}</span>
              <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                currentUser ? (currentUser.isCloud ? 'bg-emerald-500' : 'bg-amber-400') : 'bg-stone-400'
              }`} />
            </button>
          </div>
        ) : (
          <div 
            onClick={onOpenAuth}
            className="bg-stone-50 hover:bg-stone-100/90 border border-stone-200/80 rounded-xl p-2.5 cursor-pointer transition group shadow-2xs"
            title="Nhấn để xem thông tin tài khoản"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-stone-800 mb-0.5">
              <span className="truncate max-w-[105px]">
                {currentUser ? currentUser.fullName : 'Caos Studio'}
              </span>
              <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded-full ${
                currentUser 
                  ? (currentUser.isCloud ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700') 
                  : 'bg-stone-200 text-stone-600'
              }`}>
                {currentUser ? (currentUser.isCloud ? 'Cloud' : 'Offline') : 'Chưa đăng nhập'}
              </span>
            </div>
            <p className="text-[10px] text-stone-500 truncate">
              {currentUser ? currentUser.email : 'Nhấn để đăng nhập tiệm'}
            </p>
          </div>
        )}

        {/* Action icons */}
        <div className={`flex items-center pt-1 ${collapsed ? 'flex-col gap-1' : 'justify-between px-1'}`}>
          <button
            onClick={onOpenCalibration}
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 rounded-md transition flex items-center gap-1.5 text-xs"
            title="Căn lề máy in"
          >
            <Printer className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="text-[11px] font-medium">Máy in</span>}
          </button>

          <button
            onClick={onOpenAuth}
            className={`p-1.5 rounded-md transition flex items-center gap-1 text-xs ${
              isSupabaseConnected 
                ? 'text-emerald-600 hover:bg-emerald-50' 
                : 'text-stone-500 hover:text-stone-900 hover:bg-stone-200/60'
            }`}
            title={isSupabaseConnected ? 'Đã kết nối Supabase Cloud' : 'Chế độ lưu trữ Offline / Cấu hình Cloud'}
          >
            <Database className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="text-[11px] font-medium">{isSupabaseConnected ? 'Cloud' : 'Cục bộ'}</span>}
          </button>
        </div>
      </div>
    </aside>
  );
};
