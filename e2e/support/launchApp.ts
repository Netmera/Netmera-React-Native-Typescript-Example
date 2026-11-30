import {execFileSync} from 'child_process';
import path from 'path';
import {device} from 'detox';
import * as stub from './stubClient';
import type {StubClient} from './stubClient';
import {STUB_PORT} from './stubServer';

export const ANDROID_PACKAGE = 'com.netmera.demo.reactnative';
export const STUB_BASE_URL = `http://127.0.0.1:${STUB_PORT}`;
// The SDK treats another base URL to the same stub as a new environment.
export const STUB_ALTERNATE_BASE_URL = `http://localhost:${STUB_PORT}`;
const STUB_API_KEY = 'e2e';
// Without a stay in the background Android may not see the app leave the foreground (android-demo stays 1 s).
const BACKGROUND_STAY_MS = 1000;
const APP_OPEN = '"n:oa"';

/**
 * Launches the app pointed at the stub server through the demo's existing
 * "custom" environment, so the app itself needs no test-only code.
 * Tests must launch through here, not `device.launchApp`, or the app falls
 * back to the production backend.
 * iOS reads it from UserDefaults, which launch arguments override; Android
 * reads it from SharedPreferences before Netmera is initialized.
 */
export async function launchAppWithStub(
  config: Detox.DeviceLaunchAppConfig = {},
  {baseUrl = STUB_BASE_URL, server = stub as StubClient} = {},
): Promise<void> {
  const after = await server.requestCount();
  if (device.getPlatform() === 'ios') {
    await launchIos(config, baseUrl);
  } else {
    await launchAndroid(config, baseUrl);
  }
  // Tapping SDK actions before session/init races the SDK setup.
  await server.waitForRequest('session/init', {after});
}

async function launchIos(config: Detox.DeviceLaunchAppConfig, baseUrl: string): Promise<void> {
  device.appLaunchArgs.modify({
    environment: 'custom',
    baseURL: baseUrl,
    APIKey: STUB_API_KEY,
  });
  await device.launchApp({newInstance: true, ...config});
}

async function launchAndroid(config: Detox.DeviceLaunchAppConfig, baseUrl: string): Promise<void> {
  // A reinstall wipes the preferences, so it has to happen before they are written.
  const {delete: reinstall, ...launchConfig} = config;
  await device.terminateApp();
  if (reinstall) {
    await device.uninstallApp();
    await device.installApp();
  }
  writeAndroidCustomEnvironment(baseUrl);
  await device.launchApp({newInstance: true, ...launchConfig});
}

export async function backgroundAndForeground(): Promise<void> {
  await device.sendToHome();
  await new Promise(resolve => setTimeout(resolve, BACKGROUND_STAY_MS));
  await device.launchApp({newInstance: false});
}

export async function foregroundWithAppOpen(): Promise<void> {
  const after = await stub.requestCount();
  await backgroundAndForeground();
  await stub.waitForRequest('event/fire', {after, bodyContains: APP_OPEN});
}

function writeAndroidCustomEnvironment(baseUrl: string): void {
  const preferences =
    "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map>" +
    '<string name="environment">custom</string>' +
    `<string name="baseUrl">${baseUrl}</string>` +
    `<string name="apiKey">${STUB_API_KEY}</string>` +
    '</map>';
  adbShell(
    [
      'run-as',
      ANDROID_PACKAGE,
      'sh',
      '-c',
      "'mkdir -p shared_prefs && cat > shared_prefs/Preferences.xml'",
    ],
    preferences,
  );
}

export function adbShell(args: string[], input?: string): string {
  return adb(['shell', ...args], input);
}

export function adb(args: string[], input?: string): string {
  const sdkRoot = process.env.ANDROID_SDK_ROOT ?? process.env.ANDROID_HOME ?? '';
  return execFileSync(path.join(sdkRoot, 'platform-tools', 'adb'), ['-s', device.id, ...args], {
    input,
  }).toString();
}
