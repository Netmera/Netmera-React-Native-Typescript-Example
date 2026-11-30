import {expect as jestExpect} from '@jest/globals';
import type {Server} from 'http';
import {device} from 'detox';
import {sendLoginEvent, LOGIN_EVENT_CODE} from './support/events';
import {adb, launchAppWithStub, STUB_ALTERNATE_BASE_URL} from './support/launchApp';
import {goBack, openMenu, tapInScroll} from './support/navigation';
import * as stub from './support/stubClient';
import {pushedHost, type StubClient} from './support/stubClient';
import {PUSHED_HOST_PORT, startStubServer} from './support/stubServer';
import {wait, waitUntil} from './support/wait';

const SESSION_INIT = 'session/init';
const EVENT_FIRE = 'event/fire';
const ANY_REQUEST = '/';

const PUSHED_HOST_URL = `http://127.0.0.1:${PUSHED_HOST_PORT}`;

const SETTLE_MS = 5000;
const FALLBACK_TIMEOUT_MS = 120000;

const IGNORED_LOG =
  'Base url from config ignored, host 127.0.0.1. Reason :: carries credentials, a query or a fragment';

type LogEvent = {code: string; ea?: string; eb?: string};

let pushedHostServer: Server | undefined;

async function startPushedHost(): Promise<void> {
  pushedHostServer = await startStubServer(PUSHED_HOST_PORT);
}

// Through adb reverse a closed host port resets the connection instead of refusing it.
async function makePushedHostUnreachable(): Promise<void> {
  await stopPushedHost();
  if (device.getPlatform() === 'android') {
    adb(['reverse', '--remove', `tcp:${PUSHED_HOST_PORT}`]);
  }
}

function reversePushedHostPortOnAndroid(): void {
  if (device.getPlatform() === 'android') {
    adb(['reverse', `tcp:${PUSHED_HOST_PORT}`, `tcp:${PUSHED_HOST_PORT}`]);
  }
}

async function makePushedHostReachable(): Promise<void> {
  reversePushedHostPortOnAndroid();
  await startPushedHost();
}

async function stopPushedHost(): Promise<void> {
  const server = pushedHostServer;
  pushedHostServer = undefined;
  if (!server) {
    return;
  }
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

async function launchPushingUrl(url: string): Promise<void> {
  await stub.respond(SESSION_INIT, {cfg: {v: 2, url}});
  await launchAppWithStub({delete: true});
  await wait(SETTLE_MS);
}

async function relaunchOnPushedHost(): Promise<number> {
  const after = await pushedHost.requestCount();
  await launchAppWithStub({}, {server: pushedHost});
  return after;
}

async function expectLoginEventOn(server: StubClient, after: number): Promise<void> {
  await server.waitForRequest(EVENT_FIRE, {
    after,
    bodyContains: `"${LOGIN_EVENT_CODE}"`,
  });
}

async function baseUrlLogMessages(after = 0): Promise<string[]> {
  return (await stub.requests())
    .slice(after)
    .filter(request => request.path.includes(EVENT_FIRE))
    .flatMap(request => JSON.parse(request.body).events as LogEvent[])
    .filter(event => event.code === 'n:log' && event.ea === 'baseUrl')
    .map(event => event.eb ?? '');
}

async function waitForBaseUrlLog(after = 0): Promise<string[]> {
  return waitUntil(
    () => baseUrlLogMessages(after),
    messages => messages.length > 0,
    'No baseUrl log event reached the app host',
  );
}

describe('Server base URL', () => {
  beforeEach(async () => {
    await startPushedHost();
    await stub.reset();
  });

  afterEach(async () => {
    await stopPushedHost();
    reversePushedHostPortOnAndroid();
  });

  afterAll(async () => {
    // A clean install drops the stored server URL.
    await stub.reset();
    await launchAppWithStub({delete: true});
  });

  it('a pushed URL is used by later requests and by the next launch', async () => {
    await launchPushingUrl(PUSHED_HOST_URL);
    const afterConfig = await stub.requestCount();
    await sendLoginEvent();
    await expectLoginEventOn(pushedHost, 0);
    await stub.expectNoRequest(EVENT_FIRE, {
      after: afterConfig,
      bodyContains: `"${LOGIN_EVENT_CODE}"`,
      windowMs: 0,
    });

    const appHostAfter = await stub.requestCount();
    const after = await relaunchOnPushedHost();

    jestExpect((await pushedHost.requests())[after].path).toContain(SESSION_INIT);
    await stub.expectNoRequest(ANY_REQUEST, {after: appHostAfter});
  });

  it('a later config without a valid URL keeps the pushed host', async () => {
    await launchPushingUrl(PUSHED_HOST_URL);
    const appHostAfter = await stub.requestCount();

    for (const [version, url] of [
      [3, undefined],
      [4, ''],
      [5, 'not a url'],
    ] as const) {
      await pushedHost.respond(SESSION_INIT, {
        cfg: {v: version, ...(url === undefined ? {} : {url})},
      });
      await relaunchOnPushedHost();
      await wait(SETTLE_MS);

      await pushedHost.respond(SESSION_INIT, {});
      const after = await relaunchOnPushedHost();
      const sessionInit = await pushedHost.waitForRequest(SESSION_INIT, {after});
      jestExpect({version, cfgV: JSON.parse(sessionInit.body).cfgV}).toEqual({
        version,
        cfgV: version,
      });
    }
    await stub.expectNoRequest(ANY_REQUEST, {
      after: appHostAfter,
      windowMs: 0,
    });
  }, 240000);

  it.each([
    ['credentials', `http://user:pass@127.0.0.1:${PUSHED_HOST_PORT}`],
    ['a query', `${PUSHED_HOST_URL}?x=1`],
    ['a fragment', `${PUSHED_HOST_URL}#fragment`],
  ])('a pushed URL with %s is ignored and reported', async (_, url) => {
    await launchPushingUrl(url);
    await waitForBaseUrlLog();
    await wait(SETTLE_MS);
    jestExpect(await baseUrlLogMessages()).toEqual([IGNORED_LOG]);

    const after = await stub.requestCount();
    await sendLoginEvent();

    await expectLoginEventOn(stub, after);
    await pushedHost.expectNoRequest(ANY_REQUEST, {windowMs: 0});
  });

  // [platform difference] Red on Android: within FALLBACK_TIMEOUT_MS of the pushed host going down,
  // requests do not move to the app URL; iOS moves to it and tries the pushed host again next launch.
  it('an unreachable pushed host falls back to the app URL and is tried again next launch [platform difference]', async () => {
    await launchPushingUrl(PUSHED_HOST_URL);
    await makePushedHostUnreachable();
    const after = await stub.requestCount();

    await sendLoginEvent();
    const deadline = Date.now() + FALLBACK_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const loginReachedAppHost = (await stub.requests())
        .slice(after)
        .some(
          request => request.path.includes(EVENT_FIRE) && request.body.includes(LOGIN_EVENT_CODE),
        );
      if (loginReachedAppHost) {
        break;
      }
      await tapInScroll('general.menu.login', 'general.menu');
      await wait(SETTLE_MS);
    }
    await expectLoginEventOn(stub, after);
    const messages = await waitForBaseUrlLog(after);
    jestExpect(messages.some(message => message.includes('unreachable'))).toBe(true);

    await makePushedHostReachable();
    await relaunchOnPushedHost();
  }, 300000);

  it('a changed app URL wins over the stored server URL, which returns with the original app URL', async () => {
    await launchPushingUrl(PUSHED_HOST_URL);
    await sendLoginEvent();
    await expectLoginEventOn(pushedHost, 0);
    // The app's backend under its new URL has no URL to push.
    await stub.respond(SESSION_INIT, {});
    const pushedHostAfter = await pushedHost.requestCount();

    await launchAppWithStub({}, {baseUrl: STUB_ALTERNATE_BASE_URL});
    await wait(SETTLE_MS);
    const after = await stub.requestCount();
    await sendLoginEvent();

    await expectLoginEventOn(stub, after);
    await pushedHost.expectNoRequest(ANY_REQUEST, {
      after: pushedHostAfter,
      windowMs: 0,
    });

    const appHostAfter = await stub.requestCount();
    await relaunchOnPushedHost();
    await stub.expectNoRequest(ANY_REQUEST, {after: appHostAfter});
  });

  it('after kill and a relaunch the server URL is still used', async () => {
    await launchPushingUrl(PUSHED_HOST_URL);
    await openMenu(['home.menu.core', 'core.menu.kill']);
    await goBack();
    const pushedHostAfter = await pushedHost.requestCount();
    await sendLoginEvent();
    // Precondition: nothing is sent after kill().
    await pushedHost.expectNoRequest(EVENT_FIRE, {after: pushedHostAfter});

    const appHostAfter = await stub.requestCount();
    await relaunchOnPushedHost();

    await stub.expectNoRequest(ANY_REQUEST, {after: appHostAfter});
  });
});
