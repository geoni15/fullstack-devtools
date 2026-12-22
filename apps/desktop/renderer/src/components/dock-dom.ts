import { workspaceFromBounds, type WorkspaceGeometry } from './dock-geometry';

export function readDockWorkspace(panel: HTMLElement | null): WorkspaceGeometry | null {
  const workspace = panel?.closest<HTMLElement>('[data-shell-workspace]') ?? null;
  if (workspace === null) return null;
  const rect = workspace.getBoundingClientRect();
  return workspaceFromBounds(rect, window.screenX, window.screenY);
}

interface PointerCaptureTarget {
  hasPointerCapture(pointerId: number): boolean;
  releasePointerCapture(pointerId: number): void;
}

export function releaseDockPointerCapture(target: PointerCaptureTarget, pointerId: number): void {
  if (target.hasPointerCapture(pointerId)) {
    target.releasePointerCapture(pointerId);
  }
}
