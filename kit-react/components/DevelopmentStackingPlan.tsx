/**
 * VTS-style interactive proportional unit selector for new-build developments
 * (both on agency `/developments/:slug` pages and single-development microsites).
 *
 * - Renders full SSR HTML on first paint (works even with JS off).
 * - Browser behaviour (`@realadvisor/sites-kit-core/client/stacking-plan`) loads
 *   automatically via `kit()` ONLY on pages that include this component.
 * - Strictly suppresses prices on `reserved` and `sold` units.
 * - Styled with the kit's theme tokens (`--text`, `--paper`/`--bg`, `--line`,
 *   `--muted`, `--accent`, `--control-radius`) so it blends seamlessly into any
 *   agency site palette.
 */
import type { Development, Unit } from '@realadvisor/sites-sdk/types';
import { formatSurface } from '@realadvisor/sites-kit-core/format';
import {
  formatFloor,
  formatRooms,
  sortUnits,
  unitEnquiryUrl,
  unitLabel,
  unitListingUrl,
  unitPrice,
  unitStatusLabel,
} from '@realadvisor/sites-kit-core/developments';
import { buildStackingPlan } from '@realadvisor/sites-kit-core/stacking-plan';
import { featureLabel, lang, t, type Lang } from '@realadvisor/sites-kit-core/i18n';
import { usePageLocale } from './Document';

export type DevelopmentStackingPlanProps = {
  development: Pick<Development, 'id' | 'slug' | 'title'>;
  units: readonly Unit[];
  /** Preselected unit id (typically from `?lot=`). Defaults to first available unit. */
  selectedUnit?: string | null;
  /** Anchor of the page's <EnquiryForm /> (default: "contact"). */
  contactAnchor?: string;
  locale?: string;
  className?: string;
};

const LABELS: Record<Lang, { all: string; plan: string; table: string; selectedUnit: string; floorArea: string; viewAllBuildings: string }> = {
  fr: { all: 'Tous', plan: 'Plan', table: 'Tableau', selectedUnit: 'Lot sélectionné', floorArea: 'Surface', viewAllBuildings: 'Tous les bâtiments' },
  de: { all: 'Alle', plan: 'Plan', table: 'Tabelle', selectedUnit: 'Ausgewählte Wohnung', floorArea: 'Fläche', viewAllBuildings: 'Alle Gebäude' },
  it: { all: 'Tutti', plan: 'Piano', table: 'Tabella', selectedUnit: 'Unità selezionata', floorArea: 'Superficie', viewAllBuildings: 'Tutti gli edifici' },
  es: { all: 'Todos', plan: 'Plano', table: 'Tabla', selectedUnit: 'Vivienda seleccionada', floorArea: 'Superficie', viewAllBuildings: 'Todos los edificios' },
  en: { all: 'All', plan: 'Stacking plan', table: 'Table', selectedUnit: 'Selected unit', floorArea: 'Area', viewAllBuildings: 'All buildings' },
};

/** Compact, non-redundant label & subtitle for a tile inside a floor row. */
function tileCopy(title: string, floorLabel: string, roomsText: string, areaText: string): { heading: string; sub: string } {
  const escFloor = floorLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Strip redundant trailing "· <floor>" (e.g. "4,5 pièces · 3e étage" or "· Rez-de-jardin") inside a floor row
  let heading = title
    .replace(new RegExp(`\\s*[·–—-]\\s*${escFloor}(?:-[\\p{L}-]+)?$`, 'iu'), '')
    .trim();
  if (!heading) heading = roomsText || title;
  // Avoid repeating rooms on line 2 when line 1 is already the room count (e.g. "4,5 pièces" vs "4.5 pièces")
  const norm = (s: string) => s.toLowerCase().replace(/,/g, '.').replace(/\s+/g, ' ').trim();
  const headingHasRooms = Boolean(roomsText) && norm(heading).includes(norm(roomsText));
  const sub = headingHasRooms ? areaText : [roomsText, areaText].filter(Boolean).join(' · ');
  return { heading, sub };
}

export function DevelopmentStackingPlan({
  development,
  units,
  selectedUnit,
  contactAnchor = 'contact',
  locale: localeProp,
  className,
}: DevelopmentStackingPlanProps) {
  const pathLocale = usePageLocale();
  const locale = localeProp ?? pathLocale;
  const l = lang(locale);
  const ui = LABELS[l] ?? LABELS.en;

  if (!units || units.length === 0) return null;

  const model = buildStackingPlan(units, { locale });
  const allItems = model.wings.flatMap((w) => w.floors.flatMap((f) => f.units));
  const initial =
    allItems.find((x) => x.id === selectedUnit) ??
    allItems.find((x) => x.status === 'available') ??
    allItems[0];

  const sortedTableUnits = sortUnits([...units]);

  const dossierPayload = allItems.map((item) => {
    const u = item.unit;
    const rooms = formatRooms(u.rooms, l);
    const area = u.living_surface ? formatSurface(u.living_surface) : '';
    const title = item.title || rooms || t('unit', {}, l);
    const price = item.status === 'available' ? unitPrice(u, l) : null;
    const features = (u.features ?? []).map((f) => featureLabel(f));
    const listingUrl = unitListingUrl(u);
    const enquiryUrl = unitEnquiryUrl(development, u, contactAnchor);
    const enquiryMessage = t('unitInterested', { unit: unitLabel(u, l), title: development.title }, l);
    return {
      id: item.id,
      title,
      wing: model.hasMultipleWings ? item.wing : '',
      floorLabel: item.floorLabel,
      rooms,
      area,
      status: item.status,
      statusLabel: unitStatusLabel(u, l),
      price,
      features,
      listingUrl,
      enquiryUrl,
      enquiryMessage,
    };
  });

  const initialDossier = dossierPayload.find((d) => d.id === initial?.id) ?? dossierPayload[0];

  return (
    <div
      className={['ra-sp', className].filter(Boolean).join(' ')}
      data-ra-stacking=""
      data-selected={initialDossier?.id ?? ''}
      data-units={JSON.stringify(dossierPayload)}
    >
      {/* Top toolbar: status filter counts + Plan / Table toggle */}
      <div className="ra-sp-bar">
        <div className="ra-sp-filters" role="group" aria-label={t('status', {}, l)}>
          <button type="button" className="ra-sp-filter is-active" data-sp-status="all" aria-pressed="true">
            {ui.all} <span className="ra-sp-count">{model.counts.total}</span>
          </button>
          <button type="button" className="ra-sp-filter" data-sp-status="available" aria-pressed="false">
            <span className="ra-sp-dot" data-status="available" aria-hidden="true" />
            {t('available', {}, l)} <span className="ra-sp-count">{model.counts.available}</span>
          </button>
          {model.counts.reserved > 0 && (
            <button type="button" className="ra-sp-filter" data-sp-status="reserved" aria-pressed="false">
              <span className="ra-sp-dot" data-status="reserved" aria-hidden="true" />
              {t('reserved', {}, l)} <span className="ra-sp-count">{model.counts.reserved}</span>
            </button>
          )}
          {model.counts.sold > 0 && (
            <button type="button" className="ra-sp-filter" data-sp-status="sold" aria-pressed="false">
              <span className="ra-sp-dot" data-status="sold" aria-hidden="true" />
              {t('sold', {}, l)} <span className="ra-sp-count">{model.counts.sold}</span>
            </button>
          )}
        </div>

        <div className="ra-sp-views" role="group">
          <button type="button" className="ra-sp-view is-active" data-sp-view="plan" aria-pressed="true">
            {ui.plan}
          </button>
          <button type="button" className="ra-sp-view" data-sp-view="table" aria-pressed="false">
            {ui.table}
          </button>
        </div>
      </div>

      {/* Multi-wing selector when development has multiple buildings */}
      {model.hasMultipleWings && (
        <div className="ra-sp-wings" role="tablist">
          <button type="button" role="tab" className="ra-sp-wing-tab is-active" data-sp-wing-btn="all" aria-selected="true">
            {ui.viewAllBuildings}
          </button>
          {model.wings.map((w) => (
            <button key={w.wing} type="button" role="tab" className="ra-sp-wing-tab" data-sp-wing-btn={w.wing} aria-selected="false">
              {w.wing} <span className="ra-sp-count">{w.availableCount}/{w.totalUnits}</span>
            </button>
          ))}
        </div>
      )}

      {/* VIEW 1: VTS-STYLE PROPORTIONAL STACKING PLAN + UNIT DOSSIER */}
      <div className="ra-sp-plan-wrap" data-sp-panel="plan">
        <div className="ra-sp-matrix">
          {model.wings.map((wing) => (
            <div key={wing.wing} className="ra-sp-wing" data-sp-wing={wing.wing}>
              {model.hasMultipleWings && (
                <div className="ra-sp-wing-head">
                  <strong>{wing.wing}</strong>
                  <span>{wing.availableCount} / {wing.totalUnits} {t('available', {}, l).toLowerCase()}</span>
                </div>
              )}
              <div className="ra-sp-floors">
                {wing.floors.map((floorRow) => (
                  <div key={`${wing.wing}-${floorRow.floor}`} className="ra-sp-floor-row">
                    <div className="ra-sp-floor-label">
                      <strong>{floorRow.label}</strong>
                      {floorRow.totalArea > 0 && <small>{Math.round(floorRow.totalArea)} m²</small>}
                    </div>
                    <div className="ra-sp-floor-units">
                      {floorRow.units.map((item) => {
                        const selected = item.id === initialDossier?.id;
                        const roomsText = formatRooms(item.rooms, l);
                        const areaText = item.area ? formatSurface(item.area) : '';
                        const priceText = item.status === 'available' ? unitPrice(item.unit, l) : null;
                        const { heading, sub } = tileCopy(item.title, floorRow.label, roomsText, areaText);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={['ra-sp-unit', selected ? 'is-selected' : ''].filter(Boolean).join(' ')}
                            data-sp-unit={item.id}
                            data-status={item.status}
                            aria-pressed={selected}
                            style={{ flexGrow: item.areaWeight }}
                          >
                            <span className="ra-sp-u-top">
                              <span className="ra-sp-u-name">{heading}</span>
                              <span className="ra-sp-u-dot" data-status={item.status} aria-hidden="true" />
                            </span>
                            {sub && <span className="ra-sp-u-meta">{sub}</span>}
                            <span className="ra-sp-u-foot">
                              {priceText ? (
                                <strong className="ra-sp-u-price">{priceText}</strong>
                              ) : (
                                <span className="ra-sp-u-state">{unitStatusLabel(item.unit, l)}</span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Live Unit Dossier Panel */}
        {initialDossier && (
          <aside className="ra-sp-dossier" aria-live="polite">
            <div className="ra-sp-d-head">
              <div>
                <p className="ra-sp-d-kicker">{ui.selectedUnit}</p>
                <h3 className="ra-sp-d-title" data-sp-d-title="">{initialDossier.title}</h3>
                <p className="ra-sp-d-sub" data-sp-d-sub="">
                  {[initialDossier.floorLabel, initialDossier.wing].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className="ra-sp-d-badge" data-sp-d-status="" data-status={initialDossier.status}>
                {initialDossier.statusLabel}
              </span>
            </div>

            <p className="ra-sp-d-price" data-sp-d-price="" hidden={!initialDossier.price}>
              {initialDossier.price ?? ''}
            </p>

            <p className="ra-sp-d-facts" data-sp-d-facts="">
              {[initialDossier.rooms, initialDossier.area, initialDossier.floorLabel].filter(Boolean).join(' · ')}
            </p>

            <div className="ra-sp-d-features" data-sp-d-features="" hidden={initialDossier.features.length === 0}>
              {initialDossier.features.map((f) => (
                <span key={f} className="ra-sp-chip">{f}</span>
              ))}
            </div>

            <div className="ra-sp-d-actions">
              <a
                className="ra-sp-btn-primary"
                data-sp-d-enquire=""
                data-unit-id={initialDossier.id}
                data-unit-msg={initialDossier.enquiryMessage}
                href={initialDossier.enquiryUrl}
                rel="nofollow"
                hidden={initialDossier.status === 'sold'}
              >
                {t('askUnit', {}, l)}
              </a>
              <a
                className="ra-sp-btn-secondary"
                data-sp-d-listing=""
                href={initialDossier.listingUrl ?? '#'}
                hidden={!(initialDossier.listingUrl && initialDossier.status === 'available')}
              >
                {t('seeListing', {}, l)}
              </a>
            </div>
          </aside>
        )}
      </div>

      {/* VIEW 2: FULL ACCESSIBLE INVENTORY TABLE */}
      <div className="ra-sp-table-wrap" data-sp-panel="table" hidden>
        <table className="ra-sp-table">
          <thead>
            <tr>
              <th>{t('unit', {}, l)}</th>
              <th>{t('floor', {}, l)}</th>
              <th>{t('livingArea', {}, l)}</th>
              <th>{t('price', {}, l)}</th>
              <th>{t('status', {}, l)}</th>
            </tr>
          </thead>
          <tbody>
            {sortedTableUnits.map((u) => {
              const href = unitListingUrl(u);
              const enquiryHref = unitEnquiryUrl(development, u, contactAnchor);
              const enquiryMsg = t('unitInterested', { unit: unitLabel(u, l), title: development.title }, l);
              const labelText = u.name?.trim() || formatRooms(u.rooms, l) || t('unit', {}, l);
              return (
                <tr key={u.id} data-status={u.status}>
                  <td>
                    {href ? <a href={href}>{labelText}</a> : <strong>{labelText}</strong>}
                    {u.rooms != null && u.name?.trim() ? <small>{` · ${formatRooms(u.rooms, l)}`}</small> : null}
                    {u.features?.length ? <small>{` · ${u.features.map((f) => featureLabel(f)).join(', ')}`}</small> : null}
                  </td>
                  <td>{formatFloor(u, l)}</td>
                  <td className="ra-sp-num">{formatSurface(u.living_surface)}</td>
                  <td className="ra-sp-num">{u.status === 'available' ? unitPrice(u, l) : '–'}</td>
                  <td>
                    <span className="ra-sp-t-status" data-status={u.status}>{unitStatusLabel(u, l)}</span>
                    {href && u.status === 'available' ? <> · <a href={href}>{t('seeListing', {}, l)}</a></> : null}
                    {u.status !== 'sold' ? (
                      <>
                        {' · '}
                        <a
                          href={enquiryHref}
                          rel="nofollow"
                          data-sp-table-enquire=""
                          data-unit-id={u.id}
                          data-unit-msg={enquiryMsg}
                        >
                          {t('askUnit', {}, l)}
                        </a>
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default DevelopmentStackingPlan;
