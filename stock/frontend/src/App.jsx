import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import { Html5Qrcode } from 'html5-qrcode';
import { HardwareScanInput } from './components/HardwareScanInput';
import { groupCount, openedCount, qtyText } from './stockFormat.js';
import { groupLook, locationIcon } from './groupLook.js';
import { storeCoverage } from './storeCoverage.js';
import { Icon, Pack, SHORT_PACKS } from './components/Graphics.jsx';
import { Sheet, Switch, useEscape } from './components/Sheet.jsx';
import { countsToKeep, inventoryAdjustments, scanUnits } from './inventoryCount.js';
import { receiptCommitLines, receiptCommitOutcome, receiptCommitErrorText } from './receiptCommit.js';
import { apiErrorText, consumeScanErrorText } from './apiError.js';
import { discoverAddsStock, discoverToast } from './discoverStock.js';
import { aisleFor } from './aisles.js';
import { enterAction, submitNote, topProduct } from './quickAdd.js';
import { daysUntil } from './days.js';
import { scraperProbeDelay } from './scraperProbe.js';
import { stockSignature } from './useSoonSignature.js';
import ShoppingAttributionModal from './components/ShoppingAttributionModal';
import ShoppingReconcileModal from './components/ShoppingReconcileModal';
import WhatsNewModal from './components/WhatsNewModal';
import {
  afterRowUpdateFailed, applyRowAnswer, basketToApply, busyRetryDelay, buyHintText, clearedToast,
  estimatedTotal as estimateShoppingTotal, isRequirementRow, normalizeShoppingRows, printRow, removeFromBasket, restoredToast,
  rollbackAfterDelete, rowAlreadyGone, rowContext, shownProduct, stepTarget, steppedRow, swapAnswer, undoMerge,
  unknownBuyProducts, variantChips,
} from './shoppingHints';

// ---------------------------------------------------------------------------
// Ingress-path awareness
// nginx injects the X-Ingress-Path header value into this meta tag at runtime,
// so every API call and asset URL works whether the app is served directly or
// through the HA ingress proxy.
// ---------------------------------------------------------------------------
const INGRESS_PATH =
  document.querySelector('meta[name="ingress-path"]')?.content ?? '';

const API_BASE = `${INGRESS_PATH}/api/storage`;
const SCRAPER_API = `${INGRESS_PATH}/api/scraper`;
const CHORES_API = `${INGRESS_PATH}/api/chores`;
const PRINT_API = `${INGRESS_PATH}/api/print`;

// ---------------------------------------------------------------------------
// Helper – build a product image URL for the Storage files API
// ---------------------------------------------------------------------------
function pictureUrl(filename) {
  if (!filename) return null;
  return `${API_BASE}/files/products/${encodeURIComponent(filename)}`;
}

// Helper – build a compressed thumbnail URL (128×128 JPEG served by Storage)
function thumbUrl(filename) {
  if (!filename) return null;
  return `${API_BASE}/files/products/thumb/${encodeURIComponent(filename)}`;
}

// ---------------------------------------------------------------------------
// Offline read-through cache
// Mirrors slow-changing data sets to localStorage so the app boots with the
// last-known state when the Storage backend is unreachable. Each entry stores
// a payload plus a timestamp; consumers can decide whether stale-but-present
// is better than empty (it almost always is for inventory data).
// ---------------------------------------------------------------------------
const CACHE_PREFIX = 'stock.offline.v1.';
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // hide entries older than 24h

function cacheWrite(key, payload) {
  try {
    localStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ ts: Date.now(), payload }),
    );
  } catch {
    // Quota exceeded / private mode — silently drop.
  }
}

function cacheRead(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const { ts, payload } = JSON.parse(raw);
    if (typeof ts !== 'number' || Date.now() - ts > CACHE_MAX_AGE_MS) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// ProductThumbnail
// Shows the product image; falls back to a neutral placeholder so every row
// keeps the same dimensions.
// ---------------------------------------------------------------------------
const PLAIN_LOOK = groupLook('');

function ProductThumbnail({ imageUrl, name, look = PLAIN_LOOK, size = 'w-[50px] h-[50px] rounded-[10px]' }) {
  const [failed, setFailed] = useState(false);
  const missing = !imageUrl || failed;

  return (
    <span className={`${size} flex-shrink-0 bg-white flex items-center justify-center overflow-hidden`}>
      {missing ? (
        <Pack name={look.pack} height="76%" />
      ) : (
        <img
          src={imageUrl}
          alt={name}
          loading="lazy"
          className="w-full h-full object-contain p-[6%]"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

// A number that ticks when it changes, and stays still when first shown.
function Count({ value }) {
  const first = useRef(value);
  return <span key={value} className={value === first.current ? '' : 'count-tick'}>{value}</span>;
}

// Layout from the window width: the rail from 768 px, the shopping list docked
// beside the stock from 1100 px, and as many group columns as fit between.
const RAIL_PX = 196;
const DOCK_PX = 384;
function layoutFor(width) {
  const docked = width >= 1100;
  const free = width - (width >= 768 ? RAIL_PX : 0) - (docked ? DOCK_PX : 0);
  return { docked, columns: Math.max(1, Math.min(4, Math.floor(free / 320))) };
}
function useLayout() {
  const [layout, setLayout] = useState(() => layoutFor(window.innerWidth));
  useEffect(() => {
    const onResize = () => setLayout((prev) => {
      const next = layoutFor(window.innerWidth);
      return next.docked === prev.docked && next.columns === prev.columns ? prev : next;
    });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return layout;
}

// Stock, Use soon, Shopping and Scan: a bar under the thumb on phones, a rail
// on the left from 768 px.
function Navigation({ page, soonCount, shoppingCount, onStock, onUseSoon, onShopping, onScan }) {
  const items = [
    { id: 'stock', icon: 'shelf', label: 'Stock', onClick: onStock },
    { id: 'soon', icon: 'soon', label: 'Use soon', onClick: onUseSoon, count: soonCount },
    { id: 'shopping', icon: 'cart', label: 'Shopping', onClick: onShopping, count: shoppingCount },
  ];
  return (
    <nav
      aria-label="Main"
      className="fixed z-40 inset-x-0 bottom-0 bg-gray-900 border-t border-gray-700 flex items-center px-2 md:inset-y-0 md:right-auto md:w-[196px] md:flex-col md:items-stretch md:gap-1.5 md:px-3 md:pt-5 md:border-t-0 md:border-r"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {items.map((it) => (
        <button
          key={it.id}
          onClick={it.onClick}
          aria-current={page === it.id ? 'page' : undefined}
          className={`flex-1 h-[71px] flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors md:flex-none md:h-12 md:flex-row md:justify-start md:gap-3 md:px-3.5 md:rounded-xl md:text-base ${
            page === it.id ? 'text-white md:bg-gray-700' : 'text-gray-400 hover:text-white'
          }`}
        >
          <span className="relative md:static">
            <Icon name={it.icon} />
            {it.count > 0 && (
              <span className="absolute -top-1.5 left-4 min-w-[19px] h-[19px] px-1 rounded-full bg-brand-orange text-gray-900 text-xs font-bold flex items-center justify-center md:hidden">
                {it.count > 99 ? '99+' : it.count}
              </span>
            )}
          </span>
          {it.label}
          {it.count > 0 && (
            <span className="hidden md:flex ml-auto min-w-[22px] h-[22px] px-1.5 rounded-full bg-brand-orange text-gray-900 text-[13px] font-bold items-center justify-center" aria-hidden="true">
              {it.count > 99 ? '99+' : it.count}
            </span>
          )}
        </button>
      ))}
      <button
        onClick={onScan}
        className="btn-primary ml-2 flex items-center justify-center gap-2 md:order-first md:ml-0 md:mb-3 md:min-h-[54px]"
      >
        <Icon name="scan" />
        Scan
      </button>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Helper – round a quantity to a whole number for the suggestion cards. These
// count discrete items (a can is consumed or not), so a fractional rate like
// 10.9/wk is just noise — show 11.
// ---------------------------------------------------------------------------
function fmtQty(n) {
  return String(Math.round(Number(n) || 0));
}

// Shorten K-chain prefixes so store chips stay compact on shopping rows.
const STORE_PREFIX_SHORT = [
  ['K-Citymarket ', 'CM '],
  ['K-Supermarket ', 'SM '],
  ['K-Market ', 'KM '],
  ['Neste K ', 'NK '],
];
function shortStoreName(name) {
  for (const [prefix, short] of STORE_PREFIX_SHORT) {
    if (name.startsWith(prefix)) return short + name.slice(prefix.length);
  }
  return name;
}

// ---------------------------------------------------------------------------
// Lightweight matcher used by the shopping-list quick-add bar.
// Returns a positive score for a substring match (higher = better) and -1 for
// no match. Letters in the query must appear contiguously in the name — no
// subsequence matching, so e.g. "serto" never matches "sokeriton".
// ---------------------------------------------------------------------------
function fuzzyScore(query, name) {
  if (!query) return 0;
  const q = query.toLowerCase().trim();
  const n = (name || '').toLowerCase();
  if (!q || !n) return -1;
  if (n === q) return 1000;
  if (n.startsWith(q)) return 800 - n.length;
  // word-prefix bonus: matches the start of any word
  const words = n.split(/[\s\-_/]+/);
  if (words.some((w) => w.startsWith(q))) return 700 - n.length;
  if (n.includes(q)) return 500 - n.length;
  return -1;
}

// Sentinel product name used to back free-text "note" entries that have no
// real product. Created lazily on first use.
const NOTE_SENTINEL_NAME = 'Muistilappu';

// Storage's units, looked up once (a failed lookup is retried next time).
let unitsPromise = null;
function getUnits() {
  if (!unitsPromise) {
    unitsPromise = axios
      .get(`${API_BASE}/units`)
      .then((r) => r.data || [])
      .catch(() => {
        unitsPromise = null;
        return [];
      });
  }
  return unitsPromise;
}

// Storage's "kpl" unit id. New retail products are counted in kpl; unit id 1
// is grams in a seeded Storage DB.
function getKplUnitId() {
  return getUnits().then((units) => units.find((u) => u.abbreviation === 'kpl')?.id ?? null);
}

// ---------------------------------------------------------------------------
// ProductDetailOverlay
// Full-screen overlay with product details and action buttons.
// ---------------------------------------------------------------------------
function ProductDetailOverlay({
  item,
  groupName,
  locationName,
  docked,
  onShoppingList,
  unitAbbrById,
  parentProduct,
  onClose,
  onToggleKeep,
  onAdd,
  onConsume,
  onConsumeAll,
  onOpen,
  onSpoil,
  onAddToShopping,
}) {
  // Prevent phantom synthetic clicks (browser fires a synthetic click ~300ms
  // after touchend at the SAME coordinates). Without a guard the click lands on
  // the freshly-mounted overlay and either closes it (backdrop) or presses
  // whatever button happens to sit at those coordinates.
  // Solution: disable ALL pointer events on the overlay for 350ms, then enable.
  // Destructive buttons also stay disabled (semantic/a11y) via the same flag.
  // Keyed on the product, not the stock row: a new amount must not lock the
  // buttons, or quick repeated taps on −/+ get lost.
  const productId = item?.product_id;
  const [interactive, setInteractive] = useState(false);
  useEffect(() => {
    if (productId == null) return;
    setInteractive(false);
    const id = setTimeout(() => setInteractive(true), 500);
    return () => clearTimeout(id);
  }, [productId]);
  // A dialog opened from here (Keep in stock) gets Escape first.
  useEscape(() => { if (item && !document.querySelector('[aria-modal]')) onClose(); });

  if (!item) return null;

  const product = item.product;
  const name = product?.name ?? 'Unknown Product';
  const imgUrl = pictureUrl(product?.picture_filename);
  const minStock = parseFloat(product?.min_stock_amount ?? 0);
  const isKept = minStock >= 1;
  const parentMinStock = parseFloat(parentProduct?.min_stock_amount ?? 0);
  const parentKept = !isKept && parentMinStock >= 1;

  const opened = openedCount(item.amount_opened);
  const empty = item.amount <= 0 || !interactive;
  const look = groupLook(groupName);
  const details = [
    locationName,
    opened > 0 ? `${opened} opened` : null,
  ].filter(Boolean).join(', ');

  return (
    <>
      {/* Beside the stock list there is nothing to cover: the list stays usable. */}
      {!docked && (
        <div
          className="hidden md:block fixed inset-0 z-[45] bg-scrim overlay-enter"
          style={{ pointerEvents: interactive ? 'auto' : 'none' }}
          onClick={onClose}
        />
      )}
      <section
        role="dialog"
        aria-label={name}
        className="fixed z-50 inset-0 md:left-auto md:w-[384px] bg-gray-950 md:border-l border-gray-700 overflow-y-auto panel-enter"
        style={{ pointerEvents: interactive ? 'auto' : 'none', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div
          className="relative overflow-hidden flex items-center justify-center"
          style={{ backgroundColor: look.color, paddingTop: 'calc(env(safe-area-inset-top) + 36px)', paddingBottom: 36 }}
        >
          <Pack name={look.pack} height={330} className="absolute -right-9 top-16 rotate-[16deg] opacity-20" />
          <ProductThumbnail
            key={productId}
            imageUrl={imgUrl}
            name={name}
            look={look}
            size="relative w-[min(58vw,30vh,230px)] h-[min(58vw,30vh,230px)] rounded-[40px]"
          />
          <button
            onClick={onClose}
            className="icon-btn absolute left-2 text-white hover:bg-white/15 active:bg-white/15"
            style={{ top: 'calc(env(safe-area-inset-top) + 8px)' }}
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="px-4 pt-5 pb-6 max-w-lg mx-auto">
          <h2 className="heading text-2xl break-words">{name}</h2>
          {details && <p className="mt-1.5 text-base text-gray-400">{details}</p>}

          <div className="flex items-center gap-3 mt-5">
            <button onClick={onConsume} disabled={empty} className="btn-quiet w-[72px] h-[72px] flex items-center justify-center" aria-label="Consume one">
              <Icon name="minus" size={28} />
            </button>
            <p className="flex-1 min-w-0 text-center">
              <span className="heading block text-[40px] leading-none">
                <Count value={qtyText(item.amount, item.product, unitAbbrById)} />
              </span>
              <span className="text-sm text-gray-400">in stock</span>
            </p>
            <button onClick={onAdd} disabled={!interactive} className="btn-primary w-[72px] h-[72px] flex items-center justify-center" aria-label="Add one">
              <Icon name="plus" size={28} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-3">
            <button onClick={onOpen} disabled={empty} className="btn-quiet px-1">Open 1</button>
            <button onClick={onConsumeAll} disabled={empty} className="btn-quiet px-1">Consume all</button>
            <button onClick={onSpoil} disabled={empty} className="btn-quiet px-1 text-danger">Spoiled</button>
          </div>

          <div className="mt-4 divide-y divide-gray-700 border-y border-gray-700">
            <button
              onClick={onToggleKeep}
              disabled={!interactive}
              role="switch"
              aria-checked={isKept || parentKept}
              className="w-full min-h-[64px] py-2 flex items-center justify-between gap-3 text-left"
            >
              <span className="min-w-0">
                <span className="block text-base font-semibold">Keep in stock</span>
                <span className="block text-sm text-gray-400">
                  {parentKept
                    ? `Kept through ${parentProduct.name}`
                    : 'Goes on the shopping list when it runs low'}
                </span>
              </span>
              <Switch on={isKept || parentKept} />
            </button>
            <button
              onClick={onAddToShopping}
              disabled={!interactive || !onAddToShopping}
              className="w-full min-h-[64px] py-2 flex items-center justify-between gap-3 text-left"
            >
              <span>
                <span className="block text-base font-semibold">Add to shopping list</span>
                <span className="block text-sm text-gray-400">
                  {onShoppingList ? 'Already on the list, adds one more' : 'Not on the list now'}
                </span>
              </span>
              <span className="w-[50px] flex justify-center"><Icon name="plus" /></span>
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// KeepInStockDialog
// Shown when the user presses "Keep in stock" on a product that has a parent.
// Offers two choices: keep the parent product or detach and keep this one.
// ---------------------------------------------------------------------------
function KeepInStockDialog({ mode, productName, parentName, onKeepParent, onKeepThis, onStopKeepingParent, onClose }) {
  const isParentKept = mode === 'parent_kept';
  return (
    <Sheet title={isParentKept ? 'Already kept in stock' : 'Keep in stock'} onClose={onClose}>
      <p className="text-gray-300 mb-5">
        {isParentKept ? (
          <><b className="text-white">{parentName}</b> is already kept in stock for <b className="text-white">{productName}</b>.</>
        ) : (
          <><b className="text-white">{productName}</b> is grouped under <b className="text-white">{parentName}</b>. Which should be kept in stock?</>
        )}
      </p>
      <div className="flex flex-col gap-2">
        {isParentKept ? (
          <>
            <button onClick={onKeepThis} className="btn-primary">Keep "{productName}" as well</button>
            <button onClick={onStopKeepingParent} className="btn-quiet text-danger">Stop keeping "{parentName}"</button>
          </>
        ) : (
          <>
            <button onClick={onKeepParent} className="btn-primary">Keep "{parentName}"</button>
            <button onClick={onKeepThis} className="btn-quiet">Keep only "{productName}"</button>
          </>
        )}
        <button onClick={onClose} className="btn-text">Cancel</button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// SwipeableProductRow
// Touch-gesture-enabled product row. Supports:
//   • Tap → opens detail overlay
//   • Swipe right → add one (+1)
//   • Swipe left  → consume one (−1)
//   • Long press (400 ms) → directional hints, then:
//       • Drag left/right → consume/add
//       • Drag down → mark as "opened"
// ---------------------------------------------------------------------------
function SwipeableProductRow({ item, look, unitAbbrById, onConsume, onAdd, onOpen, onItemClick }) {
  const rowRef = useRef(null);
  const addBgRef = useRef(null);
  const consumeBgRef = useRef(null);
  const openBgRef = useRef(null);
  const lpTimerRef = useRef(null);
  const lastTouchRef = useRef(0);

  const cbRef = useRef({ onConsume, onAdd, onOpen, onItemClick });
  cbRef.current = { onConsume, onAdd, onOpen, onItemClick };

  const pidRef = useRef(item.product_id);
  pidRef.current = item.product_id;

  const touchState = useRef({
    startX: 0, startY: 0, startTime: 0,
    phase: 'idle', moved: false,
  });

  const [longPressActive, setLongPressActive] = useState(false);
  const [animReturn, setAnimReturn] = useState(false);

  const LONG_PRESS_MS = 400;
  const SWIPE_THRESHOLD = 80;
  const DIR_LOCK = 10;

  const resetBg = useCallback(() => {
    [addBgRef, consumeBgRef, openBgRef].forEach((r) => {
      if (r.current) r.current.style.opacity = '0';
    });
  }, []);

  const springBack = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    el.style.transition = 'transform 0.25s cubic-bezier(.25,.46,.45,.94)';
    el.style.transform = '';
    resetBg();
    setTimeout(() => { if (el) el.style.transition = ''; }, 260);
  }, [resetBg]);

  const animateOut = useCallback(
    (direction, callback) => {
      touchState.current.phase = 'animating';
      const el = rowRef.current;
      if (!el) { callback(); return; }
      const targets = {
        left: 'translateX(-110%)',
        right: 'translateX(110%)',
        down: 'translateY(200%)',
      };
      el.style.transition = 'transform 0.25s ease-in, opacity 0.2s ease-in';
      el.style.transform = targets[direction];
      el.style.opacity = '0';
      setTimeout(() => {
        callback();
        if (el) {
          el.style.transition = '';
          el.style.transform = '';
          el.style.opacity = '';
        }
        resetBg();
        setLongPressActive(false);
        setAnimReturn(true);
        setTimeout(() => {
          setAnimReturn(false);
          touchState.current.phase = 'idle';
        }, 300);
      }, 280);
    },
    [resetBg],
  );

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;

    const onStart = (e) => {
      if (touchState.current.phase === 'animating') return;
      // The −/+ buttons (shown where there is a pointer that hovers) handle
      // their own taps: no swipe, no long press and no opening the product.
      if (e.target.closest('[data-step]')) {
        touchState.current = { startX: 0, startY: 0, startTime: 0, phase: 'scroll', moved: false };
        return;
      }
      const t = e.touches[0];
      touchState.current = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        phase: 'idle',
        moved: false,
      };
      clearTimeout(lpTimerRef.current);
      lpTimerRef.current = setTimeout(() => {
        if (touchState.current.phase === 'idle') {
          touchState.current.phase = 'long-press';
          setLongPressActive(true);
          if (rowRef.current) rowRef.current.style.transform = 'scale(1.03)';
          try { navigator.vibrate?.(50); } catch {}
        }
      }, LONG_PRESS_MS);
    };

    const onMove = (e) => {
      const s = touchState.current;
      s.moved = true;
      if (s.phase === 'scroll' || s.phase === 'animating') return;

      const tc = e.touches[0];
      const dx = tc.clientX - s.startX;
      const dy = tc.clientY - s.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (s.phase === 'idle') {
        if (absDx < DIR_LOCK && absDy < DIR_LOCK) return;
        clearTimeout(lpTimerRef.current);
        if (absDx > absDy) {
          s.phase = 'swiping';
          e.preventDefault();
        } else {
          s.phase = 'scroll';
          return;
        }
      }

      if (s.phase === 'swiping') {
        e.preventDefault();
        if (rowRef.current)
          rowRef.current.style.transform = `translateX(${dx}px)`;
        const progress = Math.min(absDx / SWIPE_THRESHOLD, 1);
        if (dx > 0) {
          if (addBgRef.current)
            addBgRef.current.style.opacity = String(0.3 + 0.7 * progress);
          if (consumeBgRef.current)
            consumeBgRef.current.style.opacity = '0';
        } else {
          if (consumeBgRef.current)
            consumeBgRef.current.style.opacity = String(0.3 + 0.7 * progress);
          if (addBgRef.current)
            addBgRef.current.style.opacity = '0';
        }
        if (openBgRef.current) openBgRef.current.style.opacity = '0';
      }

      if (s.phase === 'long-press' || s.phase === 'lp-drag') {
        e.preventDefault();
        s.phase = 'lp-drag';
        const clampedDy = Math.max(0, dy);
        if (rowRef.current)
          rowRef.current.style.transform = `translate(${dx}px, ${clampedDy}px) scale(1.03)`;

        if (absDx > clampedDy) {
          const progress = Math.min(absDx / SWIPE_THRESHOLD, 1);
          if (dx > 0) {
            if (addBgRef.current)
              addBgRef.current.style.opacity = String(0.3 + 0.7 * progress);
            if (consumeBgRef.current)
              consumeBgRef.current.style.opacity = '0';
          } else {
            if (consumeBgRef.current)
              consumeBgRef.current.style.opacity = String(0.3 + 0.7 * progress);
            if (addBgRef.current)
              addBgRef.current.style.opacity = '0';
          }
          if (openBgRef.current) openBgRef.current.style.opacity = '0';
        } else if (clampedDy > 0) {
          const progress = Math.min(clampedDy / SWIPE_THRESHOLD, 1);
          if (openBgRef.current)
            openBgRef.current.style.opacity = String(0.3 + 0.7 * progress);
          if (addBgRef.current) addBgRef.current.style.opacity = '0';
          if (consumeBgRef.current) consumeBgRef.current.style.opacity = '0';
        }
      }
    };

    const onEnd = (e) => {
      const s = touchState.current;
      clearTimeout(lpTimerRef.current);
      if (s.phase === 'animating') return;

      const tc = e.changedTouches[0];
      const dx = tc.clientX - s.startX;
      const dy = tc.clientY - s.startY;
      const elapsed = Date.now() - s.startTime;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const pid = pidRef.current;

      if (s.phase === 'idle') {
        // Bounding-rect check tolerates natural finger drift at the bottom of
        // the screen (15-25 px).  The dist < 30 guard prevents slow scrolls
        // (where each individual move < DIR_LOCK so phase stays 'idle') from
        // being misclassified as taps.
        if (dist < 30) {
          const rect = el.getBoundingClientRect();
          if (
            tc.clientX >= rect.left &&
            tc.clientX <= rect.right &&
            tc.clientY >= rect.top &&
            tc.clientY <= rect.bottom
          ) {
            lastTouchRef.current = Date.now();
            cbRef.current.onItemClick(pid);
          }
        }
        setLongPressActive(false);
        s.phase = 'idle';
        return;
      }

      if (s.phase === 'swiping') {
        if (Math.abs(dx) >= SWIPE_THRESHOLD) {
          const dir = dx > 0 ? 'right' : 'left';
          const cb = dx > 0
            ? () => cbRef.current.onAdd(pid)
            : () => cbRef.current.onConsume(pid);
          animateOut(dir, cb);
        } else {
          springBack();
          s.phase = 'idle';
        }
        return;
      }

      if (s.phase === 'long-press') {
        if (rowRef.current) {
          rowRef.current.style.transition = 'transform 0.2s ease-out';
          rowRef.current.style.transform = '';
        }
        setTimeout(() => {
          if (rowRef.current) rowRef.current.style.transition = '';
        }, 220);
        setLongPressActive(false);
        s.phase = 'idle';
        return;
      }

      if (s.phase === 'lp-drag') {
        const absDx = Math.abs(dx);
        const posDy = Math.max(0, dy);
        // Small drift during long-press → treat as tap (open detail overlay)
        if (dist < SWIPE_THRESHOLD) {
          springBack();
          setLongPressActive(false);
          s.phase = 'idle';
          lastTouchRef.current = Date.now();
          cbRef.current.onItemClick(pid);
          return;
        }
        if (absDx > posDy && absDx >= SWIPE_THRESHOLD) {
          const dir = dx > 0 ? 'right' : 'left';
          const cb = dx > 0
            ? () => cbRef.current.onAdd(pid)
            : () => cbRef.current.onConsume(pid);
          animateOut(dir, cb);
        } else if (posDy > absDx && posDy >= SWIPE_THRESHOLD) {
          animateOut('down', () => cbRef.current.onOpen(pid));
        } else {
          springBack();
          setLongPressActive(false);
          s.phase = 'idle';
        }
        return;
      }

      // Tap escape — the browser's overscroll/rubber-band bounce can add
      // 20-30 px of drift on a clean tap, pushing phase to 'scroll'.
      // Accept it as a tap only when total finger movement is small (< 30 px)
      // AND the finger lifted inside the row.  This prevents quick flick
      // scrolls (dist 50-200 px) from opening details.
      if (s.phase === 'scroll') {
        if (elapsed < 500 && dist < 30) {
          const rect = el.getBoundingClientRect();
          const endX = tc.clientX;
          const endY = tc.clientY;
          if (
            endX >= rect.left &&
            endX <= rect.right &&
            endY >= rect.top &&
            endY <= rect.bottom
          ) {
            lastTouchRef.current = Date.now();
            cbRef.current.onItemClick(pid);
          }
        }
        setLongPressActive(false);
        s.phase = 'idle';
        return;
      }

      setLongPressActive(false);
      s.phase = 'idle';
    };

    // touchcancel fires when the OS/WebView gesture recogniser steals the
    // touch (e.g. iOS home-indicator edge, Android nav-bar region).  It also
    // fires when the browser takes over for scrolling.  Only treat as a tap
    // if there was NO finger movement (no touchmove received) — that means
    // the OS stole a stationary tap, not a scroll.
    const onCancel = () => {
      const s = touchState.current;
      clearTimeout(lpTimerRef.current);
      if (s.phase === 'idle' && !s.moved) {
        const elapsed = Date.now() - s.startTime;
        if (elapsed < 500) {
          lastTouchRef.current = Date.now();
          cbRef.current.onItemClick(pidRef.current);
        }
      }
      setLongPressActive(false);
      s.phase = 'idle';
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
      clearTimeout(lpTimerRef.current);
    };
  }, [animateOut, springBack]);

  const name = item.product?.name ?? 'Unknown Product';
  const opened = openedCount(item.amount_opened);
  const step = (e, callback) => {
    e.stopPropagation();
    callback(pidRef.current);
  };
  const stepClass = 'icon-btn hover:bg-gray-600';
  const qty = qtyText(item.amount, item.product, unitAbbrById);

  return (
    <li className="group relative overflow-hidden border-t border-gray-700/60 first:border-t-0">
      {/* Revealed by swiping right, swiping left and dragging down */}
      <div
        ref={addBgRef}
        className="absolute inset-0 bg-group-sky text-white flex items-center pl-6 heading text-xl select-none"
        style={{ opacity: 0 }}
        aria-hidden="true"
      >
        +1
      </div>
      <div
        ref={consumeBgRef}
        className="absolute inset-0 bg-group-clay text-white flex items-center justify-end pr-6 heading text-xl select-none"
        style={{ opacity: 0 }}
        aria-hidden="true"
      >
        −1
      </div>
      <div
        ref={openBgRef}
        className="absolute inset-0 bg-group-teal text-white flex items-center justify-center gap-2 heading text-xl select-none"
        style={{ opacity: 0 }}
        aria-hidden="true"
      >
        <Icon name="open" /> Open
      </div>

      {/* Sliding foreground row */}
      <div
        ref={rowRef}
        className={`relative flex items-center gap-3 min-h-[68px] px-4 py-2 bg-gray-800 cursor-pointer select-none [@media(hover:hover)]:hover:bg-[#291a35] ${
          longPressActive ? 'shadow-2xl z-10 ring-2 ring-inset ring-brand-orange' : ''
        } ${animReturn ? 'swipe-return' : ''}`}
        style={{ touchAction: 'manipulation' }}
        onClick={() => {
          if (Date.now() - lastTouchRef.current < 500) return;
          lastTouchRef.current = Date.now();
          cbRef.current.onItemClick(pidRef.current);
        }}
      >
        <ProductThumbnail
          imageUrl={thumbUrl(item.product?.picture_filename)}
          name=""
          look={look}
        />
        {/* A real button for keyboards; its click bubbles to the row. */}
        <button className="flex-1 min-w-0 text-left">
          <span className="text-base leading-tight font-medium text-white line-clamp-3 break-words">{name}</span>
          {opened > 0 && <span className="block text-sm text-gray-400">{opened} opened</span>}
        </button>
        <span className="heading text-[22px] whitespace-nowrap">
          <Count value={qty} />
          <span className="sr-only"> in stock</span>
        </span>
        {/* −/+ over the count, only for a pointer that hovers or a keyboard */}
        <span
          data-step
          className="hidden [@media(hover:hover)]:flex absolute right-1.5 items-center rounded-xl bg-gray-700 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
        >
          <button className={stepClass} onClick={(e) => step(e, cbRef.current.onConsume)} aria-label={`Consume one ${name}`}>
            <Icon name="minus" size={20} />
          </button>
          <span className="heading text-[22px] px-1 whitespace-nowrap" aria-hidden="true">
            <Count value={qty} />
          </span>
          <button className={stepClass} onClick={(e) => step(e, cbRef.current.onAdd)} aria-label={`Add one ${name}`}>
            <Icon name="plus" size={20} />
          </button>
        </span>

        {longPressActive && (
          <div className="absolute inset-0 flex items-center justify-between pointer-events-none px-2 text-[13px] font-bold text-white" aria-hidden="true">
            <span className="bg-group-clay px-2 py-0.5 rounded-full">−1</span>
            <span className="self-end mb-1 bg-group-teal px-2 py-0.5 rounded-full">Down to open</span>
            <span className="bg-group-sky px-2 py-0.5 rounded-full">+1</span>
          </div>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// ProductGroup  (collapsible accordion)
// ---------------------------------------------------------------------------
function ProductGroup({ group, items, unitAbbrById, onConsume, onAdd, onOpen, onItemClick, forceOpen, forceKey, isFavorite, onToggleFavorite }) {
  const [open, setOpen] = useState(true);

  // Sync local state when parent triggers a bulk expand/collapse
  useEffect(() => {
    if (forceOpen !== undefined && forceOpen !== null) {
      setOpen(forceOpen);
    }
  }, [forceOpen, forceKey]);

  const look = groupLook(group.name);

  return (
    <section className="bg-gray-800">
      {/* Sticks under the location tabs on phones, where the list is one column */}
      <div
        className="sticky top-[60px] md:static z-[5] h-12 flex items-center text-white"
        style={{ backgroundColor: look.color }}
      >
        <button
          onClick={() => setOpen((o) => !o)}
          className="relative flex-1 min-w-0 h-full flex items-center gap-3 pl-4 pr-2 text-left overflow-hidden focus-visible:outline-offset-[-3px] focus-visible:outline-white"
          aria-expanded={open}
        >
          <span className="heading text-[19px] truncate flex-1">{group.name}</span>
          <Pack
            name={look.pack}
            height={74}
            className={`${SHORT_PACKS.has(look.pack) ? '-mt-[30px]' : '-mb-[26px]'} transition-transform duration-200 ${open ? 'rotate-[14deg]' : 'translate-y-3 rotate-0'}`}
          />
          <span className="min-w-6 text-right text-[15px] font-bold">{groupCount(items)}</span>
        </button>
        {onToggleFavorite && (
          <button
            onClick={onToggleFavorite}
            className="w-11 h-full flex items-center justify-center mr-1 focus-visible:outline-offset-[-3px] focus-visible:outline-white"
            aria-label={`Favourite ${group.name}`}
            aria-pressed={!!isFavorite}
            title={isFavorite ? 'Remove from favourites' : 'Keep at the top'}
          >
            <Icon name="star" size={21} filled={isFavorite} className={isFavorite ? '' : 'opacity-60'} />
          </button>
        )}
      </div>

      {open && (
        <ul>
          {items.map((item) => (
            <SwipeableProductRow
              key={item.product_id}
              item={item}
              look={look}
              unitAbbrById={unitAbbrById}
              onConsume={onConsume}
              onAdd={onAdd}
              onOpen={onOpen}
              onItemClick={onItemClick}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// Number of consecutive "no barcode" frames before the same barcode can be
// re-scanned.  At 10 fps this equals roughly 0.5 s of clear view.
const CLEAR_FRAMES_THRESHOLD = 5;

// Synthesize a short "blip" tone via Web Audio API — no external file needed.
function playBlip() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.08);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.08);
    osc.onended = () => ctx.close();
  } catch {
    // Web Audio not available — silent fallback
  }
}

// ---------------------------------------------------------------------------
// Barcode Scanner overlay
// Uses the phone (rear) camera to scan barcodes via html5-qrcode.
// Two modes:
//   - 'continuous' : keeps the camera running, fires onScan for every barcode,
//                    closes via Finish/Cancel and reports the scan count.
//   - 'single'     : fires onScan once and stops the camera; caller closes.
// Optionally renders a tap-to-expand strip of the last 3 scanned products.
// Falls back to manual barcode entry when camera is unavailable.
// ---------------------------------------------------------------------------

// Printed EAN-8 "control code" tags. Scanning one with the hardware scanner
// switches scan modes hands-free. Each maps to a mode key used by the central
// hardware-scan router (handleHardwareCode). Only the hardware path consults
// this map; the camera path never sees control codes.
const SCAN_CONTROL_CODES = {
  '00000000': 'shopping',
  '00000178': 'consume',
  '00000246': 'inventory',
  '00000314': 'shopping-list',
};
// A scan mode auto-finishes after this much inactivity (no scans).
const SCAN_INACTIVITY_MS = 5 * 60 * 1000;
// Consume hand-scanner mode auto-finishes faster — each scan commits
// immediately, so there's nothing to lose by closing sooner.
const CONSUME_SCAN_INACTIVITY_MS = 60 * 1000;

// A pack being read: the one drawing that moves by itself, while waiting.
function ScanArt() {
  return (
    <span className="relative">
      <Pack name="box" height={120} />
      <span className="scan-line absolute -left-4 -right-4 top-[72px] h-[3px] rounded bg-brand-orange" />
    </span>
  );
}

function BarcodeScanner({
  onScan,
  onClose,
  discoverQueueLength = 0,
  mode = 'single',
  title = 'Scan a barcode',
  recents = [],
  onShowAllRecents,
  listOnly = false,
  onAdjustRecent = null,
  waitingHint = null,
}) {
  const continuous = mode === 'continuous';

  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [cameraError, setCameraError] = useState(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [scanCount, setScanCount] = useState(0);

  // Duplicate-scan protection: ignore repeated reads of the same barcode
  // until the camera has been "clear" (no barcode visible) for several frames.
  const lastScannedRef = useRef(null);
  const clearFramesRef = useRef(0);

  useEffect(() => {
    if (listOnly) return undefined; // hardware scanner — no camera to start
    const container = document.getElementById('barcode-reader');
    if (container) {
      while (container.firstChild) container.removeChild(container.firstChild);
    }

    const html5QrCode = new Html5Qrcode('barcode-reader');
    let stopped = false;
    setCameraError(null);

    html5QrCode
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          if (stopped) return;

          // Reset clear-frame counter — a barcode is visible
          clearFramesRef.current = 0;

          // Duplicate protection: skip if same barcode is still in view
          if (lastScannedRef.current === decodedText) return;

          if (continuous) {
            lastScannedRef.current = decodedText;
            setScanCount((c) => c + 1);
            playBlip();
            Promise.resolve(onScanRef.current(decodedText, { continuous: true })).then(
              (ok) => {
                if (ok === false) setScanCount((c) => Math.max(0, c - 1));
              },
            );
          } else {
            stopped = true;
            playBlip();
            try {
              html5QrCode
                .stop()
                .catch(() => {})
                .finally(() => onScanRef.current(decodedText));
            } catch {
              onScanRef.current(decodedText);
            }
          }
        },
        () => {
          clearFramesRef.current++;
          if (clearFramesRef.current >= CLEAR_FRAMES_THRESHOLD) {
            lastScannedRef.current = null;
          }
        },
      )
      .catch(() => {
        setCameraError(
          'Unable to access camera. If you are using Home Assistant ingress, ' +
          'try opening the add-on in a new browser tab or enter the barcode manually below.',
        );
      });

    return () => {
      if (stopped) return;
      stopped = true;
      try {
        html5QrCode.stop().catch(() => {});
      } catch {
        // Container may already be removed; safe to ignore
      }
    };
  }, [continuous, listOnly]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const code = manualBarcode.trim();
    if (!code) return;
    playBlip();
    if (continuous) {
      setScanCount((c) => c + 1);
      Promise.resolve(onScanRef.current(code, { continuous: true })).then((ok) => {
        if (ok === false) setScanCount((c) => Math.max(0, c - 1));
      });
      setManualBarcode('');
    } else {
      onScanRef.current(code);
    }
  };

  const visibleRecents = recents.slice(0, 3);

  // Total units scanned this session, derived from the recents prop (the
  // list-only flow has no internal scan callback to count).
  const listScanCount = recents.reduce((n, r) => n + (r.count ?? 1), 0);

  if (listOnly) {
    // Capture is owned by the single App-level HardwareScanInput, which routes
    // through the central control-code router — this overlay is display-only.
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-gray-900 overlay-enter" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex flex-col h-full w-full max-w-md mx-auto px-4 pt-5">
          <h2 className="heading text-[26px]">{title}</h2>
          <p className="text-gray-400 mt-1 mb-1">
            {waitingHint ?? 'Pull the trigger on the scanner to scan'}
          </p>
          {discoverQueueLength > 0 && (
            <p className="text-sm text-warn mb-1">
              Looking up {discoverQueueLength} new {discoverQueueLength === 1 ? 'product' : 'products'}
            </p>
          )}
          <div className="flex-1 overflow-y-auto mt-2">
            {recents.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-4 text-gray-400">
                <ScanArt />
                <p>Nothing scanned yet.</p>
              </div>
            ) : (
              <ul className="space-y-1">
                {recents.map((r) => (
                  // Key on product id (stable across count changes) so the row's
                  // swipe state survives a +1/-1; `key` is the timestamped fallback.
                  <li key={r.id ?? r.key}>
                    <SwipeableRecentRow
                      recent={r}
                      onAdjust={onAdjustRecent ? (delta) => onAdjustRecent(r, delta) : null}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div
            className="py-3 flex flex-col gap-2"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}
          >
            <button onClick={() => onCloseRef.current({ scanned: listScanCount })} className="btn-primary">
              Finish{listScanCount > 0 ? ` (${listScanCount} scanned)` : ''}
            </button>
            <button onClick={() => onCloseRef.current({ scanned: 0 })} className="btn-text">Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gray-900 overflow-y-auto overlay-enter">
      <div className="w-full max-w-sm px-4 py-4">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="heading text-2xl">{title}</h2>
          {continuous && (
            <p className="text-gray-400 whitespace-nowrap">
              <span className="heading text-xl text-white"><Count value={scanCount} /></span> scanned
            </p>
          )}
        </div>
        {continuous && discoverQueueLength > 0 && (
          <p className="text-sm text-warn mb-2">
            Looking up {discoverQueueLength} new {discoverQueueLength === 1 ? 'product' : 'products'}
          </p>
        )}
        <div id="barcode-reader" className="w-full rounded-3xl overflow-hidden bg-gray-800" />

        {continuous && visibleRecents.length > 0 && (
          <button
            type="button"
            onClick={() => onShowAllRecents?.()}
            className="w-full mt-3 px-3 py-2 bg-gray-800 hover:bg-gray-700 rounded-2xl flex items-center gap-3 text-left transition-colors"
            aria-label="Show all scanned products this session"
          >
            <div className="flex -space-x-2 flex-shrink-0">
              {visibleRecents.map((r) => (
                <RecentChipThumb key={r.key} recent={r} />
              ))}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-base font-semibold truncate">
                {visibleRecents[0].name}
                {visibleRecents[0].count > 1 ? ` × ${visibleRecents[0].count}` : ''}
              </p>
              <p className="text-gray-400 text-sm truncate">
                {recents.length > 1 ? `And ${recents.length - 1} more, show all` : 'Show all'}
              </p>
            </div>
            <Icon name="next" size={20} className="text-gray-400" />
          </button>
        )}

        {cameraError && (
          <>
            <p className="text-danger mt-3">{cameraError}</p>
            <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2">
              <input
                type="text"
                value={manualBarcode}
                onChange={(e) => setManualBarcode(e.target.value)}
                placeholder="Enter barcode number"
                aria-label="Barcode number"
                inputMode="numeric"
                className="field bg-gray-800 flex-1 min-w-0"
                autoFocus
              />
              <button
                type="submit"
                disabled={!manualBarcode.trim()}
                className="btn-primary"
              >
                Submit
              </button>
            </form>
          </>
        )}

        {continuous ? (
          <div className="mt-4 flex flex-col gap-2">
            <button onClick={() => onCloseRef.current({ scanned: scanCount })} className="btn-primary">
              Finish{scanCount > 0 ? ` (${scanCount} scanned)` : ''}
            </button>
            <button onClick={() => onCloseRef.current({ scanned: 0 })} className="btn-text">Cancel</button>
          </div>
        ) : (
          <button
            onClick={() => onCloseRef.current({ scanned: 0 })}
            className="btn-quiet mt-4 w-full"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

// Small thumbnail used in the recents strip.
function RecentChipThumb({ recent }) {
  return <ProductThumbnail imageUrl={thumbUrl(recent.picture)} name="" size="w-10 h-10 rounded-lg ring-2 ring-gray-800" />;
}

// ---------------------------------------------------------------------------
// ScanPicker — bottom sheet shown when the header Scan button is tapped.
// Lets the user pick which scan flow to enter.
// ---------------------------------------------------------------------------
function ScanPicker({ onPick, onClose, hardwareScannerEnabled, onToggleHardwareScanner }) {
  const options = [
    { id: 'shopping', icon: 'cart', color: 'bg-group-clay', label: 'Scan shopping', description: 'Put what you bought into stock' },
    { id: 'consume', icon: 'minus', color: 'bg-group-rose', label: 'Consume', description: 'Take one out per scan' },
    { id: 'inventory', icon: 'clipboard', color: 'bg-group-teal', label: 'Inventory', description: 'Count what is on the shelf' },
    { id: 'shopping-list', icon: 'plus', color: 'bg-group-sky', label: 'Add to shopping list', description: 'One scan, one product' },
    { id: 'receipt', icon: 'receipt', color: 'bg-white', label: 'Scan receipt', description: 'One photo adds every line to stock' },
  ];
  return (
    <Sheet title="Scan" onClose={onClose}>
      <ul>
        {options.map((o) => (
          <li key={o.id}>
            <button
              onClick={() => onPick(o.id)}
              className="w-full min-h-[66px] -mx-2 px-2 rounded-2xl flex items-center gap-3.5 text-left transition-colors hover:bg-gray-700 active:bg-gray-700"
            >
              <span className={`w-[50px] h-[50px] rounded-xl ${o.color} ${o.color === 'bg-white' ? 'text-gray-900' : 'text-white'} flex items-center justify-center flex-shrink-0`}>
                <Icon name={o.icon} size={26} />
              </span>
              <span className="min-w-0">
                <span className="block text-[17px] font-bold leading-tight">{o.label}</span>
                <span className="block text-sm text-gray-400">{o.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onToggleHardwareScanner(!hardwareScannerEnabled)}
        className="w-full min-h-[64px] mt-2 pt-3 border-t border-gray-700 flex items-center gap-3.5 text-left"
        role="switch"
        aria-checked={hardwareScannerEnabled}
      >
        <span className="w-[50px] flex justify-center text-gray-400 flex-shrink-0"><Icon name="scanner" size={26} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-semibold leading-tight">Hardware scanner</span>
          <span className="block text-sm text-gray-400">
            {hardwareScannerEnabled ? 'On, scans go straight to the list' : 'Off, using the camera'}
          </span>
        </span>
        <Switch on={hardwareScannerEnabled} />
      </button>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// SessionRecentsSheet — bottom sheet showing the full per-session scan list.
// Opens on top of the active scanner when the recents strip is tapped.
// Supports swipe-right-to-add and swipe-left-to-remove on each row when an
// onAdjust callback is provided (lets the user fix mistakes).
// ---------------------------------------------------------------------------
function SessionRecentsSheet({ recents, title = 'Scanned this session', onClose, onAdjust }) {
  return (
    <Sheet title={title} onClose={onClose}>
      {onAdjust && recents.length > 0 && (
        <p className="pb-3 text-gray-400 text-sm">Swipe right to add 1, left to remove 1.</p>
      )}
      {recents.length === 0 ? (
        <p className="text-gray-400 text-center py-8">Nothing scanned yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {recents.map((r) => (
            <li key={r.id}>
              <SwipeableRecentRow recent={r} onAdjust={onAdjust ? (delta) => onAdjust(r, delta) : null} />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// SwipeableRecentRow — recents row with horizontal swipe gestures.
// Swipe right past threshold = +1, swipe left past threshold = −1.
// Only locks horizontal once the user clearly drags sideways, so vertical
// scrolling of the parent sheet still works.
// ---------------------------------------------------------------------------
function SwipeableRecentRow({ recent, onAdjust }) {
  const [dx, setDx] = useState(0);
  const [animating, setAnimating] = useState(false);
  const startRef = useRef(null);
  const lockedAxisRef = useRef(null); // 'x' | 'y' | null
  const SWIPE_TRIGGER = 90;
  const MAX_PULL = 140;

  const reset = (animate = true) => {
    setAnimating(animate);
    setDx(0);
    startRef.current = null;
    lockedAxisRef.current = null;
  };

  const handlePointerDown = (e) => {
    if (!onAdjust) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startRef.current = { x: e.clientX, y: e.clientY };
    lockedAxisRef.current = null;
    setAnimating(false);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };

  const handlePointerMove = (e) => {
    if (!onAdjust) return;
    const start = startRef.current;
    if (!start) return;
    const rawDx = e.clientX - start.x;
    const rawDy = e.clientY - start.y;
    if (lockedAxisRef.current === null) {
      if (Math.abs(rawDx) < 8 && Math.abs(rawDy) < 8) return;
      lockedAxisRef.current = Math.abs(rawDx) > Math.abs(rawDy) ? 'x' : 'y';
      if (lockedAxisRef.current === 'y') {
        startRef.current = null;
        return;
      }
    }
    if (lockedAxisRef.current !== 'x') return;
    e.preventDefault();
    const clamped = Math.max(-MAX_PULL, Math.min(MAX_PULL, rawDx));
    setDx(clamped);
  };

  const handlePointerUp = () => {
    if (!onAdjust) return;
    if (lockedAxisRef.current !== 'x') {
      reset(false);
      return;
    }
    if (dx >= SWIPE_TRIGGER) {
      onAdjust(+1);
    } else if (dx <= -SWIPE_TRIGGER) {
      onAdjust(-1);
    }
    reset(true);
  };

  const handlePointerCancel = () => reset(false);

  const showAdd = dx > 0;
  const showRemove = dx < 0;
  const intensity = Math.min(1, Math.abs(dx) / SWIPE_TRIGGER);
  const isPastTrigger = Math.abs(dx) >= SWIPE_TRIGGER;

  return (
    <div className="relative overflow-hidden rounded-xl select-none">
      {/* Revealed by swiping right (add) and left (remove) */}
      <div
        className={`absolute inset-0 flex items-center pl-5 heading text-white bg-group-sky ${isPastTrigger ? '' : 'saturate-50'}`}
        style={{ opacity: showAdd ? intensity : 0 }}
        aria-hidden="true"
      >
        +1
      </div>
      <div
        className={`absolute inset-0 flex items-center justify-end pr-5 heading text-white bg-group-clay ${isPastTrigger ? '' : 'saturate-50'}`}
        style={{ opacity: showRemove ? intensity : 0 }}
        aria-hidden="true"
      >
        −1
      </div>
      {/* Foreground row */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className={`relative px-3 py-2 min-h-[60px] bg-gray-700 rounded-xl flex items-center gap-3 ${onAdjust ? 'cursor-grab active:cursor-grabbing' : ''}`}
        style={{
          transform: `translateX(${dx}px)`,
          transition: animating ? 'transform 180ms ease-out' : 'none',
          touchAction: 'pan-y',
        }}
      >
        <RecentChipThumb recent={recent} />
        <p className="text-white text-base font-medium flex-1 truncate">
          {recent.name}
        </p>
        {recent.count > 1 && (
          <span className="heading text-lg text-white">
            × <Count value={recent.count} />
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toast notifications
// ---------------------------------------------------------------------------
// Above the navigation, clear of the product view's close button; at the top
// while a full-screen flow keeps its Finish button at the bottom.
function Toasts({ toasts, atTop }) {
  return (
    <div
      className="toast-stack fixed left-3 right-3 z-[70] flex flex-col gap-2 pointer-events-none items-center md:left-[212px] md:right-auto md:w-[384px]"
      style={atTop
        ? { top: 'calc(env(safe-area-inset-top) + 12px)' }
        : { bottom: 'calc(var(--nav-h) + env(safe-area-inset-bottom) + 12px)' }}
    >
      {/* The newest few: a run of quick taps must not bury the list */}
      {toasts.slice(-3).map((t) => {
        const error = t.type === 'error';
        return (
          <div
            key={t.id}
            className={`relative rounded-2xl shadow-xl w-full max-w-sm pointer-events-auto overflow-hidden sheet-enter ${
              error ? 'bg-[#a81728] text-white' : 'bg-white text-gray-900'
            }`}
            role={error ? 'alert' : 'status'}
          >
            <div className="pl-4 pr-2 min-h-[52px] py-1 flex items-center gap-3">
              <span
                className={`flex-1 min-w-0 text-[15px] font-semibold ${t.onUndo ? 'truncate' : 'break-words'}`}
                title={t.message}
              >
                {t.message}
              </span>
              {t.onUndo && (
                <button onClick={t.onUndo} className="min-h-11 px-3 rounded-xl bg-gray-900 text-white font-bold flex-shrink-0">
                  Undo
                </button>
              )}
            </div>
            {t.type === 'undo' && (
              <div className="toast-timer h-1 bg-brand-orange" style={{ animation: 'toast-shrink 5s linear forwards' }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShoppingListOverlay
// Full-screen overlay that shows the HA-Storage shopping list, sorted by
// Finnish-grocery aisle, with smart suggestions for parent products and a
// quick-add bar that combines local fuzzy search, scraper fallback (top 4
// remote results) and a free-text "note" tail option.
// ---------------------------------------------------------------------------
/* ── Print store picker ─────────────────────────────────────────────────── */
// Bottom sheet asking which store the trip is for before printing. Store rows
// are derived from the availability data already on the list's products, so
// only stores relevant to this list appear. z-[60]: sits above the z-40
// shopping list overlay.
function PrintStorePicker({ stores, lastStoreId, onPick, onClose }) {
  const option = (key, selected, store, title, detail) => (
    <button
      key={key}
      type="button"
      onClick={() => onPick(store)}
      className={`w-full min-h-[64px] px-4 py-2 rounded-2xl flex items-center gap-3.5 text-left bg-gray-700 transition-colors hover:bg-gray-600 ${
        selected ? 'ring-2 ring-inset ring-brand-orange' : ''
      }`}
    >
      <Icon name={store ? 'store' : 'receipt'} size={26} />
      <span className="min-w-0">
        <span className="block text-base font-bold leading-tight truncate">{title}</span>
        <span className="block text-sm text-gray-300">{detail}</span>
      </span>
    </button>
  );
  return (
    <Sheet title="Print for which store?" onClose={onClose}>
      <div className="flex flex-col gap-2">
        {option('all', !lastStoreId, null, 'Whole list', 'Print everything, unfiltered')}
        {stores.map((s) => option(
          s.store_id, s.store_id === lastStoreId, s, s.name,
          `Carries ${s.carried}${s.unknown > 0 ? `, no data on ${s.unknown}` : ''}`,
        ))}
      </div>
    </Sheet>
  );
}

function ShoppingListOverlay({
  list,
  products,
  productGroups,
  scraperAvailable,
  recommendations,
  proposal,
  cadenceSuggestions,
  stockByProduct,
  bundles,
  onBundlePush,
  docked,
  onToggleDone,
  onStep,
  onDeleteItem,
  onClearDone,
  onAddByProduct,
  onAddByEan,
  onAddNote,
  onScanCode,
  onSwapToChild,
  onTogglePin,
  onAcceptProposalItem,
  onDismissProposal,
  onAcceptCadenceItem,
  onDismissCadence,
  onToast,
}) {
  // Proposal selection: per-row checkboxes are checked by default. We track
  // deselected product_ids so newly-arrived proposal rows are auto-selected
  // without needing to seed state on every change.
  const [deselectedProposalIds, setDeselectedProposalIds] = useState(() => new Set());
  const toggleProposalSelection = useCallback((productId) => {
    setDeselectedProposalIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }, []);
  const acceptSelectedProposal = useCallback(async () => {
    const selected = (proposal || []).filter((p) => !deselectedProposalIds.has(p.product_id));
    for (const item of selected) {
      // Sequential — each call mutates shoppingList state and toasts.
      // eslint-disable-next-line no-await-in-loop
      await onAcceptProposalItem?.(item.product_id, item.suggested_amount);
    }
    setDeselectedProposalIds(new Set());
  }, [proposal, deselectedProposalIds, onAcceptProposalItem]);

  // Cadence-suggestion selection — same default-checked pattern as the proposal.
  const [deselectedCadenceIds, setDeselectedCadenceIds] = useState(() => new Set());
  const toggleCadenceSelection = useCallback((productId) => {
    setDeselectedCadenceIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }, []);
  const acceptSelectedCadence = useCallback(async () => {
    const selected = (cadenceSuggestions || []).filter((c) => !deselectedCadenceIds.has(c.product_id));
    for (const item of selected) {
      // eslint-disable-next-line no-await-in-loop
      await onAcceptCadenceItem?.(item.product_id, item.suggested_amount);
    }
    setDeselectedCadenceIds(new Set());
  }, [cadenceSuggestions, deselectedCadenceIds, onAcceptCadenceItem]);

  // Bundle picker: chip tap fetches the detail, checklist mirrors the
  // proposal default-checked pattern (in-stock / on-list items start off).
  const [bundleDetail, setBundleDetail] = useState(null);
  const [bundleUnchecked, setBundleUnchecked] = useState(() => new Set());
  const [bundleBusy, setBundleBusy] = useState(false);
  const openBundle = useCallback(async (bundleId) => {
    try {
      const resp = await axios.get(`${API_BASE}/bundles/${bundleId}`);
      const detail = resp.data;
      setBundleUnchecked(new Set(
        (detail.items || [])
          .filter((i) => i.stock_amount > 0 || i.on_list)
          .map((i) => i.product_id),
      ));
      setBundleDetail(detail);
    } catch {
      onToast?.('Failed to load set', 'error');
    }
  }, [onToast]);
  const toggleBundleItem = useCallback((pid) => {
    setBundleUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  }, []);
  const confirmBundlePush = useCallback(async () => {
    if (!bundleDetail) return;
    const ids = (bundleDetail.items || [])
      .map((i) => i.product_id)
      .filter((pid) => !bundleUnchecked.has(pid));
    setBundleBusy(true);
    try {
      const ok = await onBundlePush?.(bundleDetail.id, ids);
      if (ok) setBundleDetail(null);
    } finally {
      setBundleBusy(false);
    }
  }, [bundleDetail, bundleUnchecked, onBundlePush]);

  // Indexes for fast lookups in render -------------------------------------
  const productById = useMemo(() => {
    const m = new Map();
    for (const p of products || []) m.set(p.id, p);
    return m;
  }, [products]);

  const groupById = useMemo(() => {
    const m = new Map();
    for (const g of productGroups || []) m.set(g.id, g);
    return m;
  }, [productGroups]);

  const bundleNameById = useMemo(() => {
    const m = new Map();
    for (const b of bundles || []) m.set(b.id, [b.emoji, b.name].filter(Boolean).join(' '));
    return m;
  }, [bundles]);

  // Children index: parent_id → array of ALL descendant products (variant
  // subtrees included: Juusto → cheddar → SKU). Used by the "usually bought"
  // chip strip so a category list row offers SKUs nested under variants.
  // Generic entries (concepts) are walked through but never offered as a chip.
  const childrenByParent = useMemo(() => {
    const direct = new Map();
    for (const p of products || []) {
      if (p.parent_id != null) {
        if (!direct.has(p.parent_id)) direct.set(p.parent_id, []);
        direct.get(p.parent_id).push(p);
      }
    }
    const m = new Map();
    const collect = (id, out, seen) => {
      for (const c of direct.get(id) ?? []) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        if (c.kind !== 'concept') out.push(c);
        collect(c.id, out, seen);
      }
    };
    for (const id of direct.keys()) {
      const out = [];
      collect(id, out, new Set([id]));
      out.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      m.set(id, out);
    }
    return m;
  }, [products]);

  // Estimated total of the open rows: packages to buy × the price of the
  // product to buy (Storage's buy hint). Rows without a stored price add
  // nothing — hence the "~" prefix.
  const estimatedTotal = useMemo(
    () => estimateShoppingTotal(list, productById),
    [list, productById],
  );

  // Sort + group the shopping list by Finnish aisle ------------------------
  const aisles = useMemo(() => {
    const buckets = new Map(); // aisleIdx → { idx, label, items: [] }
    for (const item of list || []) {
      // A generic row is shown, and shelved, as the product to buy.
      const product = productById.get(item.product_id);
      const shown = shownProduct(item, productById) ?? product;
      const groupId = shown?.product_group_id ?? product?.product_group_id;
      const groupName = groupId != null ? groupById.get(groupId)?.name : '';
      const aisle = aisleFor(groupName);
      if (!buckets.has(aisle.idx)) {
        buckets.set(aisle.idx, { idx: aisle.idx, label: aisle.label, items: [] });
      }
      buckets.get(aisle.idx).items.push({
        item,
        product,
        shown,
        groupName: groupName || '',
      });
    }
    const out = [...buckets.values()].sort((a, b) => a.idx - b.idx);
    for (const bucket of out) {
      bucket.items.sort((a, b) => {
        // done items sink to the bottom of their aisle
        const da = a.item.done ? 1 : 0;
        const db = b.item.done ? 1 : 0;
        if (da !== db) return da - db;
        const ga = (a.groupName || '').localeCompare(b.groupName || '');
        if (ga !== 0) return ga;
        const na = a.shown?.name ?? a.item.ha_item_name ?? '';
        const nb = b.shown?.name ?? b.item.ha_item_name ?? '';
        return na.localeCompare(nb);
      });
    }
    return out;
  }, [list, productById, groupById]);

  // What each store carries of the open rows; the best one heads the list.
  const coverage = useMemo(() => storeCoverage(list, productById), [list, productById]);
  const bestStore = coverage.stores[0];
  const [comparing, setComparing] = useState(false);

  const doneCount = (list || []).filter((i) => i.done).length;

  // Stores relevant to this list, with per-store coverage counts for the
  // print picker. carried/notCarried come from availability rows; unknown is
  // everything the store has no verdict on (notes included).
  const printStores = useMemo(() => {
    const byId = new Map();
    let total = 0;
    for (const item of list || []) {
      total += 1;
      const product = shownProduct(item, productById);
      if (!product || product.name === NOTE_SENTINEL_NAME) continue;
      for (const s of product.stores || []) {
        if (!byId.has(s.store_id)) {
          byId.set(s.store_id, { store_id: s.store_id, name: s.name, carried: 0, notCarried: 0 });
        }
        const row = byId.get(s.store_id);
        if (s.available) row.carried += 1;
        else row.notCarried += 1;
      }
    }
    return [...byId.values()]
      .map((r) => ({ ...r, unknown: total - r.carried - r.notCarried }))
      .sort((a, b) => b.carried - a.carried || a.name.localeCompare(b.name));
  }, [list, productById]);

  const [printPickerOpen, setPrintPickerOpen] = useState(false);
  const [lastPrintStoreId, setLastPrintStoreId] = useState(() => {
    try {
      return localStorage.getItem('stock.printStore') || '';
    } catch {
      return '';
    }
  });

  const [printing, setPrinting] = useState(false);
  // store = null prints the whole list (old behavior, and what the HA
  // ha_print.shopping_list service keeps doing); a store object filters to
  // what that store carries. Unknowns land in a trailing "Unknown" aisle
  // so nothing silently disappears from a paper list.
  const handlePrint = useCallback(async (store) => {
    if (printing) return;
    setPrinting(true);
    try {
      const unknownItems = [];
      const outAisles = [];
      for (const bucket of aisles) {
        const kept = [];
        for (const { item, product, shown } of bucket.items) {
          const isNote = product?.name === NOTE_SENTINEL_NAME;
          const row = printRow(item, shown ?? product);
          if (!store) {
            kept.push(row);
            continue;
          }
          const entry = !isNote
            ? ((shown ?? product)?.stores || []).find((s) => s.store_id === store.store_id)
            : null;
          if (entry?.available) kept.push(row);
          else if (entry) continue; // store explicitly doesn't carry it
          else unknownItems.push(row); // no data for this store, or a note
        }
        if (kept.length > 0) outAisles.push({ label: bucket.label, items: kept });
      }
      if (unknownItems.length > 0) outAisles.push({ label: 'Unknown', items: unknownItems });
      if (outAisles.length === 0) {
        onToast?.('Nothing to print for this store', 'error');
        return;
      }
      const payload = {
        aisles: outAisles,
        done_filter: 'strike',
        ...(store ? { title: `Shopping list — ${store.name}` } : {}),
      };
      const r = await axios.post(`${PRINT_API}/print/shopping-list`, payload);
      onToast?.(`Printed (${r.data.items_printed ?? 0})`, 'success');
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'unknown error';
      onToast?.(`Print failed: ${msg}`, 'error');
    } finally {
      setPrinting(false);
    }
  }, [aisles, printing, onToast]);

  const handlePickPrintStore = useCallback((store) => {
    setPrintPickerOpen(false);
    const id = store?.store_id ?? '';
    setLastPrintStoreId(id);
    try {
      localStorage.setItem('stock.printStore', id);
    } catch {
      // private mode / quota — preference just won't persist
    }
    handlePrint(store);
  }, [handlePrint]);

  const sectionTitle = (icon, title, note) => (
    <div className="px-4 pt-6 pb-2">
      <h2 className="heading text-lg flex items-center gap-2"><Icon name={icon} size={20} className="text-gray-400" /> {title}</h2>
      {note && <p className="text-sm text-gray-400 mt-0.5">{note}</p>}
    </div>
  );

  // Suggestions and Recurring purchases: the same checklist, other reasons.
  const suggestionList = ({ icon, title, note, rows, deselected, onToggle, onDismiss, onAccept }) => (
    <section>
      <div className="flex items-start justify-between pr-2">
        {sectionTitle(icon, title, note)}
        <button type="button" onClick={onDismiss} className="btn-text mt-4 text-[15px]">Dismiss</button>
      </div>
      <ul className="bg-gray-800 divide-y divide-gray-700/60">
        {rows.map((r) => (
          <li key={r.id}>
            <label className="flex items-center gap-3 px-4 min-h-[60px] py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!deselected.has(r.id)}
                onChange={() => onToggle(r.id)}
                className="h-5 w-5 flex-shrink-0 accent-brand-orange"
              />
              <span className="flex-1 min-w-0">
                <span className="block text-base font-medium leading-tight break-words">{r.name}</span>
                <span className="block text-sm text-gray-400">{r.detail}</span>
              </span>
              <span className={`heading text-[15px] whitespace-nowrap ${r.urgent ? 'text-danger' : ''}`}>{r.when}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="px-4 pt-3">
        <button type="button" onClick={onAccept} disabled={rows.every((r) => deselected.has(r.id))} className="btn-quiet w-full">
          Add selected
        </button>
      </div>
    </section>
  );

  return (
    <div className={`page ${docked ? 'md:left-auto md:w-[384px] bg-gray-950 border-l border-gray-700' : ''}`}>
      <div className={`flex-1 min-h-0 flex flex-col w-full ${docked ? '' : 'max-w-2xl mx-auto'}`}>
        <header
          className="pl-4 pr-2 pb-2 flex items-center gap-1"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 14px)' }}
        >
          <h1 className={`heading flex-1 min-w-0 truncate ${docked ? 'text-2xl' : 'text-[27px]'}`}>Shopping list</h1>
          {doneCount > 0 && (
            <button onClick={onClearDone} className="btn-quiet min-h-11 px-3 text-[15px]" title="Remove the ticked rows">
              Clear {doneCount}<span className="sr-only"> done</span>
            </button>
          )}
          <button
            onClick={() => setPrintPickerOpen(true)}
            disabled={printing || (list || []).length === 0}
            className="icon-btn"
            aria-label={printing ? 'Printing' : 'Print'}
            title="Print on receipt paper"
          >
            <Icon name="print" className={printing ? 'animate-pulse' : ''} />
          </button>
        </header>
        {printPickerOpen && (
          <PrintStorePicker
            stores={printStores}
            lastStoreId={lastPrintStoreId}
            onPick={handlePickPrintStore}
            onClose={() => setPrintPickerOpen(false)}
          />
        )}

        <ShoppingQuickAdd
          products={products}
          scraperAvailable={scraperAvailable}
          onAddByProduct={onAddByProduct}
          onAddByEan={onAddByEan}
          onAddNote={onAddNote}
          onScanCode={onScanCode}
        />

        <main className="flex-1 min-h-0 overflow-y-auto pb-8">
          {(bestStore || estimatedTotal > 0) && (
            <StoreSummary
              coverage={coverage}
              estimatedTotal={estimatedTotal}
              onCompare={() => setComparing(true)}
            />
          )}

          {(list || []).length === 0 ? (
            <div className="flex flex-col items-center text-center pt-14 pb-6 px-6">
              <span className="flex items-end">
                <Pack name="carton" height={96} className="-rotate-6" />
                <Pack name="apple" height={78} />
                <Pack name="jar" height={92} className="rotate-6" />
              </span>
              <p className="heading text-xl mt-5">Nothing to buy</p>
              <p className="text-gray-400 mt-1">Search above to add a product or a note.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {aisles.map((aisle) => {
                const look = groupLook(aisle.label);
                return (
                  <section key={aisle.idx} className="bg-gray-800">
                    <h2
                      className="heading sticky top-0 z-[5] text-[15px] leading-[30px] px-4 text-white"
                      style={{ backgroundColor: look.color }}
                    >
                      {aisle.label}
                    </h2>
                    <ul className="divide-y divide-gray-700/60">
                      {aisle.items.map(({ item, product, shown }) => (
                        <ShoppingListRow
                          key={item.id}
                          item={item}
                          product={product}
                          shown={shown}
                          look={look}
                          stockAmount={product?.kind === 'concept'
                            ? (product.subtree_amount ?? 0)
                            : (stockByProduct?.get(item.product_id) ?? 0)}
                          variants={variantChips(childrenByParent.get(item.product_id) ?? [])}
                          bestStore={bestStore}
                          bundleName={item.bundle_id != null ? bundleNameById.get(item.bundle_id) : null}
                          onToggleDone={onToggleDone}
                          onDeleteItem={onDeleteItem}
                          onStep={onStep}
                          onSwapToChild={onSwapToChild}
                          onTogglePin={onTogglePin}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}

          {/* Sets — quick-add bundles managed in HA-recipes */}
          {(bundles || []).length > 0 && (
            <section>
              {sectionTitle('clipboard', 'Sets')}
              <div className="flex gap-2 overflow-x-auto scrollbar-hide px-4 py-1">
                {bundles.map((b) => (
                  <button key={b.id} type="button" onClick={() => openBundle(b.id)} className="btn-quiet min-h-11 flex-shrink-0 text-[15px]">
                    {bundleNameById.get(b.id)}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Recommendations — recently fully-consumed products not kept in stock */}
          {(recommendations || []).length > 0 && (
            <section>
              {sectionTitle('repeat', 'Recently used up', 'Tap one to add it to the list.')}
              <ul className="bg-gray-800 divide-y divide-gray-700/60">
                {recommendations.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onAddByProduct?.(p)}
                      className="w-full px-4 min-h-[66px] py-2 flex items-center gap-3 text-left transition-colors hover:bg-gray-700 active:bg-gray-700"
                    >
                      <ProductThumbnail imageUrl={thumbUrl(p.picture_filename)} name="" look={groupLook(groupById.get(p.product_group_id)?.name)} />
                      <span className="flex-1 min-w-0 text-base font-medium leading-tight line-clamp-2 break-words">{p.name}</span>
                      <Icon name="plus" className="text-brand-orange" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Predictive proposal based on consumption velocity */}
          {(proposal || []).length > 0 && suggestionList({
            icon: 'soon',
            title: 'Running out soon',
            note: 'At the current rate of use.',
            rows: proposal.map((p) => ({
              id: p.product_id,
              name: p.product_name,
              detail: `Uses ${fmtQty(p.weekly_rate)} a week, ${fmtQty(p.current_qty)} in stock, buy ${fmtQty(p.suggested_amount)}`,
              when: `in ${Math.max(0, Math.round(p.days_to_zero))} d`,
              urgent: p.days_to_zero <= 2,
            })),
            deselected: deselectedProposalIds,
            onToggle: toggleProposalSelection,
            onDismiss: onDismissProposal,
            onAccept: acceptSelectedProposal,
          })}

          {/* Products due for restock by purchase cadence */}
          {(cadenceSuggestions || []).length > 0 && suggestionList({
            icon: 'repeat',
            title: 'Recurring purchases',
            note: 'Due by their usual purchase interval.',
            rows: cadenceSuggestions.map((c) => ({
              id: c.product_id,
              name: c.product_name,
              detail: `${c.reasoning}, buy ${fmtQty(c.suggested_amount)}`,
              when: c.days_until_expected < 0 ? 'overdue' : `in ≈${Math.max(0, Math.round(c.days_until_expected))} d`,
              urgent: c.days_until_expected < 0,
            })),
            deselected: deselectedCadenceIds,
            onToggle: toggleCadenceSelection,
            onDismiss: onDismissCadence,
            onAccept: acceptSelectedCadence,
          })}
        </main>
      </div>

      {comparing && <CompareStores coverage={coverage} onClose={() => setComparing(false)} />}

      {bundleDetail && (
        <Sheet title={[bundleDetail.emoji, bundleDetail.name].filter(Boolean).join(' ')} onClose={() => !bundleBusy && setBundleDetail(null)}>
          <p className="text-gray-400 mb-3">Choose which products to add to the list.</p>
          <ul className="divide-y divide-gray-700 mb-5">
            {(bundleDetail.items || []).map((item) => (
              <li key={item.id}>
                <label className="flex items-center gap-3 min-h-[52px] py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!bundleUnchecked.has(item.product_id)}
                    onChange={() => toggleBundleItem(item.product_id)}
                    className="h-5 w-5 flex-shrink-0 accent-brand-orange"
                  />
                  <span className="flex-1 min-w-0 break-words leading-tight">{item.product_name}</span>
                  <span className="text-sm text-warn whitespace-nowrap">
                    {item.on_list ? 'On the list' : item.stock_amount > 0 ? 'In stock' : ''}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={confirmBundlePush}
              disabled={bundleBusy || (bundleDetail.items || []).every((i) => bundleUnchecked.has(i.product_id))}
              className="btn-primary"
            >
              {bundleBusy ? 'Adding…' : 'Add to list'}
            </button>
            <button type="button" onClick={() => setBundleDetail(null)} disabled={bundleBusy} className="btn-text">Cancel</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

// "All 6" / "5 of 6".
function coverageText(store, total) {
  return store.carried === total ? `All ${total}` : `${store.carried} of ${total}`;
}

// One line in place of a strip of store chips on every row: the best store for
// this list, the estimated price, and the way to the comparison.
function StoreSummary({ coverage, estimatedTotal, onCompare }) {
  const { total, stores } = coverage;
  const best = stores[0];
  const price = estimatedTotal > 0 ? `About ${Math.round(estimatedTotal)} €` : '';
  if (!best) return <p className="px-4 pb-3 text-gray-400">{price}</p>;
  const more = stores.length > 1 ? `compare ${stores.length} stores` : 'see details';
  return (
    <div className="px-4 pb-3">
      <button onClick={onCompare} className="w-full min-h-[62px] px-4 py-2.5 rounded-2xl bg-gray-700 flex items-center gap-3 text-left transition-colors hover:bg-gray-600 active:bg-gray-600">
        <span className="flex-1 min-w-0">
          <span className="block text-[17px] font-bold leading-tight">
            {best.name} has {best.carried === total ? `all ${total}` : `${best.carried} of ${total}`}
          </span>
          <span className="block text-sm text-gray-300 mt-0.5">{price ? `${price}, ${more}` : more.charAt(0).toUpperCase() + more.slice(1)}</span>
        </span>
        <Icon name="next" size={20} />
      </button>
    </div>
  );
}

function CompareStores({ coverage, onClose }) {
  const { total, stores } = coverage;
  const names = (list) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} and ${list.length - 2} more` : list.join(', '));
  return (
    <Sheet title="Compare stores" onClose={onClose}>
      <ul className="-mx-5 divide-y divide-gray-700">
        {stores.map((s) => (
          <li key={s.store_id} className="px-5 py-3.5">
            <p className="flex items-baseline justify-between gap-3 text-[17px] font-bold">
              <span className="min-w-0 break-words">{s.name}</span>
              <span className="whitespace-nowrap">{coverageText(s, total)}</span>
            </p>
            <div className="flex h-2.5 my-2 rounded overflow-hidden bg-gray-900" aria-hidden="true">
              <span className="bg-brand-orange" style={{ width: `${(s.carried / total) * 100}%` }} />
              <span className="bg-gray-600" style={{ width: `${(s.unknown.length / total) * 100}%` }} />
            </div>
            {s.carried === total && <p className="text-sm text-gray-400">Everything on your list</p>}
            {s.missing.length > 0 && <p className="text-sm text-warn">Missing {names(s.missing)}</p>}
            {s.unknown.length > 0 && <p className="text-sm text-gray-400">No data on {names(s.unknown)}</p>}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// UseSoonOverlay
// Full-screen list of stock entries closest to their best_before_date. Sorted
// expired-first, then by remaining days ascending. Tap an item to open the
// existing ProductDetailOverlay (consume / open / mark spoiled all live there).
// ---------------------------------------------------------------------------
function UseSoonOverlay({
  entries,
  products,
  productGroups,
  docked,
  onPickProduct,
  unitAbbrById,
}) {
  const productById = useMemo(() => {
    const m = new Map();
    for (const p of products || []) m.set(p.id, p);
    return m;
  }, [products]);

  const rows = useMemo(() => {
    const now = new Date();
    // Aggregate lots by (product_id, best_before_date) so e.g. three bread lots
    // all expiring on the same day collapse into one row showing "3 · expires X"
    // instead of three identical lines. The tap target is per-product anyway.
    // Dedup by lot id first — defensive against any caller that unions overlapping
    // /stock/entries responses (we no longer do, but stock entries with the same
    // primary key must only count once).
    const seenLotIds = new Set();
    const groups = new Map();
    for (const e of entries || []) {
      if (!e.best_before_date) continue;
      if (e.id != null) {
        if (seenLotIds.has(e.id)) continue;
        seenLotIds.add(e.id);
      }
      const key = `${e.product_id}:${e.best_before_date}`;
      const amount = Number(e.amount) || 0;
      const existing = groups.get(key);
      if (existing) {
        existing.amount += amount;
      } else {
        groups.set(key, {
          id: key,
          product_id: e.product_id,
          best_before_date: e.best_before_date,
          amount,
          product: productById.get(e.product_id),
        });
      }
    }
    return Array.from(groups.values())
      .map((row) => {
        return { ...row, days_left: daysUntil(row.best_before_date, now) };
      })
      .sort((a, b) => a.days_left - b.days_left);
  }, [entries, productById]);

  const groupNameById = useMemo(
    () => new Map((productGroups || []).map((g) => [g.id, g.name])),
    [productGroups],
  );

  const dayText = (days) => {
    if (days < -1) return `${-days} days ago`;
    if (days === -1) return 'Yesterday';
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    return `${days} days`;
  };

  const sections = [
    { title: 'Past date', color: '#a81728', rows: rows.filter((r) => r.days_left < 0) },
    { title: 'Next two days', color: '#a93510', rows: rows.filter((r) => r.days_left >= 0 && r.days_left <= 2) },
    { title: 'This week', color: '#0a6658', rows: rows.filter((r) => r.days_left > 2 && r.days_left <= 7) },
    { title: 'Later', color: '#1c4f9f', rows: rows.filter((r) => r.days_left > 7) },
  ].filter((sec) => sec.rows.length > 0);

  return (
    <div className={`page overflow-y-auto ${docked ? 'md:right-[384px]' : ''}`}>
      <div className="w-full max-w-2xl mx-auto md:px-4 pb-8">
        <header className="px-4 md:px-0 pb-4" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 18px)' }}>
          <h1 className="heading text-[30px]">Use soon</h1>
        </header>
        {sections.length === 0 ? (
          <div className="flex flex-col items-center text-center py-14 px-6">
            <Pack name="apple" height={110} />
            <p className="heading text-xl mt-5">Nothing expires soon</p>
            <p className="text-gray-400 mt-1">No dates to worry about this week.</p>
          </div>
        ) : (
          sections.map((sec) => (
            <section key={sec.title} className="bg-gray-800 mb-2.5">
              <h2 className="heading sticky top-0 z-[5] text-[17px] leading-[42px] px-4 text-white" style={{ backgroundColor: sec.color }}>
                {sec.title}
              </h2>
              <ul className="divide-y divide-gray-700/60">
                {sec.rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => onPickProduct?.(row.product_id)}
                      className="w-full min-h-[72px] px-4 py-2 flex items-center gap-3 text-left transition-colors hover:bg-gray-700 active:bg-gray-700"
                    >
                      <ProductThumbnail
                        imageUrl={thumbUrl(row.product?.picture_filename)}
                        name=""
                        look={groupLook(groupNameById.get(row.product?.product_group_id))}
                      />
                      <span className="flex-1 min-w-0">
                        <span className="text-base font-medium leading-tight line-clamp-2 break-words">{row.product?.name ?? `Product #${row.product_id}`}</span>
                        <span className="block text-sm text-gray-400">
                          {qtyText(row.amount, row.product, unitAbbrById)}, best before{' '}
                          {new Date(`${row.best_before_date.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                      </span>
                      <span className={`heading text-[15px] whitespace-nowrap ${row.days_left < 0 ? 'text-danger' : row.days_left <= 2 ? 'text-warn' : ''}`}>{dayText(row.days_left)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ReceiptModal
// One-shot file/camera picker → POST /receipts/parse → editable confirmation
// sheet → POST /receipts/commit. Image stays in memory (no upload/storage).
// ---------------------------------------------------------------------------
function ReceiptArt({ reading = false }) {
  return (
    <span className="relative" aria-hidden="true">
      <svg viewBox="0 0 110 140" width="110" height="140" className="-rotate-3">
        <path d="M8 4h94v128l-11.750-9-11.750 9-11.750-9-11.750 9-11.750-9-11.750 9-11.750-9L8 132z" fill="#ffffff" />
        <path d="M22 26h40M22 44h52M22 62h34M22 80h46" stroke="#b9abc4" strokeWidth="6" strokeLinecap="round" />
        <path d="M84 44h6M78 62h12M84 80h6" stroke="#ea5410" strokeWidth="6" strokeLinecap="round" />
        <path d="M22 104h68" stroke="#140c1a" strokeWidth="8" strokeLinecap="round" />
      </svg>
      {reading && <span className="scan-line absolute -left-4 -right-4 top-14 h-[3px] rounded bg-brand-orange" />}
    </span>
  );
}

function ReceiptModal({ products, onClose, onCommitted, onToast }) {
  const [interactive, setInteractive] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setInteractive(true), 350);
    return () => clearTimeout(id);
  }, []);

  // 'pick' → waiting for image, 'parsing' → AI in flight, 'review' → user
  // confirms parsed lines, 'committing' → batch add in flight.
  const [phase, setPhase] = useState('pick');
  const [error, setError] = useState(null);
  const [parsed, setParsed] = useState(null);
  // Per-line UI overrides keyed by line index: { ignored, qty, productId }
  const [overrides, setOverrides] = useState({});

  const productById = useMemo(() => {
    const m = new Map();
    for (const p of products || []) m.set(p.id, p);
    return m;
  }, [products]);

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file.');
      return;
    }
    setError(null);
    setPhase('parsing');
    try {
      const b64 = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => {
          const result = fr.result;
          // Strip "data:image/jpeg;base64," prefix
          const comma = String(result).indexOf(',');
          resolve(comma >= 0 ? String(result).slice(comma + 1) : String(result));
        };
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(file);
      });
      const resp = await axios.post(`${API_BASE}/receipts/parse`, {
        image_b64: b64,
        mime_type: file.type,
      });
      setParsed(resp.data);
      // Seed overrides: skip lines with no suggestion by default
      const seed = {};
      (resp.data?.lines || []).forEach((line, idx) => {
        seed[idx] = {
          ignored: line.suggested_product_id == null,
          qty: line.qty || 1,
          productId: line.suggested_product_id ?? null,
          unitId: line.suggested_unit_id ?? null,
        };
      });
      setOverrides(seed);
      setPhase('review');
    } catch (err) {
      const detail = err?.response?.data?.detail || err?.response?.data?.error || err.message;
      const status = err?.response?.status;
      if (status === 503) {
        setError(`AI is not configured: ${detail}`);
      } else if (status === 502) {
        setError(`Failed to read the receipt: ${detail}`);
      } else {
        setError(detail || 'Failed to process the image.');
      }
      setPhase('pick');
    }
  }, []);

  const handleCommit = useCallback(async () => {
    if (!parsed) return;
    const linesToCommit = receiptCommitLines(parsed.lines, overrides);
    if (linesToCommit.length === 0) {
      setError('Select at least one line.');
      return;
    }
    setError(null);
    setPhase('committing');
    try {
      const resp = await axios.post(`${API_BASE}/receipts/commit`, {
        lines: linesToCommit,
      });
      const body = resp.data;
      onToast?.(`${body.added} line${body.added === 1 ? '' : 's'} added${body.failed ? ` (${body.failed} failed)` : ''}`, body.failed ? 'error' : 'success');
      onCommitted?.(body.added || 0);
      if (body.failed > 0) {
        // Keep the failed lines open: mark the ones that went through as
        // ignored (so pressing Add again cannot add them twice) and show the
        // errors in place of closing.
        const { succeeded } = receiptCommitOutcome(parsed.lines, overrides, body.errors);
        const succeededSet = new Set(succeeded);
        setOverrides((prev) => {
          const next = { ...prev };
          for (const idx of succeededSet) {
            if (next[idx]) next[idx] = { ...next[idx], ignored: true };
          }
          return next;
        });
        const errText = receiptCommitErrorText(parsed.lines, overrides, body.errors).join('\n');
        setError(errText || `${body.failed} line(s) failed to add.`);
        setPhase('review');
        return;
      }
      onClose?.();
    } catch (err) {
      setError(err?.response?.data?.detail ?? 'Failed to add.');
      setPhase('review');
    }
  }, [parsed, overrides, onCommitted, onClose, onToast]);

  const setLineField = (idx, patch) => {
    setOverrides((prev) => ({ ...prev, [idx]: { ...prev[idx], ...patch } }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-gray-900 flex flex-col overlay-enter"
      style={{ pointerEvents: interactive ? 'auto' : 'none', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <header className="w-full max-w-2xl mx-auto px-2 py-3 flex items-center gap-1">
        <button onClick={onClose} className="icon-btn" aria-label="Close">
          <Icon name="back" />
        </button>
        <h1 className="heading text-[26px]">Scan receipt</h1>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto w-full max-w-2xl mx-auto px-4 pb-6">
        {error && (
          <div role="alert" className="mb-4 px-4 py-3 bg-[#a81728] text-white font-medium rounded-2xl whitespace-pre-line">
            {error}
          </div>
        )}

        {phase === 'pick' && (
          <div className="flex flex-col items-center text-center pt-10">
            <ReceiptArt />
            <p className="text-gray-300 my-6 max-w-sm">
              Take a photo of the receipt or choose one. AI reads the lines and suggests matching products.
            </p>
            <label className="btn-primary inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-white">
              <Icon name="receipt" /> Choose image
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFile(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>
        )}

        {phase === 'parsing' && (
          <div className="flex flex-col items-center gap-5 pt-10 text-gray-300" role="status">
            <ReceiptArt reading />
            <p>Reading receipt…</p>
          </div>
        )}

        {(phase === 'review' || phase === 'committing') && parsed && (
          <>
            <p className="mb-3 text-gray-400">
              {[
                `${(parsed.lines || []).length} lines read`,
                parsed.store !== 'unknown' && parsed.store ? `from ${parsed.store}` : null,
                parsed.date ? `on ${parsed.date}` : null,
              ].filter(Boolean).join(' ')}
            </p>
            <ul className="bg-gray-800 rounded-2xl divide-y divide-gray-700/60">
              {(parsed.lines || []).map((line, idx) => {
                const ov = overrides[idx] || {};
                const matchedProduct = ov.productId ? productById.get(ov.productId) : null;
                return (
                  <li
                    key={idx}
                    className={`px-4 py-2.5 transition-opacity ${ov.ignored ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={!ov.ignored}
                        onChange={(e) => setLineField(idx, { ignored: !e.target.checked })}
                        className="h-5 w-5 flex-shrink-0 accent-brand-orange"
                        aria-label={`Include line ${idx + 1}`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-base leading-tight font-medium break-words">
                          {matchedProduct?.name ?? 'No match, skipped'}
                        </p>
                        <p className="text-sm text-gray-400 break-words">
                          {line.raw_text}
                          {line.price > 0 && <>, {Number(line.price).toFixed(2).replace('.', ',')} €</>}
                          {line.confidence > 0 && (
                            <>, {Math.round(line.confidence * 100)}% sure</>
                          )}
                        </p>
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Amount, line ${idx + 1}`}
                        value={ov.qty}
                        onChange={(e) => setLineField(idx, { qty: e.target.value })}
                        disabled={ov.ignored}
                        className="field w-[72px] px-3 text-right disabled:opacity-50"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={phase === 'committing'}
                className="btn-quiet"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={phase === 'committing'}
                className="btn-primary"
              >
                {phase === 'committing' ? 'Adding…' : 'Add to stock'}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShoppingQuickAdd
// Search bar that combines local fuzzy search, scraper fallback (when local
// has no hits and query length ≥ 3) and a free-text "Add as note" tail row.
// ---------------------------------------------------------------------------
function ShoppingQuickAdd({
  products,
  scraperAvailable,
  onAddByProduct,
  onAddByEan,
  onAddNote,
  onScanCode,
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [scraperDebounced, setScraperDebounced] = useState('');
  const [scraperResults, setScraperResults] = useState([]);
  const [scraperLoading, setScraperLoading] = useState(false);
  const [scraperError, setScraperError] = useState(null);
  const inputRef = useRef(null);
  const reqIdRef = useRef(0);

  // Local fuzzy: short debounce so suggestions feel snappy.
  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(id);
  }, [query]);

  // Scraper search: longer debounce — the K-Ruoka pipeline only handles one
  // search at a time and returns 409 (busy) if a request lands while another
  // is in flight. Wait until the user has stopped typing for 2s before
  // hitting the network.
  useEffect(() => {
    if (scraperDebounced && !query.trim()) {
      // Input cleared — drop the pending scraper query immediately so stale
      // results disappear without waiting out the 2s timer.
      setScraperDebounced('');
      return undefined;
    }
    const id = setTimeout(() => setScraperDebounced(query.trim()), 2000);
    return () => clearTimeout(id);
  }, [query, scraperDebounced]);

  // Local fuzzy results: top 8 active products by score.
  const localResults = useMemo(() => {
    if (!debounced) return [];
    const out = [];
    for (const p of products || []) {
      if (p.active === 0) continue;
      // Hide the note sentinel from suggestions — it's an implementation
      // detail used to back free-text rows.
      if (p.name === NOTE_SENTINEL_NAME) continue;
      const score = fuzzyScore(debounced, p.name);
      if (score >= 50) out.push({ p, score });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 8).map((x) => x.p);
  }, [debounced, products]);

  // Scraper search: ALWAYS fires (when scraper is available + query is
  // substantive) so the user can find products that aren't in the local DB
  // even when their query has near-misses among local products.
  // The scraper uses fire-and-poll: POST /search returns {task_id, status:
  // "running"}, then we poll GET /task/{id} until status === "done".
  // Driven by `scraperDebounced` (2s pause) — the scraper accepts only one
  // job at a time and returns 409 if hammered mid-typing.
  useEffect(() => {
    if (!scraperAvailable) {
      setScraperResults([]);
      setScraperError(null);
      setScraperLoading(false);
      return;
    }
    if (!scraperDebounced || scraperDebounced.length < 3) {
      setScraperResults([]);
      setScraperError(null);
      setScraperLoading(false);
      return;
    }
    const myId = ++reqIdRef.current;
    let cancelled = false;
    let pollTimer = null;
    let retryTimer = null;
    setScraperLoading(true);
    setScraperError(null);

    const finish = (data) => {
      if (cancelled || myId !== reqIdRef.current) return;
      const found = Array.isArray(data?.products) ? data.products.slice(0, 4) : [];
      setScraperResults(found);
      if (data?.success === false && data?.error) {
        setScraperError(String(data.error));
      }
      setScraperLoading(false);
    };
    const fail = (err) => {
      if (cancelled || myId !== reqIdRef.current) return;
      setScraperError(
        err?.response?.data?.detail ?? err?.message ?? 'Search failed',
      );
      setScraperResults([]);
      setScraperLoading(false);
    };

    const POLL_INTERVAL = 600;
    // Counted from when the scraper takes the search, not from the first try:
    // waiting out a busy scraper must not eat the search's own time.
    let pollDeadline = 0;

    const pollOnce = (taskId) => {
      if (cancelled || myId !== reqIdRef.current) return;
      if (Date.now() > pollDeadline) {
        fail(new Error('Timed out'));
        return;
      }
      axios
        .get(`${SCRAPER_API}/task/${taskId}`, { timeout: 10_000 })
        .then((res) => {
          if (cancelled || myId !== reqIdRef.current) return;
          const status = res.data?.status;
          if (status === 'done' || status === 'completed' || status === 'success') {
            finish(res.data);
          } else if (status === 'error' || status === 'failed') {
            fail(new Error(res.data?.error ?? 'Search failed'));
          } else {
            pollTimer = setTimeout(() => pollOnce(taskId), POLL_INTERVAL);
          }
        })
        .catch(fail);
    };

    let busyRetries = 0;
    const startSearch = () => {
      if (cancelled || myId !== reqIdRef.current) return;
      axios
        .post(
          `${SCRAPER_API}/search`,
          { query: scraperDebounced, max_products: 50 },
          { timeout: 15_000 },
        )
        .then((res) => {
          if (cancelled || myId !== reqIdRef.current) return;
          const data = res.data;
          // Older / synchronous deployments may already include products.
          if (Array.isArray(data?.products)) {
            finish(data);
            return;
          }
          if (data?.task_id) {
            pollDeadline = Date.now() + 30_000;
            pollOnce(data.task_id);
          } else {
            finish(data ?? {});
          }
        })
        .catch((err) => {
          // 409 = scraper busy with another job (a previous search, or
          // Storage's background product search): wait it out for a while.
          const delay = err?.response?.status === 409 ? busyRetryDelay(busyRetries) : null;
          if (delay != null) {
            busyRetries += 1;
            retryTimer = setTimeout(startSearch, delay);
            return;
          }
          fail(err);
        });
    };
    startSearch();

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [scraperDebounced, scraperAvailable]);

  const reset = () => {
    setQuery('');
    setDebounced('');
    setScraperDebounced('');
    setScraperResults([]);
    setScraperError(null);
  };

  const handleAddProduct = (p) => {
    onAddByProduct(p);
    reset();
    inputRef.current?.focus();
  };
  const handleAddEan = (sp) => {
    onAddByEan(sp);
    reset();
    inputRef.current?.focus();
  };
  // Keep the typed note when adding it fails; ignore repeat submits while
  // one is in flight so a double Enter does not add the note twice.
  const noteInFlightRef = useRef(false);
  const handleAddNote = async () => {
    const text = query.trim();
    if (!text || noteInFlightRef.current) return;
    noteInFlightRef.current = true;
    try {
      if (await submitNote(text, onAddNote)) reset();
    } finally {
      noteInFlightRef.current = false;
    }
    inputRef.current?.focus();
  };

  // Enter / Go adds the best product match, or the text as a note. With the
  // hardware scanner on, a barcode it typed into this (focused) box is routed
  // as a scan instead; the box lets go of focus so the next scan reaches the
  // App-level scanner input.
  const handleKeyDown = (e) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    const text = query.trim();
    if (!text) return;
    const p = topProduct(text, products, fuzzyScore, NOTE_SENTINEL_NAME);
    const action = enterAction(text, { hardware: !!onScanCode, hasProduct: !!p });
    if (action === 'scan') {
      reset();
      inputRef.current?.blur();
      onScanCode(text);
    } else if (action === 'product') handleAddProduct(p);
    else handleAddNote();
  };

  const showSuggestions = debounced.length > 0;

  const resultClass = 'w-full min-h-[64px] px-3 py-2 flex items-center gap-3 text-left transition-colors hover:bg-gray-700 active:bg-gray-700';

  return (
    <div className="relative z-20 px-4 pb-3">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search or add a product"
          aria-label="Search or add a product"
          className="field w-full pl-11 pr-12 bg-gray-800"
          autoComplete="off"
          inputMode="search"
        />
        <Icon name="search" size={21} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        {query && (
          <button onClick={reset} className="icon-btn absolute right-0.5 top-0.5 text-gray-400" aria-label="Clear search">
            <Icon name="close" size={20} />
          </button>
        )}
      </div>

      {/* Over the list, so the rows below do not jump while typing */}
      {showSuggestions && (
        <div className="absolute left-4 right-4 top-[54px] max-h-[60vh] overflow-y-auto rounded-2xl bg-gray-800 border border-gray-600 shadow-2xl divide-y divide-gray-700/60">
          {localResults.map((p) => (
            <button key={`p-${p.id}`} onClick={() => handleAddProduct(p)} className={resultClass}>
              <ProductThumbnail imageUrl={thumbUrl(p.picture_filename)} name="" />
              <span className="flex-1 min-w-0">
                <span className="text-base font-medium leading-tight line-clamp-2 break-words">{p.name}</span>
                {(p.kind === 'concept' || p.product_group_id == null) && (
                  <span className="block text-sm text-gray-400">{p.kind === 'concept' ? 'Any brand' : 'No group'}</span>
                )}
              </span>
              <Icon name="plus" className="text-brand-orange" />
            </button>
          ))}

          {/* K-Ruoka scraper results — ALWAYS shown when scraper is available
              and query is substantive, so products that are similar to a
              local one but not yet in the DB can still be added. */}
          {scraperAvailable && debounced.length >= 3 && (
            <>
              <p className="px-3 py-2 text-sm font-semibold text-gray-300" role="status">
                {scraperLoading
                  ? 'Searching K-Ruoka…'
                  : scraperResults.length > 0 ? 'From K-Ruoka' : (scraperError ?? 'No results from K-Ruoka.')}
              </p>
              {!scraperLoading && scraperResults.map((sp, idx) => (
                <button key={`sp-${idx}-${sp.ean || sp.name}`} onClick={() => handleAddEan(sp)} className={resultClass}>
                  <ProductThumbnail imageUrl={sp.image_url || null} name="" />
                  <span className="flex-1 min-w-0">
                    <span className="text-base font-medium leading-tight line-clamp-2 break-words">{sp.name}</span>
                    {sp.ean && <span className="block text-sm text-gray-400">{sp.ean}</span>}
                  </span>
                  <Icon name="plus" className="text-gray-300" />
                </button>
              ))}
            </>
          )}

          {/* Always-available free-text fallback */}
          <button onClick={handleAddNote} className={resultClass}>
            <span className="w-[50px] h-[50px] flex-shrink-0 rounded-[10px] bg-gray-700 flex items-center justify-center">
              <Icon name="note" size={26} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-base font-medium leading-tight truncate">Add "{query.trim() || '…'}" as a note</span>
              <span className="block text-sm text-gray-400">Free text on the list</span>
            </span>
            <Icon name="plus" className="text-brand-orange" />
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ShoppingListRow
// One item row with done toggle, amount stepper, swipe-left delete and the
// "usually bought" child-product chip strip when applicable.
// ---------------------------------------------------------------------------
function ShoppingListRow({
  item,
  product,
  shown,
  look,
  stockAmount = 0,
  variants,
  bestStore,
  bundleName,
  onToggleDone,
  onDeleteItem,
  onStep,
  onSwapToChild,
  onTogglePin,
}) {
  // A generic row ("Crème fraîche") wears the product to buy: its name,
  // picture and stores; the generic name moves to the small line.
  const face = shown ?? product;
  const name = face?.name ?? item.ha_item_name ?? `#${item.product_id}`;
  const nameShown = !!face && face.id !== item.product_id;
  // Kept-in-stock items that ran fully out read "Out of stock";
  // otherwise the auto-added (below-threshold) line reads "Running low".
  const outOfStock = parseFloat(stockAmount ?? 0) <= 0;
  const isNote = product?.name === NOTE_SENTINEL_NAME;
  const displayName = isNote ? (item.note || 'Note') : name;
  const context = isNote ? '' : rowContext(item, product, face);
  const verdict = isNote || item.done ? null : (face?.stores || []).find((s) => s.store_id === bestStore?.store_id);
  const [open, setOpen] = useState(false);

  const amount = parseFloat(item.amount ?? 1) || 1;
  const hint = isNote || item.done ? '' : buyHintText(item, nameShown);

  // A requirement row ("3 dl") steps its package count and becomes packages;
  // other rows step their amount (shoppingHints.stepTarget).
  const handleDec = (e) => {
    e.stopPropagation();
    onStep(item, -1);
  };
  const handleInc = (e) => {
    e.stopPropagation();
    onStep(item, +1);
  };

  // Only what is unusual about the row: a plain one stays a name and a price.
  const warnings = item.done ? [] : [
    item.auto_added ? (outOfStock ? 'Out of stock' : 'Running low') : null,
    verdict && !verdict.available ? `Not at ${shortStoreName(bestStore.name)}` : null,
  ].filter(Boolean);
  const details = [
    !isNote && face?.unit_price != null ? `${Number(face.unit_price).toFixed(2).replace('.', ',')} €` : null,
    hint, context, bundleName, item.pinned ? 'Only this brand' : null,
  ].filter(Boolean);
  const requirement = isRequirementRow(item);

  return (
    <li className={`transition-opacity duration-200 ${item.done ? 'opacity-55' : ''}`}>
      <div className="flex items-center gap-2 pl-2 pr-3 py-2.5">
        <button
          onClick={() => onToggleDone(item)}
          className="w-11 h-11 flex-shrink-0 flex items-center justify-center"
          aria-label={`${item.done ? 'Mark as not done' : 'Mark as done'}: ${displayName}`}
        >
          <span
            className="w-7 h-7 rounded-full border-[2.5px] flex items-center justify-center text-white transition-colors duration-200"
            style={{ borderColor: item.done ? look.color : '#8f7d9c', backgroundColor: item.done ? look.color : 'transparent' }}
          >
            {item.done && <Icon name="check" size={18} />}
          </span>
        </button>

        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-center gap-3 text-left"
        >
          {isNote ? (
            <span className="w-[56px] h-[56px] flex-shrink-0 rounded-[11px] bg-gray-700 flex items-center justify-center">
              <Icon name="note" size={28} />
            </span>
          ) : (
            <ProductThumbnail imageUrl={thumbUrl(face?.picture_filename)} name="" look={look} size="w-[56px] h-[56px] rounded-[11px]" />
          )}
          <span className="flex-1 min-w-0">
            <span className={`text-base leading-tight font-semibold break-words line-clamp-3 ${item.done ? 'line-through' : ''}`}>{displayName}</span>
            {details.length > 0 && <span className="block text-sm leading-snug text-gray-300 break-words">{details.join(', ')}</span>}
            {warnings.length > 0 && <span className="block text-sm leading-snug text-warn">{warnings.join(', ')}</span>}
          </span>
        </button>

        {/* On a requirement row ("3,5 dl") the stepper counts packages of the
            product to buy. */}
        <div className="flex items-center flex-shrink-0 rounded-xl bg-gray-700">
          <button onClick={handleDec} className="icon-btn w-10 hover:bg-gray-600" aria-label={requirement ? 'One package less' : 'Decrease'}>
            <Icon name="minus" size={18} />
          </button>
          <span className="min-w-5 text-center text-base font-bold whitespace-nowrap">
            <Count value={item.display?.qty_text ?? String(amount % 1 === 0 ? amount : amount.toFixed(1))} />
          </span>
          <button onClick={handleInc} className="icon-btn w-10 hover:bg-gray-600" aria-label={requirement ? 'One package more' : 'Increase'}>
            <Icon name="plus" size={18} />
          </button>
        </div>
      </div>

      {open && (
        <div className="pl-[60px] pr-3 pb-3 flex flex-wrap gap-2">
          {/* Variants of a generic product to choose between */}
          {!item.done && variants.map((child) => (
            <button
              key={child.id}
              onClick={() => onSwapToChild(item, child)}
              className={`btn-quiet min-h-11 px-3 py-1 text-[15px] text-left ${item.preferred_product_id === child.id ? 'ring-2 ring-inset ring-brand-orange' : ''}`}
            >
              {child.name}
            </button>
          ))}
          {/* Pinned rows are excluded from cross-brand AI fulfilment. */}
          {!isNote && (
            <button
              onClick={() => onTogglePin?.(item)}
              aria-pressed={!!item.pinned}
              title={item.pinned
                ? 'Only this product ticks it off; other brands do not count'
                : 'Any brand of the same type ticks this off'}
              className={`btn-quiet min-h-11 px-3 py-1 text-[15px] flex items-center gap-2 ${item.pinned ? 'ring-2 ring-inset ring-brand-orange' : ''}`}
            >
              <Icon name="pin" size={19} /> Only this brand
            </button>
          )}
          <button onClick={() => onDeleteItem(item)} className="btn-quiet min-h-11 px-3 py-1 text-[15px] text-danger flex items-center gap-2">
            <Icon name="trash" size={19} /> Remove
          </button>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
// Full-screen state while the app cannot show the stock.
function StatusScreen({ title, stopped = false, children }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-6 text-center bg-gray-900" role="status">
      {stopped ? <Pack name="box" height={120} className="grayscale" /> : <ScanArt />}
      <h2 className="heading text-2xl mt-7 mb-2">{title}</h2>
      {children}
    </div>
  );
}

export default function App() {
  const [storageReady, setStorageReady] = useState(false);
  const [storageChecking, setStorageChecking] = useState(true);
  // Initial state is hydrated from the offline cache so the app shows the
  // last-known data instantly while the first network fetch is in flight.
  // Empty arrays fall back through to the normal loading flow.
  const [stockItems, setStockItems] = useState(() => cacheRead('stockItems') || []);
  const [productGroups, setProductGroups] = useState(() => cacheRead('productGroups') || []);
  const [locations, setLocations] = useState(() => cacheRead('locations') || []);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [keepDialog, setKeepDialog] = useState(null); // {productName, parentName, parentId, productId}
  const [showScanPicker, setShowScanPicker] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [shoppingAttribution, setShoppingAttribution] = useState(null);
  // shoppingAttribution shape: { scanCount: number } | null
  const [shoppingReconcile, setShoppingReconcile] = useState(null);
  // shoppingReconcile shape: { proposals: [...], scanCount: number } | null
  // Items added to stock during the current shopping scan session, for the
  // end-of-session cross-brand reconcile pass. Reset when the session closes.
  const shoppingBasketRef = useRef([]);
  const [showInventoryScanner, setShowInventoryScanner] = useState(false);
  const [showShoppingListScanner, setShowShoppingListScanner] = useState(false);
  const [showConsumeScanner, setShowConsumeScanner] = useState(false);
  const [showRecentsSheet, setShowRecentsSheet] = useState(false);
  // Hardware (Bluetooth HID) barcode scanner. When true, the three scan flows
  // open camera-less list-only overlays. Scans are captured by a focused,
  // soft-keyboard-suppressed input (see HardwareScanInput). Persisted;
  // auto-enabled the first time an idle barcode scan is captured.
  const [hardwareScannerEnabled, setHardwareScannerEnabledState] = useState(() => {
    try {
      return localStorage.getItem('stock.hardwareScanner') === '1';
    } catch {
      return false;
    }
  });
  const setHardwareScannerEnabled = useCallback((on) => {
    setHardwareScannerEnabledState(on);
    try {
      localStorage.setItem('stock.hardwareScanner', on ? '1' : '0');
    } catch {
      // private mode / quota — toggle just won't persist
    }
  }, []);
  // Per-session recents for the list-only "Add to shopping list" flow.
  const [shoppingListRecents, setShoppingListRecents] = useState([]);
  // Per-session recents for the list-only "Consume / remove 1" flow.
  const [consumeRecents, setConsumeRecents] = useState([]);
  const [scraperAvailable, setScraperAvailable] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  // Shopping list state — populated alongside stock by fetchStockData.
  const [allProducts, setAllProducts] = useState(() => cacheRead('allProducts') || []);
  // Unit abbreviations by id, for showing a partial pack in what it holds.
  const [unitAbbrById, setUnitAbbrById] = useState(() => new Map());
  const [shoppingList, setShoppingList] = useState(() => cacheRead('shoppingList') || []);
  const [showShoppingList, setShowShoppingList] = useState(false);
  const { docked, columns } = useLayout();
  const shoppingVisible = showShoppingList || docked;
  const [shoppingBundles, setShoppingBundles] = useState([]);
  // Recent consume events (for Suositukset suggestions in shopping list).
  // Refreshed each time the shopping list overlay opens.
  const [consumeHistory, setConsumeHistory] = useState([]);
  // Predictive shopping proposal — products predicted to deplete within the
  // configured horizon based on consumption velocity. Refetched each time the
  // shopping overlay opens. Cleared when the user dismisses the panel.
  const [shoppingProposal, setShoppingProposal] = useState([]);
  const [cadenceSuggestions, setCadenceSuggestions] = useState([]);
  // Near-expiry stock entries — refetched when the Use soon overlay opens
  // and when the main stock data refreshes, so the header badge stays current.
  const [useSoonEntries, setUseSoonEntries] = useState([]);
  const [showUseSoon, setShowUseSoon] = useState(false);
  const [useSoonWrites, setUseSoonWrites] = useState(0);
  // Bumped to reload the shopping suggestions while the list stays visible (docked).
  const [suggestionsKey, setSuggestionsKey] = useState(0);
  // Receipt OCR modal state — opened from the Scan picker.
  const [showReceipt, setShowReceipt] = useState(false);
  // Favourite product groups — IDs stored as strings so __ungrouped__ and
  // numeric ids can coexist. Persisted to localStorage so the user's choices
  // survive reloads.
  const [favoriteGroups, setFavoriteGroups] = useState(() => {
    try {
      const raw = localStorage.getItem('stock.favoriteGroups');
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      return new Set();
    }
  });
  const toggleFavoriteGroup = useCallback((gid) => {
    setFavoriteGroups((prev) => {
      const next = new Set(prev);
      const key = String(gid);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(
          'stock.favoriteGroups',
          JSON.stringify([...next]),
        );
      } catch {
        // Storage quota / private mode — favourites just won't persist.
      }
      return next;
    });
  }, []);
  // Cached id of the lazily-created "Muistilappu" sentinel product used to
  // back free-text shopping-list rows. Null until the first note is added.
  const noteSentinelIdRef = useRef(null);
  const lastScanTimeRef = useRef(0);
  const lastScanBarcodeRef = useRef(null);
  const SCAN_COOLDOWN_MS = 5000;
  // Inventory mode: accumulate per-product counts instead of adding stock immediately
  const inventoryCountsRef = useRef({});  // productId → scanned count
  const inventoryNamesRef = useRef({});   // productId → product name
  const [inventoryCounts, setInventoryCounts] = useState({});
  const invLastBarcodeRef = useRef(null); // inventory-specific cooldown (avoids clashing with normal scan)
  const invLastTimeRef = useRef(0);
  const invCommittingRef = useRef(false); // Finish in progress: ignore a second press
  const invPendingScansRef = useRef(new Set()); // inventory scans still looking up their barcode
  const consumeLastBarcodeRef = useRef(null); // consume-specific camera cooldown
  const consumeLastTimeRef = useRef(0);
  // Hardware scan-mode auto-finish timer (cleared/reset by the central router).
  const inactivityTimerRef = useRef(null);
  // Reassigned every render to a closure that finishes whichever scan mode is
  // active, reading live recents — so the inactivity timeout commits correctly.
  const finishActiveRef = useRef(() => {});
  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = null;
  }, []);

  // Per-session recents lists for the two continuous scan modes.
  // Each entry: { key, name, picture, count } — count merges duplicate scans.
  const [shoppingRecents, setShoppingRecents] = useState([]);
  const [inventoryRecents, setInventoryRecents] = useState([]);

  // Single-fire shopping-list flow: when an unknown barcode is scanned we
  // enqueue discover and remember to add the product to the shopping list
  // once it lands. Map<barcode, count>.
  const pendingShoppingAddsRef = useRef({});

  // Continuous shopping-scan flow: when an unknown barcode is scanned during
  // "Scan shopping" we enqueue discover and remember how many units to push
  // into the session recents list once the product lands. Map<barcode, count>.
  const pendingShoppingRecentsRef = useRef({});

  // ---- Discover queue for unknown barcodes ---------------------------------
  // Barcodes are enqueued when unknown during continuous scanning and
  // processed one-at-a-time so the server's single-operation lock is
  // respected instead of returning 409 and losing barcodes.
  const discoverQueueRef = useRef([]);
  const [discoverQueue, setDiscoverQueue] = useState([]);
  const isDiscoveringRef = useRef(false);
  // Extra scan counts accumulated while a barcode is being discovered.
  // When discovery completes, this many additional units are added to stock.
  const discoverPendingCountsRef = useRef({});
  // Barcodes queued by a scan that adds stock (Add, Scan shopping, inventory),
  // as opposed to one wanted only for the shopping list.
  const discoverStockScanRef = useRef(new Set());

  // ---- Double-tap to collapse/expand all product groups -------------------
  const [allGroupsExpanded, setAllGroupsExpanded] = useState(true);
  const [groupExpandKey, setGroupExpandKey] = useState(0);
  const lastTabTapRef = useRef({ id: null, time: 0 });
  const DOUBLE_TAP_MS = 400;

  const handleTabClick = useCallback((locationId) => {
    const now = Date.now();
    const last = lastTabTapRef.current;

    if (
      last.time > 0 &&
      String(last.id) === String(locationId) &&
      String(selectedLocationId) === String(locationId) &&
      now - last.time < DOUBLE_TAP_MS
    ) {
      // Double-tap on already-selected tab → toggle all groups
      setAllGroupsExpanded((prev) => !prev);
      setGroupExpandKey((k) => k + 1);
      lastTabTapRef.current = { id: null, time: 0 };
      return;
    }

    lastTabTapRef.current = { id: locationId, time: now };

    // Single tap on a different tab → switch location
    if (String(selectedLocationId) !== String(locationId)) {
      setSelectedLocationId(locationId);
    }
  }, [selectedLocationId]);

  // Derive the selected item from current stock so it stays in sync
  const selectedItem = selectedProductId
    ? stockItems.find((i) => i.product_id === selectedProductId) ?? null
    : null;

  // ---- Fetch parent product when overlay opens for a child product ----------
  const [parentProduct, setParentProduct] = useState(null);

  useEffect(() => {
    const parentId = selectedItem?.product?.parent_id;
    if (!parentId) {
      setParentProduct(null);
      return;
    }
    let cancelled = false;
    axios
      .get(`${API_BASE}/products/${parentId}`)
      .then((resp) => {
        if (!cancelled) setParentProduct(resp.data ?? null);
      })
      .catch(() => {
        if (!cancelled) setParentProduct(null);
      });
    return () => { cancelled = true; };
  }, [selectedItem?.product_id, selectedItem?.product?.parent_id]);

  // ---- Near-expiry stock entries → Use soon badge + overlay -----
  // Single call to /stock/entries?expiring_within_days=N — as of HA-Storage 0.9.4
  // this filter has no lower bound, so already-expired lots are included.
  // Refetched on app load and whenever the stock content or the date changes
  // (useSoonKey) — that keeps the badge in sync after a consume or restock.
  const fetchUseSoon = useCallback(async () => {
    try {
      const resp = await axios.get(`${API_BASE}/stock/entries`, {
        params: { expiring_within_days: 14 },
      });
      setUseSoonEntries(Array.isArray(resp.data) ? resp.data : []);
    } catch {
      setUseSoonEntries([]);
    }
  }, []);

  // Local date as YYYY-MM-DD (toISOString would be UTC).
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const useSoonKey = useMemo(() => stockSignature(stockItems, today, useSoonWrites), [stockItems, today, useSoonWrites]);

  useEffect(() => {
    fetchUseSoon();
  }, [fetchUseSoon, useSoonKey]);

  // ---- Recent consume history → Suositukset ---------------------------------
  // Fetched when the shopping list becomes visible, when the page becomes visible
  // again (suggestionsKey) and when the stock content or the date changes
  // (useSoonKey). Used to compute the 5 most recently fully-consumed (stock=0)
  // products that are NOT kept in stock, shown as a "Suositukset" strip at the
  // bottom of the shopping list.
  useEffect(() => {
    if (!shoppingVisible) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/history`, {
        params: { event_type: 'consume', limit: 100 },
      })
      .then((resp) => {
        if (!cancelled) {
          setConsumeHistory(Array.isArray(resp.data) ? resp.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) setConsumeHistory([]);
      });
    axios
      .get(`${API_BASE}/shopping-list/proposal`)
      .then((resp) => {
        if (cancelled) return;
        const items = Array.isArray(resp.data?.proposal) ? resp.data.proposal : [];
        setShoppingProposal(items);
      })
      .catch(() => {
        if (!cancelled) setShoppingProposal([]);
      });
    // Cadence-based suggestions (HA-Storage ≥ 0.13.0). On older backends this
    // 404s and the section simply stays empty.
    axios
      .get(`${API_BASE}/shopping-list/cadence-suggestions`)
      .then((resp) => {
        if (cancelled) return;
        const items = Array.isArray(resp.data?.suggestions) ? resp.data.suggestions : [];
        setCadenceSuggestions(items);
      })
      .catch(() => {
        if (!cancelled) setCadenceSuggestions([]);
      });
    // Quick-add bundles (HA-Storage ≥ 0.24.0). 404 on older backends → empty.
    axios
      .get(`${API_BASE}/bundles`)
      .then((resp) => {
        if (!cancelled) setShoppingBundles(Array.isArray(resp.data) ? resp.data : []);
      })
      .catch(() => {
        if (!cancelled) setShoppingBundles([]);
      });
    return () => { cancelled = true; };
  }, [shoppingVisible, suggestionsKey, useSoonKey]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setSuggestionsKey((k) => k + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Compute Suositukset: walk consume history newest-first, pick first 5
  // unique products that:
  //   • are currently at zero stock (not present in stockItems)
  //   • are not kept in stock (min_stock_amount < 1)
  //   • are still active
  //   • are not already on the open shopping list
  //   • are not the note sentinel
  const shoppingRecommendations = useMemo(() => {
    if (!consumeHistory.length) return [];
    const productById = new Map();
    for (const p of allProducts || []) productById.set(p.id, p);
    const stockedIds = new Set((stockItems || []).map((i) => i.product_id));
    const onListIds = new Set(
      (shoppingList || [])
        .filter((row) => !row.done && row.product_id != null)
        .map((row) => row.product_id),
    );
    const seen = new Set();
    const out = [];
    for (const ev of consumeHistory) {
      const pid = ev.product_id;
      if (pid == null || seen.has(pid)) continue;
      seen.add(pid);
      const product = productById.get(pid);
      if (!product) continue;
      if (product.name === NOTE_SENTINEL_NAME) continue;
      if (product.active === 0) continue;
      if (parseFloat(product.min_stock_amount ?? 0) >= 1) continue;
      if (stockedIds.has(pid)) continue;
      if (onListIds.has(pid)) continue;
      out.push(product);
      if (out.length >= 5) break;
    }
    return out;
  }, [consumeHistory, allProducts, stockItems, shoppingList]);

  // Current stock per product (stockItems is already filtered to amount > 0, so
  // a product missing here is at zero stock). Drives the shopping-list
  // "Out of stock" vs "Low" badge.
  const stockByProduct = useMemo(() => {
    const m = new Map();
    for (const it of stockItems || []) m.set(it.product_id, parseFloat(it.amount ?? 0));
    return m;
  }, [stockItems]);

  // ---- Toast helper --------------------------------------------------------
  const addToast = useCallback((message, type = 'error') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(
      () => setToasts((prev) => prev.filter((t) => t.id !== id)),
      4000,
    );
  }, []);

  // ---- Pending-mutation guard -----------------------------------------------
  // Tracks how many optimistic mutations are in-flight so background sync
  // can skip updates while the user has uncommitted changes (e.g. undo window).
  const pendingMutations = useRef(0);
  // Counts every mutation ever started, so a sync can tell one happened while it was fetching.
  const mutationSeq = useRef(0);

  // ---- Shared data-fetch helper -------------------------------------------
  const fetchStockData = useCallback(async () => {
    const [stockRes, groupsRes, locationsRes, productsRes, shoppingRes] = await Promise.all([
      axios.get(`${API_BASE}/stock`),
      axios.get(`${API_BASE}/product-groups`),
      axios.get(`${API_BASE}/locations`),
      axios.get(`${API_BASE}/products`),
      axios.get(`${API_BASE}/shopping-list`),
    ]);
    const items = Array.isArray(stockRes.data)
      ? stockRes.data
          .filter((item) => parseFloat(item.amount) > 0)
          .map((item) => ({
            ...item,
            amount: parseFloat(item.amount),
            amount_opened: parseFloat(item.amount_opened ?? 0),
          }))
      : [];
    return {
      items,
      groups: Array.isArray(groupsRes.data) ? groupsRes.data : [],
      locations: Array.isArray(locationsRes.data) ? locationsRes.data : [],
      products: Array.isArray(productsRes.data) ? productsRes.data : [],
      shoppingList: Array.isArray(shoppingRes.data)
        ? shoppingRes.data.map((row) => ({
            ...row,
            amount: parseFloat(row.amount ?? 1),
            done: !!row.done,
            auto_added: !!row.auto_added,
          }))
        : [],
    };
  }, []);

  // ---- Apply fetched data to state ----------------------------------------
  const applyStockData = useCallback(({ items, groups, locations: locs, products, shoppingList }) => {
    setStockItems(items);
    setProductGroups(groups);
    setLocations(locs);
    if (products) setAllProducts(products);
    if (shoppingList) setShoppingList(shoppingList);
    // Mirror to offline cache so the next cold start renders instantly even
    // when the Storage backend is unreachable.
    cacheWrite('stockItems', items);
    cacheWrite('productGroups', groups);
    cacheWrite('locations', locs);
    if (products) cacheWrite('allProducts', products);
    if (shoppingList) cacheWrite('shoppingList', shoppingList);
  }, []);

  // ---- Storage health check with retry ------------------------------------
  const [healthRetries, setHealthRetries] = useState(0);
  const MAX_HEALTH_RETRIES = 60;

  useEffect(() => {
    if (!storageReady) return undefined;
    let cancelled = false;
    getUnits().then((units) => {
      if (!cancelled) setUnitAbbrById(new Map(units.map((u) => [u.id, u.abbreviation])));
    });
    return () => { cancelled = true; };
  }, [storageReady]);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;
    let retryCount = 0;

    async function check() {
      try {
        await axios.get(`${API_BASE}/health`, { timeout: 5000 });
        if (!cancelled) {
          setStorageReady(true);
          setStorageChecking(false);
        }
      } catch {
        retryCount++;
        if (!cancelled) {
          setHealthRetries(retryCount);
          if (retryCount < MAX_HEALTH_RETRIES) {
            timerId = setTimeout(check, 5000);
          } else {
            setStorageChecking(false);
          }
        }
      }
    }

    check();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // ---- Initial data fetch (waits for Storage to be ready) ----------------
  useEffect(() => {
    if (!storageReady) return;
    let cancelled = false;

    async function load() {
      try {
        const data = await fetchStockData();
        if (!cancelled) applyStockData(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            apiErrorText(err, err?.message ?? 'Failed to load stock data.'),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [storageReady, fetchStockData, applyStockData]);

  // ---- Scraper availability check -----------------------------------------
  // Probe the scraper addon on mount, and again after 30 s, then doubling up
  // to every 10 minutes until it answers configured (it may still be
  // starting).  If it responds, the barcode scan flow will auto-trigger
  // discover for missing products.
  useEffect(() => {
    const delay = scraperProbeDelay(scraperAvailable);
    if (delay === null) return undefined;
    let cancelled = false;
    let attempt = 0;
    const probe = () => {
      axios
        .get(`${SCRAPER_API}/config`, { timeout: 5000 })
        .then((res) => {
          if (!cancelled && res.data?.configured) setScraperAvailable(true);
        })
        .catch(() => {});  // scraper not installed / unreachable — silently disable
    };
    let timer;
    const schedule = () => {
      timer = setTimeout(() => { probe(); schedule(); }, scraperProbeDelay(false, attempt++));
    };
    probe();
    schedule();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [scraperAvailable]);

  // ---- Refresh stock data helper -------------------------------------------
  const refreshStock = useCallback(async () => {
    try {
      applyStockData(await fetchStockData());
    } catch {
      addToast('Stock list may be outdated — pull down to refresh.', 'error');
    }
  }, [fetchStockData, applyStockData, addToast]);

  // ---- Background sync (multi-device awareness) ---------------------------
  // Polls Storage at regular intervals so changes made on other devices are
  // reflected automatically. Skips updates while local mutations are pending,
  // adapts the polling interval based on tab visibility, and triggers an
  // immediate sync when the tab regains focus.
  useEffect(() => {
    const POLL_VISIBLE_MS = 30_000;   // 30 s when tab is active
    const POLL_HIDDEN_MS  = 60_000;   // 60 s when tab is in background

    let timerId = null;
    let destroyed = false;
    let syncing = false;

    const sync = async () => {
      // Skip when mutations are in-flight or another sync is already running
      if (syncing || pendingMutations.current > 0) return;
      syncing = true;
      const seq = mutationSeq.current;
      try {
        const data = await fetchStockData();
        if (!destroyed && pendingMutations.current === 0 && mutationSeq.current === seq) {
          applyStockData(data);
          setError(null);
        }
        setDisconnected(false);
      } catch {
        setDisconnected(true);
      } finally {
        syncing = false;
      }
    };

    const schedule = () => {
      if (destroyed) return;
      const delay =
        document.visibilityState === 'hidden' ? POLL_HIDDEN_MS : POLL_VISIBLE_MS;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        sync().finally(schedule);
      }, delay);
    };

    // Sync immediately when tab becomes visible again
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        // Clear existing timer and sync right away, then resume polling
        if (timerId) clearTimeout(timerId);
        sync().finally(schedule);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    schedule(); // Start the first polling cycle

    return () => {
      destroyed = true;
      if (timerId) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchStockData, applyStockData]);

  // Helper: push a product into a per-session recents list, merging duplicates.
  // `increment` lets callers add multiple units at once (e.g. when discovery
  // completes and we need to retroactively credit the trigger scan plus any
  // extras that arrived during the lookup).
  const pushRecent = useCallback((setter, product, increment = 1) => {
    if (!product || product.id == null) return;
    if (increment <= 0) return;
    const id = product.id;
    const name = product.name ?? `#${id}`;
    const picture = product.picture_filename ?? null;
    const packSize = product.matched_pack_size ?? 1;
    setter((prev) => {
      const existing = prev.find((r) => r.id === id);
      const without = prev.filter((r) => r.id !== id);
      const existingCount = existing?.count ?? 0;
      return [
        {
          key: `${id}-${Date.now()}`,
          id,
          name,
          picture: picture ?? existing?.picture ?? null,
          packSize: existing?.packSize ?? packSize,
          count: existingCount + increment,
        },
        ...without,
      ];
    });
  }, []);

  // Helper: bump or drop a recents entry. Returns the entry for callers that
  // need it (e.g. to know packSize for the API call).
  const adjustRecentCount = useCallback((setter, productId, delta) => {
    setter((prev) => {
      const idx = prev.findIndex((r) => r.id === productId);
      if (idx === -1) return prev;
      const next = [...prev];
      const entry = next[idx];
      const newCount = entry.count + delta;
      if (newCount <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...entry, count: newCount, key: `${entry.id}-${Date.now()}` };
      }
      return next;
    });
  }, []);

  // ---- Shopping-list refresh after server-side changes ----------------------
  // Purchases, a finished trip or a bundle push change rows on the server;
  // re-read the list instead of guessing. Non-fatal: the poll catches up.
  const refreshShoppingList = useCallback(async () => {
    try {
      const r = await axios.get(`${API_BASE}/shopping-list`);
      if (Array.isArray(r.data)) setShoppingList(normalizeShoppingRows(r.data));
    } catch {
      // Non-fatal — the list refreshes on the next poll.
    }
  }, []);

  // Storage may find a product for a generic row in the background; load it
  // so the row can show its name and picture (once per product id).
  const requestedBuyIdsRef = useRef(new Set());
  useEffect(() => {
    if (!(allProducts || []).length) return;
    const byId = new Map(allProducts.map((p) => [p.id, p]));
    const missing = unknownBuyProducts(shoppingList, byId)
      .filter((id) => !requestedBuyIdsRef.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => requestedBuyIdsRef.current.add(id));
    axios.get(`${API_BASE}/products`)
      .then((r) => { if (Array.isArray(r.data)) setAllProducts(r.data); })
      .catch(() => {});
  }, [shoppingList, allProducts]);

  // A purchase took rows off (or down) the list (`cleared_rows` from
  // /stock/add or apply-basket): say which, and show the new list.
  const noteClearedRows = useCallback((cleared) => {
    if (!cleared?.length) return;
    const names = new Map((allProducts || []).map((p) => [p.id, p.name]));
    const text = clearedToast(cleared, names);
    if (text) addToast(text, 'success');
    refreshShoppingList();
  }, [allProducts, addToast, refreshShoppingList]);

  // An undone scan (swipe −1) put rows back (`restored_rows` from
  // /stock/correct-purchase): say which, and show the new list.
  const noteRestoredRows = useCallback((restored) => {
    if (!restored?.length) return;
    const names = new Map((allProducts || []).map((p) => [p.id, p.name]));
    const text = restoredToast(restored, names);
    if (text) addToast(text, 'success');
    refreshShoppingList();
  }, [allProducts, addToast, refreshShoppingList]);

  // ---- Discover queue processor ---------------------------------------------
  // Processes queued unknown barcodes one at a time.  When a discover call
  // finishes (success or failure) the next item is picked up automatically.
  // If the server returns 409 (busy with a batch operation), the barcode is
  // kept in the queue and retried after a short delay.
  const DISCOVER_RETRY_DELAY_MS = 3000;

  const processDiscoverQueue = useCallback(async () => {
    if (isDiscoveringRef.current) return;        // already processing
    if (discoverQueueRef.current.length === 0) return; // nothing to do

    isDiscoveringRef.current = true;
    const barcode = discoverQueueRef.current[0]; // peek, don't shift yet
    let retry = false;

    try {
      const discoverRes = await axios.post(
        `${SCRAPER_API}/discover`,
        {
          barcode,
          // An older scraper ignores add_stock and always adds 1.
          add_stock: discoverAddsStock({
            shoppingAdds: pendingShoppingAddsRef.current[barcode] ?? 0,
            extraScans: discoverPendingCountsRef.current[barcode] ?? 0,
            stockScan: discoverStockScanRef.current.has(barcode),
          }),
        },
        { timeout: 120_000 },
      );

      // The scraper uses fire-and-poll: POST returns {task_id, status: "running"},
      // then we poll GET /api/task/{id} until it completes.
      let result = discoverRes.data;
      if (result?.task_id && result?.status === 'running') {
        const taskId = result.task_id;
        const POLL_INTERVAL = 2000;
        const POLL_TIMEOUT = 120_000;
        const start = Date.now();
        while (Date.now() - start < POLL_TIMEOUT) {
          await new Promise((r) => setTimeout(r, POLL_INTERVAL));
          try {
            const pollRes = await axios.get(
              `${SCRAPER_API}/task/${taskId}`,
              { timeout: 10_000 },
            );
            if (pollRes.data?.status === 'done') {
              result = pollRes.data;
              break;
            }
          } catch {
            // poll error — keep trying
          }
        }
      }

      // Done — remove from queue
      discoverQueueRef.current.shift();
      setDiscoverQueue([...discoverQueueRef.current]);

      if (result?.success) {
        const name = result?.product?.name ?? barcode;
        const productId = result?.product_id ?? result?.product?.id;
        const extraCount = discoverPendingCountsRef.current[barcode] ?? 0;
        const recentsCount = pendingShoppingRecentsRef.current[barcode] ?? 0;
        delete discoverPendingCountsRef.current[barcode];
        delete pendingShoppingRecentsRef.current[barcode];
        discoverStockScanRef.current.delete(barcode);
        if (extraCount > 0 && productId) {
          let addError;
          try {
            await axios.post(`${API_BASE}/stock/add`, {
              product_id: productId,
              amount: extraCount,
            });
          } catch (err) {
            addError = err ?? new Error('add failed');
          }
          const toast = discoverToast({ name, extraCount, addError });
          addToast(toast.text, toast.type);
        } else {
          addToast(`Discovered: ${name}`, 'success');
        }

        // Credit shopping-mode recents for the trigger scan plus any extras
        // that arrived while discovery was in flight. The synthesised entry
        // has no picture; a later rescan of the now-known product fills it in.
        if (recentsCount > 0 && productId) {
          pushRecent(
            setShoppingRecents,
            { id: productId, name, picture_filename: null },
            recentsCount,
          );
          // A new product clears nothing until it is placed under a generic
          // item; finishing the trip applies it again (apply-basket).
          shoppingBasketRef.current.push({ product_id: productId, amount: recentsCount, cleared: false });
        }

        // Fulfill any pending shopping-list adds for this barcode.
        const pendingShop = pendingShoppingAddsRef.current[barcode] ?? 0;
        delete pendingShoppingAddsRef.current[barcode];
        if (pendingShop > 0 && productId) {
          try {
            await axios.post(`${API_BASE}/shopping-list`, {
              product_id: productId,
              amount: pendingShop,
            });
            refreshShoppingList();
            addToast(`${name} added to shopping list`, 'success');
          } catch (err) {
            addToast(
              err?.response?.data?.detail ?? 'Failed to add to shopping list.',
              'error',
            );
          }
        }

      } else if (result?.status === 'running') {
        delete discoverPendingCountsRef.current[barcode];
        delete pendingShoppingAddsRef.current[barcode];
        delete pendingShoppingRecentsRef.current[barcode];
        discoverStockScanRef.current.delete(barcode);
        addToast(`Lookup timed out for ${barcode}. Check scraper logs.`, 'error');
      } else {
        delete discoverPendingCountsRef.current[barcode];
        delete pendingShoppingAddsRef.current[barcode];
        delete pendingShoppingRecentsRef.current[barcode];
        discoverStockScanRef.current.delete(barcode);
        addToast(
          result?.error ?? `Product not found online (${barcode}).`,
          'error',
        );
      }
    } catch (discoverErr) {
      if (discoverErr?.response?.status === 409) {
        // Server busy with another operation — retry after delay
        addToast('Scraper busy — retrying queued lookup…', 'info');
        await new Promise((r) => setTimeout(r, DISCOVER_RETRY_DELAY_MS));
        retry = true;
      } else {
        // Network error or other failure — drop this barcode and move on
        discoverQueueRef.current.shift();
        setDiscoverQueue([...discoverQueueRef.current]);
        delete discoverPendingCountsRef.current[barcode];
        delete pendingShoppingAddsRef.current[barcode];
        delete pendingShoppingRecentsRef.current[barcode];
        discoverStockScanRef.current.delete(barcode);
        addToast('Could not reach scraper.', 'error');
      }
    } finally {
      isDiscoveringRef.current = false;
    }
    if (retry) return processDiscoverQueue();

    // Process the next item, if any
    if (discoverQueueRef.current.length > 0) {
      processDiscoverQueue();
    } else {
      // Queue drained — refresh stock to show any newly discovered products
      refreshStock();
    }
  }, [addToast, refreshStock, pushRecent, refreshShoppingList]);

  // ---- Barcode scan handler ------------------------------------------------
  // Called for each barcode scan (single or continuous mode).
  // Checks Storage FIRST to decide how to handle the barcode:
  //   - Known product → add stock via Storage API
  //   - Unknown + scraper available → enqueue discover
  //   - Unknown + no scraper → queue barcode for later pickup
  //   - Storage check failed → queue barcode for later pickup
  const handleBarcodeScan = useCallback(
    async (barcode, { continuous = false, fromHardware = false } = {}) => {
      // If barcode is already queued for discovery, accumulate extra count
      // so we can add those units to stock once the product is found.
      if (discoverQueueRef.current.includes(barcode)) {
        discoverPendingCountsRef.current[barcode] =
          (discoverPendingCountsRef.current[barcode] ?? 0) + 1;
        if (continuous) {
          pendingShoppingRecentsRef.current[barcode] =
            (pendingShoppingRecentsRef.current[barcode] ?? 0) + 1;
        }
        const total = 1 + discoverPendingCountsRef.current[barcode];
        addToast(`Still looking up — will add ×${total} when found`, 'info');
        return;
      }

      // Same-item cooldown guards against the camera reading one barcode many
      // times per second. A hardware scanner does its own debouncing, so rapid
      // repeat scans of the same item are intentional — skip the cooldown.
      const now = Date.now();
      if (
        !fromHardware &&
        barcode === lastScanBarcodeRef.current &&
        now - lastScanTimeRef.current < SCAN_COOLDOWN_MS
      ) {
        addToast('Already scanned — wait a moment', 'info');
        return;
      }
      lastScanTimeRef.current = now;
      lastScanBarcodeRef.current = barcode;
      if (!continuous) {
        setShowScanner(false);
      }

      // Step 1: Check Storage for the barcode
      let productKnown = false;
      let storageCheckFailed = false;
      let foundProduct = null;
      try {
        const resp = await axios.get(`${API_BASE}/products/by-barcode/${encodeURIComponent(barcode)}`);
        productKnown = true;
        foundProduct = resp.data;
      } catch (lookupErr) {
        if (lookupErr?.response?.status === 400 || lookupErr?.response?.status === 404) {
          productKnown = false;
        } else {
          storageCheckFailed = true;
        }
      }

      // Step 2: Route based on result
      if (!productKnown && scraperAvailable && !storageCheckFailed) {
        // Unknown product + scraper available → enqueue discover
        discoverStockScanRef.current.add(barcode);
        if (!discoverQueueRef.current.includes(barcode)) {
          discoverQueueRef.current.push(barcode);
          setDiscoverQueue([...discoverQueueRef.current]);
        }
        if (continuous) {
          pendingShoppingRecentsRef.current[barcode] =
            (pendingShoppingRecentsRef.current[barcode] ?? 0) + 1;
        }
        addToast(`Looking up new product… (${discoverQueueRef.current.length} in queue)`, 'info');
        processDiscoverQueue();
      } else if (productKnown && foundProduct) {
        // Known product → add 1 to stock via Storage API
        try {
          const addedAmount = foundProduct.matched_pack_size ?? 1;
          const addResp = await axios.post(`${API_BASE}/stock/add`, {
            product_id: foundProduct.id,
            amount: addedAmount,
          });
          const cleared = addResp.data?.cleared_rows ?? [];
          // Record for the end-of-trip pass (apply-basket, then AI reconcile).
          if (continuous) {
            shoppingBasketRef.current.push({
              product_id: foundProduct.id, amount: addedAmount, cleared: cleared.length > 0,
            });
          }
          const packLabel = (foundProduct.matched_pack_size ?? 1) > 1
            ? ` (+${foundProduct.matched_pack_size})`
            : '';
          addToast(
            `Scanned: ${foundProduct.name ?? barcode}${packLabel}`,
            'success',
          );
          if (continuous) pushRecent(setShoppingRecents, foundProduct);
          noteClearedRows(cleared);
        } catch (err) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to add stock for scanned barcode.',
            'error',
          );
        }
      } else {
        // Unknown + no scraper, or storage unreachable → queue barcode
        try {
          await axios.post(`${API_BASE}/barcode-queue`, {
            barcode,
            source: 'stock-scan',
          });
          addToast('Barcode queued for lookup', 'info');
        } catch (err) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to queue barcode.',
            'error',
          );
        }
      }

      // In single-scan mode, refresh stock immediately.
      // In continuous mode, stock is refreshed when the queue drains.
      if (!continuous) {
        await refreshStock();
      }
    },
    [addToast, refreshStock, scraperAvailable, processDiscoverQueue, pushRecent, noteClearedRows],
  );

  // ---- Scanner close handler -----------------------------------------------
  // Called when the scanner is cancelled or the user presses Finish.
  // If discovers are still queued they keep processing in the background;
  // processDiscoverQueue refreshes stock when the queue drains.
  const handleScannerClose = useCallback(
    async ({ scanned = 0 } = {}) => {
      clearInactivityTimer();
      setShowScanner(false);
      setShoppingRecents([]);
      if (scanned > 0 && discoverQueueRef.current.length === 0) {
        await refreshStock();
      }
      // After a shopping-mode session with at least one scan: surface the chores
      // XP attribution prompt IMMEDIATELY so finish feels instant. Finishing the
      // trip runs in the background: scans that cleared nothing are applied
      // again (apply-basket; the product may have been placed under a generic
      // item since), and only what is still unmatched goes to the cross-brand
      // AI reconcile, which pops its own modal (stacked above attribution) if
      // it proposes matches. Always drain the session basket so a cancelled
      // session never bleeds bought items into the next one.
      const basket = shoppingBasketRef.current.slice();
      shoppingBasketRef.current = [];
      if (scanned > 0) {
        setShoppingAttribution({ scanCount: scanned });
        const pending = basketToApply(basket);
        if (pending.length > 0) {
          axios
            .post(`${API_BASE}/shopping-list/apply-basket`, { basket: pending })
            .then((resp) => resp.data, () => ({ cleared_rows: [], unmatched: pending }))
            .then(async ({ cleared_rows: cleared = [], unmatched = [] }) => {
              noteClearedRows(cleared);
              if (unmatched.length === 0) return;
              const resp = await axios.post(`${API_BASE}/shopping-list/reconcile`, { basket: unmatched });
              const proposals = resp.data?.proposals;
              if (proposals?.length > 0) setShoppingReconcile({ proposals });
            })
            .catch(() => {
              // AI offline / unconfigured — silently skip reconcile.
            });
        }
      }
    },
    [refreshStock, clearInactivityTimer, noteClearedRows],
  );

  // ---- Inventory scanner handlers ------------------------------------------
  // Accumulates per-product counts without touching stock immediately.
  const inventoryScan = useCallback(
    async (barcode, { continuous = false, fromHardware = false } = {}) => {
      // Finish resets the counts when it is done, so a scan now would be lost.
      if (invCommittingRef.current) {
        addToast('Saving the count — scan again in a moment', 'info');
        return;
      }
      // A hardware scanner debounces itself, so allow rapid repeat scans of the
      // same item; the cooldown only matters for the camera reader.
      const now = Date.now();
      if (
        !fromHardware &&
        barcode === invLastBarcodeRef.current &&
        now - invLastTimeRef.current < SCAN_COOLDOWN_MS
      ) {
        addToast('Already scanned — wait a moment', 'info');
        return;
      }
      invLastTimeRef.current = now;
      invLastBarcodeRef.current = barcode;

      // Look up the barcode in Storage
      let productKnown = false;
      let foundProduct = null;
      let storageCheckFailed = false;
      try {
        const resp = await axios.get(`${API_BASE}/products/by-barcode/${encodeURIComponent(barcode)}`);
        productKnown = true;
        foundProduct = resp.data;
      } catch (lookupErr) {
        if (lookupErr?.response?.status === 400 || lookupErr?.response?.status === 404) {
          productKnown = false;
        } else {
          storageCheckFailed = true;
        }
      }

      if (!productKnown && scraperAvailable && !storageCheckFailed) {
        // Unknown product — enqueue discover so it becomes available on next scan
        discoverStockScanRef.current.add(barcode);
        if (!discoverQueueRef.current.includes(barcode)) {
          discoverQueueRef.current.push(barcode);
          setDiscoverQueue([...discoverQueueRef.current]);
          addToast(`Looking up new product… (${discoverQueueRef.current.length} in queue)`, 'info');
        } else {
          // Already being looked up: count this scan so its units are added
          // with the rest once the Scraper finds the product.
          discoverPendingCountsRef.current[barcode] =
            (discoverPendingCountsRef.current[barcode] ?? 0) + 1;
          const total = 1 + discoverPendingCountsRef.current[barcode];
          addToast(`Still looking up — will add ×${total} when found`, 'info');
        }
        processDiscoverQueue();
      } else if (productKnown && foundProduct) {
        const pid = foundProduct.id;
        const name = foundProduct.name ?? barcode;
        const units = scanUnits(foundProduct);
        inventoryCountsRef.current[pid] = (inventoryCountsRef.current[pid] ?? 0) + units;
        inventoryNamesRef.current[pid] = name;
        setInventoryCounts({ ...inventoryCountsRef.current });
        addToast(`${name}${units > 1 ? ` (+${units})` : ''} × ${inventoryCountsRef.current[pid]}`, 'success');
        pushRecent(setInventoryRecents, foundProduct);
      } else {
        try {
          await axios.post(`${API_BASE}/barcode-queue`, { barcode, source: 'inventory-scan' });
          addToast('Barcode queued for lookup', 'info');
        } catch {
          addToast('Failed to queue barcode.', 'error');
        }
      }
    },
    [addToast, scraperAvailable, processDiscoverQueue, pushRecent],
  );

  // Tracks each scan until its lookup is done, so Finish can wait for it.
  const handleInventoryBarcodeScan = useCallback(
    (barcode, opts) => {
      const scan = inventoryScan(barcode, opts);
      const done = () => invPendingScansRef.current.delete(scan);
      invPendingScansRef.current.add(scan);
      scan.then(done, done);
      return scan;
    },
    [inventoryScan],
  );

  // Commits inventory deltas to Storage when the user presses Finish. Deltas
  // are computed against stock fetched now, not the page's last load. When
  // the fetch or an adjustment fails the scanner stays open with the counts
  // that were not saved, so Finish can be pressed again. New scans are
  // refused from the start of Finish until the counts are reset, and scans
  // already looking up their barcode are waited for, so none is lost or
  // carried into the next count.
  const handleInventoryClose = useCallback(
    async ({ scanned = 0 } = {}) => {
      if (invCommittingRef.current) return;
      invCommittingRef.current = true;
      try {
        clearInactivityTimer();
        await Promise.allSettled([...invPendingScansRef.current]);
        const counts = inventoryCountsRef.current;

        if (scanned > 0) {
          let stockRows;
          try {
            const resp = await axios.get(`${API_BASE}/stock`);
            stockRows = Array.isArray(resp.data) ? resp.data : [];
          } catch {
            addToast('Could not load current stock — your count is kept, press Finish to retry.', 'error');
            return;
          }

          const adjustments = inventoryAdjustments(counts, stockRows);
          if (adjustments.length > 0) {
            const results = await Promise.allSettled(adjustments.map(({ product_id, action, amount }) =>
              axios.post(`${API_BASE}/stock/${action}`, { product_id, amount })));
            const keep = countsToKeep(counts, adjustments, results);
            const failed = Object.keys(keep).length;
            if (failed > 0) {
              // Keep only what was not saved, so a retry applies just that.
              inventoryCountsRef.current = keep;
              for (const pid of Object.keys(inventoryNamesRef.current)) {
                if (!(pid in keep)) delete inventoryNamesRef.current[pid];
              }
              setInventoryCounts({ ...keep });
              setInventoryRecents((prev) => prev.filter((r) => r.id in keep));
              const err = results.find((r) => r.status === 'rejected')?.reason;
              addToast(
                `${err?.response?.data?.detail ?? 'Failed to save the count'} — ${failed} product(s) kept, press Finish to retry.`,
                'error',
              );
              await refreshStock();
              return;
            }
            addToast(`Inventory committed — ${adjustments.length} product(s) adjusted`, 'success');
          } else {
            addToast('Inventory complete — no adjustments needed', 'info');
          }
        }

        setShowInventoryScanner(false);

        // Reset inventory state
        inventoryCountsRef.current = {};
        inventoryNamesRef.current = {};
        setInventoryCounts({});
        setInventoryRecents([]);
        invLastBarcodeRef.current = null;
        invLastTimeRef.current = 0;
      } finally {
        invCommittingRef.current = false;
      }

      await refreshStock();
    },
    [addToast, refreshStock, clearInactivityTimer],
  );

  // ---- Shopping-list scan handler (single-fire) ----------------------------
  // Looks up the barcode; if known, posts to /shopping-list. If unknown and
  // scraper is available, enqueues discover and schedules the shopping-list
  // add to fire when the discovered product lands. Closes the scanner after
  // the first scan in either case.
  const handleShoppingListBarcodeScan = useCallback(
    async (barcode, { continuous = false } = {}) => {
      if (!continuous) setShowShoppingListScanner(false);

      let productKnown = false;
      let foundProduct = null;
      let storageCheckFailed = false;
      try {
        const resp = await axios.get(
          `${API_BASE}/products/by-barcode/${encodeURIComponent(barcode)}`,
        );
        productKnown = true;
        foundProduct = resp.data;
      } catch (lookupErr) {
        if (
          lookupErr?.response?.status === 400 ||
          lookupErr?.response?.status === 404
        ) {
          productKnown = false;
        } else {
          storageCheckFailed = true;
        }
      }

      if (productKnown && foundProduct) {
        try {
          await axios.post(`${API_BASE}/shopping-list`, {
            product_id: foundProduct.id,
            amount: 1,
          });
          refreshShoppingList();
          addToast(
            `${foundProduct.name ?? barcode} added to shopping list`,
            'success',
          );
          if (continuous) pushRecent(setShoppingListRecents, foundProduct);
        } catch (err) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to add to shopping list.',
            'error',
          );
        }
        return;
      }

      if (!storageCheckFailed && scraperAvailable) {
        pendingShoppingAddsRef.current[barcode] =
          (pendingShoppingAddsRef.current[barcode] ?? 0) + 1;
        if (!discoverQueueRef.current.includes(barcode)) {
          discoverQueueRef.current.push(barcode);
          setDiscoverQueue([...discoverQueueRef.current]);
        }
        addToast(
          `Looking up new product… will add to shopping list when found`,
          'info',
        );
        processDiscoverQueue();
        return;
      }

      try {
        await axios.post(`${API_BASE}/barcode-queue`, {
          barcode,
          source: 'shopping-list-scan',
        });
        addToast('Barcode queued for lookup', 'info');
      } catch (err) {
        addToast(
          err?.response?.data?.detail ?? 'Failed to queue barcode.',
          'error',
        );
      }
    },
    [addToast, scraperAvailable, processDiscoverQueue, pushRecent, refreshShoppingList],
  );

  const handleShoppingListClose = useCallback(() => {
    clearInactivityTimer();
    setShowShoppingListScanner(false);
    setShoppingListRecents([]);
  }, [clearInactivityTimer]);

  // ---- Consume scan handler (continuous, "remove 1 from stock") ------------
  // Looks up the scanned barcode and immediately consumes one unit. Stays open
  // for more products; the hardware cooldown is bypassed (scanner debounces).
  const handleConsumeBarcodeScan = useCallback(
    async (barcode, { fromHardware = false } = {}) => {
      const now = Date.now();
      if (
        !fromHardware &&
        barcode === consumeLastBarcodeRef.current &&
        now - consumeLastTimeRef.current < SCAN_COOLDOWN_MS
      ) {
        addToast('Already scanned — wait a moment', 'info');
        return false;
      }
      consumeLastTimeRef.current = now;
      consumeLastBarcodeRef.current = barcode;

      let foundProduct = null;
      try {
        const resp = await axios.get(
          `${API_BASE}/products/by-barcode/${encodeURIComponent(barcode)}`,
        );
        foundProduct = resp.data;
      } catch (lookupErr) {
        const s = lookupErr?.response?.status;
        addToast(
          s === 400 || s === 404
            ? 'Unknown product — nothing to consume'
            : 'Lookup failed — try again',
          s === 400 || s === 404 ? 'info' : 'error',
        );
        return false;
      }

      try {
        await axios.post(`${API_BASE}/stock/consume`, {
          product_id: foundProduct.id,
          amount: 1,
        });
        addToast(`${foundProduct.name ?? barcode} (−1)`, 'success');
        pushRecent(setConsumeRecents, foundProduct);
        await refreshStock();
      } catch (err) {
        addToast(consumeScanErrorText(err, foundProduct), 'error');
        return false;
      }
    },
    [addToast, pushRecent, refreshStock],
  );

  const handleConsumeClose = useCallback(() => {
    clearInactivityTimer();
    setShowConsumeScanner(false);
    setConsumeRecents([]);
    consumeLastBarcodeRef.current = null;
    consumeLastTimeRef.current = 0;
  }, [clearInactivityTimer]);

  // Reassigned each render so the inactivity timeout finishes whichever mode is
  // active using the latest recents counts (commits inventory, etc.).
  finishActiveRef.current = () => {
    if (showScanner) {
      const n = shoppingRecents.reduce((a, r) => a + (r.count ?? 1), 0);
      handleScannerClose({ scanned: n });
    } else if (showInventoryScanner) {
      const n = inventoryRecents.reduce((a, r) => a + (r.count ?? 1), 0);
      handleInventoryClose({ scanned: n });
    } else if (showShoppingListScanner) {
      handleShoppingListClose();
    } else if (showConsumeScanner) {
      handleConsumeClose();
    }
  };
  const resetInactivityTimer = useCallback(() => {
    clearInactivityTimer();
    const delay = showConsumeScanner ? CONSUME_SCAN_INACTIVITY_MS : SCAN_INACTIVITY_MS;
    inactivityTimerRef.current = setTimeout(() => {
      inactivityTimerRef.current = null;
      finishActiveRef.current();
    }, delay);
  }, [clearInactivityTimer, showConsumeScanner]);
  useEffect(() => () => clearInactivityTimer(), [clearInactivityTimer]);

  // ---- Recents adjust (swipe to fix mistakes) ------------------------------
  // Shopping continuous: each swipe adjusts stock by one pack-size unit and
  // updates the recents count. Inventory continuous: each swipe bumps the
  // local inventory counter and recents count; the actual stock delta is
  // committed when the user presses Finish.
  const handleAdjustShoppingRecent = useCallback(
    async (recent, delta) => {
      const amount = (recent.packSize ?? 1) * (delta > 0 ? 1 : -1);
      try {
        if (delta > 0) {
          const addResp = await axios.post(`${API_BASE}/stock/add`, {
            product_id: recent.id,
            amount: Math.abs(amount),
          });
          const cleared = addResp.data?.cleared_rows ?? [];
          shoppingBasketRef.current.push({
            product_id: recent.id, amount: Math.abs(amount), cleared: cleared.length > 0,
          });
          addToast(`+${Math.abs(amount)} ${recent.name}`, 'success');
          noteClearedRows(cleared);
        } else {
          // Swiping a just-scanned recent down is correcting an over-scan, not
          // consuming stock. Reverse the purchase so history stays clean (no
          // phantom consume event) — see /stock/correct-purchase.
          const fixResp = await axios.post(`${API_BASE}/stock/correct-purchase`, {
            product_id: recent.id,
            amount: Math.abs(amount),
          });
          shoppingBasketRef.current = removeFromBasket(
            shoppingBasketRef.current, recent.id, Math.abs(amount),
          );
          addToast(`−${Math.abs(amount)} ${recent.name}`, 'success');
          noteRestoredRows(fixResp.data?.restored_rows ?? []);
        }
        adjustRecentCount(setShoppingRecents, recent.id, delta);
      } catch (err) {
        addToast(
          err?.response?.data?.detail ?? 'Failed to adjust stock.',
          'error',
        );
      }
    },
    [addToast, adjustRecentCount, noteClearedRows, noteRestoredRows],
  );

  const handleAdjustInventoryRecent = useCallback(
    (recent, delta) => {
      const pid = recent.id;
      const step = recent.packSize ?? 1;
      const current = inventoryCountsRef.current[pid] ?? 0;
      const next = current + delta * step;
      if (next <= 0) {
        delete inventoryCountsRef.current[pid];
        delete inventoryNamesRef.current[pid];
      } else {
        inventoryCountsRef.current[pid] = next;
      }
      setInventoryCounts({ ...inventoryCountsRef.current });
      adjustRecentCount(setInventoryRecents, pid, delta);
      addToast(
        delta > 0
          ? `+${step} ${recent.name} (${Math.max(next, 0)})`
          : `−${step} ${recent.name} (${Math.max(next, 0)})`,
        'success',
      );
    },
    [addToast, adjustRecentCount],
  );

  const handleScanPick = useCallback((mode) => {
    setShowScanPicker(false);
    if (mode === 'shopping') setShowScanner(true);
    else if (mode === 'inventory') setShowInventoryScanner(true);
    else if (mode === 'shopping-list') setShowShoppingListScanner(true);
    else if (mode === 'consume') setShowConsumeScanner(true);
    else if (mode === 'receipt') setShowReceipt(true);
  }, []);

  // Central hardware-scanner router. EVERY hardware scan — a control-code tag or
  // a product barcode — flows through here (the App-level HardwareScanInput's
  // onScan). The camera path never calls this, so control codes are hardware-
  // only. Control tags open/finish modes; product barcodes route to the active
  // mode's handler (or, when idle, assume shopping). Any scan resets the
  // inactivity timer.
  const handleHardwareCode = useCallback(
    (code) => {
      const activeMode = showScanner
        ? 'shopping'
        : showInventoryScanner
        ? 'inventory'
        : showShoppingListScanner
        ? 'shopping-list'
        : showConsumeScanner
        ? 'consume'
        : null;

      const target = SCAN_CONTROL_CODES[code];
      if (target) {
        if (!activeMode) {
          if (!hardwareScannerEnabled) setHardwareScannerEnabled(true);
          if (target === 'shopping') setShowScanner(true);
          else if (target === 'inventory') setShowInventoryScanner(true);
          else if (target === 'shopping-list') setShowShoppingListScanner(true);
          else if (target === 'consume') setShowConsumeScanner(true);
          resetInactivityTimer();
        } else if (target === activeMode) {
          finishActiveRef.current(); // same tag = Finish (clears the timer)
        } else {
          // Different control tag while a mode is active → ignore.
          addToast('Finish the current scan mode first', 'info');
          resetInactivityTimer();
        }
        return;
      }

      // Product barcode.
      if (!activeMode) {
        if (!/^\d{4,}$/.test(code)) return; // ignore stray non-barcode keys
        if (!hardwareScannerEnabled) setHardwareScannerEnabled(true);
        setShowScanner(true);
        handleBarcodeScan(code, { continuous: true, fromHardware: true });
      } else if (activeMode === 'shopping') {
        handleBarcodeScan(code, { continuous: true, fromHardware: true });
      } else if (activeMode === 'inventory') {
        handleInventoryBarcodeScan(code, { continuous: true, fromHardware: true });
      } else if (activeMode === 'shopping-list') {
        handleShoppingListBarcodeScan(code, { continuous: true });
      } else if (activeMode === 'consume') {
        handleConsumeBarcodeScan(code, { fromHardware: true });
      }
      resetInactivityTimer();
    },
    [
      showScanner,
      showInventoryScanner,
      showShoppingListScanner,
      showConsumeScanner,
      hardwareScannerEnabled,
      setHardwareScannerEnabled,
      handleBarcodeScan,
      handleInventoryBarcodeScan,
      handleShoppingListBarcodeScan,
      handleConsumeBarcodeScan,
      addToast,
      resetInactivityTimer,
    ],
  );

  // ---- Shopping-list mutation handlers ------------------------------------
  // All mutations are optimistic: state updates first, server call follows,
  // and we roll back + toast on error. Mirrors the consume/keep patterns used
  // elsewhere in this file.

  const handleAddProductToShoppingList = useCallback(
    async (product, { amount = 1, note = '' } = {}) => {
      if (!product?.id) return false;
      pendingMutations.current++;
      mutationSeq.current++;
      const tempId = -Date.now();
      const optimistic = {
        id: tempId,
        product_id: product.id,
        amount,
        unit_id: null,
        note,
        done: false,
        recipe_id: null,
        auto_added: false,
        ha_item_name: product.name ?? null,
        created_at: new Date().toISOString(),
      };
      // The backend merges a plain add (no note) into an existing plain
      // manual row for the same product instead of creating a duplicate.
      // Mirror that optimistically: bump the matching visible row when one
      // exists, otherwise prepend a temp row. `mergedIntoId`/`prevRow`
      // remember the guess so the response/rollback paths can reconcile.
      let mergedIntoId = null;
      let prevRow = null;
      setShoppingList((prev) => {
        const target = !note
          ? prev.find(
              (r) =>
                r.id > 0 &&
                r.product_id === product.id &&
                !r.done &&
                !r.auto_added &&
                !r.note &&
                r.recipe_id == null &&
                r.unit_id == null,
            )
          : null;
        if (target) {
          mergedIntoId = target.id;
          prevRow = target;
          return prev.map((r) =>
            r.id === target.id
              ? steppedRow(r, { amount: (parseFloat(r.amount) || 0) + amount })
              : r,
          );
        }
        return [optimistic, ...prev];
      });
      try {
        const resp = await axios.post(`${API_BASE}/shopping-list`, {
          product_id: product.id,
          amount,
          note,
        });
        const real = resp.data;
        const normalized = {
          ...real,
          amount: parseFloat(real.amount ?? 1),
          done: !!real.done,
        };
        setShoppingList((prev) => {
          let next = prev.filter((r) => r.id !== tempId);
          if (mergedIntoId != null && mergedIntoId !== normalized.id) {
            // Optimistic merge picked a different row than the server did —
            // put the amount back before applying the server row.
            next = undoMerge(next, mergedIntoId, prevRow);
          }
          return next.some((r) => r.id === normalized.id)
            ? next.map((r) => (r.id === normalized.id ? applyRowAnswer(r, normalized) : r))
            : [normalized, ...next];
        });
        try { navigator.vibrate?.(30); } catch {}
        addToast(`${product.name ?? 'Product'} added to shopping list`, 'success');
        return true;
      } catch (err) {
        setShoppingList((prev) =>
          mergedIntoId != null
            ? undoMerge(prev, mergedIntoId, prevRow)
            : prev.filter((row) => row.id !== tempId),
        );
        addToast(
          err?.response?.data?.detail ?? 'Failed to add.',
          'error',
        );
        return false;
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast],
  );

  // Accept a single proposal row: drop it from the local proposal state then
  // route through the normal optimistic add path so toasting, undo, and the
  // pending-mutations guard all behave identically to a manual add.
  const handleAcceptProposalItem = useCallback(
    async (productId, amount) => {
      const product = (allProducts || []).find((p) => p.id === productId);
      if (!product) return;
      setShoppingProposal((prev) => prev.filter((p) => p.product_id !== productId));
      await handleAddProductToShoppingList(product, { amount: Number(amount) || 1 });
    },
    [allProducts, handleAddProductToShoppingList],
  );

  const handleDismissProposal = useCallback(() => {
    setShoppingProposal([]);
  }, []);

  // Accept a single cadence suggestion — mirrors handleAcceptProposalItem so
  // toasting, undo, and the pending-mutations guard behave identically.
  const handleAcceptCadenceItem = useCallback(
    async (productId, amount) => {
      const product = (allProducts || []).find((p) => p.id === productId);
      if (!product) return;
      setCadenceSuggestions((prev) => prev.filter((c) => c.product_id !== productId));
      await handleAddProductToShoppingList(product, { amount: Number(amount) || 1 });
    },
    [allProducts, handleAddProductToShoppingList],
  );

  const handleDismissCadence = useCallback(() => {
    setCadenceSuggestions([]);
  }, []);

  // Wrapper that adds the currently-selected product (from ProductDetailOverlay)
  // to the shopping list and shows a confirmation toast.
  const handleAddSelectedToShopping = useCallback(() => {
    const product = selectedItem?.product;
    if (!product) return;
    handleAddProductToShoppingList(product, { amount: 1 });
  }, [selectedItem, handleAddProductToShoppingList]);

  const handleAddEanToShoppingList = useCallback(
    async (scraperProduct) => {
      if (!scraperProduct) return;
      const ean = (scraperProduct.ean || '').trim();
      const name = scraperProduct.name || 'Product';

      // Shopping-list adds must NEVER route through the scraper's discover
      // pipeline: that flow's `_discover_single_barcode` always adds +1 to
      // stock, which is correct for inventory scans but wrong for putting an
      // item on the shopping list. Instead we use the scraper's
      // `/api/add_products` endpoint, which performs a *partial* enrichment:
      //   - creates the product with name + description
      //   - attaches the barcode
      //   - uploads the picture
      //   - does NOT add stock
      // HA-Storage then fills in group, location and shelf life on its own
      // (it enriches every product it creates), so nothing is triggered here.
      // Falls back to a bare-bones direct create if the scraper is offline.
      pendingMutations.current++;
      mutationSeq.current++;
      if (scraperAvailable) {
        addToast(`Adding: ${name}…`, 'info');
      }
      try {
        let createdProduct = null;

        if (scraperAvailable) {
          const post = await axios.post(
            `${SCRAPER_API}/add_products`,
            {
              products: [
                {
                  name,
                  ean,
                  description: scraperProduct.description || '',
                  image_url: scraperProduct.image_url || '',
                },
              ],
            },
            { timeout: 15_000 },
          );

          let result = post.data;
          if (result?.task_id) {
            const taskId = result.task_id;
            const deadline = Date.now() + 120_000;
            const POLL_INTERVAL = 800;
            // Poll the scraper task until it settles. add_products triggers
            // image upload + (optionally) Gemini categorisation, both of which
            // can take a few seconds, so the deadline is generous.
            // eslint-disable-next-line no-await-in-loop
            while (Date.now() < deadline) {
              await new Promise((r) => setTimeout(r, POLL_INTERVAL));
              try {
                const r = await axios.get(
                  `${SCRAPER_API}/task/${taskId}`,
                  { timeout: 10_000 },
                );
                const status = r.data?.status;
                if (
                  status === 'done' ||
                  status === 'completed' ||
                  status === 'success'
                ) {
                  result = r.data;
                  break;
                }
                if (status === 'error' || status === 'failed') {
                  throw new Error(r.data?.error ?? 'Failed to create the product.');
                }
              } catch (err) {
                if (err?.response?.status !== 404) throw err;
                // 404 = task already pruned; treat as still-running.
              }
            }
            if (result?.task_id && result?.status !== 'done') {
              throw new Error('Timed out');
            }
          }

          if (result && result.success === false) {
            throw new Error(
              (Array.isArray(result.errors) && result.errors[0]) ||
                result.error ||
                'Failed to create the product.',
            );
          }

          // Resolve the freshly-created product. Prefer barcode lookup, then
          // fall back to a /products refresh + name match.
          if (ean) {
            try {
              const r = await axios.get(
                `${API_BASE}/products/by-barcode/${encodeURIComponent(ean)}`,
              );
              createdProduct = r.data;
            } catch {
              // fall through to name lookup
            }
          }
          if (!createdProduct) {
            try {
              const r = await axios.get(`${API_BASE}/products`);
              const list = Array.isArray(r.data) ? r.data : [];
              setAllProducts(list);
              const lower = name.toLowerCase();
              createdProduct =
                list.find((p) => p.name === name) ??
                list.find((p) => (p.name || '').toLowerCase() === lower) ??
                null;
            } catch {
              // ignored — handled below
            }
          }
        }

        // Scraper unavailable, or scraper succeeded but lookup failed → bare
        // create as a last-resort fallback so the user still gets a row on the
        // list.
        if (!createdProduct) {
          const newProd = await axios.post(`${API_BASE}/products`, {
            name,
            description: scraperProduct.description || '',
            unit_id: (await getKplUnitId()) ?? 1,
          });
          createdProduct = newProd.data;
          if (ean && createdProduct?.id) {
            try {
              await axios.post(`${API_BASE}/barcodes`, {
                product_id: createdProduct.id,
                barcode: ean,
              });
            } catch {
              // Non-fatal: missing barcode just means future scans won't
              // auto-link, but the shopping-list entry still works.
            }
          }
        }

        await handleAddProductToShoppingList(createdProduct);
      } catch (err) {
        addToast(
          err?.response?.data?.detail ?? err?.message ?? 'Failed to add.',
          'error',
        );
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast, handleAddProductToShoppingList, scraperAvailable],
  );

  // Lazy create-or-fetch of the "Muistilappu" sentinel product used to back
  // free-text shopping-list rows. Cached for the session.
  const ensureNoteSentinel = useCallback(async () => {
    if (noteSentinelIdRef.current != null) return noteSentinelIdRef.current;
    // Look in the loaded products list first
    const existing = (allProducts || []).find((p) => p.name === NOTE_SENTINEL_NAME);
    if (existing) {
      noteSentinelIdRef.current = existing.id;
      return existing.id;
    }
    // Otherwise create it
    const resp = await axios.post(`${API_BASE}/products`, {
      name: NOTE_SENTINEL_NAME,
      description: 'Free text on the shopping list',
      unit_id: (await getKplUnitId()) ?? 1,
    });
    const id = resp.data?.id;
    if (id != null) noteSentinelIdRef.current = id;
    return id;
  }, [allProducts]);

  const handleAddNoteToShoppingList = useCallback(
    async (text) => {
      const note = String(text || '').trim();
      if (!note) return false;
      try {
        const id = await ensureNoteSentinel();
        if (id == null) throw new Error('No sentinel');
        return await handleAddProductToShoppingList(
          { id, name: note },
          { amount: 1, note },
        );
      } catch (err) {
        addToast(
          err?.response?.data?.detail ?? 'Failed to add the note.',
          'error',
        );
        return false;
      }
    },
    [ensureNoteSentinel, handleAddProductToShoppingList, addToast],
  );

  const handleToggleShoppingDone = useCallback(
    async (item) => {
      if (!item?.id || item.id < 0) return; // ignore optimistic-only ids
      const next = !item.done;
      pendingMutations.current++;
      mutationSeq.current++;
      setShoppingList((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, done: next } : row)),
      );
      try {
        await axios.put(`${API_BASE}/shopping-list/${item.id}`, { done: next });
      } catch (err) {
        setShoppingList((prev) =>
          afterRowUpdateFailed(prev, item.id, (row) =>
            row.id === item.id ? { ...row, done: item.done } : row, err),
        );
        if (!rowAlreadyGone(err)) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to update.',
            'error',
          );
        }
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast],
  );

  const handleTogglePin = useCallback(
    async (item) => {
      if (!item?.id || item.id < 0) return; // ignore optimistic-only ids
      const next = !item.pinned;
      pendingMutations.current++;
      mutationSeq.current++;
      // Pinning is a persistent product-level preference, so every row for the
      // same product flips together (and future re-adds start pinned).
      setShoppingList((prev) =>
        prev.map((row) =>
          row.product_id === item.product_id ? { ...row, pinned: next } : row,
        ),
      );
      try {
        await axios.put(`${API_BASE}/shopping-list/${item.id}`, { pinned: next });
      } catch (err) {
        setShoppingList((prev) =>
          afterRowUpdateFailed(prev, item.id, (row) =>
            row.product_id === item.product_id
              ? { ...row, pinned: item.pinned }
              : row, err),
        );
        if (!rowAlreadyGone(err)) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to update.',
            'error',
          );
        }
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast],
  );

  const handleDeleteShoppingItem = useCallback(
    async (item) => {
      if (!item?.id || item.id < 0) return;
      pendingMutations.current++;
      mutationSeq.current++;
      const removed = item;
      let index;
      setShoppingList((prev) => {
        index = prev.findIndex((row) => row.id === item.id);
        return prev.filter((row) => row.id !== item.id);
      });
      try {
        await axios.delete(`${API_BASE}/shopping-list/${item.id}`);
      } catch (err) {
        setShoppingList((prev) => rollbackAfterDelete(prev, removed, index, err));
        if (!rowAlreadyGone(err)) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to remove.',
            'error',
          );
        }
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast],
  );

  // ± on a shopping row (shoppingHints.stepTarget): a requirement row
  // becomes a package count, others step by one, and below one the row goes.
  // The row Storage returns replaces the local one, so its text is current.
  const handleStepShoppingItem = useCallback(
    async (item, delta) => {
      if (!item?.id || item.id < 0) return;
      const step = stepTarget(item, delta);
      if (step.remove) {
        await handleDeleteShoppingItem(item);
        return;
      }
      pendingMutations.current++;
      mutationSeq.current++;
      const previous = item;
      setShoppingList((prev) =>
        prev.map((row) => (row.id === item.id ? steppedRow(row, step.body) : row)),
      );
      try {
        const resp = await axios.put(`${API_BASE}/shopping-list/${item.id}`, step.body);
        const [updated] = normalizeShoppingRows([resp.data]);
        setShoppingList((prev) =>
          prev.map((row) => (row.id === item.id ? applyRowAnswer(row, updated) : row)));
      } catch (err) {
        setShoppingList((prev) => afterRowUpdateFailed(prev, item.id,
          (row) => (row.id === item.id ? applyRowAnswer(row, previous) : row), err));
        if (!rowAlreadyGone(err)) {
          addToast(
            err?.response?.data?.detail ?? 'Failed to update.',
            'error',
          );
        }
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast, handleDeleteShoppingItem],
  );

  const handleClearDoneShopping = useCallback(async () => {
    const doneItems = shoppingList.filter((row) => row.done);
    if (doneItems.length === 0) return;
    pendingMutations.current++;
    mutationSeq.current++;
    setShoppingList((prev) => prev.filter((row) => !row.done));
    try {
      await axios.delete(`${API_BASE}/shopping-list/done`);
      addToast(`Cleared ${doneItems.length} done`, 'success');
    } catch (err) {
      // Roll back by re-adding the cleared items
      setShoppingList((prev) => [...doneItems, ...prev]);
      addToast(
        err?.response?.data?.detail ?? 'Failed to clear.',
        'error',
      );
    } finally {
      pendingMutations.current = Math.max(0, pendingMutations.current - 1);
    }
  }, [shoppingList, addToast]);

  // ---- Bundle push ---------------------------------------------------------
  // POSTs the checked subset, then re-fetches the list (the server decides
  // added vs skipped, so optimistic insertion would guess wrong).
  const handleBundlePush = useCallback(async (bundleId, productIds) => {
    try {
      const resp = await axios.post(`${API_BASE}/bundles/${bundleId}/to-shopping`, {
        product_ids: productIds,
      });
      const { added = 0, skipped = 0 } = resp.data || {};
      const listResp = await axios.get(`${API_BASE}/shopping-list`);
      if (Array.isArray(listResp.data)) {
        setShoppingList(normalizeShoppingRows(listResp.data));
      }
      addToast(
        skipped > 0
          ? `${added} added, ${skipped} already on the list`
          : `${added} product${added === 1 ? '' : 's'} added to the list`,
        'success',
      );
      return true;
    } catch {
      addToast('Failed to add the set', 'error');
      return false;
    }
  }, [addToast]);

  // Choose what to buy for a row (POST /shopping-list/{id}/swap): a product
  // under the row's generic item becomes its preferred product, so the
  // requirement, recipe, set and note stay; Storage returns the row.
  const handleSwapToChild = useCallback(
    async (item, child) => {
      if (!item?.id || item.id < 0 || !child?.id) return;
      pendingMutations.current++;
      mutationSeq.current++;
      try {
        const resp = await axios.post(`${API_BASE}/shopping-list/${item.id}/swap`, {
          product_id: child.id,
        });
        const [updated] = normalizeShoppingRows([resp.data]);
        setShoppingList((prev) => swapAnswer(prev, item.id, updated));
        try { navigator.vibrate?.(30); } catch {}
        addToast(`Buying: ${child.name}`, 'success');
      } catch (err) {
        addToast(
          err?.response?.data?.detail ?? 'Failed to switch.',
          'error',
        );
      } finally {
        pendingMutations.current = Math.max(0, pendingMutations.current - 1);
      }
    },
    [addToast],
  );

  // Count of un-done shopping-list items, surfaced in the header badge.
  const shoppingPendingCount = useMemo(
    () => (shoppingList || []).filter((row) => !row.done).length,
    [shoppingList],
  );

  // ---- Pending consume refs (for undo) ------------------------------------
  const pendingConsumes = useRef({});

  // Leaving the page within the undo window would drop the write, so send
  // every pending one right away (keepalive survives unload; axios does not).
  useEffect(() => {
    const pending = pendingConsumes.current;
    const keepalivePost = async (url, body) => {
      const res = await fetch(url, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    };
    const flushPending = () => {
      const ids = new Set(Object.keys(pending));
      if (!ids.size) return;
      ids.forEach((id) => {
        clearTimeout(pending[id].timer);
        pending[id].run(keepalivePost);
      });
      // The write is sent, so its undo can no longer be offered.
      setToasts((prev) => prev.filter((t) => !ids.has(String(t.id))));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onVisibility);
      flushPending();
    };
  }, []);

  // ---- Consume (optimistic UI update with undo) ---------------------------
  const handleConsume = useCallback(
    (productId) => {
      // Find the product name for the toast message
      const product = stockItems.find((i) => i.product_id === productId);
      const productName = product?.product?.name ?? 'item';

      // Keep a reference to the original item in case we need to re-add it
      const originalItem = product ? { ...product } : null;

      // Guard background sync while this mutation is in-flight
      pendingMutations.current++;
      mutationSeq.current++;
      let mutationFinalized = false;

      // Immediate optimistic decrement; remove item if it hits zero
      setStockItems((prev) =>
        prev
          .map((item) =>
            item.product_id === productId
              ? { ...item, amount: item.amount - 1 }
              : item,
          )
          .filter((item) => item.amount > 0),
      );

      // --- Toast with undo ---
      const toastId = Date.now() + Math.random();

      const removeToast = () => {
        setToasts((prev) => prev.filter((t) => t.id !== toastId));
      };

      const undoConsume = () => {
        // Cancel the pending API call
        if (pendingConsumes.current[toastId]) {
          clearTimeout(pendingConsumes.current[toastId].timer);
          delete pendingConsumes.current[toastId];
        }
        if (!mutationFinalized) {
          mutationFinalized = true;
          pendingMutations.current--;
        }
        // Re-add / increment the product
        setStockItems((prev) => {
          const existing = prev.find((i) => i.product_id === productId);
          if (existing) {
            return prev.map((i) =>
              i.product_id === productId
                ? { ...i, amount: i.amount + 1 }
                : i,
            );
          }
          // Item was removed (amount hit zero) – re-add it
          if (originalItem) {
            return [...prev, { ...originalItem, amount: 1 }];
          }
          return prev;
        });
        removeToast();
      };

      setToasts((prev) => [
        ...prev,
        {
          id: toastId,
          message: `Consumed 1 × ${productName}`,
          type: 'undo',
          onUndo: undoConsume,
        },
      ]);

      // Auto-dismiss toast after 5 seconds
      const dismissTimer = setTimeout(removeToast, 5000);

      // Delay the actual API call for 5 seconds (allows undo)
      const run = async (post = axios.post) => {
        delete pendingConsumes.current[toastId];
        try {
          await post(
            `${API_BASE}/stock/consume`,
            { product_id: productId, amount: 1 },
          );
          refreshShoppingList();
          setUseSoonWrites((n) => n + 1);
        } catch (err) {
          // Rollback on failure
          setStockItems((prev) => {
            const existing = prev.find((i) => i.product_id === productId);
            if (existing) {
              return prev.map((i) =>
                i.product_id === productId
                  ? { ...i, amount: i.amount + 1 }
                  : i,
              );
            }
            if (originalItem) {
              return [...prev, { ...originalItem, amount: 1 }];
            }
            return prev;
          });
          addToast(
            consumeScanErrorText(err, { name: productName }, 'Failed to consume item. Please try again.'),
            'error',
          );
        } finally {
          if (!mutationFinalized) {
            mutationFinalized = true;
            pendingMutations.current--;
          }
        }
      };
      pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
    },
    [stockItems, addToast, refreshShoppingList],
  );

  // ---- Overlay handlers ---------------------------------------------------
  const overlayOpenTimeRef = useRef(0);

  const handleItemClick = useCallback(
    (productId) => {
      overlayOpenTimeRef.current = Date.now();
      setSelectedProductId(productId);
    },
    [],
  );

  const handleCloseOverlay = useCallback(
    () => {
      // Reject close within 500ms of opening — prevents a phantom synthetic
      // click from immediately closing the overlay before the user sees it.
      if (Date.now() - overlayOpenTimeRef.current < 500) return;
      setSelectedProductId(null);
    },
    [],
  );

  // ---- Helper: set min_stock on a single product ---------------------------
  const setMinStock = useCallback(async (productId, newMin, rollbackMin) => {
    pendingMutations.current++;
    mutationSeq.current++;
    setStockItems((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, product: { ...item.product, min_stock_amount: newMin } }
          : item,
      ),
    );
    try {
      await axios.put(`${API_BASE}/products/${productId}`, {
        min_stock_amount: newMin,
      });
      return true;
    } catch (err) {
      setStockItems((prev) =>
        prev.map((item) =>
          item.product_id === productId
            ? {
                ...item,
                product: { ...item.product, min_stock_amount: rollbackMin },
              }
            : item,
        ),
      );
      addToast(
        apiErrorText(err, 'Failed to update product.'),
        'error',
      );
      return false;
    } finally {
      pendingMutations.current--;
    }
  }, [addToast]);

  const handleToggleKeepInStock = useCallback(async () => {
    if (!selectedItem) return;
    const productId = selectedItem.product_id;
    const currentMin = parseFloat(selectedItem.product?.min_stock_amount ?? 0);
    const parentId = selectedItem.product?.parent_id;

    // "Do not keep" — just clear min_stock, never re-attach parent.
    if (currentMin >= 1) {
      const ok = await setMinStock(productId, 0, currentMin);
      if (ok) addToast('Removed from keep in stock', 'success');
      return;
    }

    // Parent is already kept in stock → offer to stop or keep this as well.
    if (parentId && parentProduct && parseFloat(parentProduct.min_stock_amount ?? 0) >= 1) {
      setKeepDialog({
        mode: 'parent_kept',
        productId,
        productName: selectedItem.product?.name ?? 'this product',
        parentId: Number(parentId),
        parentName: parentProduct.name ?? `Product #${parentId}`,
      });
      return;
    }

    // "Keep in stock" on a product WITH a parent → show choice dialog.
    if (parentId) {
      try {
        const parentName = parentProduct?.name ?? (await axios.get(
          `${API_BASE}/products/${parentId}`,
        )).data?.name ?? `Product #${parentId}`;
        setKeepDialog({
          mode: 'choose_parent',
          productId,
          productName: selectedItem.product?.name ?? 'this product',
          parentId: Number(parentId),
          parentName,
        });
      } catch {
        // Can't fetch parent — fall through to simple toggle.
        const ok = await setMinStock(productId, 1, 0);
        if (ok) addToast('Marked as keep in stock', 'success');
      }
      return;
    }

    // No parent — simple toggle.
    const ok = await setMinStock(productId, 1, 0);
    if (ok) addToast('Marked as keep in stock', 'success');
  }, [selectedItem, parentProduct, addToast, setMinStock]);

  // ---- Keep-dialog action handlers -----------------------------------------
  const handleKeepParent = useCallback(async () => {
    if (!keepDialog) return;
    const { parentId } = keepDialog;
    setKeepDialog(null);
    const ok = await setMinStock(parentId, 1, 0);
    if (ok) {
      // The overlay's keep label reads parentProduct, not stockItems.
      setParentProduct((p) => p && { ...p, min_stock_amount: 1 });
      addToast('Parent product marked as keep in stock', 'success');
    }
  }, [keepDialog, addToast, setMinStock]);

  const handleStopKeepingParent = useCallback(async () => {
    if (!keepDialog) return;
    const { parentId, parentName } = keepDialog;
    setKeepDialog(null);
    const ok = await setMinStock(parentId, 0, 1);
    if (ok) {
      setParentProduct((p) => p && { ...p, min_stock_amount: 0 });
      addToast(`Stopped keeping "${parentName}" in stock`, 'success');
    }
  }, [keepDialog, addToast, setMinStock]);

  const handleKeepThisOnly = useCallback(async () => {
    if (!keepDialog) return;
    const { productId, productName } = keepDialog;
    setKeepDialog(null);
    // Keep the child as a standalone kept product. We no longer detach it from
    // its parent: Grocy is gone, and HA-Storage lets a child and its parent be
    // kept independently, so the grouping link is preserved.
    const ok = await setMinStock(productId, 1, 0);
    if (ok) addToast(`Keeping "${productName}" in stock`, 'success');
  }, [keepDialog, addToast, setMinStock]);

  const handleAddStock = useCallback(() => {
    if (!selectedItem) return;
    const productId = selectedItem.product_id;
    const productName = selectedItem.product?.name ?? 'item';

    pendingMutations.current++;
    mutationSeq.current++;
    let mutationFinalized = false;

    setStockItems((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, amount: item.amount + 1 }
          : item,
      ),
    );

    const toastId = Date.now() + Math.random();
    const removeToast = () =>
      setToasts((prev) => prev.filter((t) => t.id !== toastId));

    const undoAdd = () => {
      if (pendingConsumes.current[toastId]) {
        clearTimeout(pendingConsumes.current[toastId].timer);
        delete pendingConsumes.current[toastId];
      }
      if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      setStockItems((prev) =>
        prev.map((item) =>
          item.product_id === productId
            ? { ...item, amount: item.amount - 1 }
            : item,
        ),
      );
      removeToast();
    };

    setToasts((prev) => [
      ...prev,
      { id: toastId, message: `Added 1 × ${productName}`, type: 'undo', onUndo: undoAdd },
    ]);
    setTimeout(removeToast, 5500);

    const run = async (post = axios.post) => {
      delete pendingConsumes.current[toastId];
      try {
        await post(`${API_BASE}/stock/add`, {
          product_id: productId,
          amount: 1,
        });
        setUseSoonWrites((n) => n + 1);
      } catch (err) {
        setStockItems((prev) =>
          prev.map((item) =>
            item.product_id === productId
              ? { ...item, amount: item.amount - 1 }
              : item,
          ),
        );
        addToast(apiErrorText(err, 'Failed to add stock.'), 'error');
      } finally {
        if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      }
    };
    pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
  }, [selectedItem, addToast]);

  const handleOverlayConsume = useCallback(() => {
    if (!selectedItem || selectedItem.amount <= 0) return;
    const productId = selectedItem.product_id;
    const productName = selectedItem.product?.name ?? 'item';
    const originalItem = { ...selectedItem };

    pendingMutations.current++;
    mutationSeq.current++;
    let mutationFinalized = false;

    setStockItems((prev) =>
      prev
        .map((item) =>
          item.product_id === productId
            ? { ...item, amount: item.amount - 1 }
            : item,
        )
        .filter((item) => item.amount > 0),
    );

    const toastId = Date.now() + Math.random();
    const removeToast = () =>
      setToasts((prev) => prev.filter((t) => t.id !== toastId));

    const undoConsume = () => {
      if (pendingConsumes.current[toastId]) {
        clearTimeout(pendingConsumes.current[toastId].timer);
        delete pendingConsumes.current[toastId];
      }
      if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      setStockItems((prev) => {
        const existing = prev.find((i) => i.product_id === productId);
        if (existing) {
          return prev.map((i) =>
            i.product_id === productId ? { ...i, amount: i.amount + 1 } : i,
          );
        }
        return [...prev, { ...originalItem, amount: 1 }];
      });
      removeToast();
    };

    setToasts((prev) => [
      ...prev,
      { id: toastId, message: `Consumed 1 × ${productName}`, type: 'undo', onUndo: undoConsume },
    ]);
    setTimeout(removeToast, 5500);

    const run = async (post = axios.post) => {
      delete pendingConsumes.current[toastId];
      try {
        await post(`${API_BASE}/stock/consume`, { product_id: productId, amount: 1 });
        refreshShoppingList();
        setUseSoonWrites((n) => n + 1);
      } catch (err) {
        setStockItems((prev) => {
          const existing = prev.find((i) => i.product_id === productId);
          if (existing) {
            return prev.map((i) =>
              i.product_id === productId ? { ...i, amount: i.amount + 1 } : i,
            );
          }
          return [...prev, { ...originalItem, amount: 1 }];
        });
        addToast(consumeScanErrorText(err, { name: productName }, 'Failed to consume item.'), 'error');
      } finally {
        if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      }
    };
    pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
  }, [selectedItem, addToast, refreshShoppingList]);

  const handleConsumeAll = useCallback(() => {
    if (!selectedItem || selectedItem.amount <= 0) return;
    const productId = selectedItem.product_id;
    const productName = selectedItem.product?.name ?? 'item';
    const consumeAmount = selectedItem.amount;
    const originalItem = { ...selectedItem };

    // Optimistic: remove item from stock and close overlay immediately
    setStockItems((prev) =>
      prev.filter((item) => item.product_id !== productId),
    );
    setSelectedProductId(null);

    const toastId = Date.now() + Math.random();
    const dismissToast = () =>
      setToasts((prev) => prev.filter((t) => t.id !== toastId));

    const undoConsumeAll = () => {
      if (pendingConsumes.current[toastId]) {
        clearTimeout(pendingConsumes.current[toastId].timer);
        delete pendingConsumes.current[toastId];
        pendingMutations.current--;
      }
      setStockItems((prev) => [...prev, originalItem]);
      dismissToast();
    };

    pendingMutations.current++;
    mutationSeq.current++;
    setToasts((prev) => [
      ...prev,
      {
        id: toastId,
        message: `Consumed all ${productName}`,
        type: 'undo',
        onUndo: undoConsumeAll,
      },
    ]);
    setTimeout(dismissToast, 5500);

    const run = async (post = axios.post) => {
      delete pendingConsumes.current[toastId];
      try {
        await post(
          `${API_BASE}/stock/consume`,
          { product_id: productId, amount: consumeAmount },
        );
        refreshShoppingList();
        setUseSoonWrites((n) => n + 1);
      } catch (err) {
        setStockItems((prev) => [...prev, originalItem]);
        addToast(
          consumeScanErrorText(err, { name: productName }, 'Failed to consume items.'),
          'error',
        );
      } finally {
        pendingMutations.current--;
      }
    };
    pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
  }, [selectedItem, addToast, refreshShoppingList]);

  // ---- Add stock from list (swipe-right gesture) --------------------------
  const handleAddFromList = useCallback(
    (productId) => {
      const product = stockItems.find((i) => i.product_id === productId);
      const productName = product?.product?.name ?? 'item';

      pendingMutations.current++;
      mutationSeq.current++;
      let mutationFinalized = false;

      setStockItems((prev) =>
        prev.map((item) =>
          item.product_id === productId
            ? { ...item, amount: item.amount + 1 }
            : item,
        ),
      );

      const toastId = Date.now() + Math.random();
      const removeToast = () =>
        setToasts((prev) => prev.filter((t) => t.id !== toastId));

      const undoAdd = () => {
        if (pendingConsumes.current[toastId]) {
          clearTimeout(pendingConsumes.current[toastId].timer);
          delete pendingConsumes.current[toastId];
        }
        if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
        setStockItems((prev) =>
          prev.map((item) =>
            item.product_id === productId
              ? { ...item, amount: item.amount - 1 }
              : item,
          ),
        );
        removeToast();
      };

      setToasts((prev) => [
        ...prev,
        { id: toastId, message: `Added 1 × ${productName}`, type: 'undo', onUndo: undoAdd },
      ]);
      setTimeout(removeToast, 5500);

      const run = async (post = axios.post) => {
        delete pendingConsumes.current[toastId];
        try {
          await post(`${API_BASE}/stock/add`, {
            product_id: productId,
            amount: 1,
          });
          setUseSoonWrites((n) => n + 1);
        } catch (err) {
          setStockItems((prev) =>
            prev.map((item) =>
              item.product_id === productId
                ? { ...item, amount: item.amount - 1 }
                : item,
            ),
          );
          addToast(apiErrorText(err, 'Failed to add stock.'), 'error');
        } finally {
          if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
        }
      };
      pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
    },
    [stockItems, addToast],
  );

  // ---- Open product (mark as opened) ---------------------------------------
  const handleOpenProduct = useCallback(
    (productId) => {
      const product = stockItems.find((i) => i.product_id === productId);
      const productName = product?.product?.name ?? 'item';

      pendingMutations.current++;
      mutationSeq.current++;
      let mutationFinalized = false;

      setStockItems((prev) =>
        prev.map((item) =>
          item.product_id === productId
            ? { ...item, amount_opened: (item.amount_opened ?? 0) + 1 }
            : item,
        ),
      );

      const toastId = Date.now() + Math.random();
      const removeToast = () =>
        setToasts((prev) => prev.filter((t) => t.id !== toastId));

      const undoOpen = () => {
        if (pendingConsumes.current[toastId]) {
          clearTimeout(pendingConsumes.current[toastId].timer);
          delete pendingConsumes.current[toastId];
        }
        if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
        setStockItems((prev) =>
          prev.map((item) =>
            item.product_id === productId
              ? { ...item, amount_opened: Math.max(0, (item.amount_opened ?? 1) - 1) }
              : item,
          ),
        );
        removeToast();
      };

      setToasts((prev) => [
        ...prev,
        { id: toastId, message: `Opened 1 × ${productName}`, type: 'undo', onUndo: undoOpen },
      ]);
      setTimeout(removeToast, 5500);

      const run = async (post = axios.post) => {
        delete pendingConsumes.current[toastId];
        try {
          await post(`${API_BASE}/stock/open`, { product_id: productId, amount: 1 });
          setUseSoonWrites((n) => n + 1);
        } catch (err) {
          setStockItems((prev) =>
            prev.map((item) =>
              item.product_id === productId
                ? { ...item, amount_opened: Math.max(0, (item.amount_opened ?? 1) - 1) }
                : item,
            ),
          );
          addToast(apiErrorText(err, 'Failed to mark as opened.'), 'error');
        } finally {
          if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
        }
      };
      pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
    },
    [stockItems, addToast],
  );

  // ---- Open product from overlay ------------------------------------------
  const handleOverlayOpen = useCallback(() => {
    if (!selectedItem || selectedItem.amount <= 0) return;
    handleOpenProduct(selectedItem.product_id);
  }, [selectedItem, handleOpenProduct]);

  // ---- Spoil 1 from the overlay -------------------------------------------
  // Mirrors handleOverlayConsume but flags the consume call as `spoiled: true`
  // so HA-storage records the event as a `spoil` in product history.
  const handleOverlaySpoil = useCallback(() => {
    if (!selectedItem || selectedItem.amount <= 0) return;
    const productId = selectedItem.product_id;
    const productName = selectedItem.product?.name ?? 'item';
    const originalItem = { ...selectedItem };

    pendingMutations.current++;
    mutationSeq.current++;
    let mutationFinalized = false;

    setStockItems((prev) =>
      prev
        .map((item) =>
          item.product_id === productId
            ? { ...item, amount: item.amount - 1 }
            : item,
        )
        .filter((item) => item.amount > 0),
    );

    const toastId = Date.now() + Math.random();
    const removeToast = () =>
      setToasts((prev) => prev.filter((t) => t.id !== toastId));

    const undoSpoil = () => {
      if (pendingConsumes.current[toastId]) {
        clearTimeout(pendingConsumes.current[toastId].timer);
        delete pendingConsumes.current[toastId];
      }
      if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      setStockItems((prev) => {
        const existing = prev.find((i) => i.product_id === productId);
        if (existing) {
          return prev.map((i) =>
            i.product_id === productId ? { ...i, amount: i.amount + 1 } : i,
          );
        }
        return [...prev, { ...originalItem, amount: 1 }];
      });
      removeToast();
    };

    setToasts((prev) => [
      ...prev,
      { id: toastId, message: `Spoiled 1 × ${productName}`, type: 'undo', onUndo: undoSpoil },
    ]);
    setTimeout(removeToast, 5500);

    const run = async (post = axios.post) => {
      delete pendingConsumes.current[toastId];
      try {
        await post(`${API_BASE}/stock/consume`, {
          product_id: productId,
          amount: 1,
          spoiled: true,
        });
        refreshShoppingList();
        setUseSoonWrites((n) => n + 1);
      } catch (err) {
        setStockItems((prev) => {
          const existing = prev.find((i) => i.product_id === productId);
          if (existing) {
            return prev.map((i) =>
              i.product_id === productId ? { ...i, amount: i.amount + 1 } : i,
            );
          }
          return [...prev, { ...originalItem, amount: 1 }];
        });
        addToast(consumeScanErrorText(err, { name: productName }, 'Failed to mark as spoiled.'), 'error');
      } finally {
        if (!mutationFinalized) { mutationFinalized = true; pendingMutations.current--; }
      }
    };
    pendingConsumes.current[toastId] = { timer: setTimeout(run, 5000), run };
  }, [selectedItem, addToast, refreshShoppingList]);

  // ---- Only show locations that actually have stock items -----------------
  const usedLocationIds = new Set(
    stockItems.map((item) => String(item.product?.location_id)).filter(Boolean),
  );
  const activeLocations = locations.filter((loc) =>
    usedLocationIds.has(String(loc.id)),
  );

  // A selected location whose last item is gone has no tab any more; fall
  // back to All instead of filtering on it.
  const effectiveLocationId = selectedLocationId !== null &&
    activeLocations.some((loc) => String(loc.id) === String(selectedLocationId))
    ? selectedLocationId
    : null;

  // ---- Filter stock items by selected location ----------------------------
  const filteredStockItems = effectiveLocationId === null
    ? stockItems
    : stockItems.filter(
        (item) => String(item.product?.location_id) === String(effectiveLocationId),
      );

  // Estimated value of the visible stock from Storage unit prices — products
  // without a stored unit_price contribute nothing, hence the "~" prefix.
  const stockValue = filteredStockItems.reduce((sum, item) => {
    const price = item.product?.unit_price;
    return price != null ? sum + item.amount * price : sum;
  }, 0);

  // ---- Build group map & sorted group IDs ----------------------------------
  const groupMap = Object.fromEntries(productGroups.map((g) => [g.id, g]));

  const grouped = {};
  for (const item of filteredStockItems) {
    const gid = item.product?.product_group_id ?? '__ungrouped__';
    (grouped[gid] ??= []).push(item);
  }

  const sortedGroupIds = (() => {
    const ids = Object.keys(grouped).filter((id) => id !== '__ungrouped__');
    const nameOf = (id) => groupMap[id]?.name ?? '';
    const isFav = (id) => favoriteGroups.has(String(id));
    const favs = ids
      .filter(isFav)
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    const rest = ids
      .filter((id) => !isFav(id))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    return [
      ...favs,
      ...rest,
      ...(grouped.__ungrouped__ ? ['__ungrouped__'] : []),
    ];
  })();

  // ---- Render --------------------------------------------------------------
  if (storageChecking && !storageReady) {
    return (
      <StatusScreen title="Waiting for Storage…">
        {healthRetries > 3 && <p className="text-gray-400">Attempt {healthRetries}</p>}
      </StatusScreen>
    );
  }

  if (!storageReady && !storageChecking) {
    return (
      <StatusScreen stopped title="Storage unreachable">
        <p className="text-gray-400">Could not connect after {healthRetries} attempts.</p>
        <button onClick={() => window.location.reload()} className="btn-primary mt-5">Retry</button>
      </StatusScreen>
    );
  }

  if (loading) {
    return <StatusScreen title="Loading stock…" />;
  }

  if (error) {
    return (
      <StatusScreen stopped title="Connection Error">
        <p className="text-gray-300">{error}</p>
        <p className="text-gray-400 mt-1">Check your Storage URL in the add-on settings.</p>
        <button onClick={() => window.location.reload()} className="btn-primary mt-5">Retry</button>
      </StatusScreen>
    );
  }

  const page = showShoppingList && !docked ? 'shopping' : showUseSoon ? 'soon' : 'stock';
  const goTo = (next) => {
    if (next === 'shopping') setSuggestionsKey((k) => k + 1);
    setShowShoppingList(next === 'shopping');
    setShowUseSoon(next === 'soon');
    setSelectedProductId(null);
  };
  const urgentCount = (useSoonEntries || [])
    .filter((e) => e.best_before_date && daysUntil(e.best_before_date) <= 2).length;
  const locationTabs = [
    { id: null, name: 'All', icon: 'shelf' },
    ...[...activeLocations]
      .sort((a, b) => (b.name ?? '').localeCompare(a.name ?? ''))
      .map((loc) => ({ id: loc.id, name: loc.name, icon: locationIcon(loc.name) })),
  ];
  const groupOf = (gid) => (gid === '__ungrouped__'
    ? { id: gid, name: 'Ungrouped' }
    : groupMap[gid] ?? { id: gid, name: 'Unknown Group' });
  // Dealt out in turn, so opening or closing a group never moves the others
  // to another column.
  const groupColumns = Array.from({ length: columns }, (_, c) =>
    sortedGroupIds.filter((_, i) => i % columns === c));

  return (
    <div
      className="min-h-screen bg-gray-900 md:pl-[196px]"
      style={{ paddingRight: docked ? DOCK_PX : undefined }}
    >
      <WhatsNewModal />
      <Navigation
        page={page}
        soonCount={urgentCount}
        shoppingCount={shoppingPendingCount}
        onStock={() => goTo('stock')}
        onUseSoon={() => goTo('soon')}
        onShopping={() => goTo('shopping')}
        onScan={() => setShowScanPicker(true)}
      />

      <main
        className="md:px-4"
        style={{ paddingBottom: 'calc(var(--nav-h) + env(safe-area-inset-bottom) + 1.5rem)' }}
      >
        <header
          className="px-4 md:px-0 pb-3 flex items-baseline gap-4"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 20px)' }}
        >
          <h1 className="heading text-[34px] leading-none">Stock</h1>
          {stockValue > 0 && (
            <p className="ml-auto md:ml-0 text-gray-400" title="Estimated stock value from the prices stored in Storage">
              About {Math.round(stockValue)} €
            </p>
          )}
        </header>

        {/* Offline — keeps showing cached data while the background poll
            retries the Storage backend. Goes away when sync recovers. */}
        {disconnected && (
          <p role="status" className="mx-4 md:mx-0 mb-3 px-4 py-3 rounded-2xl bg-group-teal text-white font-semibold flex items-center gap-3">
            <Icon name="offline" />
            <span>Offline, showing saved data. Reconnecting…</span>
          </p>
        )}

        {activeLocations.length > 0 && (
          <div className="sticky top-0 z-20 bg-gray-900 h-[60px] flex items-center gap-1 px-2.5 md:px-0 overflow-x-auto scrollbar-hide" role="group" aria-label="Location">
            {locationTabs.map((tab) => {
              const active = String(effectiveLocationId) === String(tab.id);
              return (
                <button
                  key={String(tab.id)}
                  onClick={() => handleTabClick(tab.id)}
                  aria-pressed={active}
                  className={`flex-1 md:flex-none min-w-max h-11 px-3 md:px-4 rounded-xl flex items-center justify-center gap-1.5 text-[15px] font-semibold transition-colors ${
                    active ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Icon name={tab.icon} size={19} />
                  {tab.name}
                </button>
              );
            })}
          </div>
        )}

        {filteredStockItems.length === 0 ? (
          <div className="flex flex-col items-center text-center pt-16 px-6">
            <Pack name="box" height={120} />
            <p className="heading text-xl mt-5">
              {stockItems.length === 0 ? 'Nothing in stock' : 'Nothing here'}
            </p>
            <p className="text-gray-400 mt-1">
              {stockItems.length === 0 ? 'Scan your shopping to fill the shelves.' : 'This location has no products.'}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            {groupColumns.map((ids, c) => (
              <div key={c} className="flex-1 min-w-0 space-y-2.5">
                {ids.map((gid) => (
                  <ProductGroup
                    key={gid}
                    group={groupOf(gid)}
                    items={grouped[gid]}
                    unitAbbrById={unitAbbrById}
                    onConsume={handleConsume}
                    onAdd={handleAddFromList}
                    onOpen={handleOpenProduct}
                    onItemClick={handleItemClick}
                    forceOpen={allGroupsExpanded}
                    forceKey={groupExpandKey}
                    isFavorite={favoriteGroups.has(String(gid))}
                    onToggleFavorite={gid === '__ungrouped__' ? null : () => toggleFavoriteGroup(gid)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* ── Product detail overlay ─────────────────────────────────── */}
      <ProductDetailOverlay
        item={selectedItem}
        groupName={groupMap[selectedItem?.product?.product_group_id]?.name}
        locationName={locations.find((l) => String(l.id) === String(selectedItem?.product?.location_id))?.name}
        docked={docked}
        onShoppingList={shoppingList.some((r) => !r.done && r.product_id === selectedItem?.product_id)}
        unitAbbrById={unitAbbrById}
        parentProduct={parentProduct}
        onClose={handleCloseOverlay}
        onToggleKeep={handleToggleKeepInStock}
        onAdd={handleAddStock}
        onConsume={handleOverlayConsume}
        onConsumeAll={handleConsumeAll}
        onOpen={handleOverlayOpen}
        onSpoil={handleOverlaySpoil}
        onAddToShopping={handleAddSelectedToShopping}
      />

      {/* ── Keep-in-stock parent choice dialog ─────────────────────── */}
      {keepDialog && (
        <KeepInStockDialog
          mode={keepDialog.mode}
          productName={keepDialog.productName}
          parentName={keepDialog.parentName}
          onKeepParent={handleKeepParent}
          onKeepThis={handleKeepThisOnly}
          onStopKeepingParent={handleStopKeepingParent}
          onClose={() => setKeepDialog(null)}
        />
      )}

      {/* ── Hardware-scanner capture (single, App-level) ────────────── */}
      {/* One focused, soft-keyboard-suppressed input owns ALL hardware-scanner */}
      {/* capture — idle and inside every scan overlay — routing through the    */}
      {/* central control-code router. Mounted whenever the hardware scanner is */}
      {/* enabled (and not during the receipt modal, which has its own inputs). */}
      {hardwareScannerEnabled && !showReceipt && (
        <HardwareScanInput onScan={handleHardwareCode} />
      )}

      {/* ── Scan picker bottom sheet ───────────────────────────────── */}
      {showScanPicker && (
        <ScanPicker
          onPick={handleScanPick}
          onClose={() => setShowScanPicker(false)}
          hardwareScannerEnabled={hardwareScannerEnabled}
          onToggleHardwareScanner={setHardwareScannerEnabled}
        />
      )}

      {/* ── Barcode scanner overlay (Scan shopping — continuous) ───── */}
      {showScanner && (
        <BarcodeScanner
          onScan={handleBarcodeScan}
          onClose={handleScannerClose}
          discoverQueueLength={discoverQueue.length}
          mode="continuous"
          title="Scan shopping"
          recents={shoppingRecents}
          onShowAllRecents={() => setShowRecentsSheet(true)}
          listOnly={hardwareScannerEnabled}
          onAdjustRecent={handleAdjustShoppingRecent}
        />
      )}

      {/* ── Inventory scanner overlay (continuous) ─────────────────── */}
      {showInventoryScanner && (
        <BarcodeScanner
          onScan={handleInventoryBarcodeScan}
          onClose={handleInventoryClose}
          discoverQueueLength={discoverQueue.length}
          mode="continuous"
          title="Inventory"
          recents={inventoryRecents}
          onShowAllRecents={() => setShowRecentsSheet(true)}
          listOnly={hardwareScannerEnabled}
          onAdjustRecent={handleAdjustInventoryRecent}
        />
      )}

      {/* ── Add-to-shopping-list scanner overlay ───────────────────── */}
      {showShoppingListScanner && (
        <BarcodeScanner
          onScan={handleShoppingListBarcodeScan}
          onClose={handleShoppingListClose}
          discoverQueueLength={discoverQueue.length}
          mode={hardwareScannerEnabled ? 'continuous' : 'single'}
          title="Add to shopping list"
          recents={shoppingListRecents}
          onShowAllRecents={() => setShowRecentsSheet(true)}
          listOnly={hardwareScannerEnabled}
          onAdjustRecent={null}
          waitingHint={hardwareScannerEnabled ? 'Waiting for product to add to shopping list' : null}
        />
      )}

      {/* ── Consume scanner overlay (remove 1 from stock) ──────────── */}
      {showConsumeScanner && (
        <BarcodeScanner
          onScan={handleConsumeBarcodeScan}
          onClose={handleConsumeClose}
          discoverQueueLength={discoverQueue.length}
          mode="continuous"
          title="Consume"
          recents={consumeRecents}
          onShowAllRecents={() => setShowRecentsSheet(true)}
          listOnly={hardwareScannerEnabled}
          onAdjustRecent={null}
          waitingHint={hardwareScannerEnabled ? 'Each scan takes one out of stock.' : null}
        />
      )}

      {/* ── Session recents sheet ──────────────────────────────────── */}
      {showRecentsSheet && (
        <SessionRecentsSheet
          recents={showInventoryScanner ? inventoryRecents : shoppingRecents}
          title={showInventoryScanner ? 'Counted this session' : 'Scanned this session'}
          onClose={() => setShowRecentsSheet(false)}
          onAdjust={
            showInventoryScanner
              ? handleAdjustInventoryRecent
              : handleAdjustShoppingRecent
          }
        />
      )}

      {/* ── Shopping list overlay ──────────────────────────────────── */}
      {(showShoppingList || docked) && (
        <ShoppingListOverlay
          list={shoppingList}
          products={allProducts}
          productGroups={productGroups}
          scraperAvailable={scraperAvailable}
          recommendations={shoppingRecommendations}
          proposal={shoppingProposal}
          cadenceSuggestions={cadenceSuggestions}
          stockByProduct={stockByProduct}
          bundles={shoppingBundles}
          onBundlePush={handleBundlePush}
          docked={docked}
          onToggleDone={handleToggleShoppingDone}
          onStep={handleStepShoppingItem}
          onDeleteItem={handleDeleteShoppingItem}
          onClearDone={handleClearDoneShopping}
          onAddByProduct={handleAddProductToShoppingList}
          onAddByEan={handleAddEanToShoppingList}
          onAddNote={handleAddNoteToShoppingList}
          onScanCode={hardwareScannerEnabled ? handleHardwareCode : undefined}
          onSwapToChild={handleSwapToChild}
          onTogglePin={handleTogglePin}
          onAcceptProposalItem={handleAcceptProposalItem}
          onDismissProposal={handleDismissProposal}
          onAcceptCadenceItem={handleAcceptCadenceItem}
          onDismissCadence={handleDismissCadence}
          onToast={addToast}
        />
      )}

      {/* ── Use soon overlay ───────────────────────────────────────────── */}
      {showUseSoon && (
        <UseSoonOverlay
          entries={useSoonEntries}
          products={allProducts}
          unitAbbrById={unitAbbrById}
          productGroups={productGroups}
          docked={docked}
          onPickProduct={handleItemClick}
        />
      )}

      {/* ── Receipt OCR modal ─────────────────────────────────────────── */}
      {showReceipt && (
        <ReceiptModal
          products={allProducts}
          onClose={() => setShowReceipt(false)}
          onCommitted={(added) => {
            fetchStockData().then(applyStockData).catch(() => {});
            if (added > 0) setShoppingAttribution({ scanCount: added });
          }}
          onToast={addToast}
        />
      )}

      {/* ── Shopping attribution modal ─────────────────────────────────── */}
      {shoppingAttribution && (
        <ShoppingAttributionModal
          choresApi={CHORES_API}
          ingressPath={INGRESS_PATH}
          scanCount={shoppingAttribution.scanCount}
          onClose={() => setShoppingAttribution(null)}
          onToast={addToast}
        />
      )}

      {/* ── Cross-brand reconcile modal (background AI; stacks above attribution) ── */}
      {shoppingReconcile && (
        <ShoppingReconcileModal
          apiBase={API_BASE}
          proposals={shoppingReconcile.proposals}
          onToast={addToast}
          onDone={async () => {
            setShoppingReconcile(null);
            await refreshShoppingList();
          }}
        />
      )}

      {/* ── Toasts ─────────────────────────────────────────────────────── */}
      <Toasts
        toasts={toasts}
        atTop={showScanner || showInventoryScanner || showShoppingListScanner || showConsumeScanner || showReceipt}
      />
    </div>
  );
}
