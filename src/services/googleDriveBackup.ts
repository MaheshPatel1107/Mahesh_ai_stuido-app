export interface DriveFolder {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface DriveAccountInfo {
  emailAddress: string;
  displayName: string;
}

export class DriveApiDisabledError extends Error {
  activationUrl: string;
  constructor(message: string, activationUrl: string) {
    super(message);
    this.name = 'DriveApiDisabledError';
    this.activationUrl = activationUrl;
  }
}

async function parseDriveError(res: Response): Promise<Error> {
  try {
    const json = await res.json();
    const msg = String(json?.error?.message || '');
    if (
      msg.includes('has not been used in project') ||
      msg.includes('it is disabled') ||
      msg.includes('accessNotConfigured')
    ) {
      const match = msg.match(/https:\/\/console\.developers\.google\.com\/[^\s]+/);
      const activationUrl =
        match?.[0] ||
        'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=455884275670';
      return new DriveApiDisabledError(
        'Google Drive API is not enabled for this Google Cloud project yet. Click "Enable Google Drive API", wait 1–2 minutes, then retry.',
        activationUrl
      );
    }
    if (msg) return new Error(msg);
  } catch {
    // ignore parse failure
  }
  if (res.status === 401) {
    return new Error('Google Drive session expired. Please reconnect your Google Drive account.');
  }
  return new Error(`Google Drive API error (${res.status})`);
}

export async function getDriveAccountInfo(accessToken: string): Promise<DriveAccountInfo> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = await res.json();
  return {
    emailAddress: String(data?.user?.emailAddress || ''),
    displayName: String(data?.user?.displayName || ''),
  };
}

export async function listDriveFolders(
  accessToken: string,
  searchTerm = ''
): Promise<DriveFolder[]> {
  const safeSearch = searchTerm.trim().replace(/'/g, "\\'");
  const qParts = [
    "mimeType='application/vnd.google-apps.folder'",
    'trashed=false',
  ];
  if (safeSearch) {
    qParts.push(`name contains '${safeSearch}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = await res.json();
  return Array.isArray(data.files) ? data.files : [];
}

export async function getDriveFolderById(
  accessToken: string,
  folderId: string
): Promise<DriveFolder> {
  const cleanId = folderId.trim();
  if (!cleanId) throw new Error('Folder ID is required');
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,trashed,modifiedTime',
  });
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = await res.json();
  if (data.trashed) {
    throw new Error('The selected Google Drive folder is in Trash.');
  }
  if (data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('The provided ID does not belong to a Google Drive folder.');
  }
  return {
    id: data.id,
    name: data.name,
    modifiedTime: data.modifiedTime,
  };
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string
): Promise<DriveFolder> {
  const cleanName = folderName.trim();
  if (!cleanName) throw new Error('Folder name is required');
  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return await res.json();
}

export async function listDriveBackupFiles(
  accessToken: string,
  folderId: string
): Promise<DriveBackupFile[]> {
  const cleanFolderId = folderId.trim().replace(/'/g, "\\'");
  if (!cleanFolderId) return [];
  const params = new URLSearchParams({
    q: `'${cleanFolderId}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`,
    fields: 'files(id,name,size,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = await res.json();
  return Array.isArray(data.files) ? data.files : [];
}

export async function uploadBackupToDriveFolder(
  accessToken: string,
  folderId: string,
  fileName: string,
  jsonString: string
): Promise<DriveBackupFile> {
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  };

  const boundary = 'mp_rcc_erp_backup_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${jsonString}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return await res.json();
}

export async function downloadDriveBackupJson(
  accessToken: string,
  fileId: string
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return await res.json();
}

export async function deleteDriveBackupFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
}
