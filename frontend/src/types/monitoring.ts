
export interface Overview {
  stations: {
    total: number;
    online: number;
    offline: number;
  };
  connectors: {
    total: number;
    available: number;
    occupied: number;
    faulted: number;
  };
  sessions: {
    total: number;
    active: number;
    paused: number;
    completed: number;
    failed: number;
    total_energy_kwh: string;
  };
  telemetry: {
    total: number;
    processed: number;
    pending: number;
    rejected: number;
  };
  billing: {
    invoices: number;
    invoiced_amount: string;
    paid: number;
    unpaid: number;
    refunded: number;
  };
  generatedAt: string;
}

export interface ServiceHealth {
  status: string;
  services: {
    database: string;
    redis: string;
    rabbitmq: string;
  };
  timestamp: string;
}

export interface QueueInfo {
  name: string;
  messages: number;
  consumers: number;
}
