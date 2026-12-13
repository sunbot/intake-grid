import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { readPreview, type Preview, type PreviewScope } from './preview';

const key = 'intake.today.preview.v1';
// A sign-out deletion must run after any pending write. Storage failures never block a live diary.
let pending = Promise.resolve();
function enqueue(operation: () => Promise<void>) {
  if (Platform.OS === 'android') pending = pending.then(operation).catch(() => {});
}

export const clearPreview = () => enqueue(() => SecureStore.deleteItemAsync(key));
export const savePreview = (value: Preview) => enqueue(() => SecureStore.setItemAsync(key, JSON.stringify(value)));

export async function loadPreview(scope: PreviewScope) {
  if (Platform.OS !== 'android') return null;
  await pending;
  const raw = await SecureStore.getItemAsync(key).catch(() => null);
  return readPreview(raw, scope, Date.now());
}
