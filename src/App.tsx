import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { 
  Project, 
  Customer, 
  PriceSetting, 
  PrinterCalibration, 
  OrderStatus, 
  PhotoItem,
  PaperConfig,
  LayoutConfig,
  PhotoCropSettings,
  PhotoFilterSettings
} from './types';
import { storageManager } from './core/storage/storageManager';
import { computeLayout } from './core/layout/layoutEngine';
import { isSupabaseConfigured, getCurrentUser, UserProfile, supabase, saveUserSession, logoutUser } from './core/storage/supabaseClient';
import { getDemoPhotos } from './core/image/samplePhotos';
import { restoreProjectPhotos, createCloudPreviewBlob } from './core/image/imageProcessor';
import { uploadPreviewToCloud, deleteCloudPhotos } from './core/storage/cloudPhotoStorage';
import { deletePhotoBlob, clearProjectBlobs } from './core/storage/indexedDbStorage';
import { calculateOrderPrice } from './core/pricing/pricingEngine';

// Components
import { Sidebar, ActiveTab } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { EditorTopBar } from './components/layout/EditorTopBar';
import { OrdersDashboard } from './components/orders/OrdersDashboard';
import { NewOrderModal } from './components/wizard/NewOrderModal';
import { InteractiveCanvas } from './components/canvas/InteractiveCanvas';
import type { InteractiveCanvasHandle } from './components/canvas/InteractiveCanvas';
import { PhotoLibrarySidebar } from './components/media/PhotoLibrarySidebar';
import { PrintSettingsAccordion } from './components/settings/PrintSettingsAccordion';
import { TemplateGallery } from './components/templates/TemplateGallery';
import { CustomerCRM } from './components/crm/CustomerCRM';
import { PricingManager } from './components/pricing/PricingManager';
import { SalesAnalytics } from './components/analytics/SalesAnalytics';
import { PrinterCalibrationModal } from './components/calibration/PrinterCalibrationModal';
import { AuthModal } from './components/auth/AuthModal';
import { AuthGate } from './components/auth/AuthGate';
import { ExportModal } from './components/export/ExportModal';
import { PhotoCropAdjustModal } from './components/media/PhotoCropAdjustModal';
import { PhotoFilterModal } from './components/media/PhotoFilterModal';
import { CaosDynamicCapsule } from './components/layout/CaosDynamicCapsule';
import { EditLogoModal } from './components/brand/EditLogoModal';

export function App() {
  // Navigation (mặc định vào giao diện chính Đơn hàng khi mở app hoặc F5)
  const [activeTab, setActiveTab] = useState<ActiveTab>('orders');
  const activeTabRef = useRef<ActiveTab>(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  const [userSidebarCollapsed, setUserSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('caos_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(userSidebarCollapsed);

  // Chỉ tự động thu gọn khi vào Trình chỉnh sửa (Editor), các màn quản lý giữ đúng lựa chọn của người dùng
  useEffect(() => {
    if (activeTab === 'editor') {
      setSidebarCollapsed(true);
    } else {
      setSidebarCollapsed(userSidebarCollapsed);
    }
  }, [activeTab, userSidebarCollapsed]);

  // App Data
  const [projects, setProjects] = useState<Project[]>(() => {
    const list = storageManager.getProjects();
    if (list.length > 0) return list;

    // Seed default demo project matching the user's uploaded screenshot: "Đơn 20/11 11:40"
    const demoPhotos = getDemoPhotos();
    const paperCfg: PaperConfig = {
      sizeId: 'A4',
      customWidthMm: 210,
      customHeightMm: 297,
      orientation: 'portrait',
      margins: { top: 5, bottom: 5, left: 5, right: 5 },
      printerOffsetX: 0,
      printerOffsetY: 0
    };
    const layoutCfg: LayoutConfig = {
      mode: 'single',
      photoPresetId: 'polaroid-mini',
      customWidthMm: 54,
      customHeightMm: 86,
      lockAspectRatio: true,
      aspectRatio: 54 / 86,
      gapX: 0,
      gapY: 0,
      cropMode: 'fill',
      borderStyle: 'polaroid',
      borderWidthMm: 5,
      polaroidBottomMm: 12,
      cutLineStyle: 'solid', // Đường cắt bệt
      algorithm: 'grid',
      allowRotation: false,
      preserveOrder: true,
      multiSizes: []
    };

    const res = computeLayout(paperCfg, layoutCfg, demoPhotos);
    const initialProject: Project = {
      id: 'demo-order-2011',
      name: 'Đơn 20/11 11:40',
      status: 'in_progress',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      photos: demoPhotos,
      paperConfig: paperCfg,
      layoutConfig: layoutCfg,
      pages: res.pages,
      totalPhotosCount: res.totalSlots
    };

    storageManager.saveProject(initialProject);
    return [initialProject];
  });

  const [activeProject, setActiveProject] = useState<Project | null>(() => {
    return projects[0] || null;
  });
  const activeProjectRef = useRef<Project | null>(activeProject);
  useEffect(() => {
    activeProjectRef.current = activeProject;
  }, [activeProject]);

  const [customers, setCustomers] = useState<Customer[]>(() => storageManager.getCustomers());
  const [priceSettings, setPriceSettings] = useState<PriceSetting[]>(() => storageManager.getPriceSettings());
  const [printerCalibration, setPrinterCalibration] = useState<PrinterCalibration>(() => storageManager.getPrinterCalibration());

  // Filters & Search
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [isNewOrderModalOpen, setIsNewOrderModalOpen] = useState(false);
  const [customerForNewOrder, setCustomerForNewOrder] = useState<Customer | null>(null);
  const [isCalibrationModalOpen, setIsCalibrationModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [cropModalPhoto, setCropModalPhoto] = useState<PhotoItem | null>(null);
  const [filterModalPhoto, setFilterModalPhoto] = useState<PhotoItem | null>(null);
  // Mobile: Kho ảnh & Cài đặt bottom sheets
  const [isMobilePhotosOpen, setIsMobilePhotosOpen] = useState(false);
  const [isMobileSettingsOpen, setIsMobileSettingsOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);

  // Shop Info & Logo Customization
  const [shopInfo, setShopInfo] = useState(() => storageManager.getShopInfo());
  const [isEditLogoModalOpen, setIsEditLogoModalOpen] = useState(false);

  // Check if any modal or bottom sheet is open (used to hide bottom navigation)
  const isAnyModalOpen = isNewOrderModalOpen ||
    isCalibrationModalOpen ||
    isAuthModalOpen ||
    isExportModalOpen ||
    isEditLogoModalOpen ||
    !!cropModalPhoto ||
    !!filterModalPhoto ||
    isMobilePhotosOpen ||
    isMobileSettingsOpen ||
    isTemplateModalOpen;

  // Lock background body scroll whenever any modal or bottom sheet is open (fixes iOS scroll bleed)
  useEffect(() => {
    if (isAnyModalOpen) {
      const originalOverflow = document.body.style.overflow;
      const originalTouchAction = document.body.style.touchAction;
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';

      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.touchAction = originalTouchAction;
      };
    }
  }, [isAnyModalOpen]);

  // Editor specific state
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  
  // Unified zoom scale across EditorTopBar and InteractiveCanvas (2.2 ≈ 100%)
  const [canvasScale, setCanvasScale] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return Math.max(1.2, Math.min(1.7, Math.round(((window.innerWidth - 24) / 210) * 10) / 10));
    }
    return 2.2;
  });
  const zoomPercent = Math.round((canvasScale / 2.2) * 100);
  const handleZoomIn = () => setCanvasScale(prev => Math.min(6.0, Math.round((prev + 0.3) * 10) / 10));
  const handleZoomOut = () => setCanvasScale(prev => Math.max(0.8, Math.round((prev - 0.3) * 10) / 10));
  const handleZoomReset = () => setCanvasScale(2.2);

  // All-pages grid view toggle (controlled in App, shared between EditorTopBar & canvas)
  const [showAllPagesView, setShowAllPagesView] = useState(false);

  // Ref to InteractiveCanvas — used for fitToScreen from EditorTopBar
  const canvasRef = useRef<InteractiveCanvasHandle>(null);
  const handleFitToScreen = () => canvasRef.current?.fitToScreen();

  const [saveIndicator, setSaveIndicator] = useState(false);

  // Dynamic price calculation for editor header badge based on tiered pricing and lamination
  const estimatedOrderPrice = useMemo(() => {
    if (!activeProject) return 0;

    const paperFinish = activeProject.paperFinish || activeProject.layoutConfig.paperFinish || 'glossy';
    const lamination = activeProject.lamination || activeProject.layoutConfig.lamination || 'none';

    // If multi mode with configured multiSizes list, sum up each size's tiered price
    if (activeProject.layoutConfig.mode === 'multi' && activeProject.layoutConfig.multiSizes && activeProject.layoutConfig.multiSizes.length > 0) {
      let total = 0;
      for (const m of activeProject.layoutConfig.multiSizes) {
        const itemResult = calculateOrderPrice({
          widthMm: m.widthMm,
          heightMm: m.heightMm,
          quantity: m.count || 1,
          paperFinish,
          lamination,
          nameOrId: m.sizeId || m.name
        });
        total += itemResult.totalPrice;
      }
      return total;
    }

    // Single mode: use billedPhotosCount override if set (shared sheet / filler photos), otherwise total slots on sheets
    const totalSlots = activeProject.pages.reduce((acc, pg) => acc + pg.placedPhotos.length, 0);
    const autoCount = totalSlots > 0 ? totalSlots : (activeProject.totalPhotosCount || activeProject.photos.length);
    const slotsCount = (activeProject.billedPhotosCount !== undefined && activeProject.billedPhotosCount > 0)
      ? activeProject.billedPhotosCount
      : autoCount;
    if (slotsCount === 0) return 0;

    // Find matching template customPrice
    const allTemplates = storageManager.getTemplates();
    const matchingTpl = allTemplates.find(t => 
      t.id === activeProject.layoutConfig.photoPresetId?.replace('tpl-', '') ||
      t.name === activeProject.layoutConfig.photoPresetId
    );
    const customOverridePrice = activeProject.layoutConfig.customPrice || matchingTpl?.customPrice;

    const result = calculateOrderPrice({
      widthMm: activeProject.layoutConfig.customWidthMm,
      heightMm: activeProject.layoutConfig.customHeightMm,
      quantity: slotsCount,
      paperFinish,
      lamination,
      nameOrId: activeProject.layoutConfig.photoPresetId,
      subSlotLayout: activeProject.layoutConfig.subSlotLayout,
      customOverridePrice,
      customLaminationPrice: matchingTpl?.laminationPrice,
      priceTiers: matchingTpl?.priceTiers
    });
    return result.totalPrice;
  }, [activeProject]);

  const [syncVersion, setSyncVersion] = useState(0);

  // Restore photos from IndexedDB (or Cloud preview / embedded thumbnail fallback) on project change, cloud sync, or iOS app resume
  useEffect(() => {
    let cancelled = false;
    const runRestore = () => {
      const current = activeProjectRef.current;
      if (!current || current.photos.length === 0) return;
      const targetId = current.id;
      restoreProjectPhotos(current.photos).then(restored => {
        if (cancelled) return;
        const latest = activeProjectRef.current;
        if (!latest || latest.id !== targetId) return;
        const hasChanged = restored.some((p, i) => p.url !== latest.photos[i]?.url);
        if (hasChanged) {
          const updatedProj = { ...latest, photos: restored };
          activeProjectRef.current = updatedProj;
          setActiveProject(updatedProj);
        }
      });
    };

    runRestore();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        runRestore();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('pageshow', runRestore);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('pageshow', runRestore);
    };
  }, [activeProject?.id, syncVersion]);

  // Undo / Redo history stack
  const [history, setHistory] = useState<Project[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Check Supabase connection state & User Auth Session
  const [supabaseConnected, setSupabaseConnected] = useState(() => isSupabaseConfigured());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const user = getCurrentUser();
    if (user && user.id && user.id.startsWith('demo-')) {
      localStorage.removeItem('caos_studio_current_user');
      return null;
    }
    return user;
  });

  // Listen to Supabase Auth state changes (including Google OAuth redirect)
  useEffect(() => {
    if (supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          const profile: UserProfile = {
            id: session.user.id,
            email: session.user.email || '',
            fullName: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Chủ Tiệm Caos',
            role: 'owner',
            isCloud: true,
            avatarUrl: session.user.user_metadata?.avatar_url,
            lastLogin: new Date().toISOString()
          };
          saveUserSession(profile);
          setCurrentUser(profile);
        } else {
          // Stale localStorage profile without a real Supabase JWT session -> require clean re-login
          const cached = getCurrentUser();
          if (cached?.isCloud) {
            logoutUser();
            setCurrentUser(null);
          }
        }
      });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          const profile: UserProfile = {
            id: session.user.id,
            email: session.user.email || '',
            fullName: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Chủ Tiệm Caos',
            role: 'owner',
            isCloud: true,
            avatarUrl: session.user.user_metadata?.avatar_url,
            lastLogin: new Date().toISOString()
          };
          saveUserSession(profile);
          setCurrentUser(profile);
        }
      });

      return () => subscription.unsubscribe();
    }
  }, [supabaseConnected]);

  // Sync data with Supabase Cloud (pull if cloud has data, otherwise push local data up)
  const lastSyncRef = useRef<number>(0);

  const refreshStateFromStorage = useCallback(() => {
    const latestProjects = storageManager.getProjects();
    setProjects(latestProjects);
    setCustomers(storageManager.getCustomers());
    setPriceSettings(storageManager.getPriceSettings());
    setShopInfo(storageManager.getShopInfo());
    setActiveProject(prev => {
      if (!prev) return latestProjects[0] || null;
      const updated = latestProjects.find(p => p.id === prev.id);
      if (!updated) return latestProjects[0] || null;
      // Preserve live in-memory blob URLs and File objects so cloud sync never breaks visible photos
      const prevPhotoMap = new Map(prev.photos.map(ph => [ph.id, ph]));
      const mergedPhotos = updated.photos.map(ph => {
        const live = prevPhotoMap.get(ph.id);
        if (live && (live.file || (live.url && live.url.startsWith('blob:')))) {
          return {
            ...ph,
            url: live.url,
            file: live.file,
            cloudUrl: ph.cloudUrl || live.cloudUrl,
            cloudPath: ph.cloudPath || live.cloudPath
          };
        }
        return ph;
      });
      return { ...updated, photos: mergedPhotos };
    });
    setSyncVersion(v => v + 1);
  }, []);

  const syncCloudData = useCallback(async (force = false) => {
    if (!isSupabaseConfigured()) return;
    // Never auto-pull on window focus while actively editing/uploading photos in Editor
    if (!force && activeTabRef.current === 'editor') return;
    const now = Date.now();
    if (!force && now - lastSyncRef.current < 8000) return;
    lastSyncRef.current = now;

    const result = await storageManager.syncFromCloud();
    if (result.ok) {
      if (result.hasCloudData) {
        refreshStateFromStorage();
        await storageManager.pushMissingKeysToCloud(result.foundKeys);
      } else {
        await storageManager.pushAllToCloud();
      }
    }
  }, [refreshStateFromStorage]);

  // Auto-sync on startup / session restore and when returning to the tab
  useEffect(() => {
    if (!currentUser?.isCloud || !supabaseConnected) return;
    syncCloudData(true);

    const handleFocus = () => {
      syncCloudData(false);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [currentUser?.id, currentUser?.isCloud, supabaseConnected, syncCloudData]);

  // Also sync (throttled 8s) when switching between main tabs (Orders, Templates, Customers, Pricing)
  useEffect(() => {
    if (!currentUser?.isCloud || !supabaseConnected) return;
    syncCloudData(false);
  }, [activeTab, currentUser?.isCloud, supabaseConnected, syncCloudData]);

  // Map of loaded photos for fast canvas lookup
  const photosMap = useMemo(() => {
    const map = new Map<string, PhotoItem>();
    if (activeProject) {
      activeProject.photos.forEach(p => map.set(p.id, p));
    }
    return map;
  }, [activeProject?.photos]);

  // Count how many slots each photo occupies across all pages
  const assignedSlotsCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    if (activeProject) {
      for (const page of activeProject.pages) {
        for (const slot of page.placedPhotos) {
          if (slot.subPhotos && slot.subPhotos.length > 0) {
            for (const pid of slot.subPhotos) {
              if (pid) {
                counts.set(pid, (counts.get(pid) || 0) + 1);
              }
            }
          } else if (slot.photoId) {
            counts.set(slot.photoId, (counts.get(slot.photoId) || 0) + 1);
          }
        }
      }
    }
    return counts;
  }, [activeProject?.pages]);

  const totalPlacedPhotosCount = useMemo(() => {
    let total = 0;
    assignedSlotsCountMap.forEach((cnt) => {
      total += cnt;
    });
    return total;
  }, [assignedSlotsCountMap]);

  // Status counts for topbar
  const statusCounts = useMemo(() => {
    const counts: Record<OrderStatus | 'all', number> = {
      all: projects.length,
      processing: 0,
      new: 0,
      in_progress: 0,
      printed: 0,
      delivered: 0
    };
    projects.forEach(p => {
      if (counts[p.status] !== undefined) counts[p.status]++;
    });
    return counts;
  }, [projects]);

  // Create a lightweight history snapshot without duplicating heavy base64 thumbnailUrl strings
  const makeHistorySnapshot = (proj: Project): Project => {
    const cloned: Project = JSON.parse(JSON.stringify({
      ...proj,
      photos: proj.photos.map(({ file: _f, thumbnailUrl: _t, ...rest }) => rest)
    }));
    return cloned;
  };

  // Preserve live in-memory blob URLs, File objects & thumbnails when restoring a history snapshot
  const restoreLivePhotos = (snapshot: Project, current: Project | null): Project => {
    const cloned: Project = JSON.parse(JSON.stringify(snapshot));
    if (!current) return cloned;
    const liveMap = new Map(current.photos.map(ph => [ph.id, ph]));
    cloned.photos = cloned.photos.map(ph => {
      const live = liveMap.get(ph.id);
      if (!live) return ph;
      const keepLiveUrl = !!(live.file || (live.url && live.url.startsWith('blob:')));
      return {
        ...ph,
        url: keepLiveUrl ? live.url : (ph.url || live.url),
        file: live.file,
        cloudUrl: ph.cloudUrl || live.cloudUrl,
        cloudPath: ph.cloudPath || live.cloudPath,
        thumbnailUrl: ph.thumbnailUrl || live.thumbnailUrl
      };
    });
    return cloned;
  };

  const historyRef = useRef<Project[]>([]);
  const historyIndexRef = useRef<number>(-1);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    historyIndexRef.current = historyIndex;
  }, [historyIndex]);

  // Push to undo history (capped at 25 lightweight steps) using refs to prevent stale closures
  const pushHistory = (proj: Project) => {
    const snapshot: Project = makeHistorySnapshot(proj);
    const curHistory = historyRef.current;
    const curIndex = historyIndexRef.current;

    // Seed baseline state if user edited before history was initialized
    let base: Project[];
    if (curHistory.length === 0 || curIndex < 0) {
      base = activeProjectRef.current && activeProjectRef.current.id === proj.id
        ? [makeHistorySnapshot(activeProjectRef.current)]
        : [];
    } else {
      base = curHistory.slice(0, curIndex + 1);
    }

    const next = [...base, snapshot];
    const capped = next.length > 25 ? next.slice(next.length - 25) : next;
    const nextIdx = capped.length - 1;

    historyRef.current = capped;
    historyIndexRef.current = nextIdx;
    setHistory(capped);
    setHistoryIndex(nextIdx);
  };

  const handleUndo = () => {
    const curHistory = historyRef.current;
    const curIndex = historyIndexRef.current;
    if (curIndex > 0 && curHistory[curIndex - 1]) {
      const nextIdx = curIndex - 1;
      const prevProj = curHistory[nextIdx];
      const restored = restoreLivePhotos(prevProj, activeProjectRef.current);
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
      activeProjectRef.current = restored;
      setActiveProject(restored);
      storageManager.saveProject(restored);
      setProjects(storageManager.getProjects());
    }
  };

  const handleRedo = () => {
    const curHistory = historyRef.current;
    const curIndex = historyIndexRef.current;
    if (curIndex >= 0 && curIndex < curHistory.length - 1 && curHistory[curIndex + 1]) {
      const nextIdx = curIndex + 1;
      const nextProj = curHistory[nextIdx];
      const restored = restoreLivePhotos(nextProj, activeProjectRef.current);
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
      activeProjectRef.current = restored;
      setActiveProject(restored);
      storageManager.saveProject(restored);
      setProjects(storageManager.getProjects());
    }
  };

  // Keyboard shortcuts: Ctrl+Z / Cmd+Z (Undo) & Ctrl+Y / Ctrl+Shift+Z (Redo) in Editor
  const undoRedoRef = useRef({ handleUndo, handleRedo });
  undoRedoRef.current = { handleUndo, handleRedo };
  useEffect(() => {
    if (activeTab !== 'editor') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoRedoRef.current.handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        undoRedoRef.current.handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  // Re-calculate layout when project configs change (preserving existing slot assignments)
  const triggerLayoutRecalculation = (
    paperCfg: PaperConfig, 
    layoutCfg: LayoutConfig, 
    _photos: PhotoItem[],
    currentProj: Project
  ) => {
    const paperWithOffset = {
      ...paperCfg,
      printerOffsetX: printerCalibration.offsetX || 0,
      printerOffsetY: printerCalibration.offsetY || 0
    };

    // Snapshot: collect currently assigned slots (by sequential order)
    // Only include slots that HAD a photoId — new empty slots will not be refilled
    const previousAssignments: { slotIndex: number; photoId: string }[] = [];
    let slotGlobalIdx = 0;
    currentProj.pages.forEach(page => {
      page.placedPhotos.forEach(slot => {
        if (slot.photoId) {
          previousAssignments.push({ slotIndex: slotGlobalIdx, photoId: slot.photoId });
        }
        slotGlobalIdx++;
      });
    });
    const prevTotalSlots = slotGlobalIdx; // how many slots existed before

    const result = computeLayout(paperWithOffset, layoutCfg, []);

    // Build a set of "previously filled slot indices" for quick lookup
    // We refill only slot positions that were ALREADY filled in the previous layout
    const prevFilledByIndex = new Map<number, string>();
    previousAssignments.forEach(({ slotIndex, photoId }) => {
      prevFilledByIndex.set(slotIndex, photoId);
    });

    // Map new slots: match by position index — new extra slots beyond prevTotalSlots stay empty
    let newSlotIdx = 0;
    const preservedPages = result.pages.map(page => ({
      ...page,
      placedPhotos: page.placedPhotos.map(slot => {
        const idx = newSlotIdx++;
        // Only restore photo if this slot index was previously filled
        if (idx < prevTotalSlots && prevFilledByIndex.has(idx)) {
          return { ...slot, photoId: prevFilledByIndex.get(idx) };
        }
        // New slots (beyond old count) stay empty — show as demo frames
        return { ...slot, photoId: undefined };
      })
    }));

    const updated: Project = {
      ...currentProj,
      paperConfig: paperWithOffset,
      layoutConfig: layoutCfg,
      photos: currentProj.photos,
      pages: preservedPages,
      totalPhotosCount: result.totalSlots,
      updatedAt: new Date().toISOString()
    };

    setActiveProject(updated);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);

    setSaveIndicator(true);
    setTimeout(() => setSaveIndicator(false), 1500);
  };

  // Quick auto layout button action ("⚡ Dàn nhanh") - packs all library photos into frames
  // Also auto-switches full-sheet landscape layouts to landscape paper, and auto-rotates mismatched photos to fit slot orientation
  const handleQuickAutoLayout = () => {
    if (!activeProject || activeProject.photos.length === 0) return;

    const isSingleMode = activeProject.layoutConfig.mode === 'single';
    const isLandscapeFrame = (activeProject.layoutConfig.customWidthMm || 0) > (activeProject.layoutConfig.customHeightMm || 0);
    const desiredOrientation = isSingleMode && isLandscapeFrame ? 'landscape' : activeProject.paperConfig.orientation;

    const paperWithOffset: PaperConfig = {
      ...activeProject.paperConfig,
      orientation: desiredOrientation,
      printerOffsetX: printerCalibration.offsetX || 0,
      printerOffsetY: printerCalibration.offsetY || 0
    };

    const result = computeLayout(paperWithOffset, activeProject.layoutConfig, activeProject.photos);

    // Auto-rotate photos so landscape photos align with landscape slots and portrait photos align with portrait slots
    const targetRotationByPhotoId = new Map<string, number>();
    const rotHeadOffset = activeProject.layoutConfig.rotationHeadDirection === 'right' ? 90 : 270;
    const photoMap = new Map(activeProject.photos.map(p => [p.id, p]));

    for (const page of result.pages) {
      for (const slot of page.placedPhotos) {
        if (!slot.photoId) continue;
        // Skip photobooth multi-sub-slot frames
        if (slot.subSlotLayout && slot.subSlotLayout !== 'single') continue;
        const photo = photoMap.get(slot.photoId);
        if (!photo || !photo.widthPx || !photo.heightPx) continue;
        const slotAspectDiff = slot.width - slot.height;
        const photoAspectDiff = photo.widthPx - photo.heightPx;
        if (Math.abs(slotAspectDiff) < 1 || Math.abs(photoAspectDiff) < 20) continue;

        const slotIsLandscape = slot.width > slot.height;
        const curRot = ((photo.rotation || 0) + (slot.rotated ? rotHeadOffset : 0)) % 360;
        const isSideways = curRot === 90 || curRot === 270;
        const effectivePhotoIsLandscape = isSideways ? photo.heightPx > photo.widthPx : photo.widthPx > photo.heightPx;

        if (effectivePhotoIsLandscape !== slotIsLandscape) {
          targetRotationByPhotoId.set(photo.id, ((photo.rotation || 0) + 90) % 360);
        }
      }
    }

    const updatedPhotos = targetRotationByPhotoId.size > 0
      ? activeProject.photos.map(p =>
          targetRotationByPhotoId.has(p.id)
            ? { ...p, rotation: targetRotationByPhotoId.get(p.id)! }
            : p
        )
      : activeProject.photos;

    const updated: Project = {
      ...activeProject,
      photos: updatedPhotos,
      paperConfig: paperWithOffset,
      pages: result.pages,
      totalPhotosCount: result.totalSlots,
      updatedAt: new Date().toISOString()
    };

    setActiveProject(updated);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);

    setSaveIndicator(true);
    setTimeout(() => setSaveIndicator(false), 1500);
  };

  // Create Project handler
  const handleCreateProject = (project: Project) => {
    storageManager.saveProject(project);
    setProjects(storageManager.getProjects());
    setActiveProject(project);
    setCurrentPageIndex(0);
    const initialSnap = [JSON.parse(JSON.stringify(project))];
    historyRef.current = initialSnap;
    historyIndexRef.current = 0;
    setHistory(initialSnap);
    setHistoryIndex(0);
    setActiveTab('editor');
  };

  // Open Project handler
  const handleOpenProject = (project: Project) => {
    setActiveProject(project);
    setCurrentPageIndex(0);
    const initialSnap = [JSON.parse(JSON.stringify(project))];
    historyRef.current = initialSnap;
    historyIndexRef.current = 0;
    setHistory(initialSnap);
    setHistoryIndex(0);
    setActiveTab('editor');
  };

  // Duplicate Project handler
  const handleDuplicateProject = (id: string) => {
    const copy = storageManager.duplicateProject(id);
    if (copy) {
      setProjects(storageManager.getProjects());
    }
  };

  // Delete Project handler
  const handleDeleteProject = (id: string) => {
    const target = projects.find(p => p.id === id);
    if (target) {
      clearProjectBlobs(target.photos.map(p => p.id));
      target.photos.forEach(p => {
        if (p.url && p.url.startsWith('blob:')) URL.revokeObjectURL(p.url);
      });
      const cloudPaths = target.photos.map(p => p.cloudPath).filter((x): x is string => Boolean(x));
      if (cloudPaths.length > 0) {
        deleteCloudPhotos(cloudPaths);
      }
    }
    storageManager.deleteProject(id);
    setProjects(storageManager.getProjects());
    if (activeProject?.id === id) {
      setActiveProject(null);
      setActiveTab('orders');
    }
  };

  // Change project status handler
  const handleChangeProjectStatus = (id: string, status: OrderStatus) => {
    const list = storageManager.getProjects();
    const target = list.find(p => p.id === id);
    if (target) {
      target.status = status;
      // Auto-clean lightweight cloud previews once order is delivered to save Supabase storage
      if (status === 'delivered') {
        const cloudPaths = target.photos.map(p => p.cloudPath).filter((x): x is string => Boolean(x));
        if (cloudPaths.length > 0) {
          deleteCloudPhotos(cloudPaths);
          target.photos = target.photos.map(p => ({ ...p, cloudPath: undefined }));
        }
      }
      storageManager.saveProject(target);
      setProjects(storageManager.getProjects());
      if (activeProject?.id === id) {
        setActiveProject({ ...activeProject, status, photos: target.photos });
      }
    }
  };

  // Update payment amount (paidAmount) on an order
  const handleUpdateProjectPayment = (id: string, paidAmount: number) => {
    const list = storageManager.getProjects();
    const target = list.find(p => p.id === id);
    if (target) {
      target.paidAmount = Math.max(0, paidAmount);
      storageManager.saveProject(target);
      setProjects(storageManager.getProjects());
      if (activeProject?.id === id) {
        setActiveProject({ ...activeProject, paidAmount: target.paidAmount });
      }
    }
  };

  // Add photos to active project photo library WITHOUT auto-placing them into frames
  const handleAddPhotos = (newPhotos: PhotoItem[]) => {
    const current = activeProjectRef.current;
    if (!current || newPhotos.length === 0) return;

    const updated: Project = {
      ...current,
      photos: [...current.photos, ...newPhotos],
      updatedAt: new Date().toISOString()
    };
    activeProjectRef.current = updated;
    setActiveProject(updated);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);

    // Background-upload lightweight WebP previews (~40KB) to Supabase Storage for cross-device viewing
    // Upload in sequential batches of 2 and commit cloudUrl updates together so parallel saves never overwrite each other
    const targetProjectId = current.id;
    if (targetProjectId && isSupabaseConfigured() && currentUser?.isCloud) {
      (async () => {
        const uploadedMap = new Map<string, { cloudUrl: string; cloudPath: string }>();
        const queue = [...newPhotos];
        const concurrency = 2;

        const worker = async () => {
          while (queue.length > 0) {
            const photo = queue.shift();
            if (!photo?.file) continue;
            const previewBlob = await createCloudPreviewBlob(photo.file);
            if (!previewBlob) continue;
            const uploaded = await uploadPreviewToCloud(targetProjectId, photo.id, previewBlob);
            if (uploaded) {
              uploadedMap.set(photo.id, uploaded);
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
        if (uploadedMap.size === 0) return;

        const latest = activeProjectRef.current;
        if (!latest || latest.id !== targetProjectId) return;
        const updatedPhotos = latest.photos.map(p => {
          const hit = uploadedMap.get(p.id);
          return hit ? { ...p, cloudUrl: hit.cloudUrl, cloudPath: hit.cloudPath } : p;
        });
        const updatedProj = { ...latest, photos: updatedPhotos, updatedAt: new Date().toISOString() };
        activeProjectRef.current = updatedProj;
        setActiveProject(updatedProj);
        storageManager.saveProject(updatedProj);
        setProjects(storageManager.getProjects());
      })();
    }
  };

  const applyPageListUpdate = (nextPagesRaw: Project['pages']) => {
    if (!activeProject || nextPagesRaw.length === 0) return;
    const reindexed = nextPagesRaw.map((pg, idx) => ({ ...pg, pageIndex: idx }));
    const totalSlots = reindexed.reduce((sum, pg) => sum + pg.placedPhotos.length, 0);
    const updated: Project = {
      ...activeProject,
      pages: reindexed,
      totalPhotosCount: totalSlots,
      updatedAt: new Date().toISOString()
    };
    setActiveProject(updated);
    setCurrentPageIndex(prevIdx => Math.min(prevIdx, reindexed.length - 1));
    setSelectedSlotId(null);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);
  };

  // Delete a specific sheet/page when extra sheets exist
  const handleDeletePage = (pageIdx: number) => {
    if (!activeProject || activeProject.pages.length <= 1) return;
    const targetPage = activeProject.pages[pageIdx];
    const hasPhotos = targetPage?.placedPhotos.some(
      s => !!s.photoId || (s.subPhotos && s.subPhotos.some(pid => !!pid))
    );
    if (hasPhotos && !window.confirm(`Tờ ${pageIdx + 1} đang có ảnh đã xếp. Bạn có chắc muốn xóa tờ này không?`)) {
      return;
    }
    const nextPages = activeProject.pages.filter((_, i) => i !== pageIdx);
    applyPageListUpdate(nextPages);
  };

  // Delete all completely empty sheets (keeping at least 1 sheet)
  const handleDeleteEmptyPages = () => {
    if (!activeProject || activeProject.pages.length <= 1) return;
    const nonEmpty = activeProject.pages.filter(pg =>
      pg.placedPhotos.some(s => !!s.photoId || (s.subPhotos && s.subPhotos.some(pid => !!pid)))
    );
    const nextPages = nonEmpty.length > 0 ? nonEmpty : [activeProject.pages[0]];
    if (nextPages.length < activeProject.pages.length) {
      applyPageListUpdate(nextPages);
    }
  };

  // Remove photo from active project & clean up memory
  const handleRemovePhoto = (photoId: string) => {
    if (!activeProject) return;
    const target = activeProject.photos.find(p => p.id === photoId);
    if (target?.url && target.url.startsWith('blob:')) {
      URL.revokeObjectURL(target.url);
    }
    deletePhotoBlob(photoId);

    const remaining = activeProject.photos.filter(p => p.id !== photoId);
    const updatedPages = activeProject.pages.map(page => ({
      ...page,
      placedPhotos: page.placedPhotos.map(slot => {
        if (slot.photoId === photoId) {
          const { photoId: _, ...rest } = slot;
          return rest;
        }
        return slot;
      })
    }));

    const updatedProject = {
      ...activeProject,
      photos: remaining,
      pages: updatedPages
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
  };

  // Rotate photo 90 degrees
  const handleRotatePhoto = (photoId: string) => {
    if (!activeProject) return;
    const updatedPhotos = activeProject.photos.map(p => {
      if (p.id === photoId) {
        return { ...p, rotation: ((p.rotation || 0) + 90) % 360 };
      }
      return p;
    });

    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Flip photo horizontally
  const handleFlipPhoto = (photoId: string) => {
    if (!activeProject) return;
    const updatedPhotos = activeProject.photos.map(p => {
      if (p.id === photoId) {
        return { ...p, flipHorizontal: !p.flipHorizontal };
      }
      return p;
    });

    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Toggle crop mode for photo (fill vs fit)
  const handleToggleCropPhoto = (photoId: string) => {
    if (!activeProject) return;
    const updatedPhotos = activeProject.photos.map(p => {
      if (p.id === photoId) {
        const currentMode = p.cropMode || activeProject.layoutConfig.cropMode || 'fill';
        const nextMode: 'fill' | 'fit' = currentMode === 'fill' ? 'fit' : 'fill';
        return { ...p, cropMode: nextMode };
      }
      return p;
    });

    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
  };

  // Helper to resolve photo ID from slot identifier (supports baseSlotId or baseSlotId__sub__index)
  const getPhotoIdFromSlotIdentifier = (slotIdentifier: string): string | undefined => {
    if (!activeProject) return undefined;
    const currentPage = activeProject.pages[currentPageIndex] || activeProject.pages[0];
    if (!currentPage) return undefined;
    const isSub = slotIdentifier.includes('__sub__');
    const baseId = isSub ? slotIdentifier.split('__sub__')[0] : slotIdentifier;
    const subIdx = isSub ? parseInt(slotIdentifier.split('__sub__')[1], 10) : null;
    const slot = currentPage.placedPhotos.find(s => s.slotId === baseId);
    if (!slot) return undefined;
    if (subIdx !== null && slot.subPhotos) {
      return slot.subPhotos[subIdx];
    }
    return slot.photoId;
  };

  // Rotate selected photo
  const handleRotateSelectedPhoto = () => {
    if (selectedPhotoId) {
      handleRotatePhoto(selectedPhotoId);
    } else if (selectedSlotId) {
      const pid = getPhotoIdFromSlotIdentifier(selectedSlotId);
      if (pid) handleRotatePhoto(pid);
    }
  };

  // Flip selected photo
  const handleFlipSelectedPhoto = () => {
    if (selectedPhotoId) {
      handleFlipPhoto(selectedPhotoId);
    } else if (selectedSlotId) {
      const pid = getPhotoIdFromSlotIdentifier(selectedSlotId);
      if (pid) handleFlipPhoto(pid);
    }
  };

  // Toggle crop for selected photo
  const handleToggleCropSelectedPhoto = () => {
    if (selectedPhotoId) {
      handleToggleCropPhoto(selectedPhotoId);
    } else if (selectedSlotId) {
      const pid = getPhotoIdFromSlotIdentifier(selectedSlotId);
      if (pid) handleToggleCropPhoto(pid);
    }
  };

  // Rotate photo assigned to slot
  const handleRotatePhotoInSlot = (slotId: string) => {
    const pid = getPhotoIdFromSlotIdentifier(slotId);
    if (pid) handleRotatePhoto(pid);
  };

  // Flip photo assigned to slot
  const handleFlipPhotoInSlot = (slotId: string) => {
    const pid = getPhotoIdFromSlotIdentifier(slotId);
    if (pid) handleFlipPhoto(pid);
  };

  // Toggle crop mode for photo in slot
  const handleToggleCropPhotoInSlot = (slotId: string) => {
    const pid = getPhotoIdFromSlotIdentifier(slotId);
    if (pid) handleToggleCropPhoto(pid);
  };

  // Remove photo from slot (supports sub-slot address)
  const handleRemovePhotoFromSlot = (slotId: string) => {
    if (!activeProject) return;
    const isSub = slotId.includes('__sub__');
    const baseId = isSub ? slotId.split('__sub__')[0] : slotId;
    const subIdx = isSub ? parseInt(slotId.split('__sub__')[1], 10) : null;

    const updatedPages = activeProject.pages.map(page => ({
      ...page,
      placedPhotos: page.placedPhotos.map(slot => {
        if (slot.slotId === baseId) {
          if (subIdx !== null && slot.subPhotos) {
            const nextSub = [...slot.subPhotos];
            nextSub[subIdx] = undefined;
            const firstActive = nextSub.find((id): id is string => !!id);
            const { photoId: _oldPid, ...rest } = slot;
            return {
              ...rest,
              subPhotos: nextSub,
              ...(firstActive ? { photoId: firstActive } : {})
            };
          }
          const { photoId, subPhotos, ...rest } = slot;
          return rest;
        }
        return slot;
      })
    }));

    const updatedProject = {
      ...activeProject,
      pages: updatedPages
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Save crop settings from modal or inline canvas drag/zoom
  const handleSavePhotoCrop = (photoId: string, cropSettings: PhotoCropSettings, applyToAll?: boolean, commitToStorage = true) => {
    setActiveProject(prev => {
      if (!prev) return prev;
      const updatedPhotos = prev.photos.map(p => {
        if (p.id === photoId || applyToAll) {
          return { 
            ...p, 
            cropSettings, 
            cropMode: (cropSettings.mode === 'fit' ? 'fit' : 'fill') as 'fit' | 'fill'
          };
        }
        return p;
      });
      const updatedProject = {
        ...prev,
        photos: updatedPhotos
      };
      if (commitToStorage) {
        storageManager.saveProject(updatedProject);
        pushHistory(updatedProject);
      }
      return updatedProject;
    });
  };

  // Save color/filter adjustments from modal
  const handleSavePhotoFilter = (photoId: string, filters: PhotoFilterSettings, applyToAll?: boolean) => {
    if (!activeProject) return;
    const updatedPhotos = activeProject.photos.map(p => {
      if (p.id === photoId || applyToAll) {
        return { ...p, filters };
      }
      return p;
    });

    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Apply smart per-photo filter adjustments (e.g. Auto L8050 brightness/contrast/saturation)
  const handleApplyPerPhotoFilters = (filtersById: Record<string, PhotoFilterSettings>) => {
    if (!activeProject) return;
    const updatedPhotos = activeProject.photos.map(p =>
      filtersById[p.id] ? { ...p, filters: filtersById[p.id] } : p
    );
    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos
    };
    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Change copies count for photo
  const handleChangeCopiesCount = (photoId: string, count: number) => {
    if (!activeProject) return;
    const targetCount = Math.max(1, count);
    const updatedPhotos = activeProject.photos.map(p => {
      if (p.id === photoId) {
        return { ...p, copiesCount: targetCount };
      }
      return p;
    });

    let currentAssigned = 0;
    activeProject.pages.forEach(p => p.placedPhotos.forEach(s => {
      if (s.photoId === photoId) currentAssigned++;
    }));

    let updatedPages = activeProject.pages;
    if (targetCount > currentAssigned) {
      let needed = targetCount - currentAssigned;
      updatedPages = updatedPages.map(page => ({
        ...page,
        placedPhotos: page.placedPhotos.map(slot => {
          if (!slot.photoId && needed > 0) {
            needed--;
            return { ...slot, photoId };
          }
          return slot;
        })
      }));
    } else if (targetCount < currentAssigned) {
      let excess = currentAssigned - targetCount;
      updatedPages = updatedPages.map(page => ({
        ...page,
        placedPhotos: [...page.placedPhotos].reverse().map(slot => {
          if (slot.photoId === photoId && excess > 0) {
            excess--;
            const { photoId: _pid, ...rest } = slot;
            return rest;
          }
          return slot;
        }).reverse()
      }));
    }

    const updatedProject = {
      ...activeProject,
      photos: updatedPhotos,
      pages: updatedPages
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
  };

  // Remove photo from all placed slots on all pages (Bỏ khỏi tờ)
  const handleRemovePhotoFromAllSlots = (photoId: string) => {
    if (!activeProject) return;
    const updatedPages = activeProject.pages.map(page => ({
      ...page,
      placedPhotos: page.placedPhotos.map(slot => {
        if (slot.subPhotos && slot.subPhotos.length > 0) {
          const nextSub = slot.subPhotos.map(id => id === photoId ? undefined : id);
          const firstActive = nextSub.find((id): id is string => !!id);
          const { photoId: _pid, ...rest } = slot;
          return {
            ...rest,
            subPhotos: nextSub,
            ...(firstActive ? { photoId: firstActive } : {})
          };
        } else if (slot.photoId === photoId) {
          const { photoId: _pid, ...rest } = slot;
          return rest;
        }
        return slot;
      })
    }));

    const updatedProject = {
      ...activeProject,
      pages: updatedPages
    };

    setActiveProject(updatedProject);
    storageManager.saveProject(updatedProject);
    pushHistory(updatedProject);
  };

  // Adjust crop for photo in slot
  const handleAdjustCropInSlot = (slotId: string) => {
    const pid = getPhotoIdFromSlotIdentifier(slotId);
    if (pid && activeProject) {
      const photo = activeProject.photos.find(p => p.id === pid);
      if (photo) setCropModalPhoto(photo);
    }
  };

  // Adjust filter for photo in slot
  const handleAdjustFilterInSlot = (slotId: string) => {
    const pid = getPhotoIdFromSlotIdentifier(slotId);
    if (pid && activeProject) {
      const photo = activeProject.photos.find(p => p.id === pid);
      if (photo) setFilterModalPhoto(photo);
    }
  };

  // Drag and drop photo onto slot (supports sub-slot address: baseSlotId__sub__index)
  const handleDropPhotoOnSlot = (slotIdentifier: string, photoId: string) => {
    if (!activeProject) return;
    const isSub = slotIdentifier.includes('__sub__');
    const baseSlotId = isSub ? slotIdentifier.split('__sub__')[0] : slotIdentifier;
    const subIdx = isSub ? parseInt(slotIdentifier.split('__sub__')[1], 10) : null;

    const updatedPages = activeProject.pages.map(page => ({
      ...page,
      placedPhotos: page.placedPhotos.map(slot => {
        if (slot.slotId === baseSlotId) {
          const subCount = slot.subSlotLayout === 'strip-4' || slot.subSlotLayout === 'grid-2x2' ? 4
            : slot.subSlotLayout === 'strip-3' ? 3
            : slot.subSlotLayout === 'strip-2' ? 2 : 1;

          if (subCount > 1) {
            const subPhotos = [...(slot.subPhotos || [])];
            while (subPhotos.length < subCount) {
              subPhotos.push(undefined);
            }
            const targetIdx = subIdx !== null ? subIdx : subPhotos.findIndex(p => !p);
            const actualIdx = targetIdx >= 0 && targetIdx < subCount ? targetIdx : 0;
            subPhotos[actualIdx] = photoId;
            return {
              ...slot,
              subPhotos,
              photoId: subPhotos[0] || photoId
            };
          } else {
            return { ...slot, photoId };
          }
        }
        return slot;
      })
    }));

    const updated = {
      ...activeProject,
      pages: updatedPages
    };

    setActiveProject(updated);
    storageManager.saveProject(updated);
    pushHistory(updated);
  };

  // Duplicate 1 photo to fill all slots (and sub-slots) on the target page
  const handleFillPageWithPhoto = (photoId: string, targetPageIndex: number = currentPageIndex) => {
    if (!activeProject) return;
    const updatedPages = activeProject.pages.map((page, idx) => {
      if (idx !== targetPageIndex) return page;
      return {
        ...page,
        placedPhotos: page.placedPhotos.map(slot => {
          const subCount =
            slot.subSlotLayout === 'strip-4' || slot.subSlotLayout === 'grid-2x2' ? 4
              : slot.subSlotLayout === 'strip-3' ? 3
              : slot.subSlotLayout === 'strip-2' ? 2
              : 1;
          if (subCount > 1) {
            return {
              ...slot,
              photoId,
              subPhotos: Array(subCount).fill(photoId)
            };
          }
          return {
            ...slot,
            photoId
          };
        })
      };
    });

    const updated: Project = {
      ...activeProject,
      pages: updatedPages
    };
    setActiveProject(updated);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);
  };

  // Clear all photos from all slots on the target page (keep frames and library photos intact)
  const handleClearPagePhotos = (targetPageIndex: number = currentPageIndex) => {
    if (!activeProject) return;
    const updatedPages = activeProject.pages.map((page, idx) => {
      if (idx !== targetPageIndex) return page;
      return {
        ...page,
        placedPhotos: page.placedPhotos.map(slot => ({
          ...slot,
          photoId: undefined,
          subPhotos: undefined
        }))
      };
    });

    const updated: Project = {
      ...activeProject,
      pages: updatedPages
    };
    setActiveProject(updated);
    storageManager.saveProject(updated);
    setProjects(storageManager.getProjects());
    pushHistory(updated);
  };

  // Toggle paper orientation
  const handleToggleOrientation = () => {
    if (!activeProject) return;
    const newOrientation = activeProject.paperConfig.orientation === 'portrait' ? 'landscape' : 'portrait';
    triggerLayoutRecalculation(
      { ...activeProject.paperConfig, orientation: newOrientation },
      activeProject.layoutConfig,
      activeProject.photos,
      activeProject
    );
  };

  const currentPage = activeProject?.pages[currentPageIndex] || activeProject?.pages[0];

  // If user is not authenticated, show full-screen secure AuthGate
  if (!currentUser) {
    return (
      <AuthGate
        onLoginSuccess={async (user) => {
          setCurrentUser(user);
          setSupabaseConnected(isSupabaseConfigured());
          await syncCloudData(true);
        }}
        shopInfo={shopInfo}
      />
    );
  }

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden bg-studio-bg font-sans antialiased text-stone-800">
      
      {/* Left Application Slim Sidebar — Desktop only (hidden on mobile) */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'calibration') setIsCalibrationModalOpen(true);
        }}
        orderCount={projects.length}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => {
          const next = !sidebarCollapsed;
          setSidebarCollapsed(next);
          if (activeTab !== 'editor') {
            setUserSidebarCollapsed(next);
            try {
              localStorage.setItem('caos_sidebar_collapsed', String(next));
            } catch {}
          }
        }}
        onOpenCalibration={() => setIsCalibrationModalOpen(true)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        isSupabaseConnected={supabaseConnected}
        shopInfo={shopInfo}
        onOpenEditLogo={() => setIsEditLogoModalOpen(true)}
        currentUser={currentUser}
      />

      {/* Main Work Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* Unified Fixed Mobile App Header — visible on mobile for all main tabs (not Editor) */}
        {activeTab !== 'editor' && (
          <header 
            className="safe-area-top-header relative z-30 flex md:hidden flex-col border-b border-stone-200/90 shrink-0 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          >
            {/* Row 1: Screen Title & Actions */}
            <div className="flex items-center justify-between px-4 pt-1 pb-2.5 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-extrabold text-stone-950 text-lg tracking-tight truncate">
                  {activeTab === 'orders' && 'Đơn hàng'}
                  {activeTab === 'templates' && 'Kho mẫu'}
                  {activeTab === 'customers' && 'Khách hàng'}
                  {activeTab === 'pricing' && 'Bảng giá'}
                  {activeTab === 'analytics' && 'Báo cáo'}
                </h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeTab === 'orders' ? (
                  <input
                    type="text"
                    placeholder="Tìm đơn..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-32 pl-3 pr-2 py-1.5 bg-stone-100 border border-stone-300 rounded-full text-xs text-stone-900 font-medium placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:bg-white transition"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsNewOrderModalOpen(true)}
                    className="px-2.5 py-1.5 bg-stone-900 text-white rounded-full text-[11px] font-bold flex items-center gap-1 active:scale-95 transition shadow-2xs"
                  >
                    <span>+ Tạo đơn</span>
                  </button>
                )}
                <button
                  onClick={() => setIsAuthModalOpen(true)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center active:scale-90 transition relative shrink-0 ${
                    currentUser 
                      ? 'bg-stone-900 text-white font-bold text-xs border border-stone-800 shadow-2xs' 
                      : 'bg-stone-100 border border-stone-300 text-stone-800'
                  }`}
                  title={currentUser ? `Tài khoản: ${currentUser.fullName}` : 'Đăng nhập tài khoản tiệm'}
                >
                  {currentUser ? (
                    <span>{currentUser.fullName ? currentUser.fullName.charAt(0).toUpperCase() : 'C'}</span>
                  ) : (
                    <span className="text-sm">👤</span>
                  )}
                  {currentUser && (
                    <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-white ${
                      currentUser.isCloud ? 'bg-emerald-500' : 'bg-amber-400'
                    }`} />
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: Status Filter Chips (Orders tab only) */}
            {activeTab === 'orders' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5">
                {[
                  { id: 'all' as const, label: 'Tất cả' },
                  { id: 'in_progress' as const, label: 'Đang làm' },
                  { id: 'printed' as const, label: 'Đã in' },
                  { id: 'new' as const, label: 'Mới' },
                  { id: 'delivered' as const, label: 'Đã giao' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setStatusFilter(tab.id)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition active:scale-95 ${
                      statusFilter === tab.id
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'bg-stone-100 text-stone-600 border border-stone-200/60'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </header>
        )}

        {/* Desktop Top Navigation Bar (when not in Editor) */}
        {activeTab !== 'editor' && (
          <div className="hidden md:block">
            <TopBar
              currentStatusFilter={statusFilter}
              onSelectStatusFilter={setStatusFilter}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onOpenNewOrder={() => setIsNewOrderModalOpen(true)}
              onOpenAuth={() => setIsAuthModalOpen(true)}
              statusCounts={statusCounts}
              isSupabaseConnected={supabaseConnected}
              currentUser={currentUser}
            />
          </div>
        )}

        {/* Tab 1: Orders Dashboard */}
        {activeTab === 'orders' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <OrdersDashboard
              projects={projects}
              statusFilter={statusFilter}
              searchQuery={searchQuery}
              onOpenNewOrder={() => setIsNewOrderModalOpen(true)}
              onOpenProject={handleOpenProject}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onChangeProjectStatus={handleChangeProjectStatus}
              onUpdateProjectPayment={handleUpdateProjectPayment}
            />
          </div>
        )}

        {/* Tab 2: Studio Layout Editor Workspace (Exact PicDesk 3-Column Layout) */}
        {activeTab === 'editor' && activeProject && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            
            {/* TopBar matching screenshot */}
            <EditorTopBar
              orderName={activeProject.name}
              onRenameOrder={(newName) => {
                const updated = { ...activeProject, name: newName };
                setActiveProject(updated);
                storageManager.saveProject(updated);
              }}
              orderStatus={activeProject.status}
              onChangeStatus={(st) => handleChangeProjectStatus(activeProject.id, st)}
              customerName={activeProject.customerName}
              customers={customers}
              onSelectCustomer={(cId) => {
                const cust = customers.find(c => c.id === cId);
                const updated = {
                  ...activeProject,
                  customerId: cust?.id,
                  customerName: cust?.name
                };
                setActiveProject(updated);
                storageManager.saveProject(updated);
                setProjects(storageManager.getProjects());
              }}
              onAddNewCustomer={(cust) => {
                storageManager.saveCustomer(cust);
                setCustomers(storageManager.getCustomers());
                const updated = {
                  ...activeProject,
                  customerId: cust.id,
                  customerName: cust.name
                };
                setActiveProject(updated);
                storageManager.saveProject(updated);
                setProjects(storageManager.getProjects());
              }}
              onUnlinkCustomer={() => {
                const updated = {
                  ...activeProject,
                  customerId: undefined,
                  customerName: undefined
                };
                setActiveProject(updated);
                storageManager.saveProject(updated);
                setProjects(storageManager.getProjects());
              }}
              onBackToOrders={() => setActiveTab('orders')}
              currentPageIndex={currentPageIndex}
              totalPages={activeProject.pages.length}
              onPrevPage={() => {
                const idx = Math.max(0, currentPageIndex - 1);
                setCurrentPageIndex(idx);
                const el = document.getElementById('sheet-page-' + idx);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
              }}
              onNextPage={() => {
                const idx = Math.min(activeProject.pages.length - 1, currentPageIndex + 1);
                setCurrentPageIndex(idx);
                const el = document.getElementById('sheet-page-' + idx);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
              }}
              onFitToScreen={handleFitToScreen}
              zoomPercent={zoomPercent}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onZoomReset={handleZoomReset}
              showAllPagesView={showAllPagesView}
              onToggleAllPagesView={() => setShowAllPagesView(v => !v)}
              isLandscape={activeProject.paperConfig.orientation === 'landscape'}
              onToggleOrientation={handleToggleOrientation}
              hasSelectedPhoto={!!selectedPhotoId || !!selectedSlotId}
              onRotateSelectedPhoto={handleRotateSelectedPhoto}
              onFlipSelectedPhoto={handleFlipSelectedPhoto}
              onToggleCropSelectedPhoto={handleToggleCropSelectedPhoto}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              onUndo={handleUndo}
              onRedo={handleRedo}
              saveIndicator={saveIndicator}
              totalPrice={estimatedOrderPrice}
              billedPhotosCount={activeProject.layoutConfig.mode === 'single' ? activeProject.billedPhotosCount : undefined}
              totalSlotsOnSheets={activeProject.pages.reduce((acc, pg) => acc + pg.placedPhotos.length, 0)}
              onUpdateBilledPhotosCount={
                activeProject.layoutConfig.mode === 'single'
                  ? (nextCount) => {
                      const updated = { ...activeProject, billedPhotosCount: nextCount, updatedAt: new Date().toISOString() };
                      setActiveProject(updated);
                      storageManager.saveProject(updated);
                      setProjects(storageManager.getProjects());
                    }
                  : undefined
              }
            />

            {/* 3 Columns Editor Body matching PicDesk */}
            <div className="flex-1 flex overflow-hidden">
              
              {/* Column 1: Kho ảnh (Left Sidebar 260px - Desktop Only) */}
              <div className="hidden md:flex h-full">
                <PhotoLibrarySidebar
                  photos={activeProject.photos}
                  totalSlotsNeeded={activeProject.totalPhotosCount}
                  onAddPhotos={handleAddPhotos}
                  onRemovePhoto={handleRemovePhoto}
                  onRotatePhoto={handleRotatePhoto}
                  selectedPhotoId={selectedPhotoId}
                  onSelectPhoto={(photoId) => {
                    if (photoId && selectedSlotId) {
                      handleDropPhotoOnSlot(selectedSlotId, photoId);
                      if (selectedSlotId.includes('__sub__')) {
                        const [baseId, idxStr] = selectedSlotId.split('__sub__');
                        const idx = parseInt(idxStr, 10);
                        const currPage = activeProject.pages[currentPageIndex] || activeProject.pages[0];
                        const slot = currPage?.placedPhotos.find(s => s.slotId === baseId);
                        const subCount = slot?.subSlotLayout === 'strip-4' || slot?.subSlotLayout === 'grid-2x2' ? 4
                          : slot?.subSlotLayout === 'strip-3' ? 3
                          : slot?.subSlotLayout === 'strip-2' ? 2 : 1;

                        if (idx + 1 < subCount) {
                          setSelectedSlotId(`${baseId}__sub__${idx + 1}`);
                        } else {
                          setSelectedSlotId(null);
                        }
                      } else {
                        setSelectedSlotId(null);
                      }
                    } else {
                      setSelectedPhotoId(photoId);
                    }
                  }}
                  onAdjustPhotoCrop={(photo) => setCropModalPhoto(photo)}
                  onAdjustPhotoFilter={(photo) => setFilterModalPhoto(photo)}
                  onChangeCopiesCount={handleChangeCopiesCount}
                  onRemoveFromSlots={handleRemovePhotoFromAllSlots}
                  assignedSlotsCountMap={assignedSlotsCountMap}
                  slotDimensionsMm={{
                    width: activeProject.layoutConfig.customWidthMm || 54,
                    height: activeProject.layoutConfig.customHeightMm || 86
                  }}
                  onQuickAutoLayout={handleQuickAutoLayout}
                  onFillPageWithPhoto={(photoId) => handleFillPageWithPhoto(photoId, currentPageIndex)}
                  onBatchFilterAll={(filters) => handleSavePhotoFilter('', filters, true)}
                  onApplyPerPhotoFilters={handleApplyPerPhotoFilters}
                />
              </div>

              {/* Column 2: Center Interactive Canvas Viewport */}
              <InteractiveCanvas
                ref={canvasRef}
                pages={activeProject.pages}
                currentPageIndex={currentPageIndex}
                onSelectPageIndex={setCurrentPageIndex}
                paperConfig={activeProject.paperConfig}
                layoutConfig={activeProject.layoutConfig}
                photosMap={photosMap}
                selectedSlotId={selectedSlotId}
                onSelectSlot={(slotId) => {
                  if (slotId && selectedPhotoId) {
                    handleDropPhotoOnSlot(slotId, selectedPhotoId);
                    setSelectedPhotoId(null);
                  } else {
                    setSelectedSlotId(slotId);
                  }
                }}
                onDropPhotoOnSlot={handleDropPhotoOnSlot}
                onRotatePhotoInSlot={handleRotatePhotoInSlot}
                onFlipPhotoInSlot={handleFlipPhotoInSlot}
                onToggleCropPhotoInSlot={handleToggleCropPhotoInSlot}
                onAdjustCropInSlot={handleAdjustCropInSlot}
                onUpdatePhotoCrop={(photoId, cropSettings, commit) => handleSavePhotoCrop(photoId, cropSettings, false, commit)}
                onAdjustFilterInSlot={handleAdjustFilterInSlot}
                onRemovePhotoFromSlot={handleRemovePhotoFromSlot}
                onFillPageWithPhoto={handleFillPageWithPhoto}
                onClearPagePhotos={handleClearPagePhotos}
                onDeletePage={handleDeletePage}
                onDeleteEmptyPages={handleDeleteEmptyPages}
                scale={canvasScale}
                onChangeScale={setCanvasScale}
                showAllPagesView={showAllPagesView}
                onCloseAllPagesView={() => setShowAllPagesView(false)}
                onOpenMobilePhotos={() => setIsMobilePhotosOpen(true)}
              />

              {/* Column 3: Thiết lập in (Right Accordion Panel 320px - Desktop Only) */}
              <div className="hidden md:flex h-full">
                <PrintSettingsAccordion
                  paperConfig={activeProject.paperConfig}
                  layoutConfig={activeProject.layoutConfig}
                  onChangePaperConfig={(cfg) => {
                    triggerLayoutRecalculation(cfg, activeProject.layoutConfig, activeProject.photos, activeProject);
                  }}
                  onChangeLayoutConfig={(cfg) => {
                    triggerLayoutRecalculation(activeProject.paperConfig, cfg, activeProject.photos, activeProject);
                  }}
                  onQuickAutoLayout={handleQuickAutoLayout}
                  photosCount={activeProject.photos.length}
                  placedCount={totalPlacedPhotosCount}
                  totalPages={activeProject.pages.length}
                  wastePercent={currentPage ? currentPage.wastePercent : 0}
                  onOpenExportModal={() => setIsExportModalOpen(true)}
                />
              </div>

            </div>

          </div>
        )}

        {/* Tab 3: Template Gallery */}
        {activeTab === 'templates' && (
          <div className="flex-1 overflow-hidden flex flex-col">
            <TemplateGallery
              key={`templates-${syncVersion}`}
              onCreateProjectFromTemplate={handleCreateProject}
              onModalStateChange={setIsTemplateModalOpen}
            />
          </div>
        )}

        {/* Tab 4: Customer CRM */}
        {activeTab === 'customers' && (
          <CustomerCRM
            customers={customers}
            projects={projects}
            onSaveCustomer={(c) => {
              storageManager.saveCustomer(c);
              setCustomers(storageManager.getCustomers());
            }}
            onDeleteCustomer={(id) => {
              storageManager.deleteCustomer(id);
              setCustomers(storageManager.getCustomers());
            }}
            onCreateOrderForCustomer={(cust) => {
              setCustomerForNewOrder(cust);
              setIsNewOrderModalOpen(true);
            }}
            onOpenProject={handleOpenProject}
            onUpdateProjectPayment={handleUpdateProjectPayment}
          />
        )}

        {/* Tab 5: Pricing Manager */}
        {activeTab === 'pricing' && (
          <PricingManager
            priceSettings={priceSettings}
            onSavePriceSettings={(settings) => {
              storageManager.savePriceSettings(settings);
              setPriceSettings(storageManager.getPriceSettings());
            }}
            onNavigateToTemplates={() => setActiveTab('templates')}
          />
        )}

        {/* Tab 6: Sales Analytics */}
        {activeTab === 'analytics' && (
          <SalesAnalytics
            projects={projects}
            customers={customers}
          />
        )}

      </div>

      {/* ============================================================ */}
      {/* CAOS DYNAMIC CAPSULE — Floating Spatial Navigation (Mobile)   */}
      {/* ============================================================ */}
      <CaosDynamicCapsule
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'calibration') setIsCalibrationModalOpen(true);
        }}
        orderCount={projects.length}
        onOpenNewOrder={() => setIsNewOrderModalOpen(true)}
        inEditorMode={activeTab === 'editor'}
        onBackToOrders={() => setActiveTab('orders')}
        onOpenMobilePhotos={() => setIsMobilePhotosOpen(true)}
        onOpenMobileSettings={() => setIsMobileSettingsOpen(true)}
        onQuickAutoLayout={handleQuickAutoLayout}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        photosCount={activeProject?.photos.length ?? 0}
        hasActiveModal={isAnyModalOpen}
      />

      {/* Mobile: Kho ảnh Bottom Sheet (Spatial Dark Glass) */}
      {isMobilePhotosOpen && activeProject && (
        <div className="fixed inset-0 z-[60] md:hidden overscroll-contain">
          {/* Scrim */}
          <div
            className="absolute inset-0 bg-stone-950/50 backdrop-blur-sm"
            onClick={() => setIsMobilePhotosOpen(false)}
          />
          {/* Bottom Sheet */}
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-[0_-20px_60px_rgba(0,0,0,0.25)] max-h-[78dvh] flex flex-col overflow-hidden border-t border-stone-200/60 overscroll-contain">
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-2 shrink-0">
              <div className="w-10 h-1 rounded-full bg-stone-300" />
            </div>
            {/* Header */}
            <div className="flex items-center justify-between px-5 pb-3 shrink-0 border-b border-stone-100">
              <div>
                <span className="font-bold text-stone-900 text-base">Kho ảnh</span>
                <span className="ml-2 text-xs text-stone-500 font-medium">
                  {activeProject.photos.length} ảnh
                </span>
              </div>
              <button
                onClick={() => setIsMobilePhotosOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-100 flex items-center justify-center active:scale-90 transition"
              >
                <span className="text-stone-500 text-sm font-bold">✕</span>
              </button>
            </div>
            {/* PhotoLibrarySidebar inside sheet */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <PhotoLibrarySidebar
                photos={activeProject.photos}
                totalSlotsNeeded={activeProject.totalPhotosCount}
                onAddPhotos={handleAddPhotos}
                onRemovePhoto={handleRemovePhoto}
                onRotatePhoto={handleRotatePhoto}
                selectedPhotoId={selectedPhotoId}
                onSelectPhoto={(photoId) => {
                  if (photoId && selectedSlotId) {
                    handleDropPhotoOnSlot(selectedSlotId, photoId);
                    setSelectedSlotId(null);
                  } else {
                    setSelectedPhotoId(photoId);
                  }
                  setIsMobilePhotosOpen(false);
                }}
                onAdjustPhotoCrop={(photo) => { setCropModalPhoto(photo); setIsMobilePhotosOpen(false); }}
                onAdjustPhotoFilter={(photo) => { setFilterModalPhoto(photo); setIsMobilePhotosOpen(false); }}
                onChangeCopiesCount={handleChangeCopiesCount}
                onRemoveFromSlots={handleRemovePhotoFromAllSlots}
                assignedSlotsCountMap={assignedSlotsCountMap}
                slotDimensionsMm={{
                  width: activeProject.layoutConfig.customWidthMm || 54,
                  height: activeProject.layoutConfig.customHeightMm || 86
                }}
                onQuickAutoLayout={() => { handleQuickAutoLayout(); setIsMobilePhotosOpen(false); }}
                onFillPageWithPhoto={(photoId) => { handleFillPageWithPhoto(photoId, currentPageIndex); setIsMobilePhotosOpen(false); }}
                onBatchFilterAll={(filters) => handleSavePhotoFilter('', filters, true)}
                onApplyPerPhotoFilters={handleApplyPerPhotoFilters}
              />
            </div>
            {/* Safe area spacer */}
            <div className="h-[max(env(safe-area-inset-bottom),24px)] shrink-0" />
          </div>
        </div>
      )}

      {/* Mobile: Thiết lập in Bottom Sheet */}
      {isMobileSettingsOpen && activeProject && (
        <div className="fixed inset-0 z-[60] md:hidden overscroll-contain">
          {/* Scrim */}
          <div
            className="absolute inset-0 bg-stone-950/50 backdrop-blur-sm"
            onClick={() => setIsMobileSettingsOpen(false)}
          />
          {/* Bottom Sheet */}
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-[0_-20px_60px_rgba(0,0,0,0.25)] max-h-[82dvh] flex flex-col overflow-hidden border-t border-stone-200/60 overscroll-contain">
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-2 shrink-0">
              <div className="w-10 h-1 rounded-full bg-stone-300" />
            </div>
            {/* Header */}
            <div className="flex items-center justify-between px-5 pb-3 shrink-0 border-b border-stone-100">
              <div>
                <span className="font-bold text-stone-900 text-base">Thiết lập in & Khổ giấy</span>
              </div>
              <button
                onClick={() => setIsMobileSettingsOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-100 flex items-center justify-center active:scale-90 transition"
              >
                <span className="text-stone-500 text-sm font-bold">✕</span>
              </button>
            </div>
            {/* PrintSettingsAccordion inside sheet */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <PrintSettingsAccordion
                paperConfig={activeProject.paperConfig}
                layoutConfig={activeProject.layoutConfig}
                onChangePaperConfig={(cfg) => {
                  triggerLayoutRecalculation(cfg, activeProject.layoutConfig, activeProject.photos, activeProject);
                }}
                onChangeLayoutConfig={(cfg) => {
                  triggerLayoutRecalculation(activeProject.paperConfig, cfg, activeProject.photos, activeProject);
                }}
                onQuickAutoLayout={() => {
                  handleQuickAutoLayout();
                  setIsMobileSettingsOpen(false);
                }}
                photosCount={activeProject.photos.length}
                placedCount={totalPlacedPhotosCount}
                totalPages={activeProject.pages.length}
                wastePercent={currentPage ? currentPage.wastePercent : 0}
                onOpenExportModal={() => {
                  setIsMobileSettingsOpen(false);
                  setIsExportModalOpen(true);
                }}
              />
            </div>
            {/* Safe area spacer */}
            <div className="h-[max(env(safe-area-inset-bottom),24px)] shrink-0" />
          </div>
        </div>
      )}

      {/* New Order Wizard Modal */}
      <NewOrderModal
        isOpen={isNewOrderModalOpen}
        onClose={() => {
          setIsNewOrderModalOpen(false);
          setCustomerForNewOrder(null);
        }}
        onCreateProject={handleCreateProject}
        initialCustomer={customerForNewOrder}
      />

      {/* Printer Calibration Modal */}
      <PrinterCalibrationModal
        isOpen={isCalibrationModalOpen}
        onClose={() => setIsCalibrationModalOpen(false)}
        calibration={printerCalibration}
        onSaveCalibration={(calib) => {
          storageManager.savePrinterCalibration(calib);
          const saved = storageManager.getPrinterCalibration();
          setPrinterCalibration(saved);
          // Immediately re-apply offsets & unprintable margin to the currently open order
          if (activeProject) {
            const minMargin = saved.unprintableMarginMm && saved.unprintableMarginMm > 0
              ? saved.unprintableMarginMm
              : 0;
            const nextMargins = minMargin > 0
              ? {
                  top: Math.max(activeProject.paperConfig.margins.top, minMargin),
                  bottom: Math.max(activeProject.paperConfig.margins.bottom, minMargin),
                  left: Math.max(activeProject.paperConfig.margins.left, minMargin),
                  right: Math.max(activeProject.paperConfig.margins.right, minMargin)
                }
              : activeProject.paperConfig.margins;
            const nextPaper: PaperConfig = {
              ...activeProject.paperConfig,
              margins: nextMargins,
              printerOffsetX: saved.offsetX || 0,
              printerOffsetY: saved.offsetY || 0
            };
            const existingSlotCount = activeProject.pages.reduce((sum, pg) => sum + pg.placedPhotos.length, 0);
            const targetOverride = activeProject.layoutConfig.mode === 'single' && existingSlotCount > 0
              ? existingSlotCount
              : undefined;
            const result = computeLayout(nextPaper, activeProject.layoutConfig, activeProject.photos, targetOverride);
            const preservedPages = result.pages.map((newPage, pIdx) => ({
              ...newPage,
              placedPhotos: newPage.placedPhotos.map((slot, sIdx) => {
                const oldSlot = activeProject.pages[pIdx]?.placedPhotos[sIdx];
                return oldSlot?.photoId ? { ...slot, photoId: oldSlot.photoId, subPhotos: oldSlot.subPhotos } : slot;
              })
            }));
            const updated: Project = {
              ...activeProject,
              paperConfig: nextPaper,
              pages: preservedPages,
              totalPhotosCount: result.totalSlots,
              updatedAt: new Date().toISOString()
            };
            setActiveProject(updated);
            storageManager.saveProject(updated);
            setProjects(storageManager.getProjects());
          }
        }}
      />

      {/* Supabase & Account Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onUserChanged={setCurrentUser}
        onConfigChanged={() => {
          setSupabaseConnected(isSupabaseConfigured());
        }}
        onDataSynced={refreshStateFromStorage}
      />

      {/* Export Modal */}
      {activeProject && (
        <ExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          pages={activeProject.pages}
          currentPageIndex={currentPageIndex}
          paperConfig={activeProject.paperConfig}
          layoutConfig={activeProject.layoutConfig}
          photosMap={photosMap}
          projectName={activeProject.name}
        />
      )}

      {/* Photo Crop Adjustment Modal */}
      {cropModalPhoto && (
        <PhotoCropAdjustModal
          photo={cropModalPhoto}
          slotAspect={
            (activeProject?.layoutConfig.customWidthMm || 54) /
            (activeProject?.layoutConfig.customHeightMm || 86)
          }
          onClose={() => setCropModalPhoto(null)}
          onSave={handleSavePhotoCrop}
          onRotate={handleRotatePhoto}
          onFlip={handleFlipPhoto}
        />
      )}

      {/* Photo Color / Filter Adjustment Modal */}
      {filterModalPhoto && (
        <PhotoFilterModal
          photo={filterModalPhoto}
          onClose={() => setFilterModalPhoto(null)}
          onSave={handleSavePhotoFilter}
        />
      )}

      {/* Custom Shop Logo & Name Modal */}
      <EditLogoModal
        isOpen={isEditLogoModalOpen}
        onClose={() => setIsEditLogoModalOpen(false)}
        shopInfo={shopInfo}
        onSave={(newInfo) => {
          setShopInfo(newInfo);
          storageManager.saveShopInfo(newInfo);
        }}
      />

    </div>
  );
}

export default App;
