import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { actionSchema, detailSchema, exploreSchema, type ObservationResult } from './contract';
import { version } from '../../../package.json';
import { discoverSession } from './session';

const unavailable =
  'DevTools no está disponible por MCP. Si ya está abierto, habilita Ventana → Acceso local por MCP. Si está cerrado, usa act con action=start.';

async function send(tool: string, input: unknown): Promise<ObservationResult | null> {
  const session = await discoverSession();
  if (session === null) return null;
  try {
    const response = await fetch(`http://127.0.0.1:${session.port}/session`, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, input }),
      signal: AbortSignal.timeout(45_000),
    });
    if (response.status === 403) return null;
    return (await response.json()) as ObservationResult;
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return {
        error:
          'DevTools excedió el tiempo de espera. Consulta el estado antes de repetir una acción.',
      };
    }
    return null;
  }
}

async function launch(): Promise<ObservationResult> {
  const appDirectory = fileURLToPath(new URL('../../', import.meta.url));
  const packaged = process.env.BDT_MCP_EXECUTABLE;
  let exited: number | null | undefined;
  let launchError = false;
  try {
    let executable: string;
    let args: string[];
    if (packaged) {
      executable = packaged;
      args = ['--bdt-mcp'];
    } else {
      await access(new URL('../renderer/index.html', import.meta.url));
      executable = createRequire(import.meta.url)('electron') as string;
      args = [appDirectory, '--bdt-mcp'];
    }
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.VITE_DEV_SERVER_URL;
    const child = spawn(executable, args, { detached: true, env, stdio: 'ignore' });
    child.once('error', () => {
      launchError = true;
    });
    child.once('exit', (code) => {
      exited = code;
    });
    child.unref();
  } catch {
    return {
      error:
        'Falta la compilación de DevTools. Ejecuta npm run build o configura BDT_MCP_EXECUTABLE.',
    };
  }
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (launchError) return { error: 'No se pudo lanzar el ejecutable de DevTools.' };
    const session = await send('act', { action: 'start' });
    if (session !== null)
      return session.error === undefined ? { ...session, session: 'started' } : session;
    if (exited === 0) return { error: unavailable };
    if (exited !== undefined)
      return { error: 'DevTools se cerró antes de publicar la sesión MCP.', exitCode: exited };
    await delay(250);
  }
  return {
    error:
      'DevTools no publicó una sesión MCP a tiempo. Revisa el arranque o habilita el acceso en Ventana.',
  };
}

let starting: Promise<ObservationResult> | null = null;

async function call(tool: string, input: unknown) {
  const data = (await send(tool, input)) ?? { error: unavailable };
  return result(data);
}

function result(data: ObservationResult) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    ...(data.error === undefined ? {} : { isError: true }),
  };
}

const server = new McpServer({ name: 'fullstack-devtools', version });
server.registerTool(
  'explore',
  {
    description:
      'Lista solo hijos de una rama. Sin branch, muestra la sesión. Usa el cursor y los IDs devueltos.',
    inputSchema: exploreSchema,
    annotations: { readOnlyHint: true },
  },
  (input) => call('explore', input),
);
server.registerTool(
  'detail',
  {
    description: 'Abre un ítem por ID para ver evidencia, vínculos o código acotado.',
    inputSchema: detailSchema,
    annotations: { readOnlyHint: true },
  },
  (input) => call('detail', input),
);
server.registerTool(
  'act',
  {
    description:
      'Acciones locales. start, open_project(path), connect(frontend,backend,port?), reload, inspection(enabled), view(view), select(id), focus(id), click(id), fill(id,text). click y fill admiten waitMs.',
    inputSchema: actionSchema,
    annotations: { openWorldHint: false },
  },
  async (input) => {
    if (input.action !== 'start') return call('act', input);
    const existing = await send('act', input);
    if (existing !== null) return result(existing);
    starting ??= launch().finally(() => {
      starting = null;
    });
    return result(await starting);
  },
);

await server.connect(new StdioServerTransport());
