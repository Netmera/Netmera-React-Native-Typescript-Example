/*
 * Copyright (c) 2026 Netmera Research.
 */

import {NativeEventEmitter, NativeModules} from 'react-native';
import {NetmeraPushActionType, NetmeraPushObject, NetmeraPushType} from 'react-native-netmera';
import {isIos} from '../helpers/DeviceUtils';

export interface PushHistoryObservation {
  time: number;
  source: string;
  appState: string;
}

/** One push from the native (iOS) `PushHistoryStore`. */
export interface PushHistoryEntry {
  id: string;
  contentKey: string;
  requestIdentifier: string | null;
  title: string | null;
  body: string | null;
  receivedAt: number;
  receivedInForeground: boolean;
  wasOpened: boolean;
  savedFrom: string;
  savedFromShort: string;
  sources: string[];
  payloadJSON: string;
  payloadSource: string;
  isRawPayload: boolean;
  observations: PushHistoryObservation[];
}

const {PushHistory} = NativeModules;
let emitter: NativeEventEmitter | undefined;

// SDK push objects seen in this session (keyed by entry id and content key), so "Show widget"
// keeps working. Not persisted: they can't be rebuilt from the stored payload.
const sessionPushes = new Map<string, NetmeraPushObject>();

export const pushHistoryEntries = (): Promise<PushHistoryEntry[]> => PushHistory.entries();

export const removePushHistoryEntry = (id: string) => {
  sessionPushes.delete(id);
  PushHistory.remove(id);
};

export const clearPushHistory = () => {
  sessionPushes.clear();
  PushHistory.clear();
};

/** [listener] is called after the native history changed. */
export const addPushHistoryListener = (listener: () => void) => {
  if (!PushHistory) return undefined;
  emitter ??= new NativeEventEmitter(PushHistory);
  return emitter.addListener('PushHistoryChanged', listener);
};

export const recordSdkDidReceive = (push: NetmeraPushObject) => recordSdkPush(push, 'sdkDidReceive');

export const recordSdkDidOpen = (push: NetmeraPushObject) => recordSdkPush(push, 'sdkDidOpen');

/** Widget URL of the SDK push received in this session for [entry], if it is a widget push. */
export const sessionWidgetUrl = (entry: PushHistoryEntry): string | undefined => {
  const push = sessionPushes.get(entry.id) ?? sessionPushes.get(entry.contentKey);
  const isWidget =
    push?.pushType === NetmeraPushType.widget ||
    push?.pushAction?.actionType === NetmeraPushActionType.showWidget;
  return isWidget ? push?.pushAction?.url : undefined;
};

const recordSdkPush = async (push: NetmeraPushObject, source: string) => {
  if (!isIos() || !PushHistory) return;
  try {
    const saved: {id: string; contentKey: string} | null = await PushHistory.recordSdkPush(
      JSON.stringify(push),
      source,
    );
    if (saved) {
      sessionPushes.set(saved.id, push);
      sessionPushes.set(saved.contentKey, push);
    }
  } catch (e) {
    console.log('PushHistory.recordSdkPush error: ', e);
  }
};
