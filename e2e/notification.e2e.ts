import {expect as jestExpect} from '@jest/globals';
import {by, device, element, expect, waitFor} from 'detox';
import {
  foregroundWithAppOpen,
  launchAppWithStub,
  STUB_ALTERNATE_BASE_URL,
} from './support/launchApp';
import {openMenu, tap, tapInScroll} from './support/navigation';
import {
  answerNotificationPrompt,
  installWithNotifications,
  PUSH_DISABLE,
  PUSH_ENABLE,
  QUIET_WINDOW_MS,
  waitForPushEnableSynced,
} from './support/notifications';
import * as stub from './support/stubClient';
import {wait} from './support/wait';

const PUSH_REGISTER = 'push/register';

const PUSH_SWITCH = 'notification.menu.pushReceivingStatus';

const isIos = () => device.getPlatform() === 'ios';

async function openNotification(): Promise<void> {
  await openMenu(['home.menu.notification']);
}

async function expectPermission(title: string): Promise<void> {
  await waitFor(element(by.text(title).withAncestor(by.id('notification.menu.permission'))))
    .toExist()
    .withTimeout(10000);
}

describe('Notification', () => {
  beforeEach(async () => {
    await stub.reset();
  });

  afterAll(async () => {
    // A test switches the base URL; a clean install leaves no changed environment behind.
    await launchAppWithStub({delete: true});
  });

  it('turning push receiving off and on sends push/disable and push/enable', async () => {
    await installWithNotifications('granted');
    await openNotification();
    await expectPermission('Granted');

    await expect(element(by.id(PUSH_SWITCH))).toHaveToggleValue(true);

    let after = await stub.requestCount();
    await tapInScroll(PUSH_SWITCH, 'notification.menu');
    await stub.waitForRequest(PUSH_DISABLE, {after});

    after = await stub.requestCount();
    await tapInScroll(PUSH_SWITCH, 'notification.menu');
    await stub.waitForRequest(PUSH_ENABLE, {after});
  });

  it('Register Push with Allow sends push/enable', async () => {
    await installWithNotifications('notAsked');
    await openNotification();
    await expectPermission('Not determined');

    const after = await stub.requestCount();
    await answerNotificationPrompt('allow', () => tap('notification.menu.registerPush'));

    await stub.waitForRequest(PUSH_ENABLE, {after});
    await expectPermission('Granted');
  });

  it("Register Push with Don't Allow does not send push/enable", async () => {
    await installWithNotifications('notAsked');
    await openNotification();
    await expectPermission('Not determined');

    const after = await stub.requestCount();
    await answerNotificationPrompt('deny', () => tap('notification.menu.registerPush'));

    await expectPermission('Denied');
    await stub.expectNoRequest(PUSH_ENABLE, {after});
  });

  // The iOS simulator never receives an APNs token.
  (isIos() ? it.skip : it)('the push token is registered', async () => {
    const after = await stub.requestCount();
    await installWithNotifications('granted');

    await stub.waitForRequest(PUSH_REGISTER, {after, bodyContains: '"token"', timeoutMs: 30000});
  });

  // [platform difference] Red on Android: it sends the push state again on an API key change, not on
  // a base URL change.
  it('a new base URL sends push/enable exactly once [platform difference]', async () => {
    await installWithNotifications('granted');
    await waitForPushEnableSynced();

    const after = await stub.requestCount();
    await launchAppWithStub({}, {baseUrl: STUB_ALTERNATE_BASE_URL});

    await stub.waitForRequest(PUSH_ENABLE, {after});
    await wait(QUIET_WINDOW_MS);
    jestExpect(await stub.count(PUSH_ENABLE, after)).toBe(1);
  });

  it('with nothing changed, a relaunch and a foreground send no push state', async () => {
    await installWithNotifications('granted');
    await waitForPushEnableSynced();

    const after = await stub.requestCount();
    await launchAppWithStub();
    await foregroundWithAppOpen();

    await stub.expectNoRequest(PUSH_ENABLE, {after});
    await stub.expectNoRequest(PUSH_DISABLE, {after, windowMs: 0});
  });
});
