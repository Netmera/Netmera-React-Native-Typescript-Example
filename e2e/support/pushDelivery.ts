import {execFileSync} from 'child_process';
import {randomUUID} from 'crypto';
import {expect as jestExpect} from '@jest/globals';
import {device} from 'detox';
import {ANDROID_PACKAGE, adbShell, launchAppWithStub} from './launchApp';
import {waitForPostedNotification} from './push';
import * as stub from './stubClient';

const IOS_BUNDLE_ID = 'com.netmera.demo.reactnative';
const PUSH_ID = 'e2e-campaign-push';
const ARRIVAL_TIMEOUT_MS = 20000;
const NEGATIVE_WINDOW_MS = 10000;
// FCM lets an app that gets a high priority message start its background handler for a short time.
const FCM_ALLOWLIST_MS = 10000;

export type AppState = 'foreground' | 'background' | 'notRunning';

export type CampaignPush = {
  /** Unique per push, so a test counts only the deliveries of its own push. */
  pushInstanceId: string;
  title: string;
};

type DeliverOptions = {
  /** `null` leaves `dr` out of the payload. */
  deliveryRequested: boolean | null;
  /** iOS only: `mutable-content: 1`, which starts the Notification Service Extension. */
  mutableContent?: boolean;
};

/** Puts the running app in the given state, as a user would. */
export async function moveApp(state: AppState): Promise<void> {
  if (state === 'foreground') {
    return;
  }
  await device.sendToHome();
  if (state === 'background') {
    return;
  }
  if (device.getPlatform() === 'ios') {
    await device.terminateApp();
    return;
  }
  // Ends the process the way the system does for a background app, without marking the app as
  // stopped: Android does not deliver FCM messages to a force-stopped app. `am kill` cannot end it
  // while Detox instruments it.
  const pid = adbShell(['pidof', ANDROID_PACKAGE]).trim();
  adbShell(['run-as', ANDROID_PACKAGE, 'kill', '-9', pid]);
  await waitForAndroidProcessToEnd();
}

/**
 * Delivers a standard campaign push. Android gets it as an FCM message (see TestFcmReceiver);
 * the iOS simulator gets an APNs payload through `simctl push`.
 */
export async function deliverCampaignPush({
  deliveryRequested,
  mutableContent = false,
}: DeliverOptions): Promise<CampaignPush> {
  const pushInstanceId = randomUUID();
  const push = {pushInstanceId, title: `Campaign ${pushInstanceId}`};
  const nm: Record<string, unknown> = {
    pid: PUSH_ID,
    piid: pushInstanceId,
    pt: 1,
    act: {at: 0},
  };
  if (deliveryRequested !== null) {
    nm.dr = deliveryRequested;
  }
  if (device.getPlatform() === 'ios') {
    const payload = {
      aps: {
        alert: {title: push.title, body: 'Body'},
        ...(mutableContent ? {'mutable-content': 1} : {}),
      },
      _nm: nm,
    };
    execFileSync('xcrun', ['simctl', 'push', device.id, IOS_BUNDLE_ID, '-'], {
      input: JSON.stringify(payload),
    });
  } else {
    sendFcmMessageOnAndroid({
      ...nm,
      ps: {ctitle: push.title, ctext: 'Body'},
    });
    await waitForPostedNotification(push.title);
  }
  return push;
}

export async function expectPushDeliverySentOnce(push: CampaignPush): Promise<void> {
  const deadline = Date.now() + ARRIVAL_TIMEOUT_MS;
  let deliveries = await pushDeliveries(push);
  while (deliveries.length === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 250));
    deliveries = await pushDeliveries(push);
  }
  if (deliveries.length === 0) {
    throw new Error(`n:prd was not sent. Received: ${await receivedPaths()}`);
  }
  jestExpect(deliveries[0].fs).toBe(PUSH_ID);
  await new Promise(resolve => setTimeout(resolve, NEGATIVE_WINDOW_MS));
  jestExpect(await pushDeliveries(push)).toHaveLength(1);
}

/**
 * A missing n:prd could also mean the event never left the app. A control push that asks for
 * delivery, sent to the relaunched app in the foreground, shows that events reach the stub, and
 * the push under test must still be unreported after it.
 */
export async function expectNoPushDelivery(push: CampaignPush): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, NEGATIVE_WINDOW_MS));
  jestExpect(await pushDeliveries(push)).toHaveLength(0);

  await launchAppWithStub();
  const control = await deliverCampaignPush({
    deliveryRequested: true,
    mutableContent: true,
  });
  await expectPushDeliverySentOnce(control);
  jestExpect(await pushDeliveries(push)).toHaveLength(0);
}

async function pushDeliveries(push: CampaignPush): Promise<Array<{fs?: string}>> {
  return (await stub.requests())
    .filter(request => request.path.includes('event/fire'))
    .flatMap(request => JSON.parse(request.body).events ?? [])
    .filter(
      (event: {code?: string; piid?: string}) =>
        event.code === 'n:prd' && event.piid === push.pushInstanceId,
    );
}

async function receivedPaths(): Promise<string> {
  return (await stub.requests()).map(request => `${request.method} ${request.path}`).join(', ');
}

function sendFcmMessageOnAndroid(nm: object): void {
  adbShell(['cmd', 'deviceidle', 'tempwhitelist', '-d', String(FCM_ALLOWLIST_MS), ANDROID_PACKAGE]);
  adbShell([
    'am',
    'broadcast',
    '-n',
    `${ANDROID_PACKAGE}/.TestFcmReceiver`,
    '--es',
    'from',
    '0000000000',
    '--es',
    'google.message_id',
    randomUUID(),
    '--es',
    '_nm',
    shellQuote(JSON.stringify(nm)),
  ]);
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

async function waitForAndroidProcessToEnd(): Promise<void> {
  const deadline = Date.now() + ARRIVAL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (isAndroidProcessGone()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('The app process did not end');
}

function isAndroidProcessGone(): boolean {
  try {
    return adbShell(['pidof', ANDROID_PACKAGE]).trim() === '';
  } catch {
    // pidof exits with 1 when no process matches.
    return true;
  }
}
