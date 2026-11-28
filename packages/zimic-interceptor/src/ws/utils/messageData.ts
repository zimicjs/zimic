import { assertTypeOf } from '@zimic/utils/validation';
import { WebSocketMessageData, WebSocketMessageSchema } from '@zimic/ws';

import { convertArrayBufferToBase64, convertBase64ToArrayBuffer } from '@/utils/data';
import { WebSocketInterceptorMessageData } from '@/ws/interceptor/types/messages';

import {
  SerializedWebSocketBinaryMessageData,
  SerializedWebSocketMessageData,
} from '../interceptorWorker/types/messages';

export function isWebSocketBinaryMessageData(data: unknown): data is Blob | BufferSource {
  return data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data);
}

export function normalizeBufferSource(bufferSource: BufferSource): ArrayBuffer {
  if (bufferSource instanceof ArrayBuffer) {
    return bufferSource;
  }

  const bytes = new Uint8Array(bufferSource.buffer, bufferSource.byteOffset, bufferSource.byteLength);
  const normalizedBytes = new Uint8Array(bytes.byteLength);
  normalizedBytes.set(bytes);

  return normalizedBytes.buffer;
}

// Unlike HTTP bodies without a content type, which are parsed as any JSON value, only objects and arrays are parsed.
// WebSocket frames have no content type to declare JSON, and string schema members are sent as raw text, so text such
// as `'42'`, `'true'`, `'null'`, or `'"message"'` stays a string.
function tryParseJSONMessageData(data: string): unknown {
  const firstCharacter = data.trimStart()[0];

  if (firstCharacter !== '{' && firstCharacter !== '[') {
    return data;
  }

  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

export function normalizeWebSocketBinaryMessageData(data: Blob | BufferSource): ArrayBuffer | Blob {
  if (data instanceof Blob) {
    return data;
  }
  return normalizeBufferSource(data);
}

// A real socket delivers binary frames as its current `binaryType`, whatever binary type the server sent.
export function convertWebSocketMessageDataToBinaryType(
  data: string | Blob | BufferSource,
  binaryType: 'arraybuffer',
): Promise<string | ArrayBuffer>;
export function convertWebSocketMessageDataToBinaryType(
  data: string | Blob | BufferSource,
  binaryType: BinaryType,
): Promise<string | Blob | ArrayBuffer>;
export async function convertWebSocketMessageDataToBinaryType(
  data: string | Blob | BufferSource,
  binaryType: BinaryType,
): Promise<string | Blob | ArrayBuffer> {
  if (!isWebSocketBinaryMessageData(data)) {
    return data;
  }

  if (binaryType === 'blob') {
    return data instanceof Blob ? data : new Blob([data]);
  }

  return data instanceof Blob ? data.arrayBuffer() : normalizeBufferSource(data);
}

export async function normalizeWebSocketMessageData<Message extends WebSocketMessageSchema>(
  data: Message | WebSocketMessageData<Message>,
): Promise<WebSocketInterceptorMessageData<Message>> {
  if (typeof data === 'string') {
    const normalizedStringData = tryParseJSONMessageData(data);
    return normalizedStringData as WebSocketInterceptorMessageData<Message>;
  }

  // WebSocket binary frames carry only raw bytes, so a real server never receives a `Blob` or a typed array view.
  if (data instanceof Blob) {
    return (await data.arrayBuffer()) as WebSocketInterceptorMessageData<Message>;
  }

  if (isWebSocketBinaryMessageData(data)) {
    return normalizeBufferSource(data as BufferSource) as WebSocketInterceptorMessageData<Message>;
  }

  return data as WebSocketInterceptorMessageData<Message>;
}

export function serializeWebSocketMessageDataForSocket<Message extends WebSocketMessageSchema>(
  data: Message | WebSocketMessageData<Message> | undefined,
): WebSocketMessageData<Message> {
  if (isWebSocketBinaryMessageData(data) || typeof data === 'string') {
    return data as WebSocketMessageData<Message>;
  }

  const serializedData = JSON.stringify(data);
  assertTypeOf('serialized WebSocket message data', serializedData, 'string');
  return serializedData as unknown as WebSocketMessageData<Message>;
}

export async function serializeWebSocketMessageDataForTransport(
  data: WebSocketMessageData<WebSocketMessageSchema>,
): Promise<SerializedWebSocketMessageData> {
  if (isWebSocketBinaryMessageData(data)) {
    const normalizedData = normalizeWebSocketBinaryMessageData(data);
    const arrayBuffer = normalizedData instanceof Blob ? await normalizedData.arrayBuffer() : normalizedData;

    return {
      type: 'binary',
      data: convertArrayBufferToBase64(arrayBuffer),
    };
  }

  assertTypeOf('WebSocket message data', data, 'string');

  return { type: 'text', data };
}

export function isSerializedWebSocketBinaryMessageData(data: unknown): data is SerializedWebSocketBinaryMessageData {
  return (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    data.type === 'binary' &&
    'data' in data &&
    typeof data.data === 'string'
  );
}

export function deserializeWebSocketMessageDataFromTransport(
  data: SerializedWebSocketMessageData,
): string | ArrayBuffer {
  if (isSerializedWebSocketBinaryMessageData(data)) {
    return normalizeBufferSource(convertBase64ToArrayBuffer(data.data));
  }

  return data.data;
}
