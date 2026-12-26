import { createContext, useContext } from "react";
import type {
  Attachment,
  Kind,
  Mutation,
  Page,
  RecordBase,
  RenewalType,
  Session,
  State,
} from "./types";
export interface RecordFormOptions {
  continueWith?: Kind | "import";
  charge?: boolean;
  createdVehicleId?: string;
  oilChange?: boolean;
  chooseCar?: boolean;
  expenseDraft?: {
    vehicleId: string;
    amount: string;
    category: string;
    description: string;
    currency: string;
  };
  renewalType?: RenewalType;
  reminderDraft?: {
    title: string;
    due_date: string;
    renewalType?: RenewalType;
  };
  serviceVisitDraft?: {
    vehicleId: string;
    concernIds: string[];
    reminderId?: string;
  };
}
export interface AppModel {
  layout: ReturnType<typeof import("./preferences").usePreferences>;
  state: State;
  session: Session;
  allVehicles: boolean;
  setAllVehicles: (value: boolean) => void;
  focusTask: string;
  setFocusTask: (id: string) => void;
  searchReturn: string;
  setSearchReturn: (query: string) => void;
  selected: string;
  setSelected: (id: string) => void;
  page: Page;
  setPage: (page: Page) => void;
  open: (
    type: Kind | "vehicle" | "reminder" | "document" | "category" | "quick",
    record?: RecordBase,
    options?: RecordFormOptions,
  ) => void;
  save: (
    entity: Mutation["entity"],
    data: Record<string, any>,
    record?: RecordBase,
    action?: Mutation["action"],
    files?: import("./eventFiles").EventFile[],
  ) => Promise<RecordBase>;
  refresh: () => Promise<void>;
  notify: (
    message: string,
    action?: () => void,
    transientUndo?: boolean,
  ) => void;
  upload: (file: File, data: Record<string, string>) => Promise<Attachment>;
  logout: () => Promise<void>;
  queue: Mutation[];
  sync: () => Promise<void>;
  resetDemo: () => Promise<void>;
  updateSession: (session: Session) => void;
}
export const AppContext = createContext<AppModel | null>(null);
export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("Missing app context");
  return value;
}
