import React, { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Download,
  FileText,
  Loader2,
  Maximize2,
  Paperclip,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AttachmentRefItem } from '../types/erp';
import {
  dataUrlToBlobUrl,
  dataUrlToUint8Array,
  downloadStoredAttachment,
  getAttachmentFile,
  StoredAttachment,
} from '../utils/attachments';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface AttachmentPreviewModalProps {
  isOpen: boolean;
  title?: string;
  items: AttachmentRefItem[];
  initialIndex?: number;
  orgId: string;
  uid?: string;
  canWrite?: boolean;
  onClose: () => void;
}

interface RenderedPdfPage {
  pageNumber: number;
  src: string;
  width: number;
  height: number;
}

const PdfCanvasViewer: React.FC<{
  record: StoredAttachment;
  zoom: number;
  fitWidth: boolean;
}> = ({ record, zoom, fitWidth }) => {
  const [rendering, setRendering] = useState(true);
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const renderPdf = async () => {
      setRendering(true);
      setPdfError(null);
      setPages([]);

      const parsed = dataUrlToUint8Array(record.dataUrl);
      if (!parsed || parsed.bytes.length === 0) {
        if (!cancelled) {
          setPdfError('PDF file data could not be decoded.');
          setRendering(false);
        }
        return;
      }

      try {
        // Pass a fresh copy because pdf.js transfers the underlying ArrayBuffer to the worker
        const dataCopy = new Uint8Array(parsed.bytes.byteLength);
        dataCopy.set(parsed.bytes);

        loadingTask = pdfjsLib.getDocument({ data: dataCopy });
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        const totalPages = Math.min(pdf.numPages, 25);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderScale = Math.max(1.25, zoom * 1.35) * dpr;
        const cssScale = zoom * 1.15;
        const rendered: RenderedPdfPage[] = [];

        for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
          if (cancelled) break;
          const page = await pdf.getPage(pageNo);
          const renderViewport = page.getViewport({ scale: renderScale });
          const displayViewport = page.getViewport({ scale: cssScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(renderViewport.width));
          canvas.height = Math.max(1, Math.floor(renderViewport.height));

          await page.render({
            canvas,
            viewport: renderViewport,
          }).promise;

          const src = canvas.toDataURL('image/png');
          canvas.width = 0;
          canvas.height = 0;
          page.cleanup();

          rendered.push({
            pageNumber: pageNo,
            src,
            width: Math.max(1, Math.round(displayViewport.width)),
            height: Math.max(1, Math.round(displayViewport.height)),
          });
        }

        await loadingTask.destroy();
        if (!cancelled) {
          setPages(rendered);
        }
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : 'Unable to render this PDF in the preview viewer.'
          );
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void renderPdf();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [record.id, record.dataUrl, zoom]);

  if (rendering) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-500 text-sm">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <span>Rendering PDF pages...</span>
      </div>
    );
  }

  if (pdfError) {
    return (
      <div className="max-w-md mx-auto text-center space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <FileText className="w-10 h-10 text-amber-500 mx-auto" />
        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          PDF Preview Unavailable
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{pdfError}</p>
        <button
          type="button"
          onClick={() => downloadStoredAttachment(record)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
        >
          <Download className="w-4 h-4" />
          <span>Download {record.name}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col items-center gap-4 py-1">
      {pages.map((p) => (
        <div key={p.pageNumber} className="flex flex-col items-center gap-1 max-w-full">
          <img
            src={p.src}
            alt={`${record.name} - Page ${p.pageNumber}`}
            width={p.width}
            height={p.height}
            className={`bg-white rounded-lg shadow-md border border-slate-200 dark:border-slate-800 h-auto ${
              fitWidth ? 'max-w-full' : 'max-w-none'
            }`}
          />
          {pages.length > 1 && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Page {p.pageNumber} of {pages.length}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  isOpen,
  title,
  items,
  initialIndex = 0,
  orgId,
  uid,
  canWrite,
  onClose,
}) => {
  const [activeIdx, setActiveIdx] = useState(initialIndex);
  const [loading, setLoading] = useState(false);
  const [record, setRecord] = useState<StoredAttachment | null>(null);
  const [blobState, setBlobState] = useState<{ url: string; isObjectUrl: boolean } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfZoom, setPdfZoom] = useState<number>(1);
  const [fitWidth, setFitWidth] = useState<boolean>(true);

  useEffect(() => {
    if (isOpen) {
      setActiveIdx(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)));
      setPdfZoom(1);
      setFitWidth(true);
    }
  }, [isOpen, initialIndex, items.length]);

  const activeItem = items[activeIdx];

  useEffect(() => {
    if (!isOpen || !activeItem) {
      setRecord(null);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setRecord(null);
    setErrorMsg(null);

    getAttachmentFile(
      activeItem.id,
      orgId,
      canWrite && uid ? { orgId, uid } : undefined
    )
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setErrorMsg(
            'Attachment file could not be loaded. If it was uploaded from another device prior to cloud sync, re-attach it once to sync across all computers.'
          );
          setRecord(null);
        } else {
          setRecord(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Failed to load attachment from cloud storage.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeItem?.id, orgId, uid, canWrite]);

  useEffect(() => {
    if (!record?.dataUrl) {
      setBlobState(null);
      return;
    }
    const created = dataUrlToBlobUrl(record.dataUrl, record.type);
    setBlobState(created);
    return () => {
      if (created.isObjectUrl) {
        URL.revokeObjectURL(created.url);
      }
    };
  }, [record]);

  if (!isOpen || !activeItem) return null;

  const isImage =
    record?.type.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|bmp)$/i.test(record?.name || activeItem.name || '');
  const isPdf =
    record?.type === 'application/pdf' ||
    /\.pdf$/i.test(record?.name || activeItem.name || '') ||
    Boolean(record?.dataUrl.startsWith('data:application/pdf'));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <Paperclip className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {record?.name || activeItem.name}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {title ? `${title} · ` : ''}
                {record ? `${(record.size / 1024).toFixed(1)} KB` : 'Loading...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {record && isPdf && (
              <div className="hidden sm:flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  title="Zoom out"
                  onClick={() => {
                    setFitWidth(false);
                    setPdfZoom((z) => Math.max(0.7, Number((z - 0.25).toFixed(2))));
                  }}
                  className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono px-1 text-slate-700 dark:text-slate-200 min-w-[40px] text-center">
                  {Math.round(pdfZoom * 100)}%
                </span>
                <button
                  type="button"
                  title="Zoom in"
                  onClick={() => {
                    setFitWidth(false);
                    setPdfZoom((z) => Math.min(2.25, Number((z + 0.25).toFixed(2))));
                  }}
                  className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Fit width"
                  onClick={() => {
                    setFitWidth(true);
                    setPdfZoom(1);
                  }}
                  className={`p-1 rounded text-xs ${
                    fitWidth
                      ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {record && (
              <button
                type="button"
                onClick={() => downloadStoredAttachment(record)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Multi-attachment switcher strip */}
        {items.length > 1 && (
          <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] font-medium text-slate-500 mr-1 shrink-0">
              Files ({items.length}):
            </span>
            {items.map((it, idx) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium truncate max-w-[200px] border transition-colors ${
                  idx === activeIdx
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                {idx + 1}. {it.name}
              </button>
            ))}
          </div>
        )}

        {/* Preview Body */}
        <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-950 flex items-start justify-center min-h-[360px]">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-slate-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span>Loading bill / voucher attachment...</span>
            </div>
          ) : errorMsg ? (
            <div className="my-auto max-w-md text-center space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <FileText className="w-9 h-9 text-amber-500 mx-auto" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                Attachment Unavailable
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{errorMsg}</p>
            </div>
          ) : record && blobState ? (
            isImage ? (
              <img
                src={blobState.url}
                alt={record.name}
                className="my-auto max-w-full max-h-[74vh] object-contain rounded-lg shadow-sm bg-white"
              />
            ) : isPdf ? (
              <PdfCanvasViewer record={record} zoom={pdfZoom} fitWidth={fitWidth} />
            ) : (
              <div className="my-auto max-w-md text-center space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <FileText className="w-10 h-10 text-blue-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {record.name}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Preview is not available for this file type ({record.type}). Download it to view on your computer.
                </p>
                <button
                  type="button"
                  onClick={() => downloadStoredAttachment(record)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
                >
                  <Download className="w-4 h-4" />
                  Download File
                </button>
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
};
