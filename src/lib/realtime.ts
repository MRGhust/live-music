import { advanceTrackIfEnded, getDb } from './db';
import type { PublicUser, RoomListener, RoomSnapshot, Track } from './types';

interface Subscriber {
  clientId: string;
  user: Pick<PublicUser, 'id' | 'username' | 'displayName' | 'avatarColor'>;
  controller: ReadableStreamDefaultController<Uint8Array>;
  joinedAt: number;
  lastSeenAt: number;
  closed: boolean;
}

const encoder = new TextEncoder();

class RealtimeHub {
  private rooms: Map<string, Map<string, Subscriber>> = new Map();

  private normalizeCode(code: string): string {
    return code.trim().toUpperCase();
  }

  public subscribe(
    roomCode: string,
    clientId: string,
    user: Pick<PublicUser, 'id' | 'username' | 'displayName' | 'avatarColor'>,
    controller: ReadableStreamDefaultController<Uint8Array>
  ): () => void {
    const key = this.normalizeCode(roomCode);
    let roomMap = this.rooms.get(key);
    if (!roomMap) {
      roomMap = new Map();
      this.rooms.set(key, roomMap);
    }

    const now = Date.now();
    const subscriber: Subscriber = {
      clientId,
      user,
      controller,
      joinedAt: now,
      lastSeenAt: now,
      closed: false,
    };

    roomMap.set(clientId, subscriber);

    // Notify everyone in room about updated listeners list
    this.broadcast(key, 'members', {
      members: this.getMembers(key),
      serverTime: now,
    });

    return () => {
      const currentRoom = this.rooms.get(key);
      if (!currentRoom) return;
      const existing = currentRoom.get(clientId);
      if (existing) {
        existing.closed = true;
        currentRoom.delete(clientId);
      }
      if (currentRoom.size === 0) {
        this.rooms.delete(key);
      } else {
        this.broadcast(key, 'members', {
          members: this.getMembers(key),
          serverTime: Date.now(),
        });
      }
    };
  }

  public getMembers(roomCode: string): RoomListener[] {
    const key = this.normalizeCode(roomCode);
    const roomMap = this.rooms.get(key);
    if (!roomMap) return [];
    // Deduplicate by userId so multi-tab sessions display neatly
    const byUser = new Map<string, RoomListener>();
    for (const sub of roomMap.values()) {
      if (sub.closed) continue;
      const prev = byUser.get(sub.user.id);
      if (!prev || sub.joinedAt < prev.joinedAt) {
        byUser.set(sub.user.id, {
          clientId: sub.clientId,
          userId: sub.user.id,
          username: sub.user.username,
          displayName: sub.user.displayName,
          avatarColor: sub.user.avatarColor,
          joinedAt: sub.joinedAt,
          lastSeenAt: sub.lastSeenAt,
        });
      }
    }
    return Array.from(byUser.values()).sort((a, b) => a.joinedAt - b.joinedAt);
  }

  public getListenerCount(roomCode: string): number {
    return this.getMembers(roomCode).length;
  }

  public sendToClient(
    controller: ReadableStreamDefaultController<Uint8Array>,
    eventName: string,
    payload: unknown
  ): boolean {
    try {
      const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
      controller.enqueue(encoder.encode(chunk));
      return true;
    } catch {
      return false;
    }
  }

  public broadcast(roomCode: string, eventName: string, payload: unknown): void {
    const key = this.normalizeCode(roomCode);
    const roomMap = this.rooms.get(key);
    if (!roomMap || roomMap.size === 0) return;

    const encoded = encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    const stale: string[] = [];

    for (const [clientId, sub] of roomMap.entries()) {
      if (sub.closed) {
        stale.push(clientId);
        continue;
      }
      try {
        sub.controller.enqueue(encoded);
        sub.lastSeenAt = Date.now();
      } catch {
        sub.closed = true;
        stale.push(clientId);
      }
    }

    for (const id of stale) {
      roomMap.delete(id);
    }
    if (roomMap.size === 0) {
      this.rooms.delete(key);
    }
  }

  public broadcastPing(roomCode: string): void {
    const key = this.normalizeCode(roomCode);
    const roomMap = this.rooms.get(key);
    if (!roomMap || roomMap.size === 0) return;

    const encoded = encoder.encode(`: ping ${Date.now()}\n\n`);
    const stale: string[] = [];
    for (const [clientId, sub] of roomMap.entries()) {
      if (sub.closed) {
        stale.push(clientId);
        continue;
      }
      try {
        sub.controller.enqueue(encoded);
      } catch {
        sub.closed = true;
        stale.push(clientId);
      }
    }
    for (const id of stale) {
      roomMap.delete(id);
    }
  }

  public buildRoomSnapshot(roomCode: string): RoomSnapshot | null {
    const db = getDb();
    const room = db.getRoomByCode(roomCode);
    if (!room) return null;

    advanceTrackIfEnded(room);

    const queue: Track[] = [];
    const validIds: string[] = [];
    for (const tid of room.queue) {
      const track = db.getTrack(tid);
      if (track) {
        queue.push(track);
        validIds.push(tid);
      }
    }
    if (validIds.length !== room.queue.length) {
      room.queue = validIds;
      db.scheduleSave();
    }

    let currentTrack: Track | null = null;
    if (room.playback.currentTrackId) {
      currentTrack = db.getTrack(room.playback.currentTrackId);
    }
    if (!currentTrack && queue.length > 0 && room.playback.currentTrackId) {
      currentTrack = queue[0];
      room.playback.currentTrackId = queue[0].id;
      room.playback.anchorPositionSec = 0;
      room.playback.anchorServerTimeMs = Date.now();
      room.playback.version += 1;
      db.scheduleSave();
    }

    const host = db.getUserById(room.hostId);

    return {
      room: {
        id: room.id,
        code: room.code,
        name: room.name,
        description: room.description,
        hostId: room.hostId,
        hostName: host?.displayName ?? 'Host',
        isPublic: room.isPublic,
        hasPasscode: Boolean(room.passcodeHash),
        controlMode: room.controlMode,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      },
      queue,
      currentTrack,
      playback: { ...room.playback },
      members: this.getMembers(room.code),
      messages: room.messages.slice(-150),
      serverTime: Date.now(),
    };
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __livemusicHub: RealtimeHub | undefined;
}

export function getRealtimeHub(): RealtimeHub {
  if (!globalThis.__livemusicHub) {
    globalThis.__livemusicHub = new RealtimeHub();
  }
  return globalThis.__livemusicHub;
}
