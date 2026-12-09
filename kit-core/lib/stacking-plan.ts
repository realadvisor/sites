/**
 * Pure, deterministic VTS-style Stacking Plan builder for new-build developments.
 *
 * Groups units into wings/buildings and vertical floors (top penthouse down to ground),
 * computes proportional horizontal block weights from actual `living_surface` (`m²`),
 * and strictly suppresses prices on `reserved` and `sold` units.
 */
import type { Unit } from '@realadvisor/sites-sdk/types';

export type StackingUnitStatus = 'available' | 'reserved' | 'sold';

export type StackingUnitItem = {
  id: string;
  unit: Unit;
  wing: string;
  floor: number;
  floorLabel: string;
  title: string;
  rooms: number | null;
  area: number | null;
  status: StackingUnitStatus;
  /** Numeric price strictly for `available` units; ALWAYS null for `reserved` / `sold`. */
  priceValue: number | null;
  /** Relative horizontal block flex weight proportional to m² (bounded 0.7..2.4). */
  areaWeight: number;
};

export type StackingFloorRow = {
  floor: number;
  label: string;
  units: StackingUnitItem[];
  availableCount: number;
  reservedCount: number;
  soldCount: number;
  totalArea: number;
};

export type StackingWingGroup = {
  wing: string;
  floors: StackingFloorRow[];
  totalUnits: number;
  availableCount: number;
  reservedCount: number;
  soldCount: number;
};

export type StackingPlanModel = {
  wings: StackingWingGroup[];
  hasMultipleWings: boolean;
  floorsDesc: Array<{ floor: number; label: string }>;
  counts: { total: number; available: number; reserved: number; sold: number };
};

const WING_HINT_PATTERNS: Array<{ re: RegExp; label: Record<string, string> }> = [
  {
    re: /\b(?:ala\s+nueva|new\s+wing|nouvelle\s+aile|neubau|ala\s+nuova)\b/i,
    label: { es: 'Ala nueva', fr: 'Nouvelle aile', de: 'Neubau', it: 'Ala nuova', en: 'New wing' },
  },
  {
    re: /\b(?:edificio\s+[a-z0-9]+|bâtiment\s+[a-z0-9]+|building\s+[a-z0-9]+|haus\s+[a-z0-9]+|bloc\s+[a-z0-9]+)\b/i,
    label: {},
  },
];

const DEFAULT_PRIMARY_WING: Record<string, string> = {
  es: 'Edificio principal',
  fr: 'Bâtiment principal',
  de: 'Hauptgebäude',
  it: 'Edificio principale',
  en: 'Main building',
};

const SHORT_FLOOR_LABELS: Record<string, (floor: number, raw?: string | null) => string> = {
  es: (f, raw) =>
    raw && /ático|attique/i.test(raw)
      ? 'Ático'
      : f < 0
      ? `Sótano ${-f}`
      : f === 0
      ? 'Planta baja'
      : `Planta ${f}`,
  fr: (f, raw) =>
    raw && /attique/i.test(raw)
      ? 'Attique'
      : f < 0
      ? `Sous-sol ${-f}`
      : f === 0
      ? 'Rez'
      : f === 1
      ? '1er étage'
      : `${f}e étage`,
  de: (f, raw) =>
    raw && /attika|attique/i.test(raw)
      ? 'Attika'
      : f < 0
      ? `${-f}. UG`
      : f === 0
      ? 'EG'
      : `${f}. OG`,
  it: (f, raw) =>
    raw && /attico|attique/i.test(raw)
      ? 'Attico'
      : f < 0
      ? `Piano -${-f}`
      : f === 0
      ? 'Piano terra'
      : `${f}° piano`,
  en: (f, raw) =>
    raw && /penthouse|attique/i.test(raw)
      ? 'Penthouse'
      : f < 0
      ? `Level ${f}`
      : f === 0
      ? 'Ground'
      : `Floor ${f}`,
};

function normalizeLang(locale: string): string {
  const code = (locale || 'en').slice(0, 2).toLowerCase();
  return SHORT_FLOOR_LABELS[code] ? code : 'en';
}

type UnitCompat = Unit & {
  title?: string | null;
  living_area?: number | null;
  building?: string | null;
  wing?: string | null;
};

function unitNameOf(unit: Unit): string {
  const u = unit as UnitCompat;
  return (u.name ?? u.title ?? '').trim();
}

function unitAreaOf(unit: Unit): number | null {
  const u = unit as UnitCompat;
  const raw = typeof u.living_surface === 'number' ? u.living_surface : u.living_area;
  return typeof raw === 'number' && raw > 0 ? raw : null;
}

function inferWingOf(unit: Unit, langCode: string, primaryLabel: string): string {
  const u = unit as UnitCompat;
  const explicit = u.building ?? u.wing;
  if (explicit && explicit.trim()) return explicit.trim();

  const text = `${unitNameOf(unit)} ${unit.floor_label ?? ''}`.trim();
  for (const hint of WING_HINT_PATTERNS) {
    const m = text.match(hint.re);
    if (m) {
      return hint.label[langCode] || hint.label.en || m[0].trim();
    }
  }
  return primaryLabel;
}

function normalizeStatus(raw: string | undefined | null): StackingUnitStatus {
  const s = (raw ?? '').trim().toLowerCase();
  if (s === 'available') return 'available';
  if (s === 'sold') return 'sold';
  // Fail closed: reserved, option, under_offer, or unknown statuses never expose prices.
  return 'reserved';
}

/**
 * Builds a VTS-style proportional stacking plan grouped by wing and stacked vertically
 * from top floor to ground floor. Strictly zeroes out prices on reserved/sold units.
 */
export function buildStackingPlan(
  units: readonly Unit[],
  opts: { locale?: string; primaryWingLabel?: string } = {},
): StackingPlanModel {
  const langCode = normalizeLang(opts.locale ?? 'en');
  const primaryLabel = opts.primaryWingLabel || DEFAULT_PRIMARY_WING[langCode] || 'Main building';
  const floorFmt = SHORT_FLOOR_LABELS[langCode] || SHORT_FLOOR_LABELS.en;

  const areas = units.map(unitAreaOf).filter((v): v is number => v !== null);
  const medianArea = areas.length
    ? [...areas].sort((a, b) => a - b)[Math.floor(areas.length / 2)]
    : 75;

  const items: StackingUnitItem[] = units.map((u) => {
    const status = normalizeStatus(u.status);
    const floor = typeof u.floor === 'number' && Number.isFinite(u.floor) ? u.floor : 0;
    const area = unitAreaOf(u);
    const rawRatio = area ? area / Math.max(25, medianArea) : 1;
    const areaWeight = Math.round(Math.max(0.7, Math.min(2.4, rawRatio)) * 100) / 100;
    // STRICT COMPLIANCE: reserved & sold units NEVER carry a displayable price.
    const priceValue =
      status === 'available' && !u.price_on_request && typeof u.price === 'number' && u.price > 0
        ? u.price
        : null;

    return {
      id: u.id,
      unit: u,
      wing: inferWingOf(u, langCode, primaryLabel),
      floor,
      floorLabel: floorFmt(floor, u.floor_label),
      title: unitNameOf(u) || floorFmt(floor, u.floor_label),
      rooms: typeof u.rooms === 'number' && Number.isFinite(u.rooms) ? u.rooms : null,
      area,
      status,
      priceValue,
      areaWeight,
    };
  });

  const wingOrder: string[] = [];
  const byWing = new Map<string, StackingUnitItem[]>();
  for (const item of items) {
    if (!byWing.has(item.wing)) {
      byWing.set(item.wing, []);
      wingOrder.push(item.wing);
    }
    byWing.get(item.wing)!.push(item);
  }
  wingOrder.sort((a, b) => (a === primaryLabel ? -1 : b === primaryLabel ? 1 : a.localeCompare(b)));

  const allFloorsMap = new Map<number, string>();
  const wings: StackingWingGroup[] = wingOrder.map((wing) => {
    const wingItems = byWing.get(wing) ?? [];
    const byFloor = new Map<number, StackingUnitItem[]>();
    for (const item of wingItems) {
      if (!byFloor.has(item.floor)) byFloor.set(item.floor, []);
      byFloor.get(item.floor)!.push(item);
      if (!allFloorsMap.has(item.floor)) allFloorsMap.set(item.floor, item.floorLabel);
    }

    const floorNums = [...byFloor.keys()].sort((a, b) => b - a);
    const floors: StackingFloorRow[] = floorNums.map((floor) => {
      const rowUnits = [...(byFloor.get(floor) ?? [])].sort(
        (a, b) => (a.area ?? 0) - (b.area ?? 0) || a.title.localeCompare(b.title),
      );
      return {
        floor,
        label: rowUnits[0]?.floorLabel ?? floorFmt(floor),
        units: rowUnits,
        availableCount: rowUnits.filter((x) => x.status === 'available').length,
        reservedCount: rowUnits.filter((x) => x.status === 'reserved').length,
        soldCount: rowUnits.filter((x) => x.status === 'sold').length,
        totalArea: rowUnits.reduce((acc, x) => acc + (x.area ?? 0), 0),
      };
    });

    return {
      wing,
      floors,
      totalUnits: wingItems.length,
      availableCount: wingItems.filter((x) => x.status === 'available').length,
      reservedCount: wingItems.filter((x) => x.status === 'reserved').length,
      soldCount: wingItems.filter((x) => x.status === 'sold').length,
    };
  });

  const floorsDesc = [...allFloorsMap.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([floor, label]) => ({ floor, label }));

  return {
    wings,
    hasMultipleWings: wings.length > 1,
    floorsDesc,
    counts: {
      total: items.length,
      available: items.filter((x) => x.status === 'available').length,
      reserved: items.filter((x) => x.status === 'reserved').length,
      sold: items.filter((x) => x.status === 'sold').length,
    },
  };
}
