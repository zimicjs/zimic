import { isNonEmpty } from '@zimic/utils/data';
import { Range } from '@zimic/utils/types';
import color from 'picocolors';

import { stringifyValueToLog } from '@/utils/logging';

import {
  UnmatchedWebSocketInterceptorConnectionGroup,
  WebSocketConnectionHandlerStaticRestrictionDiffs,
} from '../connectionHandler/types/restrictions';
import { WebSocketInterceptorConnectionSaving, WebSocketInterceptorMessageSaving } from '../interceptor/types/public';
import { UnmatchedWebSocketInterceptorMessageGroup } from '../messageHandler/types/restrictions';
import WebSocketTimesDeclarationPointer from './WebSocketTimesDeclarationPointer';

type WebSocketTimesCheckErrorOptions = {
  limits: Range<number>;
  numberOfMatches: number;
  declarationPointer: WebSocketTimesDeclarationPointer | undefined;
  hasRestrictions: boolean;
} & (
  | {
      subject: 'message';
      unmatchedGroups: UnmatchedWebSocketInterceptorMessageGroup[];
      messageSaving: WebSocketInterceptorMessageSaving;
    }
  | {
      subject: 'connection';
      unmatchedGroups: UnmatchedWebSocketInterceptorConnectionGroup[];
      connectionSaving: WebSocketInterceptorConnectionSaving;
    }
);

function createTimesCheckErrorHeader({
  subject,
  limits,
  hasRestrictions,
  numberOfMatches,
  unmatchedGroups,
}: WebSocketTimesCheckErrorOptions) {
  const subjectPrefix = hasRestrictions ? 'matching ' : '';
  const countForPluralForm = Number.isFinite(limits.max) ? limits.max : limits.min;

  return [
    'Expected ',

    limits.min === limits.max ? 'exactly ' : 'at least ',
    limits.min,

    limits.min === limits.max &&
      (countForPluralForm === 1 ? ` ${subjectPrefix}${subject}` : ` ${subjectPrefix}${subject}s`),

    limits.min !== limits.max && Number.isFinite(limits.max) && ` and at most ${limits.max}`,

    limits.min !== limits.max &&
      (countForPluralForm === 1 ? ` ${subjectPrefix}${subject}` : ` ${subjectPrefix}${subject}s`),

    ', but got ',
    numberOfMatches,
    '.',

    unmatchedGroups.length > 0 &&
      `\n\n${subject === 'message' ? 'Messages' : 'Connections'} evaluated by this handler:\n\n` +
        `  ${color.green('- Expected')}\n  ${color.red('+ Received')}`,
  ]
    .filter((part) => part !== false)
    .join('');
}

function createWebSocketConnectionHandlerStaticRestrictionDiffParts(
  diff: WebSocketConnectionHandlerStaticRestrictionDiffs,
) {
  const diffParts: string[] = [];

  if (diff.searchParams) {
    diffParts.push('Search params:');

    const stringifiedExpected = stringifyValueToLog(diff.searchParams.expected.toObject());
    const stringifiedReceived = stringifyValueToLog(diff.searchParams.received.toObject());

    diffParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
    diffParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
  }

  if (diff.protocols) {
    diffParts.push('Protocols:');

    const stringifiedExpected = stringifyValueToLog(diff.protocols.expected);
    const stringifiedReceived = stringifyValueToLog(diff.protocols.received);

    diffParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
    diffParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
  }

  if (diff.auth) {
    diffParts.push('Auth:');

    const stringifiedExpected = stringifyValueToLog(diff.auth.expected);
    const stringifiedReceived = stringifyValueToLog(diff.auth.received);

    diffParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
    diffParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
  }

  return diffParts;
}

function createUnmatchedMessageDiffs(unmatchedMessageGroups: UnmatchedWebSocketInterceptorMessageGroup[]) {
  return unmatchedMessageGroups.map(({ message, diff }, index) => {
    const messageNumber = index + 1;

    const messageParts = [`${messageNumber}: ${stringifyValueToLog(message)}`];

    if (diff.sender) {
      messageParts.push('Sender:');

      if (diff.sender.type === 'client') {
        messageParts.push(`  ${color.green('- client from handler.from()')}`);
        messageParts.push(`  ${color.red('+ another client')}`);
      } else {
        const staticRestrictionParts = createWebSocketConnectionHandlerStaticRestrictionDiffParts(diff.sender.diff);
        messageParts.push(...staticRestrictionParts.map((part) => `  ${part}`));
      }
    }

    if (diff.computed) {
      messageParts.push('Computed restriction:');

      messageParts.push(`  ${color.green(`- return ${diff.computed.expected}`)}`);
      messageParts.push(`  ${color.red(`+ return ${diff.computed.received}`)}`);
    }

    if (diff.data) {
      messageParts.push('Data:');

      const stringifiedExpected = stringifyValueToLog(diff.data.expected);
      const stringifiedReceived = stringifyValueToLog(diff.data.received);

      messageParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
      messageParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
    }

    return messageParts.join('\n     ');
  });
}

function createUnmatchedConnectionDiffs(unmatchedConnectionGroups: UnmatchedWebSocketInterceptorConnectionGroup[]) {
  return unmatchedConnectionGroups.map(({ request, diff }, index) => {
    const connectionNumber = index + 1;

    const connectionParts = [`${connectionNumber}: ${request.url}`];

    if (diff.computed) {
      connectionParts.push('Computed restriction:');

      connectionParts.push(`  ${color.green(`- return ${diff.computed.expected}`)}`);
      connectionParts.push(`  ${color.red(`+ return ${diff.computed.received}`)}`);
    }

    connectionParts.push(...createWebSocketConnectionHandlerStaticRestrictionDiffParts(diff));

    return connectionParts.join('\n     ');
  });
}

function createTimesCheckUnmatchedDiffs(options: WebSocketTimesCheckErrorOptions) {
  const saving = options.subject === 'message' ? options.messageSaving : options.connectionSaving;

  if (!saving.enabled) {
    return (
      `Tip: use \`${options.subject}Saving.enabled: true\` in your interceptor for more details about the unmatched ` +
      `${options.subject}s.`
    );
  }

  const diffs =
    options.subject === 'message'
      ? createUnmatchedMessageDiffs(options.unmatchedGroups)
      : createUnmatchedConnectionDiffs(options.unmatchedGroups);

  return diffs.join('\n\n');
}

function createTimesCheckErrorFooter({ subject }: WebSocketTimesCheckErrorOptions) {
  const learnMoreURL =
    subject === 'message'
      ? 'https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlertimes'
      : 'https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlertimes';

  return `Learn more: ${learnMoreURL}`;
}

function createTimesCheckErrorMessage(options: WebSocketTimesCheckErrorOptions) {
  const errorHeader = createTimesCheckErrorHeader(options);
  const unmatchedDiffs = createTimesCheckUnmatchedDiffs(options);
  const errorFooter = createTimesCheckErrorFooter(options);

  return [errorHeader, unmatchedDiffs, errorFooter].filter(isNonEmpty).join('\n\n');
}

/**
 * @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlertimes `WebSocketMessageHandler` `handler.times()` API reference}
 * @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlertimes `WebSocketConnectionHandler` `handler.times()` API reference}
 */
class WebSocketTimesCheckError extends TypeError {
  constructor(options: WebSocketTimesCheckErrorOptions) {
    const message = createTimesCheckErrorMessage(options);
    super(message);

    this.name = 'WebSocketTimesCheckError';
    this.cause = options.declarationPointer;
  }
}

export default WebSocketTimesCheckError;
