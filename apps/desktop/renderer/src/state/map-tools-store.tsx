import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_MAP_TOOL_STATE,
  buildMapProjection,
  mergeMapJsonState,
  mergeMapRequestState,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type IpcResult,
  type MapInfoCard,
  type MapToolCommand,
  type MapToolState,
} from '@bdt/protocol';
import { bdt } from '../api';

interface MapToolsContextValue {
  map: FlowMapState;
  json: FlowJsonState;
  requests: FlowRequestState;
  tools: MapToolState;
  traces: MapInfoCard[];
  detail: MapInfoCard[];
  command(command: MapToolCommand): Promise<IpcResult<void>>;
}

const MapToolsContext = createContext<MapToolsContextValue | null>(null);

export function MapToolsProvider({ children }: { children: ReactNode }) {
  const [map, setMap] = useState<FlowMapState>({ open: false, building: false, error: null, snapshot: null });
  const [json, setJson] = useState<FlowJsonState>({ capture: null, movements: [] });
  const [requests, setRequests] = useState<FlowRequestState>({ requests: [] });
  const [tools, setTools] = useState<MapToolState>(() => structuredClone(DEFAULT_MAP_TOOL_STATE));

  useEffect(() => {
    const offMap = bdt.onMapData((next) => setMap(next));
    const offJson = bdt.onMapJsonData((next) => setJson((current) => mergeMapJsonState(current, next)));
    const offRequests = bdt.onMapRequestData((next) => setRequests((current) => mergeMapRequestState(current, next)));
    const offTools = bdt.onMapToolState(setTools);
    void bdt.readyMapTools();
    return () => {
      offMap();
      offJson();
      offRequests();
      offTools();
    };
  }, []);

  const command = useCallback((next: MapToolCommand) => bdt.sendMapToolCommand(next), []);
  const projection = useMemo(() => buildMapProjection({ map, json, requests, tools }), [map, json, requests, tools]);
  const value = useMemo<MapToolsContextValue>(() => ({
    map,
    json,
    requests,
    tools,
    traces: projection.traces,
    detail: projection.detail,
    command,
  }), [map, json, requests, tools, projection, command]);

  return <MapToolsContext.Provider value={value}>{children}</MapToolsContext.Provider>;
}

export function useMapTools(): MapToolsContextValue {
  const value = useContext(MapToolsContext);
  if (value === null) throw new Error('useMapTools debe usarse dentro de MapToolsProvider.');
  return value;
}
