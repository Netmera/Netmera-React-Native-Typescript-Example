/*
 * Copyright (c) 2026 Netmera Research.
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import Toast from 'react-native-toast-message';
import {isRemoteConfigFetchError, Netmera, NetmeraRemoteConfig} from 'react-native-netmera';
import Button from '../ui/Button';
import TextField from '../ui/TextField';
import ActionMenu from '../ui/ActionMenu';
import AppColors from '../ui/AppColors';

/** One entry per public getter on NetmeraRemoteConfig, named after the type it returns. */
const VALUE_TYPES = [
  {id: 'string', title: 'String', getter: 'getString'},
  {id: 'boolean', title: 'Boolean', getter: 'getBoolean'},
  {id: 'number', title: 'Number', getter: 'getNumber'},
  {id: 'integer', title: 'Integer', getter: 'getInteger'},
  {id: 'object', title: 'Object (nested config)', getter: 'getObject'},
  {id: 'array', title: 'Array', getter: 'getArray'},
  {id: 'any', title: 'Any (untyped)', getter: 'getValue'},
] as const;

type ValueType = (typeof VALUE_TYPES)[number];

const EMPTY_STATE =
  'Netmera.getRemoteConfig() resolved null.\n\n' +
  'Nothing is cached yet, or the SDK is not operating (not initialized, on hold or killed).\n' +
  'The SDK fetches on its own once session init reports a config version; ' +
  'an app with no variables (version 0) is never fetched.\n' +
  'Tap "Force Fetch" to fetch from the network anyway.';

const LOOKUP_HINT =
  'Each type maps to one getter on NetmeraRemoteConfig. ' +
  'A typed getter returns null for a missing key, a mismatched type and a JSON null alike; ' +
  'has() is used here to tell which one it was. ' +
  'Number accepts any number, Integer only whole numbers JS holds exactly (42.0 counts, 2.5 does not), ' +
  'and Any returns the value as it is.';

/** Name of the type a value from getValue() came back as. */
const typeName = (value: unknown): string => {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'Array';
  }
  switch (typeof value) {
    case 'string':
      return 'String';
    case 'boolean':
      return 'Boolean';
    case 'number':
      return Number.isSafeInteger(value) ? 'Integer' : 'Number';
    case 'object':
      return 'Object';
    default:
      return typeof value;
  }
};

const compactJson = (value: unknown): string => JSON.stringify(value) ?? String(value);

/** Indented JSON with sorted keys. */
const prettyPrint = (config: NetmeraRemoteConfig): string => {
  if (config.isEmpty()) {
    return '{ }\n\n// Config is empty.';
  }
  const sorted: Record<string, unknown> = {};
  config.keys().forEach(key => {
    sorted[key] = config.getValue(key);
  });
  return JSON.stringify(sorted, null, 2);
};

const statusOf = (config: NetmeraRemoteConfig | null): string => {
  if (!config) {
    return 'No cached config';
  }
  const keyCount = config.keys().length;
  return `Version ${config.version} · ${keyCount} key${keyCount === 1 ? '' : 's'}`;
};

const valueFor = (key: string, type: ValueType, config: NetmeraRemoteConfig): string | null => {
  switch (type.id) {
    case 'string':
      return config.getString(key);
    case 'boolean':
      return config.getBoolean(key)?.toString() ?? null;
    case 'number':
      return config.getNumber(key)?.toString() ?? null;
    case 'integer':
      return config.getInteger(key)?.toString() ?? null;
    case 'object': {
      const value = config.getObject(key);
      return value ? compactJson(value) : null;
    }
    case 'array': {
      const value = config.getArray(key);
      return value ? compactJson(value) : null;
    }
    case 'any': {
      const value = config.getValue(key);
      if (value === null) {
        return null;
      }
      const text = typeof value === 'object' ? compactJson(value) : String(value);
      return `${text} (${typeName(value)})`;
    }
  }
};

const timeNow = () => new Date().toLocaleTimeString([], {hour12: false});

/**
 * Test surface for the public remote config APIs, the same screen as the native demos:
 * - Netmera.getRemoteConfig() - rendered as pretty JSON (the cache, no network), with the version
 *   and key count in the status line.
 * - Netmera.fetchRemoteConfig() - the "Force Fetch" button, always hits the network.
 * - Netmera.addRemoteConfigUpdateListener() - subscribed while the screen is mounted.
 * - every getter on NetmeraRemoteConfig - the "Read a value" section.
 */
const RemoteConfig = () => {
  const [config, setConfig] = useState<NetmeraRemoteConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [key, setKey] = useState('');
  const [valueType, setValueType] = useState<ValueType>(VALUE_TYPES[0]);
  const [valueResult, setValueResult] = useState('');
  const [updateLog, setUpdateLog] = useState('Update listener: waiting…');
  const [menu, setMenu] = useState<'type' | 'keys' | null>(null);
  const mounted = useRef(true);
  const configScroll = useRef<ScrollViewInstance>(null);

  const show = useCallback((next: NetmeraRemoteConfig | null) => {
    setConfig(next);
    setLoaded(true);
    configScroll.current?.scrollTo({y: 0, animated: false});
  }, []);

  const reloadFromCache = useCallback(async () => {
    const cached = await Netmera.getRemoteConfig();
    if (mounted.current) {
      show(cached);
    }
    return cached;
  }, [show]);

  useEffect(() => {
    mounted.current = true;
    const subscription = Netmera.addRemoteConfigUpdateListener(updated => {
      show(updated);
      setUpdateLog(`Update listener fired → v${updated.version} at ${timeNow()}`);
      Toast.show({type: 'info', text1: `Update listener fired → v${updated.version}`});
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, [show]);

  // The cache may have been refreshed by a trigger while this screen was off-screen.
  useFocusEffect(
    useCallback(() => {
      reloadFromCache();
    }, [reloadFromCache]),
  );

  /** Netmera.getRemoteConfig() - reads the local cache without hitting the network. */
  const onGetConfig = async () => {
    const cached = await reloadFromCache();
    Toast.show(
      cached
        ? {type: 'success', text1: `Cached config v${cached.version}`}
        : {type: 'info', text1: 'getRemoteConfig() resolved null'},
    );
  };

  /** Netmera.fetchRemoteConfig() - forces a network fetch, bypassing the cache. */
  const onFetch = async () => {
    setFetching(true);
    Toast.show({type: 'info', text1: 'Fetching remote config…', visibilityTime: 1000});
    try {
      const fetched = await Netmera.fetchRemoteConfig();
      if (!mounted.current) {
        return;
      }
      show(fetched);
      Toast.show({type: 'success', text1: `Fetched config v${fetched.version}`});
    } catch (error) {
      if (!mounted.current) {
        return;
      }
      Toast.show({
        type: 'error',
        text1: isRemoteConfigFetchError(error)
          ? `Fetch failed (${error.userInfo.reason})`
          : 'Fetch failed',
        text2: error instanceof Error ? error.message : String(error),
        visibilityTime: 4000,
      });
    } finally {
      if (mounted.current) {
        setFetching(false);
      }
    }
  };

  const onGetValue = async () => {
    const trimmedKey = key.trim();
    if (!trimmedKey) {
      setValueResult('Enter a config key first');
      return;
    }

    let current = config;
    if (!current) {
      // Reading may kick a background refresh, so keep the local copy in sync.
      current = await reloadFromCache();
    }
    if (!current) {
      setValueResult('No config available yet — tap Force Fetch');
      return;
    }

    const value = valueFor(trimmedKey, valueType, current);
    if (value !== null) {
      setValueResult(`${valueType.getter} · ${trimmedKey}\n${value}`);
    } else if (current.has(trimmedKey)) {
      // The key is there: the value is a JSON null or of another type.
      setValueResult(
        `“${trimmedKey}” exists, but ${valueType.getter} returned null (other type or null)`,
      );
    } else {
      setValueResult(
        `No “${trimmedKey}” key in the config\n\nAvailable keys: [${current.keys().join(', ')}]`,
      );
    }
  };

  const hasKeys = config !== null && !config.isEmpty();

  const typeMenu = VALUE_TYPES.map(type => ({
    id: type.id,
    title: type.title,
    checked: type.id === valueType.id,
    onPress: () => setValueType(type),
  }));

  // Titled with the type getValue returns for the key, so it is clear which getter should succeed.
  const keysMenu = (config?.keys() ?? []).map(configKey => ({
    id: configKey,
    title: `${configKey} · ${typeName(config?.getValue(configKey))}`,
    onPress: () => setKey(configKey),
  }));

  return (
    <ScrollView
      testID="remoteConfig.screen"
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets>
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button
            testID="remoteConfig.getConfig"
            title="Get Config"
            disabled={fetching}
            onPress={onGetConfig}
          />
        </View>
        <View style={styles.action}>
          <Button
            testID="remoteConfig.fetch"
            title={fetching ? 'Fetching…' : 'Force Fetch'}
            disabled={fetching}
            onPress={onFetch}
          />
        </View>
      </View>

      <Text testID="remoteConfig.status" style={styles.status}>
        {loaded ? statusOf(config) : ''}
      </Text>

      {/* Fixed height, scrolls on its own: a long config must not push the lookup section away. */}
      <ScrollView ref={configScroll} style={styles.configBox} nestedScrollEnabled>
        <Text testID="remoteConfig.configText" style={styles.mono} selectable>
          {loaded ? (config ? prettyPrint(config) : EMPTY_STATE) : ''}
        </Text>
      </ScrollView>

      <View style={styles.separator} />

      <Text style={styles.sectionTitle}>Read a value</Text>
      <View style={styles.keyRow}>
        <TextField
          testID="remoteConfig.keyField"
          style={styles.keyField}
          placeholder="Config key"
          value={key}
          onChangeText={setKey}
          returnKeyType="done"
          onSubmitEditing={onGetValue}
          clearButtonMode="while-editing"
        />
        <Pressable
          testID="remoteConfig.keysButton"
          accessibilityRole="button"
          accessibilityLabel="Config keys"
          accessibilityState={{disabled: !hasKeys}}
          disabled={!hasKeys}
          onPress={() => setMenu('keys')}
          style={({pressed}) => [
            styles.keysButton,
            (pressed || !hasKeys) && styles.dimmed,
          ]}>
          <Text style={styles.keysIcon}>☰</Text>
        </Pressable>
      </View>

      <Pressable
        testID="remoteConfig.typeButton"
        accessibilityRole="button"
        accessibilityLabel={`Value type ${valueType.title}`}
        onPress={() => setMenu('type')}
        style={({pressed}) => [styles.typeButton, pressed && styles.dimmed]}>
        <Text style={styles.typeTitle}>{valueType.title}</Text>
        <Text style={styles.typeChevron}>⌄</Text>
      </Pressable>

      <Button testID="remoteConfig.getValue" title="Get Value" onPress={onGetValue} />

      <Text testID="remoteConfig.valueResult" style={[styles.mono, styles.valueBox]} selectable>
        {valueResult}
      </Text>

      <Text style={styles.hint}>{LOOKUP_HINT}</Text>

      <Text testID="remoteConfig.updateLog" style={styles.updateLog}>
        {updateLog}
      </Text>

      <ActionMenu
        testID="remoteConfig.typeMenu"
        visible={menu === 'type'}
        sections={[typeMenu]}
        onClose={() => setMenu(null)}
      />
      <ActionMenu
        testID="remoteConfig.keysMenu"
        visible={menu === 'keys'}
        sections={[keysMenu]}
        onClose={() => setMenu(null)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppColors.surface,
  },
  content: {
    padding: 16,
    paddingBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  action: {
    flex: 1,
  },
  status: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: AppColors.label,
  },
  configBox: {
    height: 300,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: AppColors.divider,
    backgroundColor: AppColors.groupedBackground,
  },
  mono: {
    padding: 12,
    fontFamily: Platform.select({ios: 'Menlo', default: 'monospace'}),
    fontSize: 12,
    color: AppColors.label,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginTop: 20,
    backgroundColor: AppColors.fieldBorder,
  },
  sectionTitle: {
    marginTop: 20,
    fontSize: 16,
    fontWeight: '600',
    color: AppColors.label,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  keyField: {
    flex: 1,
  },
  keysButton: {
    width: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppColors.groupedBackground,
  },
  keysIcon: {
    fontSize: 18,
    color: AppColors.primary,
  },
  typeButton: {
    minHeight: 44,
    marginVertical: 8,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: AppColors.groupedBackground,
  },
  typeTitle: {
    flex: 1,
    fontSize: 16,
    color: AppColors.label,
  },
  typeChevron: {
    fontSize: 16,
    color: AppColors.mutedText,
  },
  dimmed: {
    opacity: 0.4,
  },
  valueBox: {
    minHeight: 80,
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: AppColors.groupedBackground,
    overflow: 'hidden',
  },
  hint: {
    marginTop: 16,
    fontSize: 12,
    color: AppColors.mutedText,
  },
  updateLog: {
    marginTop: 16,
    fontSize: 12,
    fontStyle: 'italic',
    color: AppColors.label,
  },
});

export default RemoteConfig;
