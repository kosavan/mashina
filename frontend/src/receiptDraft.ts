export type ReceiptFields = {
  kind?: "expense" | "maintenance" | "fuel" | "attach";
  event_id?: string;
  odometer?: string;
  liters?: string;
  station?: string;
  fuel?: string;
  gap?: "true" | "false";
  full?: "true" | "false";
  vehicle_id: string;
  occurred_at: string;
  amount: string;
  currency: string;
  category: string;
  description: string;
};

export type ReceiptDraft = {
  id: string;
  image: File;
  takenAt: string;
  vehicleId?: string;
  fields?: ReceiptFields;
  commit?: ReceiptFields;
};
