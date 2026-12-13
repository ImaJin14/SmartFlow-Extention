/**
 * Incremental parser for server-sent events. Feed it text as it arrives; it returns
 * the `data:` payload of each complete event and keeps any unfinished tail for next time.
 */
export function createSseParser(): (chunk: string) => string[] {
  let buffer = '';
  return (chunk) => {
    buffer += chunk;
    // A line ending can be split across two network chunks, so a trailing \r waits for its \n.
    const held = buffer.endsWith('\r') ? '\r' : '';
    buffer = buffer.slice(0, buffer.length - held.length).replace(/\r\n/g, '\n') + held;
    const events: string[] = [];
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (data) events.push(data);
    }
    return events;
  };
}

/** Reads a streaming HTTP response and yields each event's data payload. */
export async function* readSse(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const parse = createSseParser();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      yield* parse(value);
    }
    yield* parse('\n\n');
  } finally {
    reader.releaseLock();
  }
}
