import {expect as jestExpect} from '@jest/globals';
import {by, device, element, expect} from 'detox';
import {
  backgroundAndForeground,
  foregroundWithAppOpen,
  launchAppWithStub,
} from './support/launchApp';
import {expectScreen, openMenu, tap, tapInScroll} from './support/navigation';
import {
  answerNotificationPrompt,
  installWithNotifications,
  PUSH_DISABLE,
  PUSH_ENABLE,
  QUIET_WINDOW_MS,
  relaunchWithNotificationsDenied,
  settlePushTraffic,
  waitForPushEnableSynced,
} from './support/notifications';
import {deliverSilentPushOnAndroid} from './support/push';
import * as stub from './support/stubClient';
import {wait, waitUntil} from './support/wait';

const SESSION_INIT = 'session/init';

const isIos = () => device.getPlatform() === 'ios';

const PUSH_SWITCH = 'notification.menu.pushReceivingStatus';

const SRC_SYSTEM = 0;
const SRC_APP = 1;

const CONFIG_PUSH = 8;

const SESSION_INIT_RESPONSE_DELAY_MS = 20000;
const SWITCH_ANIMATION_MS = 400;

async function waitForRequestCount(pathContains: string, count: number): Promise<void> {
  await waitUntil(
    () => stub.count(pathContains),
    sent => sent >= count,
    `Fewer than ${count} requests to "${pathContains}"`,
  );
}

async function expectSinglePushRequest(path: string, after: number, src?: number): Promise<void> {
  const request = await stub.waitForRequest(path, {after});
  await wait(QUIET_WINDOW_MS);
  const opposite = path === PUSH_ENABLE ? PUSH_DISABLE : PUSH_ENABLE;
  jestExpect({
    [path]: await stub.count(path, after),
    [opposite]: await stub.count(opposite, after),
  }).toEqual({[path]: 1, [opposite]: 0});
  if (src !== undefined) {
    jestExpect(JSON.parse(request.body).src).toBe(src);
  }
}

async function expectNoPushRequest(after: number): Promise<void> {
  await stub.expectNoRequest(PUSH_ENABLE, {after});
  await stub.expectNoRequest(PUSH_DISABLE, {after, windowMs: 0});
}

async function launchWithSyncedPushState(): Promise<void> {
  await stub.respond(SESSION_INIT, {cfg: {v: 1}});
  await installWithNotifications('granted');
  await waitForPushEnableSynced();
}

async function relaunch(): Promise<number> {
  const after = await stub.requestCount();
  await launchAppWithStub();
  return after;
}

// No `cfg` is the backend's reply when the device's config version is current.
async function relaunchWithConfig(cfg?: object): Promise<number> {
  await stub.respond(SESSION_INIT, cfg ? {cfg} : {});
  return relaunch();
}

async function openNotification(): Promise<void> {
  await openMenu(['home.menu.notification']);
}

async function togglePushReceiving(): Promise<void> {
  await tapInScroll(PUSH_SWITCH, 'notification.menu');
}

// Without permission the switch is off, so it reaches disablePush() only after an enablePush().
async function optOutWithoutPermission(): Promise<void> {
  await expectPushEnabled(false);
  await togglePushReceiving();
  await togglePushReceiving();
}

async function tapEnablePush(): Promise<void> {
  await tapInScroll('notification.menu.enablePush', 'notification.menu');
}

async function expectPushEnabled(enabled: boolean): Promise<void> {
  await tapInScroll('notification.menu.permission', 'notification.menu');
  await expect(element(by.id(PUSH_SWITCH))).toHaveToggleValue(enabled);
}

async function grantNotifications(): Promise<void> {
  await answerNotificationPrompt('allow', () => tap('notification.menu.registerPush'));
  await foregroundWithAppOpen();
}

async function expectTemporaryFailureSentAgainOnForeground(status: number): Promise<void> {
  await launchWithSyncedPushState();
  await stub.respond(PUSH_DISABLE, {}, {status});
  await openNotification();
  await togglePushReceiving();
  await stub.waitForRequest(PUSH_DISABLE);
  await settlePushTraffic();
  const sent = await stub.count(PUSH_DISABLE);

  await foregroundWithAppOpen();

  await waitForRequestCount(PUSH_DISABLE, sent + 1);
}

describe('Push state', () => {
  beforeEach(async () => {
    await stub.reset();
  });

  afterEach(async () => {
    await device.enableSynchronization();
  });

  afterAll(async () => {
    // Undoes the opt-out and permission changes for the next suites.
    await stub.reset();
    await launchAppWithStub({delete: true});
  });

  describe('config opt', () => {
    it('opt with a new config version sends the unchanged push state once', async () => {
      await launchWithSyncedPushState();

      const after = await relaunchWithConfig({v: 2, opt: true});

      // [platform difference] Android sends the app source, iOS the system source.
      await expectSinglePushRequest(PUSH_ENABLE, after, isIos() ? SRC_SYSTEM : SRC_APP);
    });

    it('notifications turned off while closed send one push/disable, and opt sends it again', async () => {
      await launchWithSyncedPushState();
      const afterRevoke = await stub.requestCount();
      await relaunchWithNotificationsDenied();
      await expectSinglePushRequest(PUSH_DISABLE, afterRevoke);
      await settlePushTraffic();

      const after = await relaunchWithConfig({v: 2, opt: true});

      await expectSinglePushRequest(PUSH_DISABLE, after, SRC_SYSTEM);
    });

    it('an opted-out user sends push/disable with the app source on opt', async () => {
      await launchWithSyncedPushState();
      await openNotification();
      await togglePushReceiving();
      await stub.waitForRequest(PUSH_DISABLE);
      await settlePushTraffic();

      const after = await relaunchWithConfig({v: 2, opt: true});

      await expectSinglePushRequest(PUSH_DISABLE, after, SRC_APP);
    });

    it('after a successful opt sync, later launches with the same version send no push state', async () => {
      await launchWithSyncedPushState();
      await expectSinglePushRequest(PUSH_ENABLE, await relaunchWithConfig({v: 2, opt: true}));

      for (let launch = 0; launch < 2; launch++) {
        const after = await relaunchWithConfig();
        const sessionInit = await stub.waitForRequest(SESSION_INIT, {after});
        jestExpect(JSON.parse(sessionInit.body).cfgV).toBe(2);
        await expectNoPushRequest(after);
      }
    });

    it('opt with a newer config version sends the push state again', async () => {
      await launchWithSyncedPushState();
      await expectSinglePushRequest(PUSH_ENABLE, await relaunchWithConfig({v: 2, opt: true}));

      const after = await relaunchWithConfig({v: 3, opt: true});

      await expectSinglePushRequest(PUSH_ENABLE, after);
    });

    it('a failed opt sync is retried on the next launch until it succeeds', async () => {
      await launchWithSyncedPushState();
      await stub.respond(PUSH_ENABLE, {}, {status: 500});
      const failedLaunch = await relaunchWithConfig({v: 2, opt: true});
      await stub.waitForRequest(PUSH_ENABLE, {after: failedLaunch});
      await settlePushTraffic();

      await stub.respond(PUSH_ENABLE, {});
      await expectSinglePushRequest(PUSH_ENABLE, await relaunchWithConfig());

      await expectNoPushRequest(await relaunch());
    });

    // `simctl push` did not bring a config push to the SDK on the simulator.
    (isIos() ? it.skip : it)(
      'a config push that brings opt sends the push state once',
      async () => {
        await launchWithSyncedPushState();
        await stub.respond('config/get', {cfg: {v: 5, opt: true}});
        const after = await stub.requestCount();

        await deliverSilentPushOnAndroid({
          pid: 'e2e-config-push-opt',
          pt: CONFIG_PUSH,
          cfgV: 5,
        });

        await stub.waitForRequest('config/get', {after});
        await expectSinglePushRequest(PUSH_ENABLE, after, SRC_APP);
      },
    );
  });

  describe('app opt-in and opt-out', () => {
    it('Enable Push after an opt-out sends one push/enable', async () => {
      await launchWithSyncedPushState();
      await openNotification();
      await togglePushReceiving();
      await stub.waitForRequest(PUSH_DISABLE);
      await settlePushTraffic();
      const after = await stub.requestCount();

      await tapEnablePush();

      await expectSinglePushRequest(PUSH_ENABLE, after);
    });

    it('disablePush sends one push/disable and isPushEnabled is false at once', async () => {
      await launchWithSyncedPushState();
      await openNotification();
      const after = await stub.requestCount();

      await togglePushReceiving();

      await expectPushEnabled(false);
      await expectSinglePushRequest(PUSH_DISABLE, after);
    });

    it('after quick opt-in and opt-out calls the last push request matches the last call', async () => {
      await launchWithSyncedPushState();
      await openNotification();
      const after = await stub.requestCount();

      // Detox would otherwise wait for each call's request between the taps.
      await device.disableSynchronization();
      // Precondition: every tap lands, so the last call is disablePush().
      for (let call = 0; call < 5; call++) {
        await element(by.id(PUSH_SWITCH)).tap();
        // On iOS a tap during the switch animation is lost.
        await wait(SWITCH_ANIMATION_MS);
        await expect(element(by.id(PUSH_SWITCH))).toHaveToggleValue(call % 2 === 1);
      }
      await device.enableSynchronization();
      await wait(QUIET_WINDOW_MS * 2);

      const pushPaths = (await stub.requests())
        .slice(after)
        .map(request => request.path)
        .filter(path => path.includes(PUSH_ENABLE) || path.includes(PUSH_DISABLE));
      jestExpect(pushPaths.length).toBeGreaterThan(0);
      jestExpect(pushPaths[pushPaths.length - 1]).toContain(PUSH_DISABLE);
      await expectPushEnabled(false);
    });

    it('granting notifications to an opted-out user sends no push/enable', async () => {
      await installWithNotifications('notAsked');
      await openNotification();
      await optOutWithoutPermission();
      await wait(QUIET_WINDOW_MS);
      const after = await stub.requestCount();

      await grantNotifications();

      await stub.expectNoRequest(PUSH_ENABLE, {after});
      await expectPushEnabled(false);
    });

    it('an opt-out made before session/init completes stays when notifications are granted', async () => {
      await installWithNotifications('notAsked');
      await wait(QUIET_WINDOW_MS);
      await stub.respond(SESSION_INIT, {}, {delayMs: SESSION_INIT_RESPONSE_DELAY_MS});
      // Detox otherwise waits for the held response before the first tap.
      await launchAppWithStub({
        launchArgs: {detoxEnableSynchronization: 0},
      });
      const sessionInitSentAt = Date.now();
      await expectScreen('Home');
      await openNotification();
      await expectScreen('Notification');
      await optOutWithoutPermission();
      jestExpect(Date.now() - sessionInitSentAt).toBeLessThan(SESSION_INIT_RESPONSE_DELAY_MS);
      await wait(
        SESSION_INIT_RESPONSE_DELAY_MS + QUIET_WINDOW_MS - (Date.now() - sessionInitSentAt),
      );
      await device.enableSynchronization();
      const after = await stub.requestCount();

      await grantNotifications();

      await stub.expectNoRequest(PUSH_ENABLE, {after});
      await expectPushEnabled(false);
    });

    it('enablePush without permission sends push/enable once notifications are granted', async () => {
      await installWithNotifications('notAsked');
      await openNotification();
      await optOutWithoutPermission();
      await wait(QUIET_WINDOW_MS);
      const after = await stub.requestCount();

      await togglePushReceiving();
      await stub.expectNoRequest(PUSH_ENABLE, {after});
      await grantNotifications();

      await expectSinglePushRequest(PUSH_ENABLE, after);
    });
  });

  describe('failed push requests', () => {
    it('a push/disable rejected with 400 is not resent in the same launch but after a relaunch', async () => {
      await launchWithSyncedPushState();
      await stub.respond(PUSH_DISABLE, {}, {status: 400});
      await openNotification();
      await togglePushReceiving();
      await stub.waitForRequest(PUSH_DISABLE);
      await settlePushTraffic();

      await foregroundWithAppOpen();
      await foregroundWithAppOpen();
      await wait(QUIET_WINDOW_MS);
      jestExpect(await stub.count(PUSH_DISABLE)).toBe(1);

      await stub.respond(PUSH_DISABLE, {});
      await expectSinglePushRequest(PUSH_DISABLE, await relaunch());
    });

    it('a push/enable rejected with 403 is not resent in the same launch after the backend recovers', async () => {
      await stub.respond(PUSH_ENABLE, {}, {status: 403});
      await installWithNotifications('granted');
      await waitForPushEnableSynced();
      await stub.respond(PUSH_ENABLE, {});
      const after = await stub.requestCount();

      await foregroundWithAppOpen();

      await stub.expectNoRequest(PUSH_ENABLE, {after});
    });

    // [platform difference] Red on iOS: it treats the backend value as unknown after a failure and
    // sends push/disable; Android skips it, since a new API 33+ install assumes the backend disabled.
    it('after a push/enable rejected with 403, push/disable is skipped and push/enable is sent again [platform difference]', async () => {
      await stub.respond(PUSH_ENABLE, {}, {status: 403});
      await installWithNotifications('granted');
      await waitForPushEnableSynced();
      await openNotification();

      await togglePushReceiving();
      await stub.expectNoRequest(PUSH_DISABLE);
      await togglePushReceiving();

      await waitForRequestCount(PUSH_ENABLE, 2);
      await wait(QUIET_WINDOW_MS);
      jestExpect(await stub.count(PUSH_ENABLE)).toBe(2);
    });

    it('after a push/enable rejected with 403, repeated enablePush calls send nothing', async () => {
      await stub.respond(PUSH_ENABLE, {}, {status: 403});
      await installWithNotifications('granted');
      await waitForPushEnableSynced();
      await openNotification();
      const after = await stub.requestCount();

      for (let call = 0; call < 3; call++) {
        await tapEnablePush();
      }

      await expectNoPushRequest(after);
    });

    it('a push/disable failed with 408 is sent again on foreground', async () => {
      await expectTemporaryFailureSentAgainOnForeground(408);
    });

    it('a push/disable failed with 429 is sent again on foreground', async () => {
      await expectTemporaryFailureSentAgainOnForeground(429);
    });

    it('a push/disable failed with 500 is sent again on relaunch, then no more', async () => {
      await launchWithSyncedPushState();
      await stub.respond(PUSH_DISABLE, {}, {status: 500});
      await openNotification();
      await togglePushReceiving();
      await stub.waitForRequest(PUSH_DISABLE);
      await settlePushTraffic();

      await stub.respond(PUSH_DISABLE, {});
      await expectSinglePushRequest(PUSH_DISABLE, await relaunch());

      await expectNoPushRequest(await relaunch());
    });

    it('a foreground while push/disable is pending sends no duplicate', async () => {
      await launchWithSyncedPushState();
      await stub.respond(PUSH_DISABLE, {}, {delayMs: 8000});
      await openNotification();
      // Detox would otherwise wait for the held response before backgrounding the app.
      await device.disableSynchronization();
      await element(by.id(PUSH_SWITCH)).tap();
      await stub.waitForRequest(PUSH_DISABLE);

      // The app-open event may wait behind the held request, so it is not awaited here.
      for (let cycle = 0; cycle < 3; cycle++) {
        await backgroundAndForeground();
      }
      await wait(12000);

      jestExpect(await stub.count(PUSH_DISABLE)).toBe(1);
    });

    it('only the newest push request queued behind a failed one is sent on relaunch', async () => {
      await launchWithSyncedPushState();
      await stub.respond(PUSH_DISABLE, {}, {status: 500});
      await stub.respond(PUSH_ENABLE, {}, {status: 500});
      await openNotification();
      await togglePushReceiving();
      await stub.waitForRequest(PUSH_DISABLE);
      await settlePushTraffic();
      const afterEnable = await stub.requestCount();
      await togglePushReceiving();
      // Precondition: the 500 paused the queue, so push/enable waits in it.
      await stub.expectNoRequest(PUSH_ENABLE, {after: afterEnable});

      await stub.respond(PUSH_DISABLE, {});
      await stub.respond(PUSH_ENABLE, {});
      await expectSinglePushRequest(PUSH_ENABLE, await relaunch());
    });
  });
});
