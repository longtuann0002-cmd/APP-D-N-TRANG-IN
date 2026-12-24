import { SheetLayout, LayoutConfig } from '../../types';

/**
 * Scales all photo slots & border widths inward from the sheet center
 * to counteract printer Borderless expansion (e.g. Epson L8050 enlarges ~103%).
 * The paper dimensions stay unchanged and guillotine cut lines still extend to 0mm edges.
 */
export function scalePageForBorderless(
  page: SheetLayout,
  layoutConfig: LayoutConfig,
  scaleFactor: number
): { page: SheetLayout; layoutConfig: LayoutConfig } {
  if (!Number.isFinite(scaleFactor) || Math.abs(scaleFactor - 1) < 0.0005) {
    return { page, layoutConfig };
  }

  const cx = page.paperWidth / 2;
  const cy = page.paperHeight / 2;

  const scaleVal = (v?: number) => (v !== undefined ? v * scaleFactor : undefined);

  const scaledSlots = page.placedPhotos.map(slot => ({
    ...slot,
    x: cx + (slot.x - cx) * scaleFactor,
    y: cy + (slot.y - cy) * scaleFactor,
    width: slot.width * scaleFactor,
    height: slot.height * scaleFactor,
    borderWidthMm: scaleVal(slot.borderWidthMm),
    borderTopMm: scaleVal(slot.borderTopMm),
    borderLeftMm: scaleVal(slot.borderLeftMm),
    borderRightMm: scaleVal(slot.borderRightMm),
    borderBottomMm: scaleVal(slot.borderBottomMm),
    polaroidBottomMm: scaleVal(slot.polaroidBottomMm),
  }));

  const scaledLayout: LayoutConfig = {
    ...layoutConfig,
    borderWidthMm: layoutConfig.borderWidthMm * scaleFactor,
    borderTopMm: scaleVal(layoutConfig.borderTopMm),
    borderLeftMm: scaleVal(layoutConfig.borderLeftMm),
    borderRightMm: scaleVal(layoutConfig.borderRightMm),
    borderBottomMm: scaleVal(layoutConfig.borderBottomMm),
    polaroidBottomMm: layoutConfig.polaroidBottomMm * scaleFactor,
    gapX: layoutConfig.gapX * scaleFactor,
    gapY: layoutConfig.gapY * scaleFactor,
  };

  return {
    page: {
      ...page,
      placedPhotos: scaledSlots,
    },
    layoutConfig: scaledLayout,
  };
}
