export const CAPTURE_CLIP_SOURCE = String.raw`    const clip = (value, max) => {
      const text = String(value);
      return text.length > max ? text.slice(0, max) : text;
    };`;

export const CAPTURE_PARSE_FRAME_SOURCE = String.raw`    const parseFrame = (line) => {
      const text = line.trim();
      if (text.indexOf('__bdt') !== -1) return null;
      if (text.indexOf('node_modules') !== -1) return null;
      if (text.indexOf('node:internal') !== -1) return null;
      if (text.indexOf('(internal/') !== -1) return null;
      let match = /^at (.+?) \((.+):(\d+):(\d+)\)$/.exec(text);
      if (match !== null) {
        return {
          functionName: match[1],
          file: match[2],
          line: Number(match[3]),
          column: Number(match[4]),
        };
      }
      match = /^at (.+):(\d+):(\d+)$/.exec(text);
      if (match !== null) {
        return {
          functionName: null,
          file: match[1],
          line: Number(match[2]),
          column: Number(match[3]),
        };
      }
      return null;
    };`;

export const CAPTURE_STACK_SOURCE = String.raw`    const captureStack = () => {
      const frames = [];
      try {
        const stack = new Error().stack || '';
        for (const line of stack.split('\n').slice(1)) {
          const frame = parseFrame(line);
          if (frame === null) continue;
          if (frame.file.indexOf('node:') === 0) continue;
          if (frame.file.indexOf('internal/') === 0) continue;
          frames.push({
            functionName:
              frame.functionName === null ? null : clip(frame.functionName, 120),
            file: clip(frame.file, 400),
            line: frame.line,
            column: frame.column,
          });
          if (frames.length >= 4) break;
        }
      } catch (error) {
        void error;
      }
      return frames;
    };`;

export const CAPTURE_MODULE_API_SOURCE = String.raw`    const moduleApi = (() => {
      try {
        if (typeof process.getBuiltinModule === 'function') {
          return process.getBuiltinModule('node:module');
        }
      } catch (error) {
        void error;
      }
      try {
        if (process.mainModule && process.mainModule.constructor) {
          return process.mainModule.constructor;
        }
      } catch (error) {
        void error;
      }
      return null;
    })();`;

export const CAPTURE_MODULE_BASES_SOURCE = String.raw`    const bases = [];
    try {
      if (process.argv && typeof process.argv[1] === 'string') bases.push(process.argv[1]);
    } catch (error) {
      void error;
    }
    try {
      bases.push(process.cwd() + '/index.js');
    } catch (error) {
      void error;
    }`;

export const CAPTURE_MODULE_LOADERS_SOURCE = String.raw`    const loaders = [];
    try {
      if (typeof require === 'function') loaders.push(require);
    } catch (error) {
      void error;
    }
    try {
      if (process.mainModule && typeof process.mainModule.require === 'function') {
        loaders.push(process.mainModule.require.bind(process.mainModule));
      }
    } catch (error) {
      void error;
    }
    if (moduleApi !== null && typeof moduleApi.createRequire === 'function') {
      for (const base of bases) {
        try {
          loaders.push(moduleApi.createRequire(base));
        } catch (error) {
          void error;
        }
      }
    }`;

export const CAPTURE_MODULE_LOAD_SOURCE = String.raw`    const load = (name) => {
      for (const loader of loaders) {
        try {
          const module = loader(name);
          if (module !== undefined && module !== null) return module;
        } catch (error) {
          void error;
        }
      }
      return null;
    };`;
