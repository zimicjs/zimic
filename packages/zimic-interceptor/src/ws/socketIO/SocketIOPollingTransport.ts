import { convertArrayBufferToBase64 } from '@/utils/data';

import type { WebSocketInterceptorProtocolFrame } from '../interceptor/types/protocol';
import { CLOSE_PACKET, NOOP_PACKET, POLLING_PACKET_SEPARATOR } from './constants';
import type { SocketIOTransport } from './SocketIOEngine';

class SocketIOPollingTransport implements SocketIOTransport {
  private queuedFrames: WebSocketInterceptorProtocolFrame[] = [];
  private resolvePendingPoll?: (body: string) => void;
  private isUpgrading = false;

  get hasPendingPoll() {
    return this.resolvePendingPoll !== undefined;
  }

  private drainBody() {
    return this.drainFrames()
      .map((frame) => (typeof frame === 'string' ? frame : `b${convertArrayBufferToBase64(frame)}`))
      .join(POLLING_PACKET_SEPARATOR);
  }

  send(frame: WebSocketInterceptorProtocolFrame) {
    this.queuedFrames.push(frame);

    if (this.resolvePendingPoll) {
      this.resolvePendingPoll(this.drainBody());
      this.resolvePendingPoll = undefined;
    }
  }

  // The close packet completes the pending poll and stops the client from polling again.
  close() {
    this.send(CLOSE_PACKET);
  }

  // Clients finish an upgrade only after their current poll completes. A completed poll may reach the client before the
  // probe reply that makes it stop polling, so the polls it sends in between complete too.
  startUpgrade() {
    this.isUpgrading = true;

    if (this.hasPendingPoll) {
      this.send(NOOP_PACKET);
    }
  }

  cancelUpgrade() {
    this.isUpgrading = false;
  }

  // Long-poll requests stay open until a packet is sent to the session, as a Socket.IO server does.
  poll() {
    if (this.queuedFrames.length > 0) {
      return Promise.resolve(this.drainBody());
    }

    if (this.isUpgrading) {
      return Promise.resolve(NOOP_PACKET);
    }

    return new Promise<string>((resolve) => {
      this.resolvePendingPoll = resolve;
    });
  }

  drainFrames() {
    const frames = this.queuedFrames;
    this.queuedFrames = [];
    return frames;
  }
}

export default SocketIOPollingTransport;
