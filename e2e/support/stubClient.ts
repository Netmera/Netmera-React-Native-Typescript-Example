import {PUSHED_HOST_PORT, STUB_PORT, type RecordedRequest} from './stubServer';

export type StubClient = ReturnType<typeof createStubClient>;

function createStubClient(port: number) {
  const baseUrl = `http://127.0.0.1:${port}`;

  async function requests(): Promise<RecordedRequest[]> {
    const response = await fetch(`${baseUrl}/__stub/requests`);
    return response.json();
  }

  async function reset(): Promise<void> {
    await fetch(`${baseUrl}/__stub/reset`, {method: 'POST'});
  }

  async function respond(
    pathContains: string,
    body: unknown,
    {status = 200, delayMs = 0} = {},
  ): Promise<void> {
    const response = await fetch(`${baseUrl}/__stub/responses`, {
      method: 'POST',
      body: JSON.stringify({pathContains, status, delayMs, body}),
    });
    if (!response.ok) {
      throw new Error(`Stub rejected the response for "${pathContains}"`);
    }
  }

  async function waitForRequest(
    pathContains: string,
    {after = 0, bodyContains = '', timeoutMs = 20000} = {},
  ): Promise<RecordedRequest> {
    const deadline = Date.now() + timeoutMs;
    let received: RecordedRequest[] = [];
    while (Date.now() < deadline) {
      received = await requests();
      const match = received
        .slice(after)
        .find(
          request =>
            request.path.includes(pathContains) && request.body.includes(bodyContains),
        );
      if (match) {
        return match;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    const paths = received.map(request => `${request.method} ${request.path}`);
    throw new Error(`No request to "${pathContains}" on :${port}. Received: ${paths.join(', ')}`);
  }

  async function requestCount(): Promise<number> {
    return (await requests()).length;
  }

  async function count(pathContains: string, after = 0): Promise<number> {
    return (await requests()).slice(after).filter(request => request.path.includes(pathContains))
      .length;
  }

  async function expectNoRequest(
    pathContains: string,
    {after = 0, bodyContains = '', windowMs = 5000} = {},
  ): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, windowMs));
    const received = (await requests())
      .slice(after)
      .filter(
        request => request.path.includes(pathContains) && request.body.includes(bodyContains),
      );
    if (received.length > 0) {
      const body = bodyContains ? ` with "${bodyContains}"` : '';
      throw new Error(
        `Unexpected request to "${pathContains}"${body} on :${port} (${received.length} received)`,
      );
    }
  }

  return {requests, reset, respond, waitForRequest, requestCount, count, expectNoRequest};
}

export const {requests, reset, respond, waitForRequest, requestCount, count, expectNoRequest} =
  createStubClient(STUB_PORT);

// Its server runs only while the base URL suite needs it.
export const pushedHost = createStubClient(PUSHED_HOST_PORT);
