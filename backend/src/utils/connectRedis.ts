import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

const redisClient = createClient({
  url: redisUrl,
});

// The client reconnects by itself, but only while it has an 'error' listener: without one the
// first failure ends its retries for good, or crashes the server if Redis drops while running.
let down = false;
redisClient.on('error', (error) => {
  // It retries twice a second: log each outage once
  if (!down) console.error('Redis unavailable, retrying:', error);
  down = true;
});
redisClient.on('ready', () => {
  down = false;
  console.log('Redis client connect successfully');
});

redisClient.connect();

export default redisClient;
