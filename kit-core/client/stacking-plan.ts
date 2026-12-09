/**
 * Progressive-enhancement browser behaviour for <DevelopmentStackingPlan />
 * ([data-ra-stacking]). Zero external dependencies, CSP-nonce safe.
 *
 * - Switches Plan <-> Table view
 * - Filters unit blocks by status (all / available / reserved / sold)
 * - Switches wing tabs when a development has multiple buildings
 * - Selecting any unit block updates the live Unit Dossier panel
 * - Clicking "Enquire" preselects that unit in the page's <EnquiryForm />
 *   (select[name="lotId"]) and scrolls smoothly to #contact without reload.
 */
type DossierUnit = {
  id: string;
  title: string;
  wing: string;
  floorLabel: string;
  rooms: string;
  area: string;
  status: 'available' | 'reserved' | 'sold';
  statusLabel: string;
  price: string | null;
  features: string[];
  listingUrl: string | null;
  enquiryUrl: string;
  enquiryMessage: string;
};

export function initStackingPlan(root: HTMLElement) {
  if (root.dataset.spBound === '1') return;
  root.dataset.spBound = '1';

  let unitsMap = new Map<string, DossierUnit>();
  try {
    const raw = JSON.parse(root.dataset.units || '[]') as DossierUnit[];
    unitsMap = new Map(raw.map((u) => [u.id, u]));
  } catch {
    return;
  }

  const viewBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-sp-view]')];
  const viewPanels = [...root.querySelectorAll<HTMLElement>('[data-sp-panel]')];
  const statusBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-sp-status]')];
  const wingBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-sp-wing-btn]')];
  const wingPanels = [...root.querySelectorAll<HTMLElement>('[data-sp-wing]')];
  const unitBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-sp-unit]')];

  const dossierTitle = root.querySelector<HTMLElement>('[data-sp-d-title]');
  const dossierSub = root.querySelector<HTMLElement>('[data-sp-d-sub]');
  const dossierStatus = root.querySelector<HTMLElement>('[data-sp-d-status]');
  const dossierPrice = root.querySelector<HTMLElement>('[data-sp-d-price]');
  const dossierFacts = root.querySelector<HTMLElement>('[data-sp-d-facts]');
  const dossierFeatures = root.querySelector<HTMLElement>('[data-sp-d-features]');
  const dossierListing = root.querySelector<HTMLAnchorElement>('[data-sp-d-listing]');
  const dossierEnquire = root.querySelector<HTMLAnchorElement>('[data-sp-d-enquire]');

  let activeUnitId = root.dataset.selected || '';

  const setView = (view: string) => {
    for (const b of viewBtns) {
      const on = b.dataset.spView === view;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-active', on);
    }
    for (const p of viewPanels) {
      p.hidden = p.dataset.spPanel !== view;
    }
  };

  const setStatusFilter = (status: string) => {
    for (const b of statusBtns) {
      const on = b.dataset.spStatus === status;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-active', on);
    }
    for (const u of unitBtns) {
      const dim = status !== 'all' && u.dataset.status !== status;
      u.classList.toggle('is-dim', dim);
      u.setAttribute('aria-disabled', dim ? 'true' : 'false');
    }
  };

  const setWing = (wing: string) => {
    for (const b of wingBtns) {
      const on = b.dataset.spWingBtn === wing;
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('is-active', on);
    }
    for (const p of wingPanels) {
      p.hidden = wing !== 'all' && p.dataset.spWing !== wing;
    }
  };

  const renderDossier = (id: string) => {
    const u = unitsMap.get(id);
    if (!u) return;
    activeUnitId = id;
    for (const b of unitBtns) {
      const on = b.dataset.spUnit === id;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (dossierTitle) dossierTitle.textContent = u.title;
    if (dossierSub) dossierSub.textContent = [u.floorLabel, u.wing].filter(Boolean).join(' · ');
    if (dossierStatus) {
      dossierStatus.textContent = u.statusLabel;
      dossierStatus.dataset.status = u.status;
    }
    if (dossierPrice) {
      dossierPrice.textContent = u.price ?? '–';
      dossierPrice.hidden = !u.price;
    }
    if (dossierFacts) {
      const parts = [u.rooms, u.area, u.floorLabel].filter(Boolean);
      dossierFacts.textContent = parts.join(' · ');
    }
    if (dossierFeatures) {
      dossierFeatures.innerHTML = '';
      if (u.features.length > 0) {
        for (const f of u.features) {
          const span = document.createElement('span');
          span.className = 'ra-sp-chip';
          span.textContent = f;
          dossierFeatures.append(span);
        }
        dossierFeatures.hidden = false;
      } else {
        dossierFeatures.hidden = true;
      }
    }
    if (dossierListing) {
      if (u.listingUrl && u.status === 'available') {
        dossierListing.href = u.listingUrl;
        dossierListing.hidden = false;
      } else {
        dossierListing.hidden = true;
      }
    }
    if (dossierEnquire) {
      if (u.status !== 'sold') {
        dossierEnquire.href = u.enquiryUrl;
        dossierEnquire.dataset.unitId = u.id;
        dossierEnquire.dataset.unitMsg = u.enquiryMessage;
        dossierEnquire.hidden = false;
      } else {
        dossierEnquire.hidden = true;
      }
    }
  };

  for (const b of viewBtns) {
    b.addEventListener('click', () => setView(b.dataset.spView || 'plan'));
  }
  for (const b of statusBtns) {
    b.addEventListener('click', () => setStatusFilter(b.dataset.spStatus || 'all'));
  }
  for (const b of wingBtns) {
    b.addEventListener('click', () => setWing(b.dataset.spWingBtn || 'all'));
  }
  for (const b of unitBtns) {
    b.addEventListener('click', () => {
      if (b.dataset.spUnit) renderDossier(b.dataset.spUnit);
    });
  }

  // Smoothly preselect the unit in <EnquiryForm /> when clicking Enquire in the dossier or table
  root.addEventListener('click', (ev) => {
    const link = (ev.target as HTMLElement | null)?.closest<HTMLAnchorElement>('[data-sp-d-enquire], [data-sp-table-enquire]');
    if (!link) return;
    const unitId = link.dataset.unitId || activeUnitId;
    const unitMsg = link.dataset.unitMsg || '';
    const formSelect = document.querySelector<HTMLSelectElement>('select[name="lotId"]');
    const contactEl = document.getElementById('contact') || formSelect?.closest('form');
    if (formSelect && unitId && [...formSelect.options].some((o) => o.value === unitId)) {
      ev.preventDefault();
      formSelect.value = unitId;
      formSelect.dispatchEvent(new Event('change', { bubbles: true }));
      const msgEl = formSelect.form?.querySelector<HTMLTextAreaElement>('textarea[name="message"]');
      if (msgEl && unitMsg && !msgEl.dataset.userEdited) {
        msgEl.value = unitMsg;
      }
      contactEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      formSelect.focus({ preventScroll: true });
    }
  });

  // Track manual edits to message box so we don't clobber typed text
  document.querySelectorAll<HTMLTextAreaElement>('form textarea[name="message"]').forEach((ta) => {
    ta.addEventListener('input', () => { ta.dataset.userEdited = '1'; }, { once: true });
  });
}

for (const el of document.querySelectorAll<HTMLElement>('[data-ra-stacking]')) {
  initStackingPlan(el);
}
