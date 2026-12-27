import net, { AddressInfo } from 'net';

// Smallest possible Redis: answers +OK to every command
const sockets = new Set<net.Socket>();
const startRedis = (port: number) =>
  new Promise<net.Server>((resolve) => {
    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('error', () => undefined);
      socket.on('data', (data) => {
        socket.write('+OK\r\n'.repeat(data.toString().match(/^\*\d+\r$/gm)?.length ?? 0));
      });
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
const stopRedis = (server: net.Server) =>
  new Promise((resolve) => {
    server.close(resolve);
    sockets.forEach((socket) => socket.destroy());
    sockets.clear();
  });

test('sessions work once Redis is back, both after a start without it and after it drops', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);

  // Reserve a port, then leave it closed: Redis is down when the server starts
  const reserved = await startRedis(0);
  const { port } = reserved.address() as AddressInfo;
  await stopRedis(reserved);
  process.env.REDIS_URL = `redis://127.0.0.1:${port}`;
  const { default: redisClient } = await import('../src/utils/connectRedis');

  const waiting = redisClient.set('session:u:1', 'x');
  await new Promise((resolve) => setTimeout(resolve, 300));
  let redis = await startRedis(port);
  await expect(waiting).resolves.toBe('OK');

  await stopRedis(redis);
  await new Promise((resolve) => setTimeout(resolve, 300));
  redis = await startRedis(port);
  await expect(redisClient.set('session:u:2', 'x')).resolves.toBe('OK');

  await redisClient.disconnect();
  await stopRedis(redis);
}, 9000);
