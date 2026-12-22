import { ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  BROWSER_PANEL_CHANNELS,
  MAP_TOOL_CHANNELS,
  SHELL_CHANNELS,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type MapToolState,
  type ShellPreferences,
  type ShellState,
} from '@bdt/protocol';
import {
  applyFlowJsonState,
  applyFlowMapState,
  applyFlowRequestState,
  applyMapToolState,
  handleMapCloseBlocked,
  initFlowMap,
  setMapShiftHeld,
} from './flow-map';
import { createShellPreferencesController } from './shell-preferences';

const shellPreferences = createShellPreferencesController({
  onShiftHeld: setMapShiftHeld,
  onShellState: (state) => {
    document.body.classList.toggle('map-canvas-only', state.tools.map.detached);
  },
});

window.addEventListener('DOMContentLoaded', () => {
  initFlowMap();

  const onMapData = (_event: IpcRendererEvent, state: FlowMapState): void => {
    applyFlowMapState(state);
  };
  const onJsonData = (_event: IpcRendererEvent, state: FlowJsonState): void => {
    applyFlowJsonState(state);
  };
  const onRequestData = (_event: IpcRendererEvent, state: FlowRequestState): void => {
    applyFlowRequestState(state);
  };
  const onMapToolState = (_event: IpcRendererEvent, state: MapToolState): void => {
    applyMapToolState(state);
  };
  const onShift = (_event: IpcRendererEvent, held: unknown): void => {
    shellPreferences.setShiftHeld(held === true);
  };
  const onPreferences = (_event: IpcRendererEvent, preferences: ShellPreferences): void => {
    shellPreferences.applyPreferences(preferences);
  };
  const onShellState = (_event: IpcRendererEvent, state: ShellState): void => {
    shellPreferences.applyShellState(state);
  };
  const onMapCloseBlocked = (_event: IpcRendererEvent, paths: unknown): void => {
    if (!Array.isArray(paths)) return;
    handleMapCloseBlocked(paths.filter((path): path is string => typeof path === 'string'));
  };

  ipcRenderer.on(BROWSER_PANEL_CHANNELS.mapData, onMapData);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.jsonData, onJsonData);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.requestData, onRequestData);
  ipcRenderer.on(MAP_TOOL_CHANNELS.state, onMapToolState);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.shift, onShift);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.preferences, onPreferences);
  ipcRenderer.on(SHELL_CHANNELS.state, onShellState);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.mapCloseBlocked, onMapCloseBlocked);
  shellPreferences.syncProvenanceActive();

  window.addEventListener(
    'unload',
    () => {
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.mapData, onMapData);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.jsonData, onJsonData);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.requestData, onRequestData);
      ipcRenderer.removeListener(MAP_TOOL_CHANNELS.state, onMapToolState);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.shift, onShift);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.preferences, onPreferences);
      ipcRenderer.removeListener(SHELL_CHANNELS.state, onShellState);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.mapCloseBlocked, onMapCloseBlocked);
    },
    { once: true },
  );
  ipcRenderer.send(BROWSER_PANEL_CHANNELS.ready);
});
