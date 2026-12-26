// WebKit can reject File/Blob values in IndexedDB (including private tabs).
// Read bytes before opening a write transaction. Store the original identity
// and MIME type, and keep accepting files saved by earlier clients.
export type LocalFile = {
  bytes: ArrayBuffer;
  name: string;
  type: string;
  size: number;
  lastModified: number;
};

export async function serializeFile(file: File): Promise<LocalFile> {
  const { name, type, size, lastModified } = file;
  return { bytes: await file.arrayBuffer(), name, type, size, lastModified };
}

export function restoreFile(file: LocalFile | File): File {
  if (file instanceof File) return file;
  return new File([file.bytes], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
}
