// Test entries install their own adapters before mounting. Production never imports this file.
import { dispatch, transport, type UpdateClient } from "./bridge";

export function installMock(handlers: Record<string, (args: Record<string, unknown>) => unknown>, updater?: UpdateClient) {
  transport.updater = updater;
  transport.override = (name, args) => handlers[name] ? handlers[name](args) : null;
}
export function fire(name: string, payload: unknown) {
  dispatch({ name, payload });
}
