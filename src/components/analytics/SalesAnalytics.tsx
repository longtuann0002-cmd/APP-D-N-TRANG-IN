import React, { useMemo, useState } from 'react';
import { Project, Customer, OrderStatus, CashbookEntry, CashbookEntryType } from '../../types';
import { getProjectTotalAmount } from '../../core/pricing/pricingEngine';
import { storageManager } from '../../core/storage/storageManager';
import {
  BarChart3,
  TrendingUp,
  Calendar,
  Sparkles,
  Plus,
  Trash2,
  Pencil,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  X,
  Check
} from 'lucide-react';

interface SalesAnalyticsProps {
  projects: Project[];
  customers: Customer[];
}

const STATUS_LABELS: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Mới', className: 'text-sky-700 bg-sky-50' },
  processing: { label: 'Đang xử lý', className: 'text-orange-700 bg-orange-50' },
  in_progress: { label: 'Đang làm', className: 'text-orange-700 bg-orange-50' },
  printed: { label: 'Đã in', className: 'text-emerald-700 bg-emerald-50' },
  delivered: { label: 'Đã giao', className: 'text-emerald-700 bg-emerald-50' }
};

const EXPENSE_CATEGORIES = [
  'Giấy in',
  'Mực in L8050',
  'Màng cán / Plastic',
  'Bao bì / Ship',
  'Sửa máy / Bảo trì',
  'Chi khác'
];

const INCOME_CATEGORIES = [
  'Bán khung / album',
  'Phí ship thu thêm',
  'Chỉnh sửa ảnh',
  'Thu ngoài khác'
];

function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateStr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return getTodayDateStr();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isInTimeRange(dateStr: string, timeRange: 'week' | 'month' | 'all'): boolean {
  if (timeRange === 'all') return true;
  const dt = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  if (timeRange === 'week') {
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    return dt >= sevenDaysAgo;
  }
  return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
}

export const SalesAnalytics: React.FC<SalesAnalyticsProps> = ({
  projects
}) => {
  const [viewTab, setViewTab] = useState<'overview' | 'cashbook'>('overview');
  const [timeRange, setTimeRange] = useState<'week' | 'month' | 'all'>('month');
  const [cashbookFilter, setCashbookFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [cashbookEntries, setCashbookEntries] = useState<CashbookEntry[]>(() => storageManager.getCashbookEntries());

  // Add/Edit Cashbook Modal state
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CashbookEntry | null>(null);
  const [entryType, setEntryType] = useState<CashbookEntryType>('expense');
  const [entryCategory, setEntryCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>(getTodayDateStr());
  const [entryNote, setEntryNote] = useState<string>('');

  const filteredProjects = useMemo(() => {
    return projects.filter(p => isInTimeRange(p.createdAt, timeRange));
  }, [projects, timeRange]);

  const allTemplates = useMemo(() => storageManager.getTemplates(), []);
  const getProjectAmount = (p: Project) => getProjectTotalAmount(p, allTemplates);

  const totalRevenue = filteredProjects.reduce((sum, p) => sum + getProjectAmount(p), 0);
  const totalPaid = filteredProjects.reduce((sum, p) => {
    const orderTotal = getProjectAmount(p);
    return sum + Math.min(orderTotal, Math.max(0, p.paidAmount || 0));
  }, 0);
  const totalDebt = Math.max(0, totalRevenue - totalPaid);
  const totalOrders = filteredProjects.length;
  const totalPhotos = filteredProjects.reduce((sum, p) => sum + (p.totalPhotosCount || p.photos.length || 0), 0);

  // Combined Cashbook rows: auto-pulled order payments + manual cashbook entries
  type DisplayCashRow = {
    id: string;
    source: 'order' | 'manual';
    type: CashbookEntryType;
    category: string;
    amount: number;
    date: string;
    note: string;
    originalEntry?: CashbookEntry;
  };

  const allCashRowsInPeriod = useMemo<DisplayCashRow[]>(() => {
    const manualRows: DisplayCashRow[] = cashbookEntries
      .filter(e => isInTimeRange(e.date, timeRange))
      .map(e => ({
        id: e.id,
        source: 'manual',
        type: e.type,
        category: e.category,
        amount: Math.max(0, e.amount || 0),
        date: e.date,
        note: e.note || '',
        originalEntry: e
      }));

    const orderRows: DisplayCashRow[] = filteredProjects
      .map(p => {
        const orderTotal = getProjectAmount(p);
        const paid = Math.min(orderTotal, Math.max(0, p.paidAmount || 0));
        if (paid <= 0) return null;
        return {
          id: `order-paid-${p.id}`,
          source: 'order' as const,
          type: 'income' as const,
          category: 'Đơn in',
          amount: paid,
          date: toDateStr(p.updatedAt || p.createdAt),
          note: p.name
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    return [...manualRows, ...orderRows].sort((a, b) => b.date.localeCompare(a.date));
  }, [cashbookEntries, filteredProjects, timeRange]);

  const cashbookIncome = allCashRowsInPeriod
    .filter(r => r.type === 'income')
    .reduce((sum, r) => sum + r.amount, 0);
  const cashbookExpense = allCashRowsInPeriod
    .filter(r => r.type === 'expense')
    .reduce((sum, r) => sum + r.amount, 0);
  const netProfit = cashbookIncome - cashbookExpense;

  const visibleCashRows = useMemo(() => {
    if (cashbookFilter === 'all') return allCashRowsInPeriod;
    return allCashRowsInPeriod.filter(r => r.type === cashbookFilter);
  }, [allCashRowsInPeriod, cashbookFilter]);

  const openNewEntryModal = (type: CashbookEntryType) => {
    setEditingEntry(null);
    setEntryType(type);
    setEntryCategory(type === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
    setEntryAmount('');
    setEntryDate(getTodayDateStr());
    setEntryNote('');
    setIsEntryModalOpen(true);
  };

  const openEditEntryModal = (entry: CashbookEntry) => {
    setEditingEntry(entry);
    setEntryType(entry.type);
    setEntryCategory(entry.category);
    setEntryAmount(String(entry.amount || ''));
    setEntryDate(entry.date);
    setEntryNote(entry.note || '');
    setIsEntryModalOpen(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Math.round(Number(entryAmount.replace(/[^\d]/g, '')));
    if (!numericAmount || numericAmount <= 0) return;

    const nextEntry: CashbookEntry = {
      id: editingEntry ? editingEntry.id : `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: entryType,
      category: entryCategory.trim() || (entryType === 'expense' ? 'Chi khác' : 'Thu ngoài khác'),
      amount: numericAmount,
      date: entryDate || getTodayDateStr(),
      note: entryNote.trim(),
      createdAt: editingEntry ? editingEntry.createdAt : new Date().toISOString()
    };

    storageManager.saveCashbookEntry(nextEntry);
    setCashbookEntries(storageManager.getCashbookEntries());
    setIsEntryModalOpen(false);
  };

  const handleDeleteEntry = (id: string) => {
    storageManager.deleteCashbookEntry(id);
    setCashbookEntries(storageManager.getCashbookEntries());
  };

  // Real 7-day revenue trend for current week (Mon..Sun)
  const weeklyData = useMemo(() => {
    const days = [
      { day: 'T2', amount: 0, orders: 0 },
      { day: 'T3', amount: 0, orders: 0 },
      { day: 'T4', amount: 0, orders: 0 },
      { day: 'T5', amount: 0, orders: 0 },
      { day: 'T6', amount: 0, orders: 0 },
      { day: 'T7', amount: 0, orders: 0 },
      { day: 'CN', amount: 0, orders: 0 },
    ];
    const now = new Date();
    const startOfWeek = new Date(now);
    const currentDay = now.getDay();
    const diffToMonday = currentDay === 0 ? -6 : 1 - currentDay;
    startOfWeek.setDate(now.getDate() + diffToMonday);
    startOfWeek.setHours(0, 0, 0, 0);

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 7);

    for (const p of projects) {
      const created = new Date(p.createdAt);
      if (Number.isNaN(created.getTime())) continue;
      if (created >= startOfWeek && created < endOfWeek) {
        const idx = created.getDay() === 0 ? 6 : created.getDay() - 1;
        days[idx].amount += getProjectAmount(p);
        days[idx].orders += 1;
      }
    }
    return days;
  }, [projects]);

  const maxAmount = Math.max(...weeklyData.map(d => d.amount), 0);

  return (
    <div
      className="flex-1 h-full bg-studio-bg overflow-y-auto p-4 md:p-8 pb-28 md:pb-8 select-none"
    >
      <div className="max-w-4xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl md:text-2xl font-black text-stone-900 tracking-tight">
                {viewTab === 'overview' ? 'Báo cáo Doanh số & Hiệu suất' : 'Sổ Thu – Chi Tiệm'}
              </span>
              <span className="text-[10px] font-extrabold uppercase tracking-wider bg-stone-900 text-orange-400 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 shadow-2xs">
                <Sparkles className="w-2.5 h-2.5" /> Caos Lab
              </span>
            </div>
            <p className="text-xs text-stone-500">
              {viewTab === 'overview'
                ? 'Tổng hợp tự động từ các đơn hàng: doanh thu in, số lượng ảnh xuất xưởng và công nợ khách hàng.'
                : 'Tự động kéo tiền đã thu từ đơn hàng, cộng thêm khoản thu ngoài & chi phí vật tư để tính lãi thực tế.'}
            </p>
          </div>

          {/* Time Filter Pill */}
          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200/80 shadow-2xs self-start md:self-auto">
            {([
              { id: 'week', label: '7 ngày' },
              { id: 'month', label: 'Tháng này' },
              { id: 'all', label: 'Tất cả' }
            ] as const).map(item => (
              <button
                key={item.id}
                onClick={() => setTimeRange(item.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  timeRange === item.id ? 'bg-stone-900 text-white shadow-2xs' : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-tab Switcher: Tổng quan | Sổ thu chi */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200/80 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewTab('overview')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                viewTab === 'overview'
                  ? 'bg-stone-900 text-white shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Tổng quan</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('cashbook')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                viewTab === 'cashbook'
                  ? 'bg-stone-900 text-white shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Sổ thu chi</span>
            </button>
          </div>

          {viewTab === 'cashbook' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openNewEntryModal('income')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ghi khoản thu</span>
              </button>
              <button
                type="button"
                onClick={() => openNewEntryModal('expense')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ghi khoản chi</span>
              </button>
            </div>
          )}
        </div>

        {viewTab === 'overview' ? (
          <>
            {/* 4 Summary KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Tổng doanh thu</span>
                <span className="text-lg md:text-2xl font-black text-stone-900 block tracking-tight">
                  {totalRevenue.toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] font-semibold text-stone-400 flex items-center gap-0.5 mt-1">
                  <TrendingUp className="w-3 h-3 text-emerald-600" /> {totalOrders} đơn trong kỳ
                </span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Đã thu thực tế</span>
                <span className="text-lg md:text-2xl font-black text-emerald-600 block tracking-tight">
                  {totalPaid.toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Chuyển khoản & tiền mặt</span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Công nợ khách còn</span>
                <span className="text-lg md:text-2xl font-black text-red-600 block tracking-tight">
                  {totalDebt.toLocaleString('vi-VN')}đ
                </span>
                <span className={`text-[10px] font-semibold block mt-1 ${totalDebt > 0 ? 'text-orange-600' : 'text-stone-400'}`}>
                  {totalDebt > 0 ? 'Cần đối soát' : 'Không có công nợ'}
                </span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Số ảnh đã xuất</span>
                <span className="text-lg md:text-2xl font-black text-stone-900 block tracking-tight">
                  {totalPhotos} ảnh
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Từ {totalOrders} đơn in</span>
              </div>
            </div>

            {/* Visual Revenue Bar Chart */}
            <div className="bg-white rounded-2xl border border-stone-200/80 shadow-2xs p-5 md:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-orange-500" />
                    <span>Biểu đồ doanh thu gần đây</span>
                  </h3>
                  <p className="text-[11px] text-stone-400 mt-0.5">Khối lượng sản xuất và giá trị đơn hàng theo ngày</p>
                </div>
                <span className="text-xs font-black text-stone-900 bg-stone-100 px-2.5 py-1 rounded-lg">
                  Tuần này
                </span>
              </div>

              <div className="pt-4 pb-2">
                <div className="h-40 flex items-end justify-between gap-2 md:gap-4 px-2">
                  {weeklyData.map((d, idx) => {
                    const heightPercent = maxAmount > 0 ? Math.max(4, Math.round((d.amount / maxAmount) * 100)) : 4;
                    const isMax = maxAmount > 0 && d.amount === maxAmount;
                    return (
                      <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                        <span className="text-[9px] md:text-[10px] font-bold text-stone-500 opacity-0 group-hover:opacity-100 transition-opacity">
                          {d.amount > 0 ? `${(d.amount / 1000).toFixed(0)}k` : '0đ'}
                        </span>
                        <div
                          className={`w-full max-w-[36px] rounded-t-lg transition-all duration-300 group-hover:brightness-110 shadow-2xs ${
                            isMax
                              ? 'bg-gradient-to-t from-stone-900 to-orange-500'
                              : d.amount > 0
                              ? 'bg-stone-300 hover:bg-stone-400'
                              : 'bg-stone-100'
                          }`}
                          style={{ height: `${heightPercent}%` }}
                        />
                        <span className={`text-[11px] font-bold ${isMax ? 'text-orange-600' : 'text-stone-400'}`}>
                          {d.day}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent Performance Log */}
            <div className="bg-white rounded-2xl border border-stone-200/80 shadow-2xs p-5 md:p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-stone-700" />
                  <span>Nhật ký đơn in gần nhất</span>
                </h3>
                <span className="text-[11px] text-stone-400 font-medium">5 đơn gần đây</span>
              </div>

              <div className="divide-y divide-stone-100 text-xs">
                {projects.length === 0 ? (
                  <p className="text-stone-400 py-4 text-center">Chưa có đơn hàng nào được ghi nhận doanh số.</p>
                ) : (
                  projects.slice(0, 5).map(p => {
                    const statusInfo = STATUS_LABELS[p.status] || { label: 'Mới', className: 'text-stone-600 bg-stone-100' };
                    return (
                      <div key={p.id} className="py-3 flex items-center justify-between hover:bg-stone-50/60 px-2 rounded-xl transition">
                        <div className="pr-2">
                          <span className="font-bold text-stone-900 block truncate max-w-xs">{p.name}</span>
                          <span className="text-[11px] text-stone-400">
                            {new Date(p.createdAt).toLocaleDateString('vi-VN')} • {p.totalPhotosCount || p.photos.length} ảnh • {p.paperConfig.sizeId}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-bold text-stone-900 block">
                            {getProjectAmount(p).toLocaleString('vi-VN')}đ
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full inline-block mt-0.5 ${statusInfo.className}`}>
                            {statusInfo.label}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Cashbook 4 KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Tổng thu</span>
                <span className="text-lg md:text-2xl font-black text-emerald-600 block tracking-tight">
                  +{cashbookIncome.toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Thu đơn in + thu ngoài</span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Tổng chi</span>
                <span className="text-lg md:text-2xl font-black text-rose-600 block tracking-tight">
                  -{cashbookExpense.toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Giấy, mực & chi phí khác</span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Lãi thực tế</span>
                <span className={`text-lg md:text-2xl font-black block tracking-tight ${netProfit >= 0 ? 'text-stone-900' : 'text-rose-600'}`}>
                  {netProfit >= 0 ? '' : '-'}{Math.abs(netProfit).toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Tổng thu − Tổng chi</span>
              </div>

              <div className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <span className="text-[11px] font-semibold text-stone-400 block mb-1">Công nợ chưa thu</span>
                <span className="text-lg md:text-2xl font-black text-orange-600 block tracking-tight">
                  {totalDebt.toLocaleString('vi-VN')}đ
                </span>
                <span className="text-[10px] text-stone-400 block mt-1">Khách chưa thanh toán</span>
              </div>
            </div>

            {/* Cashbook Table / List */}
            <div className="bg-white rounded-2xl border border-stone-200/80 shadow-2xs p-4 md:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
                  {([
                    { id: 'all', label: 'Tất cả' },
                    { id: 'income', label: 'Khoản thu' },
                    { id: 'expense', label: 'Khoản chi' }
                  ] as const).map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCashbookFilter(f.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                        cashbookFilter === f.id
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-stone-400 font-medium">
                  {visibleCashRows.length} giao dịch
                </span>
              </div>

              {visibleCashRows.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs font-semibold text-stone-500">Chưa có khoản thu chi nào trong kỳ này.</p>
                  <p className="text-[11px] text-stone-400">
                    Bấm <strong>Ghi khoản thu</strong> hoặc <strong>Ghi khoản chi</strong> ở trên để bắt đầu theo dõi lời lỗ.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[11px] font-bold text-stone-400 border-b border-stone-100">
                          <th className="py-2 pr-3">Ngày</th>
                          <th className="py-2 px-3">Danh mục</th>
                          <th className="py-2 px-3">Ghi chú</th>
                          <th className="py-2 px-3 text-right">Số tiền</th>
                          <th className="py-2 pl-3 text-right w-20">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {visibleCashRows.map(row => (
                          <tr key={row.id} className="hover:bg-stone-50/70 transition">
                            <td className="py-3 pr-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                              {row.date.split('-').reverse().join('/')}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                row.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}>
                                {row.type === 'income' ? (
                                  <ArrowDownLeft className="w-3 h-3" />
                                ) : (
                                  <ArrowUpRight className="w-3 h-3" />
                                )}
                                {row.category}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-stone-700 max-w-xs truncate">
                              {row.note || <span className="text-stone-300">—</span>}
                            </td>
                            <td className={`py-3 px-3 text-right font-black whitespace-nowrap ${
                              row.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                            }`}>
                              {row.type === 'income' ? '+' : '-'}{row.amount.toLocaleString('vi-VN')}đ
                            </td>
                            <td className="py-3 pl-3 text-right whitespace-nowrap">
                              {row.source === 'manual' && row.originalEntry ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditEntryModal(row.originalEntry!)}
                                    className="p-1 text-stone-400 hover:text-stone-900 rounded hover:bg-stone-100 transition"
                                    title="Sửa"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(row.id)}
                                    className="p-1 text-stone-400 hover:text-rose-600 rounded hover:bg-rose-50 transition"
                                    title="Xóa"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-stone-400 font-medium">Tự động</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="md:hidden divide-y divide-stone-100">
                    {visibleCashRows.map(row => (
                      <div key={row.id} className="py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.type === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}>
                              {row.category}
                            </span>
                            <span className="text-[10px] text-stone-400 font-mono">
                              {row.date.split('-').reverse().join('/')}
                            </span>
                          </div>
                          {row.note && (
                            <p className="text-xs text-stone-700 truncate">{row.note}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0 flex items-center gap-1.5">
                          <span className={`text-xs font-black ${
                            row.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                          }`}>
                            {row.type === 'income' ? '+' : '-'}{row.amount.toLocaleString('vi-VN')}đ
                          </span>
                          {row.source === 'manual' && row.originalEntry && (
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(row.id)}
                              className="p-1 text-stone-400 hover:text-rose-600 rounded"
                              aria-label="Xóa khoản mục"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Cashbook Entry Modal */}
      {isEntryModalOpen && (
        <div className="fixed inset-0 z-[100] bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain">
          <form
            onSubmit={handleSaveEntry}
            className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                {editingEntry
                  ? 'Sửa khoản thu chi'
                  : entryType === 'income'
                    ? 'Ghi khoản thu mới'
                    : 'Ghi khoản chi mới'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('income');
                    setEntryCategory(INCOME_CATEGORIES[0]);
                  }}
                  className={`py-1.5 rounded-lg font-bold transition ${
                    entryType === 'income' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-stone-600'
                  }`}
                >
                  Khoản thu (+)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('expense');
                    setEntryCategory(EXPENSE_CATEGORIES[0]);
                  }}
                  className={`py-1.5 rounded-lg font-bold transition ${
                    entryType === 'expense' ? 'bg-rose-600 text-white shadow-2xs' : 'text-stone-600'
                  }`}
                >
                  Khoản chi (-)
                </button>
              </div>

              {/* Category quick chips */}
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1.5">Danh mục</label>
                <div className="flex flex-wrap gap-1.5">
                  {(entryType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEntryCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                        entryCategory === cat
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount */}
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1">Số tiền (VNĐ)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  autoFocus
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="VD: 150000"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl font-bold text-stone-900 focus:outline-none focus:border-stone-900 focus:bg-white"
                />
              </div>

              {/* Date */}
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1">Ngày ghi nhận</label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl font-medium text-stone-900 focus:outline-none focus:border-stone-900 focus:bg-white"
                />
              </div>

              {/* Note */}
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={entryNote}
                  onChange={(e) => setEntryNote(e.target.value)}
                  placeholder="VD: Mua 2 tập giấy RC bóng A4"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:border-stone-900 focus:bg-white"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-stone-50 border-t border-stone-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="px-4 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-200/70 rounded-xl transition"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl shadow-xs transition active:scale-95"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Lưu</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
