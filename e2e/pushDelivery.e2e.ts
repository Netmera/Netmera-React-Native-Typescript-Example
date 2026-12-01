import {device} from 'detox';
import {installWithNotifications} from './support/notifications';
import {launchAppWithStub} from './support/launchApp';
import {
  type AppState,
  deliverCampaignPush,
  expectNoPushDelivery,
  expectPushDeliverySentOnce,
  moveApp,
} from './support/pushDelivery';
import * as stub from './support/stubClient';

const isIos = () => device.getPlatform() === 'ios';

/**
 * Push delivery event (n:prd) for a standard campaign push. The SDK sends it only when the push
 * asks for it (dr).
 *
 * iOS: `simctl push` neither starts the Notification Service Extension nor wakes the app, so only
 * the cases that need neither run here; the others need a device, which Detox does not drive.
 */
describe('Push delivery', () => {
  beforeAll(async () => {
    await installWithNotifications('granted');
  });

  beforeEach(async () => {
    await launchAppWithStub();
    await stub.reset();
  });

  async function deliverIn(
    state: AppState,
    options: {deliveryRequested: boolean | null; mutableContent?: boolean},
  ) {
    await moveApp(state);
    return deliverCampaignPush(options);
  }

  it('a push received in the foreground sends n:prd once', async () => {
    await expectPushDeliverySentOnce(
      await deliverIn('foreground', {
        deliveryRequested: true,
        mutableContent: true,
      }),
    );
  });

  (isIos() ? describe : describe.skip)('iOS', () => {
    it('a push without mutable-content received in the foreground sends n:prd once', async () => {
      await expectPushDeliverySentOnce(await deliverIn('foreground', {deliveryRequested: true}));
    });

    // Neither the extension nor the app runs for this push, so nothing can report it.
    it('a push without mutable-content or content-available received in the background sends no n:prd', async () => {
      await expectNoPushDelivery(await deliverIn('background', {deliveryRequested: true}));
    });

    it('a push without mutable-content or content-available received by a terminated app sends no n:prd', async () => {
      await expectNoPushDelivery(await deliverIn('notRunning', {deliveryRequested: true}));
    });
  });

  (isIos() ? describe.skip : describe)('Android', () => {
    it('a push received in the background sends n:prd once', async () => {
      await expectPushDeliverySentOnce(await deliverIn('background', {deliveryRequested: true}));
    });

    it('a push received while the app is not running sends n:prd once', async () => {
      await expectPushDeliverySentOnce(await deliverIn('notRunning', {deliveryRequested: true}));
    });

    it('a push that does not ask for delivery sends no n:prd in the foreground', async () => {
      await expectNoPushDelivery(await deliverIn('foreground', {deliveryRequested: false}));
    });

    it('a push that does not ask for delivery sends no n:prd in the background', async () => {
      await expectNoPushDelivery(await deliverIn('background', {deliveryRequested: false}));
    });

    it('a push that does not ask for delivery sends no n:prd while the app is not running', async () => {
      await expectNoPushDelivery(await deliverIn('notRunning', {deliveryRequested: false}));
    });

    it('a push without the delivery flag sends no n:prd in the foreground', async () => {
      await expectNoPushDelivery(await deliverIn('foreground', {deliveryRequested: null}));
    });
  });
});
