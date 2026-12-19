import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { EventBus, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const assets = (p: string) => import.meta.env.BASE_URL + 'pdfjs/' + p;

export type PasswordAsker = (wrong: boolean) => Promise<string | null>;

export class PasswordCancelled extends Error {}

export interface FindOptions {
  again?: boolean;
  previous?: boolean;
  caseSensitive?: boolean;
}

/** Obal nad pdf.js: jedno miesto, cez ktoré rozhranie ovláda zobrazenie dokumentu. */
export class PdfController {
  readonly eventBus = new EventBus();
  readonly linkService: PDFLinkService;
  readonly findController: PDFFindController;
  readonly viewer: PDFViewer;
  doc: PDFDocumentProxy | null = null;
  private task: { destroy(): Promise<void> } | null = null;
  size = 0;

  constructor(container: HTMLDivElement, viewerEl: HTMLDivElement) {
    this.linkService = new PDFLinkService({ eventBus: this.eventBus });
    this.findController = new PDFFindController({
      linkService: this.linkService,
      eventBus: this.eventBus,
      updateMatchesCountOnProgress: true,
    });
    this.viewer = new PDFViewer({
      container,
      viewer: viewerEl,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.findController,
    });
    this.linkService.setViewer(this.viewer);
  }

  /** Otvorí dokument. Vráti ho aj s heslom, ktorým sa otvoril (ak bol chránený). */
  async load(
    data: Uint8Array,
    askPassword: PasswordAsker,
    knownPassword?: string,
  ): Promise<{ doc: PDFDocumentProxy; password?: string }> {
    await this.close();
    this.size = data.byteLength;
    let usedPassword: string | undefined;
    let triedKnown = false;
    const task = pdfjs.getDocument({
      data: data.slice(),
      cMapUrl: assets('cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: assets('standard_fonts/'),
      iccUrl: assets('iccs/'),
      wasmUrl: assets('wasm/'),
    });
    task.onPassword = async (update: (pw: string) => void, reason: number) => {
      // reason: 1 = potrebné heslo, 2 = nesprávne heslo
      if (knownPassword !== undefined && !triedKnown) {
        triedKnown = true;
        usedPassword = knownPassword;
        update(knownPassword);
        return;
      }
      const pw = await askPassword(reason === 2);
      usedPassword = pw ?? undefined;
      if (pw === null) {
        task.destroy();
        return;
      }
      update(pw);
    };
    this.task = task;
    let doc: PDFDocumentProxy;
    try {
      doc = await task.promise;
    } catch (e) {
      if (e instanceof Error && e.name === 'PasswordException') throw new PasswordCancelled();
      throw e;
    }
    this.doc = doc;
    this.viewer.setDocument(doc);
    this.linkService.setDocument(doc, null);
    return { doc, password: usedPassword };
  }

  async close() {
    this.find('', {});
    this.viewer.setDocument(null);
    this.linkService.setDocument(null, null);
    if (this.task) await this.task.destroy();
    this.task = null;
    this.doc = null;
  }

  find(query: string, o: FindOptions) {
    if (!query) {
      this.eventBus.dispatch('findbarclose', { source: this });
      return;
    }
    this.eventBus.dispatch('find', {
      source: this,
      type: o.again ? 'again' : '',
      query,
      caseSensitive: !!o.caseSensitive,
      entireWord: false,
      highlightAll: true,
      findPrevious: !!o.previous,
      matchDiacritics: false,
    });
  }

  /** Po zmene veľkosti okna alebo panelov prepočíta režimy „Na šírku“ / „Celá strana“. */
  refit() {
    const v = this.viewer.currentScaleValue;
    if (this.doc && ['page-width', 'page-fit', 'page-actual', 'auto'].includes(v)) {
      this.viewer.currentScaleValue = v;
    }
  }
  setZoom(v: string) {
    this.viewer.currentScaleValue = v;
  }
  zoomIn() {
    this.viewer.increaseScale({ steps: 1 });
  }
  zoomOut() {
    this.viewer.decreaseScale({ steps: 1 });
  }
  rotate() {
    this.viewer.pagesRotation = (this.viewer.pagesRotation + 90) % 360;
  }
  pageView(n: number) {
    return this.viewer.getPageView(n - 1);
  }
  goTo(page: number) {
    if (this.doc) this.viewer.currentPageNumber = Math.max(1, Math.min(this.doc.numPages, page));
  }
}

/** Otvorí pomocný dokument bez zobrazenia (napr. na porovnanie). Zdrojový prúd sa kopíruje. */
export async function openAux(data: Uint8Array, askPassword: PasswordAsker): Promise<{ doc: PDFDocumentProxy; destroy: () => Promise<void> }> {
  const task = pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: assets('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: assets('standard_fonts/'),
    iccUrl: assets('iccs/'),
    wasmUrl: assets('wasm/'),
  });
  task.onPassword = async (update: (pw: string) => void, reason: number) => {
    const pw = await askPassword(reason === 2);
    if (pw === null) {
      void task.destroy();
      return;
    }
    update(pw);
  };
  try {
    const doc = await task.promise;
    return { doc, destroy: () => task.destroy() };
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new PasswordCancelled();
    throw e;
  }
}
