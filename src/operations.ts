import type { AppError } from "./bridge";

export type Operation = {
  id: string;
  titleKey: string;
  successMessageKey?: string;
  successTitleKey?: string;
  steps: OperationStep[];
};

export type OperationStep = {
  id: string;
  titleKey: string;
};

export type InstallTarget = { account: string; expectedUdid: string };
export type Build = { target: InstallTarget; nightly: boolean; liveContainer: boolean };

export type OperationState = {
  current: Operation;
  download?: Build & { requestId: string };
  canceling?: boolean;
  active?: string;
  completed: string[];
  failed?: OperationFailedUpdate;
  detail?: OperationProgressUpdate;
  cached?: OperationProgressUpdate;
  done: boolean;
};

export type OperationInfoUpdate = {
  updateType: "started" | "finished";
  stepId: string;
};

export type OperationFailedUpdate = {
  updateType: "failed";
  stepId: string;
  extraDetails: AppError;
};

export type OperationProgressUpdate = {
  updateType: "progress";
  stepId: "download" | "install";
  phase: "checking" | "connecting" | "downloading" | "retrying" | "cached" | "verifying"
    | "preparing" | "signing" | "transferring" | "installing";
  bytes?: number;
  total?: number | null;
  speed?: number;
  eta?: number | null;
  percent?: number | null;
  attempt?: number;
  version?: string | null;
};

export type OperationUpdate = OperationInfoUpdate | OperationFailedUpdate | OperationProgressUpdate;

export function applyUpdate(state: OperationState, event: OperationUpdate): OperationState {
  if (state.done || state.failed) return state;
  switch (event.updateType) {
    case "started":
      return { ...state, active: event.stepId, detail: undefined };
    case "progress":
      // A final transfer notification may arrive after the next step has started.
      if (event.stepId !== state.active) return state;
      return { ...state, detail: event, cached: event.phase === "cached" ? event : state.cached };
    case "finished":
      return { ...state, active: undefined, detail: undefined, completed: [...state.completed, event.stepId] };
    case "failed":
      return { ...state, active: undefined, detail: undefined, failed: event };
  }
}

export const installSideStoreOperation: Operation = {
  id: "install_sidestore",
  titleKey: "operations.install_sidestore_title",
  successTitleKey: "operations.install_sidestore_success_title",
  successMessageKey: "operations.install_sidestore_success_message",
  steps: [
    {
      id: "download",
      titleKey: "operations.install_sidestore_step_download",
    },
    {
      id: "install",
      titleKey: "operations.install_sidestore_step_install",
    },
    {
      id: "pairing",
      titleKey: "operations.install_sidestore_step_pairing",
    },
  ],
};

export const installLiveContainerOperation: Operation = {
  id: "install_sidestore",
  titleKey: "operations.install_livecontainer_title",
  successTitleKey: "operations.install_livecontainer_success_title",
  successMessageKey: "operations.install_livecontainer_success_message",
  steps: [
    {
      id: "download",
      titleKey: "operations.install_livecontainer_step_download",
    },
    {
      id: "install",
      titleKey: "operations.install_livecontainer_step_install",
    },
    {
      id: "pairing",
      titleKey: "operations.install_livecontainer_step_pairing",
    },
  ],
};

export const sideloadOperation = {
  id: "sideload",
  titleKey: "operations.sideload_title",
  steps: [
    {
      id: "install",
      titleKey: "operations.sideload_step_install",
    },
  ],
};
