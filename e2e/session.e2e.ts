import {expect as jestExpect} from '@jest/globals';
import {device} from 'detox';
import {launchAppWithStub} from './support/launchApp';
import * as stub from './support/stubClient';
import {wait, waitUntil} from './support/wait';

const SESSION_INIT = 'session/init';

// Region and operator depend on the SIM, so they are left out (same as android-demo).
const DEVICE_INFO_KEYS = ['mdl', 'osV', 'mnf', 'lang', 'appV'];

const SESSION_INIT_RESPONSE_DELAY_MS = 15000;
const RESPONSE_HANDLED_MS = 3000;

type RequestBody = {
  ids?: Record<string, string>;
  info?: Record<string, unknown>;
  cfgV?: number;
};

async function sessionInits(after = 0): Promise<RequestBody[]> {
  return (await stub.requests())
    .slice(after)
    .filter(request => request.path.includes(SESSION_INIT))
    .map(request => JSON.parse(request.body) as RequestBody);
}

async function waitForSessionInit(
  matches: (body: RequestBody) => boolean = () => true,
  after = 0,
): Promise<RequestBody> {
  const inits = await waitUntil(
    () => sessionInits(after),
    received => received.some(matches),
    'No matching session/init',
  );
  return inits.find(matches)!;
}

function expectFullDeviceInfo(body: RequestBody): void {
  const info = body.info ?? {};
  const missing = DEVICE_INFO_KEYS.filter(key => typeof info[key] !== 'string' || info[key] === '');
  jestExpect(missing).toEqual([]);
}

/** A session/init that was not confirmed must not commit the device info baseline. */
async function expectFullInfoResentAfterFailedInit(failure: {
  status?: number;
  delayMs?: number;
}): Promise<void> {
  await stub.respond(SESSION_INIT, {}, failure);
  // Detox otherwise waits for the held response before it lets the test kill the app.
  await launchAppWithStub({
    delete: true,
    launchArgs: {detoxEnableSynchronization: 0},
  });
  const failedInit = await waitForSessionInit();
  expectFullDeviceInfo(failedInit);
  const failedSid = failedInit.ids?.sid;
  jestExpect(failedSid).toBeTruthy();
  if (failure.status) {
    // Lets the app handle the error response, so this does not turn into a kill before the response.
    await wait(RESPONSE_HANDLED_MS);
  }

  await device.terminateApp();
  await stub.respond(SESSION_INIT, {});
  const after = await stub.requestCount();
  await launchAppWithStub();

  // The failed session's init may be re-sent too; it keeps its sid, so only the new one is checked.
  expectFullDeviceInfo(await waitForSessionInit(body => body.ids?.sid !== failedSid, after));
}

describe('Session init', () => {
  beforeEach(async () => {
    await stub.reset();
  });

  afterAll(async () => {
    // A clean install drops the stubbed config and device info baseline.
    await stub.reset();
    await launchAppWithStub({delete: true});
  });

  it('an unchanged relaunch sends empty device info under the same iid', async () => {
    await launchAppWithStub({delete: true});
    const firstInit = await waitForSessionInit();
    expectFullDeviceInfo(firstInit);
    jestExpect(firstInit.ids?.iid).toBeTruthy();
    await wait(3000);

    const after = await stub.requestCount();
    await launchAppWithStub();

    const secondInit = await waitForSessionInit(() => true, after);
    jestExpect(secondInit.info).toEqual({});
    jestExpect(secondInit.ids?.iid).toBe(firstInit.ids?.iid);
  });

  it('a session/init rejected with 400 is followed by full device info on the next launch', async () => {
    await expectFullInfoResentAfterFailedInit({status: 400});
  });

  it('a session/init failed with 500 is followed by full device info on the next launch', async () => {
    await expectFullInfoResentAfterFailedInit({status: 500});
  });

  it('an app killed before the session/init response sends full device info on the next launch', async () => {
    await expectFullInfoResentAfterFailedInit({delayMs: SESSION_INIT_RESPONSE_DELAY_MS});
  });

  it('session expiry and config version from the session/init response are applied', async () => {
    await stub.respond(SESSION_INIT, {cfg: {v: 3, sei: 5}});
    await launchAppWithStub({delete: true});
    const launchSid = (await waitForSessionInit()).ids?.sid;
    await wait(3000);

    const after = await stub.requestCount();
    await device.sendToHome();
    await wait(8000);
    await device.launchApp({newInstance: false});

    const newSessionInit = await waitForSessionInit(() => true, after);
    jestExpect(newSessionInit.ids?.sid).not.toBe(launchSid);
    jestExpect(newSessionInit.cfgV).toBe(3);
  });

  it('a received config version is sent from the next launch on', async () => {
    const configVersionAfterRelaunch = async (cfg?: object): Promise<number | undefined> => {
      await stub.respond(SESSION_INIT, cfg ? {cfg} : {});
      const after = await stub.requestCount();
      await launchAppWithStub();
      const sessionInit = await waitForSessionInit(() => true, after);
      await wait(3000);
      return sessionInit.cfgV;
    };
    await stub.respond(SESSION_INIT, {cfg: {v: 5}});
    await launchAppWithStub({delete: true});
    jestExpect((await waitForSessionInit()).cfgV).toBe(0);
    await wait(3000);

    jestExpect(await configVersionAfterRelaunch()).toBe(5);
    // The launch that receives a newer config still sends the cached version.
    jestExpect(await configVersionAfterRelaunch({v: 6})).toBe(5);
    jestExpect(await configVersionAfterRelaunch()).toBe(6);
  });

  it('every launch request carries the same installation ids', async () => {
    await launchAppWithStub({delete: true});
    // Lets the requests that follow session/init in the same launch arrive.
    await wait(5000);

    const requests = (await stub.requests())
      .filter(request => request.body !== '')
      .map(request => ({path: request.path, body: JSON.parse(request.body) as RequestBody}));
    jestExpect(requests.length).toBeGreaterThan(0);
    const withoutIds = requests
      .filter(({body}) => !body?.ids?.iid || !body?.ids?.did)
      .map(({path}) => path);
    jestExpect(withoutIds).toEqual([]);
    const iids = new Set(requests.map(({body}) => body?.ids?.iid));
    jestExpect([...iids]).toHaveLength(1);
  });
});
