export type TelemetryStatus = "PENDING" | "PROCESSED" | "REJECTED";

export interface TelemetryStats {
  total: number;
  processed: number;
  pending: number;
  rejected: number;
}

export interface TelemetryEvent {
  event_id: string;
  session_id: string;
  station_id: string;
  occurred_at: string;
  meter_wh: number | string;
  received_at: string;
  processed_at: string | null;
  processing_status: TelemetryStatus;
  error: string | null;
}

export interface TelemetryHistoryResponse {
  data: TelemetryEvent[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
