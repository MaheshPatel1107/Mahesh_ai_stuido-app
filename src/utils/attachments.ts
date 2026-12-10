import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AttachmentRefItem } from '../types/erp';

// Cross-computer cloud storage (Firestore `attachments` + `attachment_chunks`) backed by local IndexedDB cache.
// Supports multiple voucher/bill attachments per Expense/Purchase and Google Drive JSON backup export/restore.

const DB_NAME = 'mp_rcc_erp_attachments';
const STORE_NAME = 'files';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per attachment
const INLINE_THRESHOLD = 600_000;
const CHUNK_SIZE = 500_000;

export interface StoredAttachment {
  id: string;
  orgId?: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}

export interface AttachmentCloudContext {
  orgId: string;
  uid: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(STORE_NAME)) {
        idb.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getLocalAttachment(id: string): Promise<StoredAttachment | null> {
  if (!id) return null;
  try {
    const idb = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredAttachment) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function cacheAttachmentRecord(record: StoredAttachment): Promise<void> {
  try {
    const idb = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore IndexedDB quota or private-mode error; cloud copy still exists
  }
}

export async function deleteLocalAttachmentsByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const idb = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        if (id) store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

async function uploadAttachmentToFirestore(
  record: StoredAttachment,
  ctx: AttachmentCloudContext
): Promise<void> {
  const attRef = doc(db, 'attachments', record.id);
  const existing = await getDoc(attRef);
  if (existing.exists()) return; // Immutable create-once document

  const dataUrl = record.dataUrl || '';
  const isInline = dataUrl.length <= INLINE_THRESHOLD;
  const chunks: string[] = [];
  if (!isInline) {
    for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
      chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
    }
  }
  if (chunks.length >= 25) {
    throw new Error(`Attachment "${record.name}" exceeds maximum cloud size limit.`);
  }

  const batch = writeBatch(db);
  batch.set(attRef, {
    orgId: ctx.orgId,
    name: record.name.slice(0, 200),
    type: (record.type || 'application/octet-stream').slice(0, 100),
    size: Math.min(Number(record.size || 0), 6_000_000),
    chunkCount: chunks.length,
    inlineData: isInline ? dataUrl : '',
    createdBy: ctx.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  chunks.forEach((slice, idx) => {
    const chunkId = `${record.id}__c${idx}`;
    batch.set(doc(db, 'attachment_chunks', chunkId), {
      orgId: ctx.orgId,
      attachmentId: record.id,
      chunkIndex: idx,
      data: slice,
      createdBy: ctx.uid,
      createdAt: serverTimestamp(),
    });
  });

  await batch.commit();
}

export async function syncLocalAttachmentToFirestore(
  record: StoredAttachment,
  ctx: AttachmentCloudContext
): Promise<void> {
  try {
    await uploadAttachmentToFirestore(record, ctx);
  } catch {
    // non-fatal background sync
  }
}

export async function saveAttachmentFile(
  id: string,
  file: File,
  cloudCtx?: AttachmentCloudContext
): Promise<StoredAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`"${file.name}" is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max 5 MB per file.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const record: StoredAttachment = {
    id,
    orgId: cloudCtx?.orgId,
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size,
    dataUrl,
    createdAt: new Date().toISOString(),
  };

  if (cloudCtx?.orgId && cloudCtx?.uid) {
    await uploadAttachmentToFirestore(record, cloudCtx);
  }
  await cacheAttachmentRecord(record);
  return record;
}

export async function getAttachmentFile(
  id: string,
  orgId?: string,
  syncCtx?: AttachmentCloudContext
): Promise<StoredAttachment | null> {
  if (!id) return null;

  const local = await getLocalAttachment(id);
  if (local && local.dataUrl) {
    if (syncCtx?.orgId && syncCtx?.uid) {
      void syncLocalAttachmentToFirestore(local, syncCtx);
    }
    return local;
  }

  try {
    const snap = await getDoc(doc(db, 'attachments', id));
    if (!snap.exists()) return null;
    const data = snap.data();
    const docOrgId = String(data.orgId || orgId || '');
    const chunkCount = Number(data.chunkCount || 0);
    let dataUrl = String(data.inlineData || '');

    if (chunkCount > 0) {
      const chunkSnap = await getDocs(
        query(
          collection(db, 'attachment_chunks'),
          where('orgId', '==', docOrgId),
          where('attachmentId', '==', id)
        )
      );
      const sorted = chunkSnap.docs
        .map((d) => d.data() as { chunkIndex: number; data: string })
        .sort((a, b) => a.chunkIndex - b.chunkIndex);
      dataUrl = sorted.map((c) => c.data).join('');
    }

    if (!dataUrl) return null;

    const record: StoredAttachment = {
      id,
      orgId: docOrgId,
      name: String(data.name || 'attachment'),
      type: String(data.type || 'application/octet-stream'),
      size: Number(data.size || 0),
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    await cacheAttachmentRecord(record);
    return record;
  } catch {
    return null;
  }
}

export async function exportAllOrgAttachments(
  orgId: string,
  fallbackIds: string[] = []
): Promise<StoredAttachment[]> {
  const resultMap = new Map<string, StoredAttachment>();

  try {
    const [attSnap, chunkSnap] = await Promise.all([
      getDocs(query(collection(db, 'attachments'), where('orgId', '==', orgId))),
      getDocs(query(collection(db, 'attachment_chunks'), where('orgId', '==', orgId))),
    ]);

    const chunksByAtt = new Map<string, Array<{ chunkIndex: number; data: string }>>();
    chunkSnap.forEach((d) => {
      const cd = d.data() as { attachmentId: string; chunkIndex: number; data: string };
      const list = chunksByAtt.get(cd.attachmentId) || [];
      list.push({ chunkIndex: Number(cd.chunkIndex || 0), data: String(cd.data || '') });
      chunksByAtt.set(cd.attachmentId, list);
    });

    attSnap.forEach((d) => {
      const ad = d.data();
      const chunkCount = Number(ad.chunkCount || 0);
      let dataUrl = String(ad.inlineData || '');
      if (chunkCount > 0) {
        const list = (chunksByAtt.get(d.id) || []).sort((a, b) => a.chunkIndex - b.chunkIndex);
        dataUrl = list.map((c) => c.data).join('');
      }
      if (dataUrl) {
        resultMap.set(d.id, {
          id: d.id,
          orgId,
          name: String(ad.name || 'attachment'),
          type: String(ad.type || 'application/octet-stream'),
          size: Number(ad.size || 0),
          dataUrl,
          createdAt: new Date().toISOString(),
        });
      }
    });
  } catch {
    // fallback to local cache below if cloud query fails
  }

  // Also check any referenced legacy IDs in local IndexedDB not yet in cloud
  for (const fid of fallbackIds) {
    if (!fid || resultMap.has(fid)) continue;
    const local = await getLocalAttachment(fid);
    if (local && local.dataUrl) {
      resultMap.set(fid, { ...local, orgId });
    }
  }

  return Array.from(resultMap.values());
}

export async function restoreAttachmentsFromBackup(
  attachments: unknown,
  orgId: string,
  uid: string
): Promise<number> {
  if (!Array.isArray(attachments) || attachments.length === 0) return 0;
  let restored = 0;
  for (const raw of attachments) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<StoredAttachment>;
    if (!item.id || !item.name || !item.dataUrl) continue;
    const record: StoredAttachment = {
      id: String(item.id).trim(),
      orgId,
      name: String(item.name).slice(0, 200),
      type: String(item.type || 'application/octet-stream').slice(0, 100),
      size: Number(item.size || 0),
      dataUrl: String(item.dataUrl),
      createdAt: item.createdAt || new Date().toISOString(),
    };
    await cacheAttachmentRecord(record);
    try {
      await uploadAttachmentToFirestore(record, { orgId, uid });
      restored++;
    } catch {
      // ignore individual attachment failure during restore
    }
  }
  return restored;
}

export function getVoucherAttachments(voucher: {
  attachments?: AttachmentRefItem[];
  attachmentRef?: string;
  attachmentName?: string;
}): AttachmentRefItem[] {
  const list: AttachmentRefItem[] = [];
  const seen = new Set<string>();
  if (Array.isArray(voucher.attachments)) {
    for (const item of voucher.attachments) {
      if (item && item.id && !seen.has(item.id)) {
        seen.add(item.id);
        list.push({
          id: item.id,
          name: item.name || 'Attachment',
          type: item.type,
          size: item.size,
        });
      }
    }
  }
  if (voucher.attachmentRef && !seen.has(voucher.attachmentRef)) {
    seen.add(voucher.attachmentRef);
    list.push({
      id: voucher.attachmentRef,
      name: voucher.attachmentName || 'Attachment',
    });
  }
  return list;
}

export function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; mime: string } | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const isBase64 = /;base64/i.test(header);
    if (isBase64) {
      const cleaned = body.replace(/\s+/g, '');
      const bin = atob(cleaned);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return { bytes, mime };
    }
    const decoded = decodeURIComponent(body);
    return { bytes: new TextEncoder().encode(decoded), mime };
  } catch {
    return null;
  }
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob | null {
  const parsed = dataUrlToUint8Array(dataUrl);
  if (!parsed) return null;
  const copy = new Uint8Array(parsed.bytes.byteLength);
  copy.set(parsed.bytes);
  return new Blob([copy.buffer], { type: parsed.mime || fallbackMime });
}

export function dataUrlToBlobUrl(dataUrl: string, fallbackMime = 'application/octet-stream'): { url: string; isObjectUrl: boolean } {
  const blob = dataUrlToBlob(dataUrl, fallbackMime);
  if (blob) {
    return { url: URL.createObjectURL(blob), isObjectUrl: true };
  }
  return { url: dataUrl, isObjectUrl: false };
}

export function downloadStoredAttachment(record: StoredAttachment): void {
  const { url, isObjectUrl } = dataUrlToBlobUrl(record.dataUrl, record.type);
  const a = document.createElement('a');
  a.href = url;
  a.download = record.name || 'voucher-attachment';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (isObjectUrl) {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}
