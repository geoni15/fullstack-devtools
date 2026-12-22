import { describe, expect, it } from 'vitest';
import type { ShellToolState } from '@bdt/protocol';
import {
  DOCK_MAX_HEIGHT,
  DOCK_MAX_WIDTH,
  DOCK_MIN_HEIGHT,
  DOCK_MIN_WIDTH,
  clamp,
  createDragSession,
  createResizeSession,
  dockPanelStyle,
  dropIndicatorStyle,
  dropLabel,
  dropTargetAt,
  keyboardResize,
  keyboardResizeApplies,
  moveDragSession,
  moveResizeSession,
  resizeEdgeFor,
  resizeLimits,
  resizePresentation,
  workspaceFromBounds,
  type DockBounds,
  type DragSession,
  type ResizeSession,
  type WorkspaceGeometry,
} from './dock-geometry';

function bounds(overrides: Partial<DockBounds> = {}): DockBounds {
  return {
    left: 200,
    top: 100,
    right: 500,
    bottom: 340,
    width: 300,
    height: 240,
    ...overrides,
  };
}

function workspace(overrides: Partial<WorkspaceGeometry> = {}): WorkspaceGeometry {
  return {
    left: 100,
    top: 50,
    right: 1100,
    bottom: 750,
    width: 1000,
    height: 700,
    screenLeft: 1100,
    screenTop: 1050,
    ...overrides,
  };
}

function tool(overrides: Partial<ShellToolState> = {}): ShellToolState {
  return {
    side: 'left',
    width: 300,
    height: 240,
    order: 0,
    hidden: false,
    detached: false,
    rect: null,
    ...overrides,
  };
}

function dragSession(overrides: Partial<DragSession> = {}): DragSession {
  return {
    pointerId: 7,
    startX: 220,
    startY: 130,
    offsetX: 20,
    offsetY: 30,
    width: 300,
    height: 240,
    rect: { x: 1200, y: 1100, width: 300, height: 240 },
    target: null,
    moved: false,
    workspace: workspace(),
    ...overrides,
  };
}

function resizeSession(overrides: Partial<ResizeSession> = {}): ResizeSession {
  return {
    pointerId: 9,
    edge: 'right',
    startX: 400,
    startY: 300,
    width: 300,
    height: 240,
    rect: { x: 1200, y: 1300, width: 300, height: 240 },
    workspace: workspace(),
    ...overrides,
  };
}

describe('geometría base de docks', () => {
  it('clamp respeta mínimos, máximos y rangos invertidos', () => {
    expect(clamp(10, 20, 30)).toBe(20);
    expect(clamp(40, 20, 30)).toBe(30);
    expect(clamp(25, 20, 30)).toBe(25);
    expect(clamp(25, 20, 10)).toBe(20);
  });

  it('convierte bounds del workspace a coordenadas de pantalla sin mutarlos', () => {
    const rect = bounds({ left: 10, top: 20, right: 410, bottom: 460, width: 400, height: 440 });
    expect(workspaceFromBounds(rect, 1000, 2000)).toEqual({
      left: 10,
      top: 20,
      right: 410,
      bottom: 460,
      width: 400,
      height: 440,
      screenLeft: 1010,
      screenTop: 2020,
    });
    expect(rect.left).toBe(10);
  });

  it('calcula límites de resize para docks, flotantes, workspaces pequeños y ausentes', () => {
    expect(resizeLimits(false, null)).toEqual({ maxWidth: 720, maxHeight: 560 });
    expect(resizeLimits(false, workspace())).toEqual({ maxWidth: 480, maxHeight: 315 });
    expect(resizeLimits(false, workspace({ width: 2000, height: 2000 }))).toEqual({
      maxWidth: 720,
      maxHeight: 560,
    });
    expect(resizeLimits(false, workspace({ width: 200, height: 100 }))).toEqual({
      maxWidth: 180,
      maxHeight: 140,
    });
    expect(resizeLimits(true, workspace())).toEqual({ maxWidth: 984, maxHeight: 684 });
    expect(resizeLimits(true, workspace({ width: 200, height: 100 }))).toEqual({
      maxWidth: 184,
      maxHeight: 140,
    });
  });
});

describe('drop targets e indicadores', () => {
  it('respeta los bordes exactos y devuelve null en la zona central', () => {
    const area = workspace();
    expect(dropTargetAt(500, 130, area)).toBe('bottom-above');
    expect(dropTargetAt(500, 131, area)).toBeNull();
    expect(dropTargetAt(500, 670, area)).toBe('bottom-below');
    expect(dropTargetAt(196, 400, area)).toBe('left');
    expect(dropTargetAt(197, 400, area)).toBeNull();
    expect(dropTargetAt(1004, 400, area)).toBe('right');
    expect(dropTargetAt(1003, 400, area)).toBeNull();
  });

  it('acota los bordes en workspaces pequeños y prioriza arriba y abajo', () => {
    const area = workspace({ left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 });
    expect(dropTargetAt(0, 40, area)).toBe('bottom-above');
    expect(dropTargetAt(0, 41, area)).toBe('left');
    expect(dropTargetAt(48, 100, area)).toBe('left');
    expect(dropTargetAt(252, 100, area)).toBe('right');
    expect(dropTargetAt(300, 160, area)).toBe('bottom-below');
  });

  it('mantiene las etiquetas españolas de cada destino', () => {
    expect(dropLabel('left')).toBe('Acoplar a la izquierda');
    expect(dropLabel('right')).toBe('Acoplar a la derecha');
    expect(dropLabel('bottom-above')).toBe('Acoplar sobre el editor');
    expect(dropLabel('bottom-below')).toBe('Acoplar bajo el editor');
  });

  it('calcula los cuatro rectángulos con inset y límites de tamaño', () => {
    const area = workspace();
    expect(dropIndicatorStyle('left', area)).toEqual({
      left: 108,
      top: 58,
      width: 280,
      height: 684,
    });
    expect(dropIndicatorStyle('right', area)).toEqual({
      left: 812,
      top: 58,
      width: 280,
      height: 684,
    });
    expect(dropIndicatorStyle('bottom-above', area)).toEqual({
      left: 108,
      top: 58,
      width: 984,
      height: 210,
    });
    expect(dropIndicatorStyle('bottom-below', area)).toEqual({
      left: 108,
      top: 532,
      width: 984,
      height: 210,
    });
  });

  it('usa los mínimos del indicador cuando el workspace es pequeño', () => {
    const area = workspace({ left: 0, top: 0, right: 300, bottom: 300, width: 300, height: 300 });
    expect(dropIndicatorStyle('bottom-above', area)).toEqual({
      left: 8,
      top: 8,
      width: 284,
      height: 120,
    });
    expect(dropIndicatorStyle('right', area)).toEqual({
      left: 132,
      top: 8,
      width: 160,
      height: 284,
    });
  });
});

describe('arrastre', () => {
  it('crea la sesión desde el panel, limita su tamaño y conserva offsets', () => {
    const session = createDragSession({
      pointerId: 3,
      clientX: 220,
      clientY: 130,
      panelRect: bounds({ width: 100, height: 100 }),
      tool: tool(),
      workspace: workspace(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(session).toMatchObject({
      pointerId: 3,
      startX: 220,
      startY: 130,
      offsetX: 20,
      offsetY: 30,
      width: 180,
      height: 140,
      rect: { x: 1200, y: 2100, width: 180, height: 140 },
      target: null,
      moved: false,
    });
  });

  it('reutiliza y redondea el rect flotante, pero mide el tamaño del panel', () => {
    const session = createDragSession({
      pointerId: 3,
      clientX: 220,
      clientY: 130,
      panelRect: bounds(),
      tool: tool({ side: 'floating', rect: { x: 1500.4, y: 1600.6, width: 999, height: 999 } }),
      workspace: workspace(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(session.rect).toEqual({ x: 1500, y: 1601, width: 300, height: 240 });
  });

  it('mueve y limita el rect dentro del workspace en pantalla', () => {
    const session = dragSession();
    expect(moveDragSession(session, { clientX: -100, clientY: -2000 }, 1000, 2000).rect).toEqual({
      x: 1108,
      y: 1058,
      width: 300,
      height: 240,
    });
    expect(moveDragSession(session, { clientX: 900, clientY: 700 }, 1000, 2000).rect).toEqual({
      x: 1792,
      y: 1502,
      width: 300,
      height: 240,
    });
  });

  it('marca movimiento desde cuatro píxeles y lo mantiene al volver al origen', () => {
    const session = dragSession();
    const below = moveDragSession(session, { clientX: 222, clientY: 130 }, 1000, 2000);
    expect(below.moved).toBe(false);
    const threshold = moveDragSession(session, { clientX: 224, clientY: 130 }, 1000, 2000);
    expect(threshold.moved).toBe(true);
    const returned = moveDragSession(threshold, { clientX: 220, clientY: 130 }, 1000, 2000);
    expect(returned.moved).toBe(true);
  });

  it('actualiza el destino usando coordenadas del viewport', () => {
    const moved = moveDragSession(dragSession(), { clientX: 110, clientY: 60 }, 1000, 2000);
    expect(moved.target).toBe('bottom-above');
    expect(moved.rect.x).toBe(1108);
  });
});

describe('resize por puntero', () => {
  it('elige el borde según lado, orden y flotante', () => {
    expect(resizeEdgeFor('left', 0)).toBe('right');
    expect(resizeEdgeFor('right', 0)).toBe('left');
    expect(resizeEdgeFor('bottom', 0)).toBe('top');
    expect(resizeEdgeFor('bottom', 1)).toBe('bottom');
    expect(resizeEdgeFor('floating', 0)).toBe('corner');
  });

  it('expone orientación y valores ARIA del eje activo', () => {
    expect(resizePresentation('corner', tool())).toEqual({
      orientation: 'vertical',
      min: 180,
      max: 720,
      value: 300,
    });
    expect(resizePresentation('top', tool())).toEqual({
      orientation: 'horizontal',
      min: 140,
      max: 560,
      value: 240,
    });
  });

  it('crea la sesión con tamaño redondeado sin aplicar todavía los límites', () => {
    const session = createResizeSession({
      pointerId: 4,
      edge: 'corner',
      clientX: 400,
      clientY: 300,
      panelRect: bounds({ width: 100.4, height: 100.6 }),
      tool: tool({ side: 'floating', rect: { x: 1500.4, y: 1600.6, width: 900, height: 900 } }),
      workspace: workspace(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(session).toMatchObject({
      pointerId: 4,
      edge: 'corner',
      startX: 400,
      startY: 300,
      width: 100,
      height: 101,
      rect: { x: 1500, y: 1601, width: 100, height: 101 },
    });
  });

  it('aplica el delta sólo en el eje de cada borde', () => {
    expect(moveResizeSession(resizeSession(), 50, 999, false)).toMatchObject({
      width: 350,
      height: 240,
    });
    expect(moveResizeSession(resizeSession({ edge: 'left' }), 50, 999, false)).toMatchObject({
      width: 250,
      height: 240,
    });
    expect(moveResizeSession(resizeSession({ edge: 'top' }), 999, 50, false)).toMatchObject({
      width: 300,
      height: 190,
    });
    expect(moveResizeSession(resizeSession({ edge: 'bottom' }), 999, 50, false)).toMatchObject({
      width: 300,
      height: 290,
    });
    expect(moveResizeSession(resizeSession({ edge: 'corner' }), 50, -30, false)).toMatchObject({
      width: 350,
      height: 210,
    });
  });

  it('limita tamaño y posición para docks y flotantes', () => {
    expect(moveResizeSession(resizeSession(), 1000, 1000, false)).toMatchObject({
      width: 480,
      height: 240,
    });
    expect(moveResizeSession(resizeSession({ edge: 'corner' }), 1000, 1000, true)).toMatchObject({
      width: 984,
      height: 684,
      rect: { x: 1108, y: 1058, width: 984, height: 684 },
    });
    expect(moveResizeSession(resizeSession(), -1000, -1000, false)).toMatchObject({
      width: 180,
      height: 240,
    });
  });

  it('mantiene el rect dentro del workspace cuando crece', () => {
    const moved = moveResizeSession(
      resizeSession({ edge: 'corner', rect: { x: 1790, y: 1490, width: 300, height: 240 } }),
      200,
      200,
      false,
    );
    expect(moved.rect).toEqual({ x: 1612, y: 1427, width: 480, height: 315 });
  });
});

describe('resize por teclado', () => {
  it('acepta sólo las flechas del borde activo', () => {
    expect(keyboardResizeApplies(tool({ side: 'left' }), 'ArrowRight')).toBe(true);
    expect(keyboardResizeApplies(tool({ side: 'left' }), 'ArrowLeft')).toBe(false);
    expect(keyboardResizeApplies(tool({ side: 'bottom', order: 0 }), 'ArrowUp')).toBe(true);
    expect(keyboardResizeApplies(tool({ side: 'bottom', order: 0 }), 'ArrowDown')).toBe(false);
    expect(keyboardResizeApplies(tool({ side: 'bottom', order: 1 }), 'ArrowDown')).toBe(true);
    expect(keyboardResizeApplies(tool({ side: 'floating' }), 'ArrowLeft')).toBe(true);
    expect(keyboardResizeApplies(tool({ side: 'floating' }), 'Enter')).toBe(false);
  });

  it('usa pasos de 16 o 40 píxeles y conserva el otro eje', () => {
    const input = {
      tool: tool(),
      workspace: null,
      panelRect: null,
      screenX: 0,
      screenY: 0,
    };
    expect(keyboardResize({ ...input, key: 'ArrowRight', shiftKey: false })).toMatchObject({
      width: 316,
      height: 240,
      rect: null,
    });
    expect(keyboardResize({ ...input, key: 'ArrowRight', shiftKey: true })).toMatchObject({
      width: 340,
      height: 240,
    });
    expect(keyboardResize({ ...input, key: 'ArrowLeft', shiftKey: false })).toBeNull();
    expect(keyboardResize({ ...input, key: 'Enter', shiftKey: false })).toBeNull();
  });

  it('acota los mínimos y máximos también sin workspace', () => {
    const input = {
      workspace: null,
      panelRect: null,
      screenX: 0,
      screenY: 0,
    };
    expect(
      keyboardResize({
        ...input,
        tool: tool({ side: 'right', width: 180 }),
        key: 'ArrowLeft',
        shiftKey: true,
      }),
    ).toMatchObject({ width: 180 });
    expect(
      keyboardResize({
        ...input,
        tool: tool({ side: 'left', width: 720 }),
        key: 'ArrowRight',
        shiftKey: true,
      }),
    ).toMatchObject({ width: 720 });
    expect(
      keyboardResize({
        ...input,
        tool: tool({ side: 'bottom', height: 140 }),
        key: 'ArrowUp',
        shiftKey: true,
      }),
    ).toMatchObject({ height: 140 });
    expect(
      keyboardResize({
        ...input,
        tool: tool({ side: 'bottom', order: 1, height: 560 }),
        key: 'ArrowDown',
        shiftKey: true,
      }),
    ).toMatchObject({ height: 560 });
  });

  it('conserva el rect de un dock acoplado y usa sus límites', () => {
    const rect = { x: 10, y: 20, width: 300, height: 240 };
    const next = keyboardResize({
      tool: tool({ width: 470, rect }),
      key: 'ArrowRight',
      shiftKey: true,
      workspace: workspace(),
      panelRect: bounds(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(next).toMatchObject({ width: 480, height: 240 });
    expect(next?.rect).toBe(rect);
  });

  it('reclama el rect flotante al workspace cuando crece', () => {
    const next = keyboardResize({
      tool: tool({
        side: 'floating',
        rect: { x: 1800, y: 1550, width: 300, height: 240 },
      }),
      key: 'ArrowRight',
      shiftKey: false,
      workspace: workspace(),
      panelRect: bounds(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(next?.rect).toEqual({ x: 1776, y: 1502, width: 316, height: 240 });
  });

  it('preserva coordenadas sin redondear cuando no hay workspace', () => {
    const next = keyboardResize({
      tool: tool({
        side: 'floating',
        rect: { x: 1500.25, y: 1400.75, width: 300, height: 240 },
      }),
      key: 'ArrowRight',
      shiftKey: false,
      workspace: null,
      panelRect: bounds(),
      screenX: 1000,
      screenY: 2000,
    });
    expect(next?.rect).toEqual({ x: 1500.25, y: 1400.75, width: 316, height: 240 });
  });

  it('recurre al panel o al origen cuando un flotante no tiene rect', () => {
    const input = {
      tool: tool({ side: 'floating' }),
      key: 'ArrowDown',
      shiftKey: false,
      workspace: null,
      screenX: 1000,
      screenY: 2000,
    };
    expect(
      keyboardResize({
        ...input,
        panelRect: bounds({ left: 200.5, top: 100.25 }),
      })?.rect,
    ).toEqual({ x: 1200.5, y: 2100.25, width: 300, height: 256 });
    expect(keyboardResize({ ...input, panelRect: null })?.rect).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 256,
    });
  });
});

describe('estilos del panel', () => {
  it('copia el estilo acoplado y no muta el original', () => {
    const style = { left: 0, top: 0, width: '300px', height: '240px' };
    expect(dockPanelStyle(style, 'explorer', tool(), null, null)).toEqual(style);
    expect(dockPanelStyle(style, 'explorer', tool(), null, null)).not.toBe(style);
    expect(style).toEqual({ left: 0, top: 0, width: '300px', height: '240px' });
  });

  it('aplica sólo el eje del resize acoplado', () => {
    const style = { width: '300px', height: '240px' };
    expect(
      dockPanelStyle(style, 'explorer', tool(), null, resizeSession({ edge: 'right', width: 350 })),
    ).toEqual({ width: '350px', height: '240px' });
    expect(
      dockPanelStyle(style, 'explorer', tool(), null, resizeSession({ edge: 'top', height: 190 })),
    ).toEqual({ width: '300px', height: '190px' });
  });

  it('usa el offset inicial y los límites CSS de un flotante sin rect', () => {
    expect(dockPanelStyle(undefined, 'console', tool({ side: 'floating' }), null, null)).toEqual({
      position: 'absolute',
      left: '52px',
      top: '52px',
      width: '300px',
      height: '240px',
      maxWidth: 'calc(100% - 16px)',
      maxHeight: 'calc(100% - 16px)',
      zIndex: 40,
    });
  });

  it('prioriza el rect de drag y eleva su z-index', () => {
    const style = dockPanelStyle(
      undefined,
      'explorer',
      tool(),
      dragSession({ rect: { x: 1300, y: 1400, width: 320, height: 250 } }),
      resizeSession({ rect: { x: 1, y: 2, width: 3, height: 4 } }),
    );
    expect(style).toMatchObject({
      left: 'calc(1300px - var(--shell-screen-x, 0px))',
      top: 'calc(1400px - var(--shell-screen-y, 0px))',
      width: '320px',
      height: '250px',
      zIndex: 100,
    });
  });

  it('usa el rect de resize para un flotante sin drag', () => {
    expect(
      dockPanelStyle(
        undefined,
        'explorer',
        tool({ side: 'floating' }),
        null,
        resizeSession({ rect: { x: 1300, y: 1400, width: 320, height: 250 } }),
      ),
    ).toMatchObject({
      left: 'calc(1300px - var(--shell-screen-x, 0px))',
      top: 'calc(1400px - var(--shell-screen-y, 0px))',
      width: '320px',
      height: '250px',
      zIndex: 40,
    });
  });

  it('mantiene las constantes públicas de tamaño del separador', () => {
    expect([DOCK_MIN_WIDTH, DOCK_MAX_WIDTH, DOCK_MIN_HEIGHT, DOCK_MAX_HEIGHT]).toEqual([
      180, 720, 140, 560,
    ]);
  });
});
