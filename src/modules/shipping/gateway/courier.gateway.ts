export interface CourierGateway {
  createShipment(input: {
    orderId: number;
    courier?: string;
    trackingNo?: string;
  }): Promise<{ courier: string; trackingNo: string; status: string }>;
  fetchTracking(trackingNo: string): Promise<{
    status: string;
    events: Array<{ status: string; at: string }>;
  }>;
}

export class FakeCourierGateway implements CourierGateway {
  async createShipment(input: {
    orderId: number;
    courier?: string;
    trackingNo?: string;
  }): Promise<{ courier: string; trackingNo: string; status: string }> {
    const courier = input.courier?.trim() || 'Delhivery Express';
    const trackingNo =
      input.trackingNo?.trim() ||
      `MSC-TRK-${input.orderId}-${Math.floor(1000 + Math.random() * 9000)}`;
    return {
      courier,
      trackingNo,
      status: 'SHIPPED',
    };
  }

  async fetchTracking(trackingNo: string): Promise<{
    status: string;
    events: Array<{ status: string; at: string }>;
  }> {
    return {
      status: 'SHIPPED',
      events: [{ status: 'SHIPPED', at: new Date().toISOString() }],
    };
  }
}
