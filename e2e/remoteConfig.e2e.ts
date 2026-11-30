import {expect as jestExpect} from '@jest/globals';
import {by, device, element, waitFor} from 'detox';
import {launchAppWithStub} from './support/launchApp';
import {goBack, openMenu, tap, tapInScroll, typeText} from './support/navigation';
import {deliverSilentPushOnAndroid} from './support/push';
import * as stub from './support/stubClient';

const VARIABLES = 'remote-config/variables';
const IDENTIFY = 'user/update-identify';
const LAUNCH_VERSION = 1;
const LAUNCH_VALUE = 'Buy now';
const LAUNCH_CONFIG = {
  cta_label: LAUNCH_VALUE,
  limit: 42,
  big: 3000000000,
  ratio: 1.5,
  show_reviews: true,
  paywall: {title: 'Go premium'},
  tags: ['new', 'sale'],
  empty: null,
};
const LAUNCH_STATUS = 'Version 1 · 8 keys';
const LAUNCH_KEYS = 'big, cta_label, empty, limit, paywall, ratio, show_reviews, tags';
// No version: the SDK rejects the response as invalid.
const BROKEN_VARIABLES_BODY = {config: {cta_label: 'Broken value'}};
const UPDATE_WAITING = 'Update listener: waiting…';
const STALE_RETRY_INTERVAL_MS = 60000;
const TIMEOUT_MS = 15000;

const isAndroid = () => device.getPlatform() === 'android';
// iOS simulators do not hand content-available pushes to the app, and Detox has no real iOS device support.
const itWithSilentPush = (...args: Parameters<typeof it>) => (isAndroid() ? it : it.skip)(...args);

const uniqueUser = () => `remote-config-user-${Date.now()}`;

async function stubVariables(config: object, version: number, options = {}) {
  await stub.respond(VARIABLES, {config, version}, options);
}

async function stubSessionInit(remoteConfigVersion: number) {
  await stub.respond('session/init', {rcmv: remoteConfigVersion});
}

/** Fresh install, so the cache starts empty; session/init announces `rcmv`. */
async function launchFresh(rcmv = LAUNCH_VERSION, launchOptions = {}) {
  await stub.reset();
  await stubSessionInit(rcmv);
  await stubVariables(LAUNCH_CONFIG, LAUNCH_VERSION);
  await launchAppWithStub({delete: true}, launchOptions);
}

/** Waits for the launch fetch, then opens the Remote Config screen on the cached config. */
async function awaitLaunchConfigCached() {
  await stub.waitForRequest(VARIABLES);
  await openRemoteConfig();
  await waitForText('remoteConfig.status', LAUNCH_STATUS);
}

async function openRemoteConfig() {
  await openMenu(['home.menu.remoteConfig']);
}

async function textOf(id: string): Promise<string> {
  const attributes = (await element(by.id(id)).getAttributes()) as {
    text?: string;
  };
  return attributes.text ?? '';
}

async function waitForText(
  id: string,
  expected: string | ((text: string) => boolean),
  timeoutMs = TIMEOUT_MS,
): Promise<string> {
  const matches = typeof expected === 'string' ? (text: string) => text === expected : expected;
  const deadline = Date.now() + timeoutMs;
  let text = '';
  while (Date.now() < deadline) {
    text = await textOf(id);
    if (matches(text)) {
      return text;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`${id} did not reach the expected text (${expected}), got: ${text}`);
}

const waitForConfigText = (contains: string, timeoutMs = TIMEOUT_MS) =>
  waitForText('remoteConfig.configText', text => text.includes(contains), timeoutMs);

const waitForUpdateFired = (version: number, timeoutMs = TIMEOUT_MS) =>
  waitForText(
    'remoteConfig.updateLog',
    text => text.startsWith(`Update listener fired → v${version} `),
    timeoutMs,
  );

async function expectNoUpdate() {
  jestExpect(await textOf('remoteConfig.updateLog')).toBe(UPDATE_WAITING);
}

/** Taps Get Config and waits for the toast of this read, so the screen shows its result. */
async function getConfig(version: number | null) {
  await tap('remoteConfig.getConfig');
  await expectToast(
    version === null ? 'getRemoteConfig() resolved null' : `Cached config v${version}`,
  );
}

/** Taps Force Fetch; callers wait for the result it shows. */
async function forceFetch() {
  await tap('remoteConfig.fetch');
}

// A hidden toast stays mounted off-screen with its last text, so visibility is what counts.
async function expectToast(text: string) {
  await waitFor(element(by.text(text)))
    .toBeVisible()
    .withTimeout(TIMEOUT_MS);
}

// Toasts sit over the Get Config and Force Fetch buttons.
async function waitForToastToHide(text: string) {
  await waitFor(element(by.text(text)))
    .not.toBeVisible()
    .withTimeout(TIMEOUT_MS);
}

async function expectRead(key: string, typeId: string, expected: string) {
  await tap('remoteConfig.typeButton');
  await tap(`remoteConfig.typeMenu.${typeId}`);
  await typeText('remoteConfig.keyField', key);
  await tapInScroll('remoteConfig.getValue', 'remoteConfig.screen');
  await waitForText('remoteConfig.valueResult', expected);
}

async function expectValue(key: string, typeId: string, getter: string, value: string) {
  await expectRead(key, typeId, `${getter} · ${key}\n${value}`);
}

async function expectNullValue(key: string, typeId: string, getter: string) {
  await expectRead(
    key,
    typeId,
    `“${key}” exists, but ${getter} returned null (other type or null)`,
  );
}

/**
 * Detox waits for the app's network to go idle on iOS, so a held variables response would stall
 * every step until it lands; this keeps it out of that tracking.
 */
async function withVariablesUntracked(body: () => Promise<void>) {
  await device.setURLBlacklist([`.*${VARIABLES}.*`]);
  try {
    await body();
  } finally {
    await device.setURLBlacklist([]);
  }
}

async function identifyUser(userId: string) {
  await openMenu(['home.menu.user', 'user.menu.identify']);
  await typeText('userIdentify.userId', userId);
  await tapInScroll('userIdentify.submit', 'userIdentify.scroll');
}

/** pt 6 = silent, snt 3 = remote config; `sdt` carries the announced version. */
async function deliverRemoteConfigPush(version: number | null) {
  await deliverSilentPushOnAndroid({
    pt: 6,
    snt: 3,
    pid: `remote-config-${Date.now()}`,
    ...(version === null ? {} : {sdt: JSON.stringify({rcmv: version})}),
  });
}

describe('Remote Config', () => {
  afterAll(async () => {
    // Leaves a clean install (data transfer on, SDK alive, default user) for the next suites.
    await stub.reset();
    await launchAppWithStub({delete: true});
  });

  describe('getRemoteConfig / fetchRemoteConfig', () => {
    it('the launch fetches the announced config and getRemoteConfig serves it from the cache', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      const after = await stub.requestCount();

      await getConfig(LAUNCH_VERSION);

      await waitForText('remoteConfig.status', LAUNCH_STATUS);
      await waitForConfigText(LAUNCH_VALUE);
      await stub.expectNoRequest(VARIABLES, {after});
    });

    it('an app without variables (rcmv 0) fetches nothing', async () => {
      await launchFresh(0);

      await stub.expectNoRequest(VARIABLES);
      await openRemoteConfig();
      await waitForText('remoteConfig.status', 'No cached config');
    });

    it('Force Fetch reports to its own promise, not to the update listener', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await stubVariables({cta_label: 'Fetched value'}, LAUNCH_VERSION + 1);
      const after = await stub.requestCount();

      await forceFetch();

      await waitForText('remoteConfig.status', 'Version 2 · 1 key');
      await waitForConfigText('Fetched value');
      await waitForToastToHide(`Fetched config v${LAUNCH_VERSION + 1}`);
      await getConfig(LAUNCH_VERSION + 1);
      await waitForConfigText('Fetched value');
      // Also the window in which a wrongly emitted update would show up.
      await stub.expectNoRequest(VARIABLES, {
        after: await stub.requestCount(),
      });
      jestExpect(await stub.count(VARIABLES, after)).toBe(1);
      await expectNoUpdate();
    });

    it('a failed Force Fetch keeps the cached config', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await stub.respond(VARIABLES, BROKEN_VARIABLES_BODY);

      await forceFetch();

      await expectToast('Fetch failed (invalidResponse)');
      await waitForToastToHide('Fetch failed (invalidResponse)');
      await getConfig(LAUNCH_VERSION);
      await waitForText('remoteConfig.status', LAUNCH_STATUS);
      await waitForConfigText(LAUNCH_VALUE);
    });

    // Nineteen reads through the type menu take longer than the default timeout on iOS.
    it('typed getters return only their own type', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();

      await expectValue('cta_label', 'string', 'getString', LAUNCH_VALUE);
      await expectValue('limit', 'integer', 'getInteger', '42');
      await expectValue('limit', 'number', 'getNumber', '42');
      await expectValue('big', 'integer', 'getInteger', '3000000000');
      await expectValue('ratio', 'number', 'getNumber', '1.5');
      await expectValue('show_reviews', 'boolean', 'getBoolean', 'true');
      await expectValue('paywall', 'object', 'getObject', '{"title":"Go premium"}');
      await expectValue('tags', 'array', 'getArray', '["new","sale"]');
      await expectValue('limit', 'any', 'getValue', '42 (Integer)');
      await expectValue('ratio', 'any', 'getValue', '1.5 (Number)');

      await expectNullValue('ratio', 'integer', 'getInteger');
      await expectNullValue('limit', 'string', 'getString');
      await expectNullValue('limit', 'boolean', 'getBoolean');
      await expectNullValue('show_reviews', 'integer', 'getInteger');
      await expectNullValue('cta_label', 'object', 'getObject');
      await expectNullValue('paywall', 'array', 'getArray');
      await expectNullValue('empty', 'string', 'getString');
      await expectNullValue('empty', 'any', 'getValue');
      await expectRead(
        'missing',
        'string',
        `No “missing” key in the config\n\nAvailable keys: [${LAUNCH_KEYS}]`,
      );
    }, 240000);
  });

  describe('SDK-initiated refresh', () => {
    it('a new session announcing a newer version refetches the config', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await stubSessionInit(LAUNCH_VERSION + 1);
      await stubVariables({cta_label: 'New session value'}, LAUNCH_VERSION + 1);
      const after = await stub.requestCount();

      await launchAppWithStub();

      await stub.waitForRequest(VARIABLES, {after});
      await openRemoteConfig();
      await waitForConfigText('New session value');
    });

    // A relaunch and six reads through the type menu take longer than the default timeout.
    it('a relaunch announcing the cached version serves the disk cache without a fetch', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      const after = await stub.requestCount();

      await launchAppWithStub();

      await stub.expectNoRequest(VARIABLES, {after});
      await openRemoteConfig();
      await waitForText('remoteConfig.status', LAUNCH_STATUS);
      await expectValue('big', 'integer', 'getInteger', '3000000000');
      await expectValue('ratio', 'number', 'getNumber', '1.5');
      await expectValue('show_reviews', 'boolean', 'getBoolean', 'true');
      await expectValue('paywall', 'object', 'getObject', '{"title":"Go premium"}');
      await expectValue('tags', 'array', 'getArray', '["new","sale"]');
      await expectNullValue('empty', 'any', 'getValue');
    }, 240000);

    itWithSilentPush(
      'a push announcing a newer version refetches and fires the update listener',
      async () => {
        await launchFresh();
        await awaitLaunchConfigCached();
        await stubVariables({cta_label: 'After push'}, LAUNCH_VERSION + 1);
        const after = await stub.requestCount();

        await deliverRemoteConfigPush(LAUNCH_VERSION + 1);

        await stub.waitForRequest(VARIABLES, {after});
        await waitForUpdateFired(LAUNCH_VERSION + 1);
        await waitForConfigText('After push');
      },
    );

    itWithSilentPush('a push announcing the cached version fetches nothing', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      const after = await stub.requestCount();

      await deliverRemoteConfigPush(LAUNCH_VERSION);

      await stub.expectNoRequest(VARIABLES, {after});
      // Control: the same path does fetch for a newer version, so the push did arrive.
      await deliverRemoteConfigPush(LAUNCH_VERSION + 1);
      await stub.waitForRequest(VARIABLES, {after});
    });

    itWithSilentPush('a remote config push without a version refetches', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await stubVariables({cta_label: 'Unversioned push'}, LAUNCH_VERSION + 1);
      const after = await stub.requestCount();

      await deliverRemoteConfigPush(null);

      await stub.waitForRequest(VARIABLES, {after});
      await waitForConfigText('Unversioned push');
    });

    itWithSilentPush(
      'a refetch returning the cached version does not fire the update listener',
      async () => {
        await launchFresh();
        await awaitLaunchConfigCached();
        const after = await stub.requestCount();

        await deliverRemoteConfigPush(LAUNCH_VERSION + 1);

        await stub.waitForRequest(VARIABLES, {after});
        await stub.expectNoRequest(VARIABLES, {
          after: await stub.requestCount(),
        });
        await getConfig(LAUNCH_VERSION);
        await waitForText('remoteConfig.status', LAUNCH_STATUS);
        await expectNoUpdate();
      },
    );

    itWithSilentPush(
      'after a failed announced refetch a read retries only after the retry interval',
      async () => {
        await launchFresh();
        await awaitLaunchConfigCached();
        await stub.respond(VARIABLES, BROKEN_VARIABLES_BODY);
        let after = await stub.requestCount();
        await deliverRemoteConfigPush(LAUNCH_VERSION + 1);
        await stub.waitForRequest(VARIABLES, {after});
        after = await stub.requestCount();

        await getConfig(LAUNCH_VERSION);

        await waitForConfigText(LAUNCH_VALUE);
        await stub.expectNoRequest(VARIABLES, {after});

        await stubVariables({cta_label: 'Retried value'}, LAUNCH_VERSION + 1);
        await new Promise(resolve => setTimeout(resolve, STALE_RETRY_INTERVAL_MS));
        after = await stub.requestCount();
        // The update toast may replace this read's toast at once, so the fetch is what is awaited.
        await tap('remoteConfig.getConfig');

        await stub.waitForRequest(VARIABLES, {after});
        await waitForUpdateFired(LAUNCH_VERSION + 1);
        await waitForConfigText('Retried value');
      },
      180000,
    );

    itWithSilentPush('pushes arriving during a refresh share its single request', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      // Long enough for the second push to be handled while the first refresh awaits its response.
      await stubVariables({cta_label: 'Deduplicated'}, LAUNCH_VERSION + 1, {
        delayMs: 20000,
      });
      const after = await stub.requestCount();

      await deliverRemoteConfigPush(LAUNCH_VERSION + 1);
      await stub.waitForRequest(VARIABLES, {after});
      const afterFirst = await stub.requestCount();
      // Unversioned, so the push fetches again if it is handled after the refresh instead of sharing it.
      // Its arrival itself cannot be observed: the hook call returns before the SDK handles it.
      await deliverRemoteConfigPush(null);
      await expectNoUpdate();

      await waitForUpdateFired(LAUNCH_VERSION + 1, 30000);
      await waitForConfigText('Deduplicated');
      await stub.expectNoRequest(VARIABLES, {after: afterFirst});
    });
  });

  describe('user change', () => {
    it('a new identified user drops the cache and refetches the same version', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      const userId = uniqueUser();
      await stubVariables({cta_label: 'Identified value'}, LAUNCH_VERSION, {
        delayMs: 15000,
      });
      await stub.respond(IDENTIFY, {uid: userId});
      await goBack();
      const after = await stub.requestCount();

      await withVariablesUntracked(async () => {
        await identifyUser(userId);

        // The refetch is held, so the dropped cache can be seen before it lands.
        await stub.waitForRequest(VARIABLES, {after});
        await goBack();
        await goBack();
        await openRemoteConfig();
        await waitForText('remoteConfig.status', 'No cached config');
        await waitForUpdateFired(LAUNCH_VERSION, 25000);
        await waitForConfigText('Identified value');
        await waitForText('remoteConfig.status', 'Version 1 · 1 key');
      });
    });

    it('identifying the same user again fetches nothing', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      const userId = uniqueUser();
      await stub.respond(IDENTIFY, {uid: userId});
      await goBack();
      let after = await stub.requestCount();
      await identifyUser(userId);
      await stub.waitForRequest(VARIABLES, {after});
      await stub.expectNoRequest(VARIABLES, {
        after: await stub.requestCount(),
      });
      after = await stub.requestCount();

      await tapInScroll('userIdentify.submit', 'userIdentify.scroll');

      await stub.waitForRequest(IDENTIFY, {after});
      await stub.expectNoRequest(VARIABLES, {after});
    });

    it('an identify response without uid keeps the config', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await goBack();
      const after = await stub.requestCount();

      await identifyUser(uniqueUser());

      await stub.waitForRequest(IDENTIFY, {after});
      await stub.expectNoRequest(VARIABLES, {after});
      await goBack();
      await goBack();
      await openRemoteConfig();
      await waitForText('remoteConfig.status', LAUNCH_STATUS);
      await waitForConfigText(LAUNCH_VALUE);
    });
  });

  it('new Netmera params (base URL) drop the cache and fetch the same version again', async () => {
    await launchFresh();
    await awaitLaunchConfigCached();
    await stubVariables({cta_label: 'Other app value'}, LAUNCH_VERSION);
    const after = await stub.requestCount();

    // Same stub server under another host name, so the SDK sees a new base URL.
    await launchAppWithStub({}, {baseUrl: 'http://localhost:8089'});

    const sessionInit = await stub.waitForRequest('session/init', {after});
    jestExpect(sessionInit.headers.host).toBe('localhost:8089');
    await stub.waitForRequest(VARIABLES, {after});
    await openRemoteConfig();
    await waitForConfigText('Other app value');
    await waitForText('remoteConfig.status', 'Version 1 · 1 key');
  });

  describe('guards', () => {
    it('after Kill Netmera a fetch fails without a request and the cache is unavailable', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await goBack();
      await openMenu(['home.menu.core', 'core.menu.kill']);
      await goBack();
      await openRemoteConfig();
      const after = await stub.requestCount();

      await forceFetch();
      await expectToast('Fetch failed (notOperating)');
      await waitForToastToHide('Fetch failed (notOperating)');
      await getConfig(null);

      await waitForText('remoteConfig.status', 'No cached config');
      await stub.expectNoRequest(VARIABLES, {after});
      if (isAndroid()) {
        // A killed SDK ignores pushes, so there is no arrival to wait for: a longer window instead.
        await deliverRemoteConfigPush(LAUNCH_VERSION + 1);
        await stub.expectNoRequest(VARIABLES, {after, windowMs: 10000});
      }
    });

    // Both SDKs send remote config requests while data transfer is stopped.
    it('with data transfer disabled Force Fetch still fetches the config', async () => {
      await launchFresh();
      await awaitLaunchConfigCached();
      await goBack();
      await openMenu(['home.menu.core', 'core.menu.disableData']);
      await goBack();
      await openRemoteConfig();
      await stubVariables({cta_label: 'Data off value'}, LAUNCH_VERSION + 1);
      const after = await stub.requestCount();

      await forceFetch();

      await stub.waitForRequest(VARIABLES, {after});
      await waitForConfigText('Data off value');
    });
  });
});
