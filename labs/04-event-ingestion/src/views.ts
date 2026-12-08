import { Redis } from 'ioredis';
import { config } from './config.ts';

export const VIEWS_QUEUE = 'views';

export type ViewEvent = {
  eventId: string;
  itemId: number;
  viewedAt: string;
};

// BullMQ needs maxRetriesPerRequest: null on the connections its workers use for blocking commands.
export function createRedisConnection(): Redis {
  return new Redis(config.redisUrl, { maxRetriesPerRequest: null });
}
