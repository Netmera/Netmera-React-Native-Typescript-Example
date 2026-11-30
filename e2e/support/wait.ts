export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function waitUntil<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  failure: string,
  timeoutMs = 20000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!done(value)) {
    if (Date.now() > deadline) {
      throw new Error(`${failure}. Last value: ${JSON.stringify(value)}`);
    }
    await wait(250);
    value = await read();
  }
  return value;
}
