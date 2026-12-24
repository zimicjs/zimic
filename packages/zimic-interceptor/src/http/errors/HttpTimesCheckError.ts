import { isNonEmpty } from '@zimic/utils/data';
import { Range } from '@zimic/utils/types';
import color from 'picocolors';

import { HttpInterceptorRequestSaving } from '@/http/interceptor/types/public';
import { stringifyHttpValueToLog } from '@/http/utils/logging';

import { UnmatchedHttpInterceptorRequestGroup } from '../requestHandler/types/restrictions';
import HttpTimesDeclarationPointer from './HttpTimesDeclarationPointer';

interface HttpTimesCheckErrorOptions {
  requestLimits: Range<number>;
  numberOfMatchedRequests: number;
  declarationPointer: HttpTimesDeclarationPointer | undefined;
  unmatchedRequestGroups: UnmatchedHttpInterceptorRequestGroup[];
  hasRestrictions: boolean;
  requestSaving: HttpInterceptorRequestSaving;
}

function createTimesCheckErrorHeader({
  requestLimits,
  hasRestrictions,
  numberOfMatchedRequests,
  unmatchedRequestGroups,
}: HttpTimesCheckErrorOptions) {
  const requestPrefix = hasRestrictions ? 'matching ' : '';
  const countForPluralForm = Number.isFinite(requestLimits.max) ? requestLimits.max : requestLimits.min;

  return [
    'Expected ',

    requestLimits.min === requestLimits.max ? 'exactly ' : 'at least ',
    requestLimits.min,

    requestLimits.min === requestLimits.max &&
      (countForPluralForm === 1 ? ` ${requestPrefix}request` : ` ${requestPrefix}requests`),

    requestLimits.min !== requestLimits.max &&
      Number.isFinite(requestLimits.max) &&
      ` and at most ${requestLimits.max}`,

    requestLimits.min !== requestLimits.max &&
      (countForPluralForm === 1 ? ` ${requestPrefix}request` : ` ${requestPrefix}requests`),

    ', but got ',
    numberOfMatchedRequests,
    '.',

    unmatchedRequestGroups.length > 0 &&
      `\n\nRequests evaluated by this handler:\n\n  ${color.green('- Expected')}\n  ${color.red('+ Received')}`,
  ]
    .filter((part) => part !== false)
    .join('');
}

function createTimesCheckUnmatchedDiffs({ requestSaving, unmatchedRequestGroups }: HttpTimesCheckErrorOptions) {
  if (!requestSaving.enabled) {
    return 'Tip: use `requestSaving.enabled: true` in your interceptor for more details about the unmatched requests.';
  }

  return unmatchedRequestGroups
    .map(({ request, diff }, index) => {
      const requestNumber = index + 1;

      const messageParts = [`${requestNumber}: ${request.method} ${request.url}`];

      if (diff.computed) {
        messageParts.push('Computed restriction:');

        const stringifiedExpected = stringifyHttpValueToLog(diff.computed.expected);
        const stringifiedReceived = stringifyHttpValueToLog(diff.computed.received);

        messageParts.push(`  ${color.green(`- return ${stringifiedExpected}`)}`);
        messageParts.push(`  ${color.red(`+ return ${stringifiedReceived}`)}`);
      }

      if (diff.headers) {
        messageParts.push('Headers:');

        const stringifiedExpected = stringifyHttpValueToLog(diff.headers.expected);
        const stringifiedReceived = stringifyHttpValueToLog(diff.headers.received);

        messageParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
        messageParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
      }

      if (diff.searchParams) {
        messageParts.push('Search params:');

        const stringifiedExpected = stringifyHttpValueToLog(diff.searchParams.expected);
        const stringifiedReceived = stringifyHttpValueToLog(diff.searchParams.received);

        messageParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
        messageParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
      }

      if (diff.body) {
        messageParts.push('Body:');

        const stringifiedExpected = stringifyHttpValueToLog(diff.body.expected, {
          includeClassName: { searchParams: true },
        });
        const stringifiedReceived = stringifyHttpValueToLog(diff.body.received, {
          includeClassName: { searchParams: true },
        });

        messageParts.push(`  ${color.green(`- ${stringifiedExpected}`)}`);
        messageParts.push(`  ${color.red(`+ ${stringifiedReceived}`)}`);
      }

      return messageParts.join('\n     ');
    })
    .join('\n\n');
}

function createTimesCheckErrorFooter() {
  return 'Learn more: https://zimic.dev/docs/interceptor/api/http-request-handler#handlertimes';
}

function createTimesCheckErrorMessage(options: HttpTimesCheckErrorOptions) {
  const errorHeader = createTimesCheckErrorHeader(options);
  const unmatchedDiffs = createTimesCheckUnmatchedDiffs(options);
  const errorFooter = createTimesCheckErrorFooter();

  return [errorHeader, unmatchedDiffs, errorFooter].filter(isNonEmpty).join('\n\n');
}

/**
 * @deprecated `TimesCheckError` has been renamed to `HttpTimesCheckError`.
 * @see {@link https://zimic.dev/docs/interceptor/api/http-request-handler#handlertimes `handler.times()` API reference}
 */
export class TimesCheckError extends TypeError {
  constructor(options: HttpTimesCheckErrorOptions) {
    const message = createTimesCheckErrorMessage(options);
    super(message);

    this.name = 'TimesCheckError';
    this.cause = options.declarationPointer;
  }
}

/** @see {@link https://zimic.dev/docs/interceptor/api/http-request-handler#handlertimes `handler.times()` API reference} */
// eslint-disable-next-line @typescript-eslint/no-deprecated
class HttpTimesCheckError extends TimesCheckError {
  constructor(options: HttpTimesCheckErrorOptions) {
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    super(options);

    this.name = 'HttpTimesCheckError';
  }
}

export default HttpTimesCheckError;
