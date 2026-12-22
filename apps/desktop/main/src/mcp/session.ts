import { randomBytes, timingSafeEqual } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const directory = join(homedir(), '.bdt-mcp');
const discoveryPath = join(directory, 'session.json');
const sessionSchema = z.strictObject({
  port: z.number().int().min(1).max(65535),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
type Session = z.infer<typeof sessionSchema>;

function belongsToUser(stats: Awaited<ReturnType<typeof lstat>>): boolean {
  const uid = process.getuid?.();
  return uid === undefined || (stats.uid === uid && (Number(stats.mode) & 0o077) === 0);
}

async function isPrivateDirectory(): Promise<boolean> {
  const stats = await lstat(directory);
  return stats.isDirectory() && belongsToUser(stats);
}

export async function discoverSession(): Promise<Session | null> {
  try {
    if (!(await isPrivateDirectory())) return null;
    const stats = await lstat(discoveryPath);
    if (!stats.isFile() || stats.size > 512 || !belongsToUser(stats)) return null;
    return sessionSchema.parse(JSON.parse(await readFile(discoveryPath, 'utf8')));
  } catch {
    return null;
  }
}

export class DesktopMcpSession {
  private listener: { server: Server; session: Session } | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly dispatch: (message: unknown, isActive: () => boolean) => Promise<unknown>,
  ) {}

  get enabled(): boolean {
    return this.listener !== null;
  }

  setEnabled(enabled: boolean): Promise<boolean> {
    const change = this.queue.then(async () => {
      if (enabled && this.listener === null) await this.start();
      if (!enabled) await this.stop();
      return this.enabled;
    });
    this.queue = change.then(
      () => undefined,
      () => undefined,
    );
    return change;
  }

  private async start(): Promise<void> {
    const token = randomBytes(32).toString('hex');
    const expected = Buffer.from(`Bearer ${token}`);
    const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
      const auth = Buffer.from(req.headers.authorization ?? '');
      if (
        this.listener?.server !== server ||
        req.headers.origin !== undefined ||
        req.headers.host !== `127.0.0.1:${this.listener.session.port}` ||
        auth.length !== expected.length ||
        !timingSafeEqual(auth, expected)
      ) {
        res.writeHead(403).end();
        return;
      }
      if (req.method !== 'POST' || req.url !== '/session') {
        res.writeHead(404).end();
        return;
      }
      void (async () => {
        try {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req as AsyncIterable<Buffer>) {
            size += chunk.length;
            if (size > 32768) {
              res.writeHead(413).end();
              return;
            }
            chunks.push(chunk);
          }
          if (this.listener?.server !== server) {
            res.writeHead(403).end();
            return;
          }
          const message: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const result = await this.dispatch(
            message,
            () => this.listener?.server === server && !res.destroyed,
          );
          res
            .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
            .end(JSON.stringify(result));
        } catch {
          res.writeHead(400).end(JSON.stringify({ error: 'No se pudo completar la operación.' }));
        }
      })();
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      server.close();
      throw new Error('No se pudo abrir el acceso local del MCP.');
    }
    const session = { port: address.port, token };
    const temporary = join(directory, `${randomBytes(16).toString('hex')}.tmp`);
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      if (!(await isPrivateDirectory()))
        throw new Error('El directorio de sesión MCP debe ser privado.');
      await writeFile(temporary, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
      this.listener = { server, session };
      await rename(temporary, discoveryPath);
    } catch (error) {
      this.listener = null;
      server.close();
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async stop(): Promise<void> {
    const listener = this.listener;
    if (listener === null) return;
    this.listener = null;
    listener.server.close();
    listener.server.closeAllConnections();
    if ((await discoverSession())?.token === listener.session.token) {
      await rm(discoveryPath, { force: true });
    }
  }
}
