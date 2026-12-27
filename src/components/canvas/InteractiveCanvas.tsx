import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { 
  RotateCw,
  FlipHorizontal,
  Crop,
  Sparkles,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Plus,
  ZoomIn,
  ZoomOut,
  Check,
  Move,
  Maximize2,
  Copy,
  Eraser
} from 'lucide-react';
import { SheetLayout, PaperConfig, LayoutConfig, PhotoItem, PlacedPhoto, PhotoCropSettings } from '../../types';
import { renderSheetToCanvas, getSlotSubCells, getCachedImage } from '../../core/canvas/canvasRenderer';

export interface InteractiveCanvasHandle {
  fitToScreen: () => void;
  scrollToPage: (idx: number) => void;
}

interface InteractiveCanvasProps {
  pages: SheetLayout[];
  currentPageIndex: number;
  onSelectPageIndex: (index: number) => void;
  paperConfig: PaperConfig;
  layoutConfig: LayoutConfig;
  photosMap: Map<string, PhotoItem>;
  selectedSlotId: string | null;
  onSelectSlot: (slotId: string | null) => void;
  onDropPhotoOnSlot: (slotId: string, photoId: string) => void;
  onRotatePhotoInSlot: (slotId: string) => void;
  onFlipPhotoInSlot?: (slotId: string) => void;
  onToggleCropPhotoInSlot?: (slotId: string) => void;
  onAdjustCropInSlot?: (slotId: string) => void;
  onUpdatePhotoCrop?: (photoId: string, cropSettings: PhotoCropSettings, commitToStorage?: boolean) => void;
  onAdjustFilterInSlot?: (slotId: string) => void;
  onRemovePhotoFromSlot?: (slotId: string) => void;
  onFillPageWithPhoto?: (photoId: string, pageIndex: number) => void;
  onClearPagePhotos?: (pageIndex: number) => void;
  onDeletePage?: (pageIndex: number) => void;
  onDeleteEmptyPages?: () => void;
  scale?: number;
  onChangeScale?: (newScale: number) => void;
  // Controlled all-pages view from EditorTopBar
  showAllPagesView?: boolean;
  onCloseAllPagesView?: () => void;
  onOpenMobilePhotos?: () => void;
}

interface PageCanvasProps {
  page: SheetLayout;
  pageIndex: number;
  totalPages: number;
  isActive: boolean;
  scale: number;
  paperConfig: PaperConfig;
  layoutConfig: LayoutConfig;
  photosMap: Map<string, PhotoItem>;
  selectedSlotId: string | null;
  inlineCropSlotId: string | null;
  hoveredSlotId: string | null;
  dragOverSlotId: string | null;
  onSelectPage: (idx: number) => void;
  onSelectSlot: (slotId: string | null) => void;
  onDoubleClickSlot?: (slotId: string) => void;
  onUpdatePhotoCrop?: (photoId: string, cropSettings: PhotoCropSettings, commitToStorage?: boolean) => void;
  onHoverSlot: (slotId: string | null) => void;
  onDragOverSlot: (slotId: string | null) => void;
  onDropPhoto: (slotId: string, photoId: string) => void;
  onClearPagePhotos?: (pageIndex: number) => void;
  onDeletePage?: (pageIndex: number) => void;
  onScrollToPage?: (idx: number) => void;
}

const SingleSheetView: React.FC<PageCanvasProps> = ({
  page,
  pageIndex,
  totalPages,
  isActive,
  scale,
  paperConfig,
  layoutConfig,
  photosMap,
  selectedSlotId,
  inlineCropSlotId,
  hoveredSlotId,
  dragOverSlotId,
  onSelectPage,
  onSelectSlot,
  onDoubleClickSlot,
  onUpdatePhotoCrop,
  onHoverSlot,
  onDragOverSlot,
  onDropPhoto,
  onClearPagePhotos,
  onDeletePage,
  onScrollToPage
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const redraw = useCallback(() => {
    if (!canvasRef.current || !page) return;
    renderSheetToCanvas(
      canvasRef.current,
      page,
      paperConfig,
      layoutConfig,
      photosMap,
      {
        scale,
        showMargins: true,
        showCutLines: true,
        selectedSlotId,
        hoveredSlotId,
        dragOverSlotId
      },
      () => {
        if (canvasRef.current && page) {
          renderSheetToCanvas(
            canvasRef.current,
            page,
            paperConfig,
            layoutConfig,
            photosMap,
            { scale, showMargins: true, showCutLines: true, selectedSlotId, hoveredSlotId, dragOverSlotId }
          );
        }
      }
    );
  }, [page, paperConfig, layoutConfig, photosMap, scale, selectedSlotId, hoveredSlotId, dragOverSlotId]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const getSlotAtPoint = (clientX: number, clientY: number): string | null => {
    if (!canvasRef.current || !page) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = (clientX - rect.left) / scale;
    const clickY = (clientY - rect.top) / scale;

    for (const slot of page.placedPhotos) {
      if (
        clickX >= slot.x &&
        clickX <= slot.x + slot.width &&
        clickY >= slot.y &&
        clickY <= slot.y + slot.height
      ) {
        const subCells = getSlotSubCells(slot, layoutConfig);
        if (subCells.length > 1) {
          for (const cell of subCells) {
            if (
              clickX >= cell.x &&
              clickX <= cell.x + cell.width &&
              clickY >= cell.y &&
              clickY <= cell.y + cell.height
            ) {
              return cell.subKey;
            }
          }
          return subCells[0].subKey;
        }
        return slot.slotId;
      }
    }
    return null;
  };

  const localOffsetToScreen = (
    offsetX: number,
    offsetY: number,
    totalRotation: number,
    isFlipped: boolean,
    localSlotW: number,
    localSlotH: number
  ) => {
    const lx = (offsetX / 100) * localSlotW;
    const ly = (offsetY / 100) * localSlotH;
    let rx = lx;
    let ry = ly;
    if (totalRotation === 90) { rx = -ly; ry = lx; }
    else if (totalRotation === 180) { rx = -lx; ry = -ly; }
    else if (totalRotation === 270) { rx = ly; ry = -lx; }
    return {
      dx: isFlipped ? -rx : rx,
      dy: ry
    };
  };

  const screenOffsetToLocal = (
    screenDx: number,
    screenDy: number,
    totalRotation: number,
    isFlipped: boolean,
    localSlotW: number,
    localSlotH: number
  ) => {
    const rx = isFlipped ? -screenDx : screenDx;
    const ry = screenDy;
    let lx = rx;
    let ly = ry;
    if (totalRotation === 90) { lx = ry; ly = -rx; }
    else if (totalRotation === 180) { lx = -rx; ly = -ry; }
    else if (totalRotation === 270) { lx = -ry; ly = rx; }
    return {
      offsetX: (lx / Math.max(1, localSlotW)) * 100,
      offsetY: (ly / Math.max(1, localSlotH)) * 100
    };
  };

  const getSlotDetailsById = (targetId: string): {
    photo: PhotoItem;
    cellX: number;
    cellY: number;
    widthPx: number;
    heightPx: number;
    localSlotW: number;
    localSlotH: number;
    totalRotation: number;
    isFlipped: boolean;
    fitUserScale: number;
    fillUserScale: number;
    boxLeft: number;
    boxTop: number;
    boxWidth: number;
    boxHeight: number;
    boxCenterX: number;
    boxCenterY: number;
  } | null => {
    if (!page) return null;
    const isSub = targetId.includes('__sub__');
    const baseId = isSub ? targetId.split('__sub__')[0] : targetId;
    const subIdx = isSub ? parseInt(targetId.split('__sub__')[1], 10) : null;
    const slot = page.placedPhotos.find(s => s.slotId === baseId);
    if (!slot) return null;

    const pid = subIdx !== null && slot.subPhotos ? slot.subPhotos[subIdx] : (slot.photoId ?? slot.subPhotos?.[0]);
    const photo = pid ? photosMap.get(pid) : undefined;
    if (!photo) return null;

    const subCells = getSlotSubCells(slot, layoutConfig);
    const cell = subCells.find(c => c.subKey === targetId) || subCells[0] || null;
    const cellX = (cell ? cell.x : slot.x) * scale;
    const cellY = (cell ? cell.y : slot.y) * scale;
    const cellW = (cell ? cell.width : slot.width) * scale;
    const cellH = (cell ? cell.height : slot.height) * scale;

    const slotRotationOffset = slot.rotated ? (layoutConfig.rotationHeadDirection === 'right' ? 90 : 270) : 0;
    const totalRotation = ((photo.rotation || 0) + slotRotationOffset) % 360;
    const isFlipped = !!photo.flipHorizontal;
    const isSideways = totalRotation === 90 || totalRotation === 270;
    const localSlotW = isSideways ? cellH : cellW;
    const localSlotH = isSideways ? cellW : cellH;

    // Use the exact naturalWidth / naturalHeight that canvasRenderer uses so the box hugs the image edges with 0px gap
    const cachedImg = photo.url ? getCachedImage(photo.url) : null;
    const imgW = (cachedImg && cachedImg.naturalWidth > 0 ? cachedImg.naturalWidth : photo.widthPx) || 1000;
    const imgH = (cachedImg && cachedImg.naturalHeight > 0 ? cachedImg.naturalHeight : photo.heightPx) || 1000;

    const crop = photo.cropSettings;
    const effectiveMode = crop?.mode || photo.cropMode || layoutConfig.cropMode || 'fill';
    const userScale = crop?.scale !== undefined ? crop.scale : 1.0;
    const fitBase = Math.min(localSlotW / imgW, localSlotH / imgH);
    const fillBase = Math.max(localSlotW / imgW, localSlotH / imgH);
    const baseScale = effectiveMode === 'fit' ? fitBase : fillBase;

    const drawW = imgW * baseScale * userScale;
    const drawH = imgH * baseScale * userScale;
    const boxWidth = isSideways ? drawH : drawW;
    const boxHeight = isSideways ? drawW : drawH;

    const { dx: rotDx, dy: rotDy } = localOffsetToScreen(
      crop?.offsetX || 0,
      crop?.offsetY || 0,
      totalRotation,
      isFlipped,
      localSlotW,
      localSlotH
    );

    const boxCenterX = cellX + cellW / 2 + rotDx;
    const boxCenterY = cellY + cellH / 2 + rotDy;

    return {
      photo,
      cellX,
      cellY,
      widthPx: cellW,
      heightPx: cellH,
      localSlotW,
      localSlotH,
      totalRotation,
      isFlipped,
      fitUserScale: fitBase / baseScale,
      fillUserScale: fillBase / baseScale,
      boxLeft: boxCenterX - boxWidth / 2,
      boxTop: boxCenterY - boxHeight / 2,
      boxWidth,
      boxHeight,
      boxCenterX,
      boxCenterY
    };
  };

  const inlineImageBox = inlineCropSlotId ? getSlotDetailsById(inlineCropSlotId) : null;

  const [snapGuides, setSnapGuides] = useState<{
    x?: number;
    y?: number;
    slotX: number;
    slotY: number;
    slotW: number;
    slotH: number;
    scaleSnapped?: boolean;
  } | null>(null);

  const cornerResizeRef = useRef<{
    centerScreenX: number;
    centerScreenY: number;
    startDist: number;
    startScale: number;
    fitUserScale: number;
    fillUserScale: number;
    cellX: number;
    cellY: number;
    widthPx: number;
    heightPx: number;
    photo: PhotoItem;
    baseCrop: PhotoCropSettings;
  } | null>(null);
  const [isResizingCorner, setIsResizingCorner] = useState(false);

  const beginCornerResize = (clientX: number, clientY: number) => {
    if (!inlineImageBox || !canvasRef.current || !onUpdatePhotoCrop) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const centerScreenX = rect.left + inlineImageBox.boxCenterX;
    const centerScreenY = rect.top + inlineImageBox.boxCenterY;
    const startDist = Math.max(12, Math.hypot(clientX - centerScreenX, clientY - centerScreenY));
    const current = inlineImageBox.photo.cropSettings || {
      mode: (inlineImageBox.photo.cropMode || layoutConfig.cropMode || 'fill') as 'fill' | 'fit',
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };
    cornerResizeRef.current = {
      centerScreenX,
      centerScreenY,
      startDist,
      startScale: current.scale ?? 1,
      fitUserScale: inlineImageBox.fitUserScale,
      fillUserScale: inlineImageBox.fillUserScale,
      cellX: inlineImageBox.cellX,
      cellY: inlineImageBox.cellY,
      widthPx: inlineImageBox.widthPx,
      heightPx: inlineImageBox.heightPx,
      photo: inlineImageBox.photo,
      baseCrop: current
    };
    setIsResizingCorner(true);
  };

  useEffect(() => {
    if (!isResizingCorner) return;

    const calcNextScale = (clientX: number, clientY: number): { scale: number; snapped: boolean } => {
      const r = cornerResizeRef.current;
      if (!r) return { scale: 1, snapped: false };
      const currDist = Math.max(8, Math.hypot(clientX - r.centerScreenX, clientY - r.centerScreenY));
      const raw = Math.max(0.3, Math.min(4.0, r.startScale * (currDist / r.startDist)));
      const SNAP_SCALE_TOL = 0.045;
      if (Math.abs(raw - r.fillUserScale) <= SNAP_SCALE_TOL) {
        return { scale: Math.round(r.fillUserScale * 1000) / 1000, snapped: true };
      }
      if (Math.abs(raw - r.fitUserScale) <= SNAP_SCALE_TOL) {
        return { scale: Math.round(r.fitUserScale * 1000) / 1000, snapped: true };
      }
      return { scale: Math.round(raw * 100) / 100, snapped: false };
    };

    const onMove = (clientX: number, clientY: number) => {
      const r = cornerResizeRef.current;
      if (!r || !onUpdatePhotoCrop) return;
      const { scale: nextScale, snapped } = calcNextScale(clientX, clientY);
      setSnapGuides(snapped ? {
        slotX: r.cellX,
        slotY: r.cellY,
        slotW: r.widthPx,
        slotH: r.heightPx,
        scaleSnapped: true
      } : null);
      onUpdatePhotoCrop(r.photo.id, { ...r.baseCrop, mode: 'custom', scale: nextScale }, false);
    };

    const onEnd = (clientX: number, clientY: number) => {
      const r = cornerResizeRef.current;
      if (r && onUpdatePhotoCrop) {
        const { scale: nextScale } = calcNextScale(clientX, clientY);
        onUpdatePhotoCrop(r.photo.id, { ...r.baseCrop, mode: 'custom', scale: nextScale }, true);
      }
      cornerResizeRef.current = null;
      setSnapGuides(null);
      setIsResizingCorner(false);
    };

    const onMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY);
    const onMouseUp = (e: MouseEvent) => onEnd(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (t) onEnd(t.clientX, t.clientY);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [isResizingCorner, onUpdatePhotoCrop]);

  const inlineDragRef = useRef<{
    startX: number;
    startY: number;
    startScreenDx: number;
    startScreenDy: number;
    cellX: number;
    cellY: number;
    widthPx: number;
    heightPx: number;
    boxWidth: number;
    boxHeight: number;
    localSlotW: number;
    localSlotH: number;
    totalRotation: number;
    isFlipped: boolean;
    photo: PhotoItem;
    baseCrop: PhotoCropSettings;
  } | null>(null);
  const [isDraggingInline, setIsDraggingInline] = useState(false);

  const beginInlineDrag = (clientX: number, clientY: number): boolean => {
    if (!inlineCropSlotId || !onUpdatePhotoCrop) return false;
    const hitId = getSlotAtPoint(clientX, clientY);
    if (hitId !== inlineCropSlotId) return false;

    const details = getSlotDetailsById(inlineCropSlotId);
    if (!details) return false;

    const current = details.photo.cropSettings || {
      mode: (details.photo.cropMode || layoutConfig.cropMode || 'fill') as 'fill' | 'fit',
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };
    const { dx: startScreenDx, dy: startScreenDy } = localOffsetToScreen(
      current.offsetX || 0,
      current.offsetY || 0,
      details.totalRotation,
      details.isFlipped,
      details.localSlotW,
      details.localSlotH
    );

    inlineDragRef.current = {
      startX: clientX,
      startY: clientY,
      startScreenDx,
      startScreenDy,
      cellX: details.cellX,
      cellY: details.cellY,
      widthPx: Math.max(10, details.widthPx),
      heightPx: Math.max(10, details.heightPx),
      boxWidth: details.boxWidth,
      boxHeight: details.boxHeight,
      localSlotW: details.localSlotW,
      localSlotH: details.localSlotH,
      totalRotation: details.totalRotation,
      isFlipped: details.isFlipped,
      photo: details.photo,
      baseCrop: current
    };
    setIsDraggingInline(true);
    return true;
  };

  useEffect(() => {
    if (!isDraggingInline) return;

    const computeSnappedDrag = (clientX: number, clientY: number) => {
      const drag = inlineDragRef.current!;
      const rawScreenDx = drag.startScreenDx + (clientX - drag.startX);
      const rawScreenDy = drag.startScreenDy + (clientY - drag.startY);

      const SNAP_PX = 6;
      let snappedDx = rawScreenDx;
      let snappedDy = rawScreenDy;
      let guideX: number | undefined;
      let guideY: number | undefined;

      // Horizontal snap targets: center, right edge, left edge
      const halfDiffW = (drag.widthPx - drag.boxWidth) / 2;
      const xCandidates = [
        { target: 0, guide: drag.cellX + drag.widthPx / 2 },
        { target: halfDiffW, guide: drag.cellX + drag.widthPx },
        { target: -halfDiffW, guide: drag.cellX }
      ];
      for (const c of xCandidates) {
        if (Math.abs(rawScreenDx - c.target) <= SNAP_PX) {
          snappedDx = c.target;
          guideX = c.guide;
          break;
        }
      }

      // Vertical snap targets: center, bottom edge, top edge
      const halfDiffH = (drag.heightPx - drag.boxHeight) / 2;
      const yCandidates = [
        { target: 0, guide: drag.cellY + drag.heightPx / 2 },
        { target: halfDiffH, guide: drag.cellY + drag.heightPx },
        { target: -halfDiffH, guide: drag.cellY }
      ];
      for (const c of yCandidates) {
        if (Math.abs(rawScreenDy - c.target) <= SNAP_PX) {
          snappedDy = c.target;
          guideY = c.guide;
          break;
        }
      }

      const local = screenOffsetToLocal(
        snappedDx,
        snappedDy,
        drag.totalRotation,
        drag.isFlipped,
        drag.localSlotW,
        drag.localSlotH
      );
      const nextX = Math.max(-150, Math.min(150, Math.round(local.offsetX * 10) / 10));
      const nextY = Math.max(-150, Math.min(150, Math.round(local.offsetY * 10) / 10));

      return { nextX, nextY, guideX, guideY, drag };
    };

    const handleMove = (clientX: number, clientY: number) => {
      if (!inlineDragRef.current || !onUpdatePhotoCrop) return;
      const { nextX, nextY, guideX, guideY, drag } = computeSnappedDrag(clientX, clientY);
      setSnapGuides(
        guideX !== undefined || guideY !== undefined
          ? { x: guideX, y: guideY, slotX: drag.cellX, slotY: drag.cellY, slotW: drag.widthPx, slotH: drag.heightPx }
          : null
      );
      onUpdatePhotoCrop(drag.photo.id, {
        ...drag.baseCrop,
        mode: 'custom',
        offsetX: nextX,
        offsetY: nextY
      }, false);
    };

    const handleEnd = (clientX: number, clientY: number) => {
      if (inlineDragRef.current && onUpdatePhotoCrop) {
        const { nextX, nextY, drag } = computeSnappedDrag(clientX, clientY);
        onUpdatePhotoCrop(drag.photo.id, {
          ...drag.baseCrop,
          mode: 'custom',
          offsetX: nextX,
          offsetY: nextY
        }, true);
      }
      inlineDragRef.current = null;
      setSnapGuides(null);
      setIsDraggingInline(false);
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX, e.clientY);
    const onMouseUp = (e: MouseEvent) => handleEnd(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        e.preventDefault();
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      const touch = e.changedTouches[0];
      if (touch) handleEnd(touch.clientX, touch.clientY);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [isDraggingInline, onUpdatePhotoCrop]);

  const lastTouchTapRef = useRef<{ time: number; slotId: string | null }>({ time: 0, slotId: null });
  const pinchInlineRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startScreenDx: number;
    startScreenDy: number;
    localSlotW: number;
    localSlotH: number;
    totalRotation: number;
    isFlipped: boolean;
    photo: PhotoItem;
    baseCrop: PhotoCropSettings;
  } | null>(null);
  const [isPinchingInline, setIsPinchingInline] = useState(false);

  const beginInlinePinch = (t1: React.Touch, t2: React.Touch): boolean => {
    if (!inlineCropSlotId || !onUpdatePhotoCrop) return false;
    const details = getSlotDetailsById(inlineCropSlotId);
    if (!details) return false;

    const startDist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
    const current = details.photo.cropSettings || {
      mode: (details.photo.cropMode || layoutConfig.cropMode || 'fill') as 'fill' | 'fit',
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };
    const { dx: startScreenDx, dy: startScreenDy } = localOffsetToScreen(
      current.offsetX || 0,
      current.offsetY || 0,
      details.totalRotation,
      details.isFlipped,
      details.localSlotW,
      details.localSlotH
    );

    inlineDragRef.current = null;
    setIsDraggingInline(false);

    pinchInlineRef.current = {
      startDist,
      startScale: current.scale ?? 1,
      startMidX: (t1.clientX + t2.clientX) / 2,
      startMidY: (t1.clientY + t2.clientY) / 2,
      startScreenDx,
      startScreenDy,
      localSlotW: details.localSlotW,
      localSlotH: details.localSlotH,
      totalRotation: details.totalRotation,
      isFlipped: details.isFlipped,
      photo: details.photo,
      baseCrop: current
    };
    setIsPinchingInline(true);
    return true;
  };

  useEffect(() => {
    if (!isPinchingInline) return;

    const computePinchCrop = (t1: Touch, t2: Touch): PhotoCropSettings | null => {
      const p = pinchInlineRef.current;
      if (!p) return null;
      const currDist = Math.max(8, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const nextScale = Math.max(0.3, Math.min(4.0, Math.round(p.startScale * (currDist / p.startDist) * 100) / 100));
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const screenDx = p.startScreenDx + (midX - p.startMidX);
      const screenDy = p.startScreenDy + (midY - p.startMidY);
      const local = screenOffsetToLocal(screenDx, screenDy, p.totalRotation, p.isFlipped, p.localSlotW, p.localSlotH);
      const nextX = Math.max(-150, Math.min(150, local.offsetX));
      const nextY = Math.max(-150, Math.min(150, local.offsetY));
      return {
        ...p.baseCrop,
        mode: 'custom',
        scale: nextScale,
        offsetX: Math.round(nextX * 10) / 10,
        offsetY: Math.round(nextY * 10) / 10
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 && onUpdatePhotoCrop) {
        e.preventDefault();
        const crop = computePinchCrop(e.touches[0], e.touches[1]);
        const p = pinchInlineRef.current;
        if (crop && p) {
          onUpdatePhotoCrop(p.photo.id, crop, false);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        const p = pinchInlineRef.current;
        if (p && onUpdatePhotoCrop) {
          const lastCrop = p.photo.cropSettings || p.baseCrop;
          onUpdatePhotoCrop(p.photo.id, lastCrop, true);
        }
        pinchInlineRef.current = null;
        setIsPinchingInline(false);
      }
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [isPinchingInline, onUpdatePhotoCrop]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDraggingInline) return;
    onSelectPage(pageIndex);
    const slotId = getSlotAtPoint(e.clientX, e.clientY);
    onSelectSlot(slotId);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    onSelectPage(pageIndex);
    const slotId = getSlotAtPoint(e.clientX, e.clientY);
    if (slotId) {
      onSelectSlot(slotId);
      onDoubleClickSlot?.(slotId);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const slotId = getSlotAtPoint(e.clientX, e.clientY);
    if (slotId !== hoveredSlotId) {
      onHoverSlot(slotId);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const slotId = getSlotAtPoint(e.clientX, e.clientY);
    onDragOverSlot(slotId);
  };

  const handleDrop = (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const photoId = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('application/photodesk-photo');
    const slotId = getSlotAtPoint(e.clientX, e.clientY);
    onDragOverSlot(null);

    if (slotId && photoId) {
      onSelectPage(pageIndex);
      onDropPhoto(slotId, photoId);
    }
  };

  return (
    <div 
      id={'sheet-page-' + pageIndex}
      className="flex flex-col items-start shrink-0 select-none transition-all"
    >
      {/* Top Page Badge (with actual placed count) + Clear / Delete Page Buttons */}
      <div className="mb-2 flex items-center gap-1.5">
        {(() => {
          const totalSlotsOnPage = page.placedPhotos.length;
          const placedOnPage = page.placedPhotos.filter(
            s => !!s.photoId || (s.subPhotos && s.subPhotos.some(Boolean))
          ).length;
          return (
            <button
              type="button"
              onClick={() => onSelectPage(pageIndex)}
              className={'px-3 py-1 rounded-full text-xs font-bold transition shadow-xs flex items-center gap-1.5 ' + (
                isActive 
                  ? 'bg-stone-900 text-white' 
                  : 'bg-white/95 text-stone-700 border border-stone-200 hover:bg-stone-100'
              )}
            >
              <span>Tờ {pageIndex + 1}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                placedOnPage === totalSlotsOnPage && totalSlotsOnPage > 0
                  ? (isActive ? 'bg-emerald-500/25 text-emerald-300' : 'bg-emerald-50 text-emerald-700')
                  : placedOnPage > 0
                  ? (isActive ? 'bg-amber-500/25 text-amber-300' : 'bg-amber-50 text-amber-700')
                  : (isActive ? 'bg-white/15 text-stone-300' : 'bg-stone-100 text-stone-500')
              }`}>
                {placedOnPage}/{totalSlotsOnPage}
              </span>
            </button>
          );
        })()}
        {onClearPagePhotos && page.placedPhotos.some(s => !!s.photoId || (s.subPhotos && s.subPhotos.some(Boolean))) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearPagePhotos(pageIndex);
            }}
            className="px-2 py-1 rounded-full text-[11px] font-semibold bg-white/95 text-stone-600 hover:text-amber-700 hover:bg-amber-50 border border-stone-200 hover:border-amber-200 transition shadow-xs flex items-center gap-1"
            title={`Gỡ toàn bộ ảnh trên Tờ ${pageIndex + 1}`}
          >
            <Eraser className="w-3 h-3" />
            <span>Gỡ cả trang</span>
          </button>
        )}
        {totalPages > 1 && onDeletePage && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeletePage(pageIndex);
            }}
            className="px-2 py-1 rounded-full text-[11px] font-semibold bg-white/95 text-stone-500 hover:text-red-600 hover:bg-red-50 border border-stone-200 hover:border-red-200 transition shadow-xs flex items-center gap-1"
            title={`Xóa Tờ ${pageIndex + 1}`}
          >
            <Trash2 className="w-3 h-3" />
            <span>Xóa tờ</span>
          </button>
        )}
      </div>

      {/* Sheet White Paper Container */}
      <div 
        className={'relative shadow-sheet-lg rounded-xs transition-all duration-100 flex items-center justify-center bg-white border ' + (
          isActive ? 'border-stone-400 ring-2 ring-stone-800/10' : 'border-stone-300'
        )}
      >
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onMouseDown={(e) => {
            if (e.button === 0 && beginInlineDrag(e.clientX, e.clientY)) {
              e.stopPropagation();
            }
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 2 && beginInlinePinch(e.touches[0], e.touches[1])) {
              e.stopPropagation();
              return;
            }
            if (e.touches.length === 1 && beginInlineDrag(e.touches[0].clientX, e.touches[0].clientY)) {
              e.stopPropagation();
            }
          }}
          onTouchEnd={(e) => {
            if (isDraggingInline || isPinchingInline) return;
            if (e.changedTouches && e.changedTouches.length > 0) {
              const touch = e.changedTouches[0];
              onSelectPage(pageIndex);
              const slotId = getSlotAtPoint(touch.clientX, touch.clientY);
              onSelectSlot(slotId);

              // Reliable touch double-tap detection (< 320ms on the same slot)
              const now = Date.now();
              if (
                slotId &&
                lastTouchTapRef.current.slotId === slotId &&
                now - lastTouchTapRef.current.time < 320
              ) {
                onDoubleClickSlot?.(slotId);
                lastTouchTapRef.current = { time: 0, slotId: null };
              } else {
                lastTouchTapRef.current = { time: now, slotId };
              }
            }
          }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => onHoverSlot(null)}
          onDragOver={handleDragOver}
          onDragLeave={() => onDragOverSlot(null)}
          onDrop={handleDrop}
          className={`${inlineCropSlotId ? 'cursor-move touch-none' : 'cursor-pointer touch-manipulation'}`}
        />

        {/* Magnetic Snap Guides when dragging or resizing to fit/fill frame */}
        {snapGuides && (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {snapGuides.x !== undefined && (
              <div
                className="absolute bg-sky-500 shadow-[0_0_4px_rgba(14,165,233,0.7)]"
                style={{
                  left: `${snapGuides.x}px`,
                  top: `${snapGuides.slotY}px`,
                  width: '1.5px',
                  height: `${snapGuides.slotH}px`
                }}
              />
            )}
            {snapGuides.y !== undefined && (
              <div
                className="absolute bg-sky-500 shadow-[0_0_4px_rgba(14,165,233,0.7)]"
                style={{
                  left: `${snapGuides.slotX}px`,
                  top: `${snapGuides.y}px`,
                  width: `${snapGuides.slotW}px`,
                  height: '1.5px'
                }}
              />
            )}
          </div>
        )}

        {/* Canva-style 4-corner resize handles hugging exact photo bounds */}
        {inlineImageBox && (
          <div
            className={`pointer-events-none absolute box-border border-[1.5px] border-dashed z-10 transition-colors ${
              snapGuides?.scaleSnapped ? 'border-sky-500' : 'border-orange-500/95'
            }`}
            style={{
              left: `${inlineImageBox.boxLeft}px`,
              top: `${inlineImageBox.boxTop}px`,
              width: `${inlineImageBox.boxWidth}px`,
              height: `${inlineImageBox.boxHeight}px`,
            }}
          >
            {[
              { pos: '-top-[18px] -left-[18px]', cursor: 'cursor-nwse-resize' },
              { pos: '-top-[18px] -right-[18px]', cursor: 'cursor-nesw-resize' },
              { pos: '-bottom-[18px] -left-[18px]', cursor: 'cursor-nesw-resize' },
              { pos: '-bottom-[18px] -right-[18px]', cursor: 'cursor-nwse-resize' },
            ].map((corner, idx) => (
              <div
                key={idx}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  beginCornerResize(e.clientX, e.clientY);
                }}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    e.stopPropagation();
                    beginCornerResize(e.touches[0].clientX, e.touches[0].clientY);
                  }
                }}
                className={`pointer-events-auto absolute ${corner.pos} w-9 h-9 flex items-center justify-center touch-none group ${corner.cursor}`}
                title="Kéo góc để phóng to / thu nhỏ ảnh"
              >
                <span className="w-4 h-4 rounded-full bg-white border-[2.5px] border-orange-500 shadow-md group-hover:scale-125 group-active:scale-125 transition-transform" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const InteractiveCanvas = forwardRef<InteractiveCanvasHandle, InteractiveCanvasProps>(({
  pages,
  currentPageIndex,
  onSelectPageIndex,
  paperConfig,
  layoutConfig,
  photosMap,
  selectedSlotId,
  onSelectSlot,
  onDropPhotoOnSlot,
  onRotatePhotoInSlot,
  onFlipPhotoInSlot,
  onToggleCropPhotoInSlot,
  onAdjustCropInSlot,
  onUpdatePhotoCrop,
  onAdjustFilterInSlot,
  onRemovePhotoFromSlot,
  onFillPageWithPhoto,
  onClearPagePhotos,
  onDeletePage,
  onDeleteEmptyPages,
  scale: externalScale,
  onChangeScale,
  showAllPagesView: externalShowAllPagesView,
  onCloseAllPagesView,
  onOpenMobilePhotos,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const [internalScale, setInternalScale] = useState<number>(2.0);
  const scale = externalScale !== undefined ? externalScale : internalScale;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const setScale = useCallback((valOrFn: number | ((prev: number) => number)) => {
    const nextVal = typeof valOrFn === 'function' ? valOrFn(scaleRef.current) : valOrFn;
    if (onChangeScale) {
      onChangeScale(nextVal);
    } else {
      setInternalScale(nextVal);
    }
  }, [onChangeScale]);

  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);
  const [inlineCropSlotId, setInlineCropSlotId] = useState<string | null>(null);
  const inlineCropSlotIdRef = useRef<string | null>(null);

  useEffect(() => {
    inlineCropSlotIdRef.current = inlineCropSlotId;
  }, [inlineCropSlotId]);

  useEffect(() => {
    if (inlineCropSlotId && selectedSlotId !== inlineCropSlotId) {
      setInlineCropSlotId(null);
    }
  }, [selectedSlotId, inlineCropSlotId]);

  useEffect(() => {
    if (!inlineCropSlotId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setInlineCropSlotId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inlineCropSlotId]);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  // Ref to always read latest isSpacePressed in event handlers (avoids stale closure)
  const isSpacePressedRef = useRef(false);

  // showAllPagesView is controlled externally via prop
  const showAllPagesView = externalShowAllPagesView ?? false;
  const currentPage = pages[currentPageIndex] || pages[0];

  const scrollToPage = useCallback((idx: number) => {
    onSelectPageIndex(idx);
    const el = document.getElementById('sheet-page-' + idx);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  }, [onSelectPageIndex]);

  const fitToScreen = useCallback(() => {
    if (!containerRef.current || !currentPage) return;
    const { clientWidth, clientHeight } = containerRef.current;
    const isMobile = clientWidth < 768;
    const padding = isMobile ? 24 : 80;
    const availW = Math.max(100, clientWidth - padding);
    const availH = Math.max(100, clientHeight - padding);

    // If 2 or more pages on desktop, fit so at least 1-2 pages can be seen comfortably
    const scaleW = availW / (currentPage.paperWidth * (!isMobile && pages.length > 1 ? 1.6 : 1.0));
    const scaleH = availH / currentPage.paperHeight;
    const idealScale = Math.min(scaleW, scaleH);
    setScale(Math.max(0.6, Math.min(4.0, Math.round(idealScale * 10) / 10)));
  }, [currentPage, pages.length, setScale]);

  // Auto fit on mobile mount (or when paper dimensions change, never overriding manual user zoom)
  const lastAutoFitPaperKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 768 || !currentPage) return;
    const key = `${currentPage.paperWidth}x${currentPage.paperHeight}`;
    if (lastAutoFitPaperKeyRef.current !== key) {
      lastAutoFitPaperKeyRef.current = key;
      fitToScreen();
    }
  }, [currentPage?.paperWidth, currentPage?.paperHeight, fitToScreen]);

  // Expose fitToScreen and scrollToPage to parent via ref
  useImperativeHandle(ref, () => ({
    fitToScreen,
    scrollToPage,
  }), [fitToScreen, scrollToPage]);

  // Mouse wheel zoom listener (smooth zoom in/out with mouse wheel, Shift+wheel for horizontal scroll)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // Shift + Wheel = cuộn ngang
      if (e.shiftKey) {
        if (viewportRef.current) {
          viewportRef.current.scrollLeft += e.deltaY;
        }
        return;
      }

      // Lăn chuột = phóng to / thu nhỏ bàn làm việc
      e.preventDefault();
      const zoomDelta = e.deltaY > 0 ? -0.15 : 0.15;
      setScale(prev => Math.max(0.6, Math.min(6.0, Math.round((prev + zoomDelta) * 10) / 10)));
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [setScale]);

  // Spacebar tracking for panning
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        isSpacePressedRef.current = true;
        setIsSpacePressed(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
        setIsSpacePressed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Mouse drag & pan canvas — uses ref (not state) for isSpacePressed to avoid stale closure
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    // Track if we actually panned (moved enough to be a drag, not a click)
    const isPanningRef = { current: false };
    // Track actual scroll change to decide if click should be suppressed
    let scrollChangedSignificantly = false;

    const onMouseDown = (e: MouseEvent) => {
      const isMiddle = e.button === 1;
      const isLeft = e.button === 0;
      const target = e.target as HTMLElement;
      // Only block for interactive UI controls, or left-click pan while inline image crop/resize is active
      const isBlockedControl = !!target.closest('button') || !!target.closest('select') || !!target.closest('input');
      const isInlineCropBlockingLeftPan = isLeft && !!inlineCropSlotIdRef.current && !isSpacePressedRef.current;

      if ((isMiddle || (isLeft && !isInlineCropBlockingLeftPan)) && !isBlockedControl) {
        isPanningRef.current = false;
        scrollChangedSignificantly = false;
        panStartRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: el.scrollLeft,
          scrollTop: el.scrollTop
        };
        if (isMiddle) e.preventDefault();
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!panStartRef.current) return;
      const dx = e.clientX - panStartRef.current.startX;
      const dy = e.clientY - panStartRef.current.startY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Only start panning after moving >12px (less jittery, distinguishes click vs intentional drag)
      if (dist > 12) {
        if (!isPanningRef.current) {
          isPanningRef.current = true;
          setIsPanning(true);
        }
        const prevLeft = el.scrollLeft;
        const prevTop = el.scrollTop;
        el.scrollLeft = panStartRef.current.scrollLeft - dx;
        el.scrollTop = panStartRef.current.scrollTop - dy;
        // Only mark as "real pan" if scroll position actually changed (content is scrollable)
        if (Math.abs(el.scrollLeft - prevLeft) > 1 || Math.abs(el.scrollTop - prevTop) > 1) {
          scrollChangedSignificantly = true;
        }
      }
    };

    const onMouseUp = () => {
      // Only suppress the next click if we ACTUALLY scrolled the viewport (not just moved mouse on fixed content)
      if (isPanningRef.current && scrollChangedSignificantly) {
        const suppressClick = (ce: MouseEvent) => {
          ce.stopPropagation();
          ce.preventDefault();
          window.removeEventListener('click', suppressClick, true);
        };
        window.addEventListener('click', suppressClick, true);
      }
      isPanningRef.current = false;
      scrollChangedSignificantly = false;
      setIsPanning(false);
      panStartRef.current = null;
    };

    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []); // no dependencies — reads live values via refs

  // Mobile 2-finger pinch-to-zoom for the sheet viewport (when not inline-cropping a photo)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let isPinchingSheet = false;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && !inlineCropSlotIdRef.current) {
        pinchStartDist = Math.max(12, getTouchDist(e.touches[0], e.touches[1]));
        pinchStartScale = scaleRef.current;
        isPinchingSheet = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPinchingSheet || e.touches.length !== 2) return;
      if (inlineCropSlotIdRef.current) {
        isPinchingSheet = false;
        return;
      }
      e.preventDefault();
      const dist = Math.max(12, getTouchDist(e.touches[0], e.touches[1]));
      const nextScale = Math.max(
        0.5,
        Math.min(6.0, Math.round(pinchStartScale * (dist / pinchStartDist) * 100) / 100)
      );
      setScale(nextScale);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        isPinchingSheet = false;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [setScale]);

  // Find currently selected slot in any page (supports sub-slot identifiers: e.g. slot-p0-r0-c0__sub__1)
  let selectedSlot: { slot: PlacedPhoto; pageIdx: number } | null = null;
  const isSubSlot = selectedSlotId ? selectedSlotId.includes('__sub__') : false;
  const baseSlotId = isSubSlot ? selectedSlotId!.split('__sub__')[0] : selectedSlotId;
  const subSlotIndex = isSubSlot ? parseInt(selectedSlotId!.split('__sub__')[1], 10) : null;

  if (baseSlotId) {
    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const found = pages[pIdx].placedPhotos.find(s => s.slotId === baseSlotId);
      if (found) {
        selectedSlot = { slot: found, pageIdx: pIdx };
        break;
      }
    }
  }

  const targetPhotoId = (subSlotIndex !== null && selectedSlot?.slot?.subPhotos)
    ? selectedSlot.slot.subPhotos[subSlotIndex]
    : (selectedSlot?.slot?.photoId ?? selectedSlot?.slot?.subPhotos?.[0]);

  const slotPhoto = targetPhotoId ? photosMap.get(targetPhotoId) : null;
  const currentCrop = slotPhoto?.cropSettings?.mode || slotPhoto?.cropMode || layoutConfig.cropMode || 'fill';

  return (
    <div 
      ref={containerRef} 
      className={`flex-1 h-full bg-stone-100/70 relative flex flex-col justify-between overflow-hidden select-none canvas-grid-pattern ${isPanning ? 'cursor-grabbing' : isSpacePressed ? 'cursor-grab' : ''}`}
    >

      {/* Selected Slot Action Bar (Mobile: fixed above Dynamic Capsule; Desktop: docked cleanly above viewport so it never covers sheets) */}
      {selectedSlotId && (() => {
        const rawLabel = selectedSlot?.slot?.presetName || selectedSlot?.slot?.label || 'Khung in';
        const cleanSlotLabel = rawLabel.startsWith('tpl-') ? 'Khung in' : rawLabel;
        return (
        <div className="fixed md:static bottom-[calc(max(env(safe-area-inset-bottom,0px),28px)+66px)] md:bottom-auto md:top-auto left-2 right-2 md:left-auto md:right-auto md:translate-x-0 md:mx-auto md:mt-2 md:mb-1 md:shrink-0 z-20 flex flex-wrap md:flex-nowrap items-center justify-center gap-1.5 md:gap-2 bg-stone-900/95 text-white px-2.5 md:px-4 py-2 md:py-1.5 rounded-2xl shadow-lg md:shadow-md text-xs backdrop-blur-md md:w-max md:max-w-[calc(100%-24px)] border border-white/10 animate-in fade-in duration-150">
          <div className="w-full md:w-auto flex items-center justify-between md:justify-start gap-2 pb-1 md:pb-0 border-b border-white/10 md:border-b-0">
            <span className="shrink-0 whitespace-nowrap text-[11px] md:text-xs truncate max-w-[220px]">
              Ô: <strong className="text-orange-400">
                {subSlotIndex !== null ? `Ảnh #${subSlotIndex + 1}` : cleanSlotLabel}
              </strong>
              {subSlotIndex !== null && rawLabel && !rawLabel.startsWith('tpl-') && (
                <span className="text-stone-400 ml-1">({cleanSlotLabel})</span>
              )}
            </span>
            <button
              onClick={() => onSelectSlot(null)}
              className="md:hidden text-stone-400 hover:text-white px-1.5 py-0.5 rounded-md bg-stone-800/80 text-xs"
              aria-label="Đóng thanh chỉnh ô"
            >
              ✕
            </button>
          </div>
          
          {slotPhoto ? (
            <>
              <div className="hidden md:block h-3.5 w-px bg-stone-700 shrink-0" />
              
              <button
                onClick={() => onRotatePhotoInSlot(selectedSlotId)}
                className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-stone-700 rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                title="Xoay ảnh 90°"
              >
                <RotateCw className="w-3 h-3 shrink-0" />
                <span>Xoay</span>
              </button>

              {onFlipPhotoInSlot && (
                <button
                  onClick={() => onFlipPhotoInSlot(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-stone-700 rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Lật ảnh ngang"
                >
                  <FlipHorizontal className="w-3 h-3 shrink-0" />
                  <span>Lật</span>
                </button>
              )}

              {onUpdatePhotoCrop && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePhotoCrop(slotPhoto.id, { mode: 'fill', scale: 1, offsetX: 0, offsetY: 0 }, true);
                  }}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-sky-600 text-white rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Căn giữa đều và lấp vừa khít khung (hỗ trợ cả khi xoay ảnh)"
                >
                  <Maximize2 className="w-3 h-3 shrink-0 text-sky-400" />
                  <span className="md:hidden">Vừa</span>
                  <span className="hidden md:inline">Vừa khung</span>
                </button>
              )}

              {inlineCropSlotId === selectedSlotId && onUpdatePhotoCrop ? (
                <>
                  <span className="hidden lg:inline-flex items-center gap-1 px-2 py-1 bg-orange-500/20 text-orange-300 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0">
                    <Move className="w-3 h-3 shrink-0" />
                    <span>Kéo ảnh / góc</span>
                  </span>

                  <div className="flex items-center gap-0.5 bg-stone-800 rounded-lg p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = slotPhoto.cropSettings || { mode: 'custom', scale: 1, offsetX: 0, offsetY: 0 };
                        const nextScale = Math.max(0.3, Math.round(((cur.scale ?? 1) - 0.1) * 100) / 100);
                        onUpdatePhotoCrop(slotPhoto.id, { ...cur, mode: 'custom', scale: nextScale }, true);
                      }}
                      className="p-1 hover:bg-stone-700 rounded transition shrink-0"
                      title="Thu nhỏ ảnh"
                    >
                      <ZoomOut className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePhotoCrop(slotPhoto.id, { mode: 'fill', scale: 1, offsetX: 0, offsetY: 0 }, true);
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-bold hover:bg-stone-700 rounded transition min-w-[38px] text-center whitespace-nowrap shrink-0"
                      title="Đặt lại vị trí & kích thước 100%"
                    >
                      {Math.round(((slotPhoto.cropSettings?.scale ?? 1)) * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cur = slotPhoto.cropSettings || { mode: 'custom', scale: 1, offsetX: 0, offsetY: 0 };
                        const nextScale = Math.min(4.0, Math.round(((cur.scale ?? 1) + 0.1) * 100) / 100);
                        onUpdatePhotoCrop(slotPhoto.id, { ...cur, mode: 'custom', scale: nextScale }, true);
                      }}
                      className="p-1 hover:bg-stone-700 rounded transition shrink-0"
                      title="Phóng to ảnh"
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setInlineCropSlotId(null)}
                    className="flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition text-[11px] font-bold whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3 h-3 shrink-0" />
                    <span>Xong</span>
                  </button>
                </>
              ) : onUpdatePhotoCrop ? (
                <button
                  onClick={() => setInlineCropSlotId(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-orange-500 hover:bg-orange-400 text-white rounded-lg transition text-[11px] font-semibold whitespace-nowrap shrink-0"
                  title="Kéo & phóng to thu nhỏ ảnh trực tiếp trên khung"
                >
                  <Crop className="w-3 h-3 shrink-0" />
                  <span className="md:hidden">Căn</span>
                  <span className="hidden md:inline">Căn trong khung</span>
                </button>
              ) : onAdjustCropInSlot ? (
                <button
                  onClick={() => onAdjustCropInSlot(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-brand-600 hover:bg-brand-500 rounded-lg transition text-[11px] font-semibold whitespace-nowrap shrink-0"
                  title="Căn chỉnh kích thước & vị trí ảnh trong khung"
                >
                  <Crop className="w-3 h-3 shrink-0" />
                  <span className="md:hidden">Căn</span>
                  <span className="hidden md:inline">Căn trong khung</span>
                </button>
              ) : onToggleCropPhotoInSlot && (
                <button
                  onClick={() => onToggleCropPhotoInSlot(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-stone-700 rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Đổi Fill / Fit"
                >
                  <Crop className="w-3 h-3 shrink-0" />
                  <span>{currentCrop === 'fill' ? 'Phủ đầy' : 'Giữ trọn'}</span>
                </button>
              )}

              {onAdjustFilterInSlot && (
                <button
                  onClick={() => onAdjustFilterInSlot(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-stone-700 rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Chỉnh màu ảnh"
                >
                  <Sparkles className="w-3 h-3 text-orange-400 shrink-0" />
                  <span className="md:hidden">Màu</span>
                  <span className="hidden md:inline">Chỉnh màu</span>
                </button>
              )}

              {onFillPageWithPhoto && selectedSlot && (
                <button
                  type="button"
                  onClick={() => onFillPageWithPhoto(slotPhoto.id, selectedSlot.pageIdx)}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-emerald-600 text-white rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Nhân bản nhanh ảnh này lấp đầy toàn bộ các ô trên trang"
                >
                  <Copy className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="md:hidden">Full</span>
                  <span className="hidden md:inline">Full trang</span>
                </button>
              )}

              {onRemovePhotoFromSlot && (
                <button
                  onClick={() => onRemovePhotoFromSlot(selectedSlotId)}
                  className="flex items-center gap-1 px-2 py-1 bg-stone-800 hover:bg-red-900/80 text-stone-300 hover:text-red-200 rounded-lg transition text-[11px] whitespace-nowrap shrink-0"
                  title="Gỡ ảnh khỏi ô này"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>Gỡ</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-stone-300 text-[11px] font-medium">Chưa có ảnh</span>
              {onOpenMobilePhotos && (
                <button
                  type="button"
                  onClick={onOpenMobilePhotos}
                  className="flex items-center gap-1 px-2.5 py-1 bg-orange-500 hover:bg-orange-400 text-white font-bold rounded-lg text-[11px] shadow-xs active:scale-95 transition"
                >
                  <Plus className="w-3 h-3 stroke-[3]" />
                  <span>Chọn ảnh</span>
                </button>
              )}
            </div>
          )}

          <button
            onClick={() => onSelectSlot(null)}
            className="hidden md:inline-flex text-stone-400 hover:text-white ml-1 text-xs"
          >
            ✕
          </button>
        </div>
        );
      })()}

      {/* Central Viewport Area: Side-by-side continuous scrolling matching PicDesk screenshot */}
      {/* NOTE: viewport uses overflow-auto WITHOUT justify-center to avoid left-overflow lock (flex justify-center clips left side) */}
      <div ref={viewportRef} className="flex-1 w-full overflow-auto p-3 md:p-10 scroll-smooth">
        {!showAllPagesView ? (
          <div className="flex items-start gap-10 min-w-max mx-auto pb-36 md:pb-16">
            {pages.map((page, pIdx) => (
              <SingleSheetView
                key={pIdx}
                page={page}
                pageIndex={pIdx}
                totalPages={pages.length}
                isActive={currentPageIndex === pIdx}
                scale={scale}
                paperConfig={paperConfig}
                layoutConfig={layoutConfig}
                photosMap={photosMap}
                selectedSlotId={selectedSlotId}
                inlineCropSlotId={inlineCropSlotId}
                hoveredSlotId={hoveredSlotId}
                dragOverSlotId={dragOverSlotId}
                onSelectPage={onSelectPageIndex}
                onSelectSlot={onSelectSlot}
                onDoubleClickSlot={(slotId) => {
                  if (onUpdatePhotoCrop) {
                    setInlineCropSlotId(prev => (prev === slotId ? null : slotId));
                  } else {
                    onAdjustCropInSlot?.(slotId);
                  }
                }}
                onUpdatePhotoCrop={onUpdatePhotoCrop}
                onHoverSlot={setHoveredSlotId}
                onDragOverSlot={setDragOverSlotId}
                onDropPhoto={onDropPhotoOnSlot}
                onClearPagePhotos={onClearPagePhotos}
                onDeletePage={onDeletePage}
              />
            ))}
          </div>
        ) : (
          /* Multi-page Grid View modal */
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6 max-w-5xl overflow-y-auto max-h-[75vh] p-4">
            {pages.map((p, idx) => (
              <div 
                key={idx}
                onClick={() => {
                  scrollToPage(idx);
                  if (onCloseAllPagesView) onCloseAllPagesView();
                }}
                className={'bg-white p-3 rounded-xl border shadow-sm cursor-pointer transition hover:scale-102 ' + (
                  currentPageIndex === idx ? 'border-brand-600 ring-2 ring-brand-500' : 'border-stone-200'
                )}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-stone-700 mb-2">
                  <span>Trang {idx + 1}</span>
                  <span className="text-[10px] text-stone-400">{p.placedPhotos.length} ô</span>
                </div>
                <div 
                  className="bg-stone-50 border border-stone-200 rounded relative overflow-hidden"
                  style={{
                    width: '100%',
                    aspectRatio: '' + p.paperWidth + ' / ' + p.paperHeight
                  }}
                >
                  {p.placedPhotos.map(s => (
                    <div 
                      key={s.slotId}
                      className="absolute border border-stone-300 bg-stone-200 text-[6px] flex items-center justify-center font-bold text-stone-600"
                      style={{
                        left: '' + ((s.x / p.paperWidth) * 100) + '%',
                        top: '' + ((s.y / p.paperHeight) * 100) + '%',
                        width: '' + ((s.width / p.paperWidth) * 100) + '%',
                        height: '' + ((s.height / p.paperHeight) * 100) + '%'
                      }}
                    >
                      {s.photoId ? '✓' : ''}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mobile Sheet Zoom Pill (Top-Right, Mobile Only) */}
      {!showAllPagesView && (
        <div className="flex md:hidden absolute top-2.5 right-2.5 z-30 items-center gap-0.5 bg-white/95 backdrop-blur-xs px-1.5 py-1 rounded-full shadow-md border border-stone-200/90 text-xs">
          <button
            type="button"
            onClick={() => setScale(prev => Math.max(0.5, Math.round((prev - 0.25) * 100) / 100))}
            className="p-1.5 text-stone-600 hover:text-stone-900 active:scale-90 rounded-full transition"
            title="Thu nhỏ trang"
            aria-label="Thu nhỏ trang"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            className="px-1.5 py-0.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100 rounded-full transition min-w-[40px] text-center"
            title="Thu vừa màn hình"
          >
            {Math.round((scale / 2.2) * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setScale(prev => Math.min(6.0, Math.round((prev + 0.25) * 100) / 100))}
            className="p-1.5 text-stone-600 hover:text-stone-900 active:scale-90 rounded-full transition"
            title="Phóng to trang"
            aria-label="Phóng to trang"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Sheet Navigation Pill at bottom center matching PicDesk screenshot (Desktop Only) */}
      <div className="hidden md:flex absolute bottom-4 left-1/2 -translate-x-1/2 z-10 items-center gap-2 bg-white/95 backdrop-blur-xs px-3.5 py-1.5 rounded-full shadow-md border border-stone-200/90 text-xs">
        <div className="flex items-center gap-1">
          <button
            disabled={currentPageIndex === 0}
            onClick={() => scrollToPage(currentPageIndex - 1)}
            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 rounded-full transition"
            title="Trang trước"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          
          {pages.map((_, idx) => (
            <button
              key={idx}
              onClick={() => scrollToPage(idx)}
              className={'w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center transition ' + (
                currentPageIndex === idx
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100'
              )}
            >
              {idx + 1}
            </button>
          ))}

          <button
            disabled={currentPageIndex >= pages.length - 1}
            onClick={() => scrollToPage(currentPageIndex + 1)}
            className="p-1 text-stone-500 hover:text-stone-900 disabled:opacity-30 rounded-full transition"
            title="Trang tiếp"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {onDeleteEmptyPages && pages.length > 1 && (() => {
          const emptyCount = pages.filter(pg =>
            !pg.placedPhotos.some(s => !!s.photoId || (s.subPhotos && s.subPhotos.some(pid => !!pid)))
          ).length;
          const deletableEmpty = Math.min(emptyCount, pages.length - 1);
          if (deletableEmpty <= 0) return null;
          return (
            <>
              <div className="h-3 w-[1px] bg-stone-200 mx-1" />
              <button
                type="button"
                onClick={onDeleteEmptyPages}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold text-red-600 hover:bg-red-50 transition whitespace-nowrap"
                title="Xóa toàn bộ các tờ giấy trống chưa xếp ảnh"
              >
                <Trash2 className="w-3 h-3" />
                <span>Xóa {deletableEmpty} tờ trống</span>
              </button>
            </>
          );
        })()}

        <div className="h-3 w-[1px] bg-stone-200 mx-1" />

        {/* Paper info */}
        <span className="text-[11px] text-stone-500 font-medium">
          {paperConfig.sizeId} {currentPage?.paperWidth}x{currentPage?.paperHeight} mm
        </span>
      </div>

      {/* Floating help button at bottom-right (Desktop Only) */}
      <div className="hidden md:block absolute bottom-4 right-4 z-10">
        <button
          className="w-9 h-9 rounded-full bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center shadow-lg transition active:scale-95"
          title="Trợ giúp"
        >
          <span className="text-xs font-bold">?</span>
        </button>
      </div>
    </div>
  );
});

InteractiveCanvas.displayName = 'InteractiveCanvas';