/**
 * Text in a label photo, recognised in the browser by Tesseract.js (free, open source; loaded only when used, and the photo
 * stays in the browser). Slower and less accurate than the phone's ML Kit; everything is still checked before saving.
 */
export async function recognizeLabelText(uri: string): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(uri);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
