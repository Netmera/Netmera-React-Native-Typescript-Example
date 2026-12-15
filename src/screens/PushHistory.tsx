/*
 * Copyright (c) 2026 Netmera Research.
 */

import React, {useCallback, useEffect, useLayoutEffect, useState} from 'react';
import {
  ActionSheetIOS,
  Alert,
  AppState,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {Netmera} from 'react-native-netmera';
import AppColors from '../ui/AppColors';
import TextButton from '../ui/TextButton';
import ActionMenu, {ActionMenuItem} from '../ui/ActionMenu';
import {isIos} from '../helpers/DeviceUtils';
import {
  addPushHistoryListener,
  clearPushHistory,
  PushHistoryEntry,
  pushHistoryEntries,
  removePushHistoryEntry,
  sessionWidgetUrl,
} from '../pushHistory/pushHistory';

const PREVIEW_LENGTH = 600;

const two = (value: number) => value.toString().padStart(2, '0');

const formatTime = (millis: number) => {
  const date = new Date(millis);
  return `${two(date.getDate())}.${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(
    date.getMinutes(),
  )}:${two(date.getSeconds())}`;
};

const details = (entry: PushHistoryEntry) =>
  [
    `Saved from: ${entry.savedFrom}`,
    `Payload from: ${entry.payloadSource}`,
    `Key: ${entry.contentKey}`,
    ...(isIos() ? [`Request ID: ${entry.requestIdentifier ?? '-'}`] : []),
    'Observations:',
    ...entry.observations.map(o => `- ${formatTime(o.time)} · ${o.source} · app: ${o.appState}`),
    'Payload:',
    entry.payloadJSON,
  ].join('\n');

/** Lists the pushes saved by the native push history, with the hooks that observed each one. */
const PushHistory = () => {
  const navigation = useNavigation<any>();
  const [entries, setEntries] = useState<PushHistoryEntry[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [menuItems, setMenuItems] = useState<ActionMenuItem[]>();

  const reload = useCallback(async () => {
    try {
      setEntries(await pushHistoryEntries());
    } catch (e) {
      console.log('PushHistory.entries error: ', e);
    }
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  useEffect(() => {
    reload();
    const changes = addPushHistoryListener(reload);
    // On iOS, picks up pushes the service extension saved while the app was away.
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') reload();
    });
    return () => {
      changes?.remove();
      appState.remove();
    };
  }, [reload]);

  const confirmClear = useCallback(() => {
    Alert.alert('Clear push history?', `All ${entries.length} saved pushes will be removed.`, [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Clear', style: 'destructive', onPress: clearPushHistory},
    ]);
  }, [entries.length]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TextButton
          testID="pushHistory.clear"
          title="Clear"
          destructive
          disabled={entries.length === 0}
          onPress={confirmClear}
        />
      ),
    });
  }, [navigation, entries.length, confirmClear]);

  const showActions = (entry: PushHistoryEntry) => {
    const widgetUrl = sessionWidgetUrl(entry);
    const actions: [string, () => void][] = [
      ['Share payload', () => Share.share({message: entry.payloadJSON})],
      ['Share details', () => Share.share({message: details(entry)})],
      ...(widgetUrl
        ? [['Show widget', () => Netmera.displayWidgetContent(widgetUrl)] as [string, () => void]]
        : []),
      ['Delete', () => removePushHistoryEntry(entry.id)],
    ];
    if (!isIos()) {
      setMenuItems(
        actions.map(([title, onPress], index) => ({
          id: title,
          title,
          destructive: index === actions.length - 1,
          onPress,
        })),
      );
      return;
    }
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...actions.map(([title]) => title), 'Close'],
        destructiveButtonIndex: actions.length - 1,
        cancelButtonIndex: actions.length,
      },
      index => actions[index]?.[1](),
    );
  };

  const renderItem = ({item}: {item: PushHistoryEntry}) => {
    const state = item.receivedInForeground ? 'Foreground' : 'Background';
    const opened = (item.wasOpened ? ' · Opened' : '') + (item.wasDismissed ? ' · Dismissed' : '');
    const text = [item.title, item.body].filter(Boolean).join(' — ');
    const preview =
      item.payloadJSON.length > PREVIEW_LENGTH
        ? `${item.payloadJSON.slice(0, PREVIEW_LENGTH)}…`
        : item.payloadJSON;
    const payloadNote = item.isRawPayload
      ? `payload: raw (${item.payloadSource})`
      : 'payload: SDK re-encoded — raw payload not captured';

    return (
      <Pressable
        testID={`pushHistory.row.${item.id}`}
        onPress={() => showActions(item)}
        style={({pressed}) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.rowContent}>
          <View style={styles.texts}>
            <Text style={styles.title}>
              {`[${state}${opened}] ${formatTime(item.receivedAt)}`}
              {text ? `\n${text}` : ''}
            </Text>
            <Text style={styles.detail}>
              {`via: ${item.sources.join(', ')}\n${payloadNote}\n${preview}`}
            </Text>
          </View>
          <Text style={styles.badge}>{item.savedFromShort}</Text>
        </View>
        <View style={styles.divider} />
      </Pressable>
    );
  };

  return (
    <>
      <FlatList
        testID="pushHistory.list"
        style={styles.container}
        contentInsetAdjustmentBehavior="automatic"
        data={entries}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListEmptyComponent={<Text style={styles.empty}>No pushes recorded yet.</Text>}
      />
      <ActionMenu
        testID="pushHistory.actions"
        visible={menuItems !== undefined}
        sections={menuItems ? [menuItems] : []}
        onClose={() => setMenuItems(undefined)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppColors.surface,
  },
  row: {
    backgroundColor: AppColors.surface,
  },
  pressed: {
    backgroundColor: AppColors.divider,
  },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  texts: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    color: AppColors.label,
  },
  detail: {
    marginTop: 4,
    fontFamily: Platform.select({ios: 'Menlo', default: 'monospace'}),
    fontSize: 11,
    color: AppColors.mutedText,
  },
  badge: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: AppColors.primary,
    color: AppColors.surface,
    fontSize: 11,
    fontWeight: 'bold',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
    backgroundColor: AppColors.divider,
  },
  empty: {
    padding: 32,
    textAlign: 'center',
    fontSize: 16,
    color: AppColors.mutedText,
  },
});

export default PushHistory;
