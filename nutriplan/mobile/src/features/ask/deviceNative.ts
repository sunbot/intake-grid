import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DeviceModel } from './deviceInterpreter';

/** The Gemini Nano module, or null on web, iOS and builds without it. */
export const deviceModel: DeviceModel | null = Platform.OS === 'android' ? requireOptionalNativeModule<DeviceModel>('IntakeNano') : null;

const KEY = 'ask.deviceFirst';
/** "Use on-device AI first" setting: on unless the person turned it off. */
export async function deviceFirstEnabled(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(KEY)) !== 'off'; } catch { return true; }
}
export async function setDeviceFirst(on: boolean) {
  try { await AsyncStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* keep the old value */ }
}
