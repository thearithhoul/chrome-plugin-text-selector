import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import './pdf-viewer.css';
import { attachSelectionPopup } from './selection-popup';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

attachSelectionPopup();

type Theme = 'dark' | 'light' | 'sepia';
type ZoomMode = 'custom' | 'fit-width' | 'fit-page';

const THEMES: Theme[] = ['dark', 'light', 'sepia'];
const THEME_LABELS: Record<Theme, string> = {
  dark: 'Dark',
  light: 'Light',
  sepia: 'Sepia',
};

const viewerContainer = document.getElementById('viewer-container') as HTMLElement;
const pagesContainer = document.getElementById('pages') as HTMLDivElement;
const statusEl = document.getElementById('status') as HTMLDivElement;
const titleEl = document.getElementById('doc-title') as HTMLSpanElement;
const pageInput = document.getElementById('page-input') as HTMLInputElement;
const pageCountEl = document.getElementById('page-count') as HTMLSpanElement;
const prevPageBtn = document.getElementById('prev-page') as HTMLButtonElement;
const nextPageBtn = document.getElementById('next-page') as HTMLButtonElement;
const zoomSelect = document.getElementById('zoom-select') as HTMLSelectElement;
const zoomInBtn = document.getElementById('zoom-in') as HTMLButtonElement;
const zoomOutBtn = document.getElementById('zoom-out') as HTMLButtonElement;
const rotateBtn = document.getElementById('rotate-btn') as HTMLButtonElement;
const sidebarToggleBtn = document.getElementById('sidebar-toggle') as HTMLButtonElement;
const sidebar = document.getElementById('sidebar') as HTMLElement;
const tabThumbsBtn = document.getElementById('tab-thumbs') as HTMLButtonElement;
const tabOutlineBtn = document.getElementById('tab-outline') as HTMLButtonElement;
const panelThumbs = document.getElementById('panel-thumbs') as HTMLDivElement;
const panelOutline = document.getElementById('panel-outline') as HTMLDivElement;
const searchToggleBtn = document.getElementById('search-toggle') as HTMLButtonElement;
const searchBar = document.getElementById('search-bar') as HTMLDivElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const searchCountEl = document.getElementById('search-count') as HTMLSpanElement;
const searchPrevBtn = document.getElementById('search-prev') as HTMLButtonElement;
const searchNextBtn = document.getElementById('search-next') as HTMLButtonElement;
const searchCloseBtn = document.getElementById('search-close') as HTMLButtonElement;
const themeBtn = document.getElementById('theme-btn') as HTMLButtonElement;
const downloadBtn = document.getElementById('download-btn') as HTMLButtonElement;
const printBtn = document.getElementById('print-btn') as HTMLButtonElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const nativeBtn = document.getElementById('native-btn') as HTMLButtonElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLDivElement;

let currentPdf: pdfjsLib.PDFDocumentProxy | null = null;
let currentScale = 1.25;
let zoomMode: ZoomMode = 'custom';
let currentRotation = 0;
let currentPage = 1;
let renderRunId = 0;
let thumbsRendered = false;
let currentSourceUrl: string | null = null;
let currentLocalFile: File | null = null;
let pageObserver: IntersectionObserver | null = null;
let pageElements: HTMLDivElement[] = [];
let thumbButtons: HTMLButtonElement[] = [];

let searchMatches: HTMLElement[] = [];
let activeMatchIndex = -1;

function getPdfDocumentOptions(): {
  cMapUrl: string;
  cMapPacked: boolean;
  standardFontDataUrl: string;
  useSystemFonts: boolean;
} {
  return {
    cMapUrl: chrome.runtime.getURL('pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: chrome.runtime.getURL('pdfjs/standard_fonts/'),
    useSystemFonts: false,
  };
}

function setStatus(message: string, isError = false): void {
  statusEl.textContent = message;
  statusEl.className = isError ? 'status error' : 'status';
  statusEl.hidden = message.length === 0;
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = THEME_LABELS[theme];
  try {
    localStorage.setItem('pdf-viewer-theme', theme);
  } catch {
    // Ignore storage errors
  }
}

function initTheme(): void {
  let saved: Theme = 'dark';
  try {
    const raw = localStorage.getItem('pdf-viewer-theme') as Theme | null;
    if (raw && THEMES.includes(raw)) saved = raw;
  } catch {
    // Ignore storage errors
  }
  applyTheme(saved);
}

function updateActivePageUI(pageNum: number): void {
  currentPage = pageNum;
  if (document.activeElement !== pageInput) {
    pageInput.value = String(pageNum);
  }
  thumbButtons.forEach((btn, idx) => {
    btn.classList.toggle('active', idx + 1 === pageNum);
  });
}

function scrollToPage(pageNum: number): void {
  if (!currentPdf) return;
  const clamped = Math.min(Math.max(1, pageNum), currentPdf.numPages);
  const target = pageElements[clamped - 1];
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateActivePageUI(clamped);
  }
}

function syncZoomSelect(): void {
  if (zoomMode === 'fit-width' || zoomMode === 'fit-page') {
    zoomSelect.value = zoomMode;
    return;
  }
  const rounded = String(Math.round(currentScale * 100) / 100);
  const hasOption = Array.from(zoomSelect.options).some((opt) => opt.value === rounded);
  if (hasOption) {
    zoomSelect.value = rounded;
  } else {
    let customOpt = zoomSelect.querySelector<HTMLOptionElement>('option[data-custom="true"]');
    if (!customOpt) {
      customOpt = document.createElement('option');
      customOpt.dataset.custom = 'true';
      zoomSelect.appendChild(customOpt);
    }
    customOpt.value = rounded;
    customOpt.textContent = `${Math.round(currentScale * 100)}%`;
    zoomSelect.value = rounded;
  }
}

async function computeEffectiveScale(pdf: pdfjsLib.PDFDocumentProxy): Promise<number> {
  if (zoomMode === 'custom') return currentScale;

  const firstPage = await pdf.getPage(1);
  const baseViewport = firstPage.getViewport({ scale: 1, rotation: currentRotation });
  const availableWidth = Math.max(320, viewerContainer.clientWidth - 48);
  const availableHeight = Math.max(320, viewerContainer.clientHeight - 48);

  if (zoomMode === 'fit-width') {
    return Math.min(3, Math.max(0.4, availableWidth / baseViewport.width));
  }
  return Math.min(
    3,
    Math.max(0.4, Math.min(availableWidth / baseViewport.width, availableHeight / baseViewport.height))
  );
}

function setupPageObserver(): void {
  pageObserver?.disconnect();
  const ratios = new Map<number, number>();

  pageObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const num = Number((entry.target as HTMLElement).dataset.pageNumber);
        ratios.set(num, entry.intersectionRatio);
      }
      let bestPage = currentPage;
      let bestRatio = -1;
      for (const [num, ratio] of ratios.entries()) {
        if (ratio > bestRatio) {
          bestRatio = ratio;
          bestPage = num;
        }
      }
      if (bestRatio > 0) {
        updateActivePageUI(bestPage);
      }
    },
    {
      root: viewerContainer,
      threshold: [0, 0.25, 0.5, 0.75, 1],
    }
  );

  for (const el of pageElements) {
    pageObserver.observe(el);
  }
}

async function renderAllPages(pdf: pdfjsLib.PDFDocumentProxy): Promise<void> {
  const runId = ++renderRunId;
  clearSearchHighlights();
  pagesContainer.innerHTML = '';
  pageElements = [];
  pageCountEl.textContent = String(pdf.numPages);
  pageInput.max = String(pdf.numPages);
  setStatus('');

  const scale = await computeEffectiveScale(pdf);
  if (runId !== renderRunId) return;
  currentScale = scale;
  syncZoomSelect();

  const outputScale = Math.max(window.devicePixelRatio || 1, 2);

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    if (runId !== renderRunId) return;

    const page = await pdf.getPage(pageNumber);
    if (runId !== renderRunId) return;

    const viewport = page.getViewport({ scale, rotation: currentRotation });

    const pageWrapper = document.createElement('div');
    pageWrapper.className = 'pdf-page';
    pageWrapper.dataset.pageNumber = String(pageNumber);
    pageWrapper.style.width = `${viewport.width}px`;
    pageWrapper.style.height = `${viewport.height}px`;
    pageWrapper.style.setProperty('--scale-factor', String(viewport.scale));
    pageWrapper.style.setProperty('--total-scale-factor', String(viewport.scale));

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    const textLayerDiv = document.createElement('div');
    textLayerDiv.className = 'textLayer';

    pageWrapper.append(canvas, textLayerDiv);
    pagesContainer.appendChild(pageWrapper);
    pageElements.push(pageWrapper);

    const context = canvas.getContext('2d');
    if (context) {
      await page.render({
        canvas,
        canvasContext: context,
        viewport,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
      }).promise;
    }

    if (runId !== renderRunId) return;

    const textContent = await page.getTextContent();
    if (runId !== renderRunId) return;

    const textLayer = new pdfjsLib.TextLayer({
      textContentSource: textContent,
      container: textLayerDiv,
      viewport,
    });
    await textLayer.render();

    const endOfContent = document.createElement('div');
    endOfContent.className = 'endOfContent';
    textLayerDiv.appendChild(endOfContent);

    textLayerDiv.addEventListener('mousedown', () => {
      textLayerDiv.classList.add('selecting');
    });
  }

  if (runId !== renderRunId) return;
  setupPageObserver();

  if (!searchBar.hidden && searchInput.value.trim()) {
    runSearch(searchInput.value);
  }
}

async function renderThumbnails(pdf: pdfjsLib.PDFDocumentProxy): Promise<void> {
  if (thumbsRendered) return;
  thumbsRendered = true;
  panelThumbs.innerHTML = '';
  thumbButtons = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = pageNumber === currentPage ? 'thumb-item active' : 'thumb-item';
    btn.addEventListener('click', () => scrollToPage(pageNumber));

    const canvas = document.createElement('canvas');
    const label = document.createElement('span');
    label.textContent = String(pageNumber);

    btn.append(canvas, label);
    panelThumbs.appendChild(btn);
    thumbButtons.push(btn);

    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 0.28, rotation: currentRotation });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    const ctx = canvas.getContext('2d');
    if (ctx) {
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    }
  }
}

type PdfOutlineNode = Awaited<ReturnType<pdfjsLib.PDFDocumentProxy['getOutline']>>[number];

async function renderOutline(pdf: pdfjsLib.PDFDocumentProxy): Promise<void> {
  panelOutline.innerHTML = '';
  const outline = await pdf.getOutline();
  if (!outline || outline.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'outline-empty';
    empty.textContent = 'No table of contents available.';
    panelOutline.appendChild(empty);
    return;
  }

  const buildList = (items: PdfOutlineNode[]): HTMLUListElement => {
    const ul = document.createElement('ul');
    ul.className = 'outline-list';

    for (const item of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'outline-btn';
      btn.textContent = item.title;
      btn.addEventListener('click', async () => {
        try {
          let dest = item.dest;
          if (typeof dest === 'string') {
            dest = await pdf.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIndex = await pdf.getPageIndex(dest[0]);
            scrollToPage(pageIndex + 1);
          }
        } catch {
          // Ignore malformed outline destinations
        }
      });
      li.appendChild(btn);

      if (item.items && item.items.length > 0) {
        li.appendChild(buildList(item.items));
      }
      ul.appendChild(li);
    }

    return ul;
  };

  panelOutline.appendChild(buildList(outline));
}

function clearSearchHighlights(): void {
  for (const el of searchMatches) {
    el.classList.remove('search-hit', 'search-hit-active');
  }
  searchMatches = [];
  activeMatchIndex = -1;
  searchCountEl.textContent = '0 / 0';
}

function focusSearchMatch(index: number): void {
  if (searchMatches.length === 0) {
    searchCountEl.textContent = '0 / 0';
    return;
  }

  if (activeMatchIndex >= 0 && searchMatches[activeMatchIndex]) {
    searchMatches[activeMatchIndex].classList.remove('search-hit-active');
  }

  activeMatchIndex = ((index % searchMatches.length) + searchMatches.length) % searchMatches.length;
  const active = searchMatches[activeMatchIndex];
  active.classList.add('search-hit-active');
  active.scrollIntoView({ behavior: 'smooth', block: 'center' });
  searchCountEl.textContent = `${activeMatchIndex + 1} / ${searchMatches.length}`;
}

function runSearch(rawQuery: string): void {
  clearSearchHighlights();
  const query = rawQuery.trim().toLowerCase();
  if (!query) return;

  const spans = pagesContainer.querySelectorAll<HTMLElement>('.textLayer span');
  spans.forEach((span) => {
    const text = span.textContent?.toLowerCase() ?? '';
    if (text.includes(query)) {
      span.classList.add('search-hit');
      searchMatches.push(span);
    }
  });

  if (searchMatches.length > 0) {
    focusSearchMatch(0);
  }
}

function openSearch(): void {
  searchBar.hidden = false;
  searchToggleBtn.classList.add('active');
  searchInput.focus();
  searchInput.select();
}

function closeSearch(): void {
  searchBar.hidden = true;
  searchToggleBtn.classList.remove('active');
  clearSearchHighlights();
}

async function onDocumentLoaded(pdf: pdfjsLib.PDFDocumentProxy): Promise<void> {
  currentPdf = pdf;
  currentPage = 1;
  currentRotation = 0;
  thumbsRendered = false;
  pageInput.value = '1';
  downloadBtn.hidden = false;

  await renderAllPages(pdf);
  void renderOutline(pdf);
  if (!sidebar.hidden) {
    void renderThumbnails(pdf);
  }
}

async function loadPdfFromUrl(url: string): Promise<void> {
  setStatus('Loading PDF…');
  currentSourceUrl = url;
  currentLocalFile = null;
  try {
    const fileName = decodeURIComponent(url.split('/').pop()?.split('?')[0] ?? 'PDF Viewer');
    titleEl.textContent = fileName || 'PDF Viewer';
    document.title = `${titleEl.textContent} — Text Selector`;

    if (currentPdf) {
      await currentPdf.destroy();
    }

    const loadingTask = pdfjsLib.getDocument({
      url,
      ...getPdfDocumentOptions(),
    });
    const pdf = await loadingTask.promise;
    await onDocumentLoaded(pdf);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus(
      `Failed to load PDF (${message}). For local file:// PDFs, enable "Allow access to file URLs" in chrome://extensions or click "Open PDF" above.`,
      true
    );
  }
}

async function loadPdfFromFile(file: File): Promise<void> {
  setStatus('Loading local PDF…');
  currentSourceUrl = null;
  currentLocalFile = file;
  try {
    titleEl.textContent = file.name;
    document.title = `${file.name} — Text Selector`;
    nativeBtn.hidden = true;

    if (currentPdf) {
      await currentPdf.destroy();
    }

    const data = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data,
      ...getPdfDocumentOptions(),
    });
    const pdf = await loadingTask.promise;
    await onDocumentLoaded(pdf);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus(`Failed to open local PDF: ${message}`, true);
  }
}

function setCustomZoom(nextScale: number): void {
  if (!currentPdf) return;
  zoomMode = 'custom';
  currentScale = Math.min(3, Math.max(0.5, Math.round(nextScale * 100) / 100));
  syncZoomSelect();
  void renderAllPages(currentPdf);
}

// Toolbar events
prevPageBtn.addEventListener('click', () => scrollToPage(currentPage - 1));
nextPageBtn.addEventListener('click', () => scrollToPage(currentPage + 1));

pageInput.addEventListener('change', () => {
  const num = Number.parseInt(pageInput.value, 10);
  if (!Number.isNaN(num)) {
    scrollToPage(num);
  }
});

zoomInBtn.addEventListener('click', () => setCustomZoom(currentScale + 0.25));
zoomOutBtn.addEventListener('click', () => setCustomZoom(currentScale - 0.25));

zoomSelect.addEventListener('change', () => {
  if (!currentPdf) return;
  const val = zoomSelect.value;
  if (val === 'fit-width' || val === 'fit-page') {
    zoomMode = val;
    void renderAllPages(currentPdf);
  } else {
    const parsed = Number.parseFloat(val);
    if (!Number.isNaN(parsed)) {
      setCustomZoom(parsed);
    }
  }
});

rotateBtn.addEventListener('click', () => {
  if (!currentPdf) return;
  currentRotation = (currentRotation + 90) % 360;
  thumbsRendered = false;
  void renderAllPages(currentPdf);
  if (!sidebar.hidden) {
    void renderThumbnails(currentPdf);
  }
});

sidebarToggleBtn.addEventListener('click', () => {
  const willOpen = sidebar.hidden;
  sidebar.hidden = !willOpen;
  sidebarToggleBtn.classList.toggle('active', willOpen);
  if (willOpen && currentPdf) {
    void renderThumbnails(currentPdf);
  }
  if (currentPdf && zoomMode !== 'custom') {
    void renderAllPages(currentPdf);
  }
});

tabThumbsBtn.addEventListener('click', () => {
  tabThumbsBtn.classList.add('active');
  tabThumbsBtn.setAttribute('aria-selected', 'true');
  tabOutlineBtn.classList.remove('active');
  tabOutlineBtn.setAttribute('aria-selected', 'false');
  panelThumbs.hidden = false;
  panelOutline.hidden = true;
});

tabOutlineBtn.addEventListener('click', () => {
  tabOutlineBtn.classList.add('active');
  tabOutlineBtn.setAttribute('aria-selected', 'true');
  tabThumbsBtn.classList.remove('active');
  tabThumbsBtn.setAttribute('aria-selected', 'false');
  panelOutline.hidden = false;
  panelThumbs.hidden = true;
});

searchToggleBtn.addEventListener('click', () => {
  if (searchBar.hidden) openSearch();
  else closeSearch();
});

searchInput.addEventListener('input', () => runSearch(searchInput.value));
searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    focusSearchMatch(event.shiftKey ? activeMatchIndex - 1 : activeMatchIndex + 1);
  } else if (event.key === 'Escape') {
    closeSearch();
  }
});
searchPrevBtn.addEventListener('click', () => focusSearchMatch(activeMatchIndex - 1));
searchNextBtn.addEventListener('click', () => focusSearchMatch(activeMatchIndex + 1));
searchCloseBtn.addEventListener('click', closeSearch);

themeBtn.addEventListener('click', () => {
  const current = (document.documentElement.dataset.theme as Theme) || 'dark';
  const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
  applyTheme(next);
});

downloadBtn.addEventListener('click', () => {
  const a = document.createElement('a');
  if (currentLocalFile) {
    const objectUrl = URL.createObjectURL(currentLocalFile);
    a.href = objectUrl;
    a.download = currentLocalFile.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } else if (currentSourceUrl) {
    a.href = currentSourceUrl;
    a.download = titleEl.textContent || 'document.pdf';
    a.click();
  }
});

printBtn.addEventListener('click', () => window.print());

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) {
    void loadPdfFromFile(file);
  }
});

// Drag & drop local PDF
let dragDepth = 0;
window.addEventListener('dragenter', (event) => {
  event.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
window.addEventListener('dragover', (event) => {
  event.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  const file = event.dataTransfer?.files?.[0];
  if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
    void loadPdfFromFile(file);
  }
});

// Clean up PDF.js textLayer selecting state on mouseup
window.addEventListener('mouseup', () => {
  pagesContainer.querySelectorAll('.textLayer.selecting').forEach((layer) => {
    layer.classList.remove('selecting');
  });
});

// Keyboard shortcuts
window.addEventListener('keydown', (event) => {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    openSearch();
    return;
  }
  if (mod && (event.key === '=' || event.key === '+')) {
    event.preventDefault();
    setCustomZoom(currentScale + 0.25);
    return;
  }
  if (mod && event.key === '-') {
    event.preventDefault();
    setCustomZoom(currentScale - 0.25);
    return;
  }
  if (mod && event.key === '0') {
    event.preventDefault();
    setCustomZoom(1);
    return;
  }
  if (event.key === 'Escape' && !searchBar.hidden) {
    closeSearch();
  }
});

let resizeTimer: number | undefined;
window.addEventListener('resize', () => {
  if (!currentPdf || zoomMode === 'custom') return;
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (currentPdf) void renderAllPages(currentPdf);
  }, 150);
});

initTheme();
syncZoomSelect();

const params = new URLSearchParams(window.location.search);
const fileUrl = params.get('file');

if (fileUrl) {
  nativeBtn.hidden = false;
  nativeBtn.addEventListener('click', () => {
    const target = fileUrl.includes('#') ? `${fileUrl}&native-pdf` : `${fileUrl}#native-pdf`;
    window.location.href = target;
  });
  void loadPdfFromUrl(fileUrl);
} else {
  setStatus('Click "Open PDF" above, drag & drop a PDF file here, or open any PDF link in Chrome.');
}
